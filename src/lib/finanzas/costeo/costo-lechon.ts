// Finanzas · Costo de producción: lo que cuesta mantener una matriz por año y lo que cuesta cada lechón al venderlo.
// Sale de Costos por etapa (libro + reparto + insumos) y de la producción real (destetes, lotes, ventas):
// · costo por lechón destetado = (Gestación + Maternidad, con apoyo y estructura) ÷ destetados;
// · costo por día en Iniciación = costo de Iniciación (con apoyo y estructura) ÷ lechones-día en los lotes;
// · lechón a la venta = destetado + días en Iniciación × costo por día;
// · precio mínimo con cuotas = lechón a la venta + cuotas del mes ÷ destetados por mes.
import "server-only";
import { cache } from "react";
import prisma from "@/lib/db/prisma";
import { hoyUTC, mesDe } from "../calculos";
import { costosPorEtapa } from "./costos-etapa";
import { financierosPorMes } from "../plan-datos";

const DIA = 86_400_000;
const restarMeses = (m: number, n: number) => { let a = Math.floor(m / 100), x = (m % 100) - n; while (x < 1) { x += 12; a--; } return a * 100 + x; };
const inicioMes = (m: number) => new Date(Date.UTC(Math.floor(m / 100), (m % 100) - 1, 1));

export const costoProduccion = cache(async (org: string, mesesAtras = 6) => {
  const hoy = hoyUTC();
  const hasta = mesDe(hoy);
  // Desde el primer destete: los meses de arranque (sin lechones) no son costo de un lechón de hoy
  const primerDestete = await prisma.weaningEvent.findFirst({ where: { tenantId: org }, orderBy: { weaningDate: "asc" }, select: { weaningDate: true } });
  const desdeMin = primerDestete ? mesDe(primerDestete.weaningDate) : hasta;
  const desde = Math.max(restarMeses(hasta, mesesAtras - 1), desdeMin);
  const ini = inicioMes(desde);
  const finCalc = new Date(Date.UTC(Math.floor(hasta / 100), hasta % 100, 1)); // primer día del mes siguiente

  const [costos, lotes, muertes, ventas, prestamos, partosPeriodo, fin, resultado] = await Promise.all([
    costosPorEtapa(org, desde, hasta),
    prisma.nurseryBatch.findMany({ where: { tenantId: org }, select: { id: true, batchCode: true, entryDate: true, currentCount: true, isActive: true,
      weanings: { select: { weaningDate: true, pigletsWeaned: true, lactationDays: true } }, sales: { select: { saleDate: true, animalCount: true } } } }),
    prisma.animalEvent.findMany({ where: { tenantId: org, moduleSource: "RECRIA", eventType: "DEATH" }, select: { eventDate: true, metadata: true } }),
    prisma.venta.findMany({ where: { organizacionId: org, estado: "CONFIRMADA", tipoVenta: "LECHONES", fechaSalida: { gte: ini } }, select: { cantidad: true, importeGs: true, fechaSalida: true } }),
    prisma.prestamo.findMany({ where: { organizacionId: org, estado: "VIGENTE" }, select: { cuotaMensualGs: true } }),
    prisma.weaningEvent.aggregate({ where: { tenantId: org, weaningDate: { gte: ini, lt: finCalc } }, _sum: { pigletsWeaned: true } }),
    financierosPorMes(org),
    prisma.movimiento.groupBy({ by: ["tipo"], where: { organizacionId: org, estado: { not: "ANULADO" }, esInterno: false, mes: { gte: desde, lte: hasta }, tipo: { in: ["INGRESO", "GASTO"] } }, _sum: { montoGs: true } }),
  ]);

  // Lechones-día en Iniciación dentro del período (cada lote, día por día: destetados − vendidos − muertos)
  const muertesDe = new Map<string, { t: number; n: number }[]>();
  for (const m of muertes) {
    const md = (m.metadata ?? {}) as { batchId?: string; quantity?: number };
    if (!md.batchId) continue;
    muertesDe.set(md.batchId, [...(muertesDe.get(md.batchId) ?? []), { t: m.eventDate.getTime(), n: Number(md.quantity ?? 1) }]);
  }
  let lechonesDia = 0;
  const t0 = ini.getTime(), t1 = Math.min(hoy.getTime() + DIA, finCalc.getTime());
  for (const l of lotes) {
    const eventos = [
      ...l.weanings.map(w => ({ t: w.weaningDate.getTime(), n: w.pigletsWeaned })),
      ...l.sales.map(s => ({ t: s.saleDate.getTime(), n: -s.animalCount })),
      ...(muertesDe.get(l.id) ?? []).map(m => ({ t: m.t, n: -m.n })),
    ];
    if (!eventos.length) continue;
    for (let t = t0; t < t1; t += DIA) {
      const n = eventos.filter(e => e.t <= t).reduce((s, e) => s + e.n, 0);
      if (n > 0) lechonesDia += n;
    }
  }

  const sumaEtapa = (e: string) => Object.values(costos.conApoyo[e] ?? {}).reduce((s, v) => s + v, 0);
  const costoDes = sumaEtapa("DES");
  const mesesN = costos.meses.length || 1;
  const destetado = costos.indicadores.costo_lechon_destetado;
  const porDia = lechonesDia ? costoDes / lechonesDia : null;
  const matrizAnio = costos.bases.cerdasProm ? (costos.bases.gesMat / costos.bases.cerdasProm) * (12 / mesesN) : null;

  // Días promedio en Iniciación al vender (salidas de los lotes del período, ponderadas por animales)
  let diasSuma = 0, diasN = 0;
  for (const l of lotes) for (const s of l.sales) {
    if (s.saleDate.getTime() < t0) continue;
    diasSuma += ((s.saleDate.getTime() - l.entryDate.getTime()) / DIA) * s.animalCount; diasN += s.animalCount;
  }
  const diasVenta = diasN ? Math.round(diasSuma / diasN) : 40;
  const aLaVenta = (dias: number) => (destetado !== null && porDia !== null ? destetado + dias * porDia : null);
  const ventaPromedio = aLaVenta(diasVenta);

  // Cuotas de préstamos por lechón: cuotas del mes ÷ destetados por mes
  const cuotasMes = prestamos.reduce((s, p) => s + Number(p.cuotaMensualGs), 0);
  const destetadosMes = (partosPeriodo._sum.pigletsWeaned ?? 0) / mesesN;
  const cuotaPorLechon = destetadosMes ? cuotasMes / destetadosMes : null;
  const conCuotas = ventaPromedio !== null && cuotaPorLechon !== null ? ventaPromedio + cuotaPorLechon : null;
  // Capa 2: intereses (solo la parte de interés de las cuotas del período) por lechón
  const mesesP = costos.meses;
  const interesesPeriodo = mesesP.reduce((s, m) => s + Number(fin.interes.get(m) ?? 0n), 0);
  const cuotasPeriodo = mesesP.reduce((s, m) => s + Number(fin.cuota.get(m) ?? 0n), 0);
  const interesPorLechon = destetadosMes ? interesesPeriodo / mesesN / destetadosMes : null;
  const conIntereses = ventaPromedio !== null && interesPorLechon !== null ? ventaPromedio + interesPorLechon : null;
  const ingresosP = Number(resultado.find(r => r.tipo === "INGRESO")?._sum.montoGs ?? 0n), gastosP = Number(resultado.find(r => r.tipo === "GASTO")?._sum.montoGs ?? 0n);
  const cobertura = cuotasPeriodo ? (ingresosP - gastosP) / cuotasPeriodo : null;
  const psyPlantel = costos.bases.cerdasProm ? (costos.bases.destetados / costos.bases.cerdasProm) * (12 / mesesN) : null;

  // Precio promedio de venta por lechón en el período
  const vendidos = ventas.reduce((s, v) => s + v.cantidad, 0);
  const precioPromedio = vendidos ? ventas.reduce((s, v) => s + Number(v.importeGs), 0) / vendidos : null;

  // Cada lote que hay hoy: lo que ya costó cada lechón
  const lotesHoy = lotes.filter(l => l.isActive && l.currentCount > 0).map(l => {
    const dias = Math.max(0, Math.floor((hoy.getTime() - l.entryDate.getTime()) / DIA));
    const c = aLaVenta(dias);
    return { id: l.id, codigo: l.batchCode, lechones: l.currentCount, dias, costoLechon: c, costoTotal: c !== null ? c * l.currentCount : null,
      minimoCuotas: c !== null && cuotaPorLechon !== null ? c + cuotaPorLechon : null };
  }).sort((a, b) => b.dias - a.dias);

  // Meses del período con el costo incompleto (sin sueldos cargados): el costo real es mayor
  const sinSueldos = await prisma.movimiento.groupBy({ by: ["mes"], where: { organizacionId: org, estado: { not: "ANULADO" }, mes: { gte: desde, lte: hasta }, categoria: { nombre: { in: ["Personal producción", "Personal administración"] } } }, _sum: { montoGs: true } });
  const conSueldo = new Set(sinSueldos.filter(x => Number(x._sum.montoGs ?? 0) > 0).map(x => x.mes));
  const mesesIncompletos = costos.meses.filter(m => !conSueldo.has(m));

  return {
    desde, hasta, meses: mesesN, mesesIncompletos,
    indicadores: {
      costo_matriz_anio: matrizAnio,
      costo_lechon_destetado: destetado,
      costo_dia_iniciacion: porDia,
      costo_lechon_venta: ventaPromedio,
      costo_lechon_con_intereses: conIntereses,
      precio_minimo_cuotas: conCuotas,
      cobertura_deuda: cobertura,
      destetados_cerda_plantel: psyPlantel,
      margen_lechon: precioPromedio !== null && ventaPromedio !== null ? precioPromedio - ventaPromedio : null,
    },
    bases: { destetados: costos.bases.destetados, cerdasProm: costos.bases.cerdasProm, gesMat: costos.bases.gesMat, costoDes, lechonesDia, diasVenta, cuotasMes, destetadosMes, cuotaPorLechon, interesPorLechon, interesesPeriodo, cuotasPeriodo, vendidos, precioPromedio },
    porDias: [0, 20, 30, 40, 50, 60].map(d => ({ dias: d, costo: aLaVenta(d), conIntereses: aLaVenta(d) !== null && interesPorLechon !== null ? aLaVenta(d)! + interesPorLechon : null, conCuotas: aLaVenta(d) !== null && cuotaPorLechon !== null ? aLaVenta(d)! + cuotaPorLechon : null })),
    lotesHoy,
  };
});
