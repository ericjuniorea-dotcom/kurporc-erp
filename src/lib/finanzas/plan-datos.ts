// Datos de planificación (Fase 8, parte 3): presupuesto, cuotas de préstamos y proyección de caja.
import "server-only";
import { cache } from "react";
import prisma from "@/lib/db/prisma";
import { cuentasConSaldo, pendientes } from "./datos";
import { hoyUTC, mesDe, mesDePago } from "./calculos";
import { ventasPorBandas } from "./ventas-bandas";
import { desgloseCuotas, mesDeFecha, preguntasProyeccion, proyectar, sumarMeses, tasaImplicita } from "./planificacion";
import type { Prisma } from "@prisma/client";

/** Unidad de negocio para una categoría (GRANJA → la primera granja; COMUN → la común). */
export async function unidadParaCategoria(org: string, unidadDefault: string) {
  const unidades = await prisma.unidadNegocio.findMany({ where: { organizacionId: org, activa: true }, orderBy: { codigo: "asc" }, select: { id: true, tipo: true, granjaId: true } });
  return unidades.find(u => u.tipo === unidadDefault) ?? unidades.find(u => u.tipo === "GRANJA") ?? unidades[0] ?? null;
}

const materializadas = new Map<string, number>();
/**
 * Lo que hay que pagar en el mes aparece en Por pagar desde el primer día del mes:
 * · cada cuota de préstamo que vence este mes genera su "Pago de cuota de préstamo" pendiente. Con débito automático
 *   también queda pendiente hasta que se confirme que el banco debitó (el banco puede no debitar si la cuenta no tiene saldo);
 * · cada gasto fijo activo (sueldos, internet, contadora…) genera su cuenta pendiente con vencimiento en su día.
 * Se corre al entrar a Finanzas, como máximo cada 10 minutos por organización.
 */
export async function materializarCuotas(org: string, actorId: string) {
  if ((materializadas.get(org) ?? 0) > Date.now() - 10 * 60_000) return;
  materializadas.set(org, Date.now());
  const hoy = hoyUTC();
  const finDeMes = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() + 1, 0));
  const cuotas = await prisma.cuotaPrestamo.findMany({
    where: { movimientoId: null, vencimiento: { lte: finDeMes }, prestamo: { organizacionId: org, estado: "VIGENTE" } },
    include: { prestamo: true }, orderBy: { vencimiento: "asc" }, take: 200,
  });
  const cat = cuotas.length ? await prisma.categoriaFinanciera.findFirst({ where: { nombre: "Pago de cuota de préstamo", organizacionId: null } }) : null;
  if (cat) for (const c of cuotas) {
    try {
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`select set_config('app.actor_id', ${actorId}, true)`;
        // Reservar la cuota primero: si otra pantalla abierta al mismo tiempo ya la generó, no se crea otra (antes se duplicaban)
        const libre = await tx.$queryRaw<{ id: string }[]>`select id from cuota_prestamo where id = ${c.id}::uuid and movimiento_id is null for update skip locked`;
        if (!libre.length) return;
        const p = c.prestamo;
        const m = await tx.movimiento.create({
          data: {
            organizacionId: org, unidadId: p.unidadId, fecha: c.vencimiento, fechaVencimiento: c.vencimiento, tipo: "FINANCIAMIENTO",
            concepto: `Cuota ${c.numero}/${p.numeroCuotas} · ${p.concepto}`, categoriaId: cat.id, subcategoria: "Capital + interés",
            contraparteId: p.acreedorId, montoGs: c.montoGs, estado: "PENDIENTE", origen: "CUOTA_PRESTAMO", origenId: c.id,
            medioPago: p.debitoAutomatico ? "DEBITO_AUTOMATICO" : null, cuentaFondosId: p.cuentaDebitoId, creadoPor: actorId,
          },
        });
        const r = await tx.cuotaPrestamo.updateMany({ where: { id: c.id, movimientoId: null }, data: { movimientoId: m.id } });
        if (r.count !== 1) throw new Error("La cuota ya tenía su movimiento");
      });
    } catch (e) {
      // Un mes cerrado u otra regla de la base: la cuota queda para revisar a mano
      console.error("[cuotas]", c.id, e instanceof Error ? e.message : e);
    }
  }
  await materializarGastosFijos(org, actorId, hoy);
}

/** Cada gasto fijo activo genera una sola vez por mes su cuenta por pagar (vence el día indicado; si el mes es más corto, el último día). */
async function materializarGastosFijos(org: string, actorId: string, hoy: Date) {
  const mes = mesDe(hoy);
  const fijos = await prisma.gastoFijo.findMany({ where: { organizacionId: org, activo: true, desdeMes: { lte: mes }, meses: { none: { mes } } } });
  if (!fijos.length) return;
  const cats = await prisma.categoriaFinanciera.findMany({ where: { id: { in: fijos.map(f => f.categoriaId) } }, select: { id: true, tipo: true, unidadDefault: true } });
  for (const f of fijos) {
    try {
      const cat = cats.find(c => c.id === f.categoriaId);
      if (!cat) continue;
      const u = await unidadParaCategoria(org, cat.unidadDefault);
      if (!u) continue;
      const y = hoy.getUTCFullYear(), mm = hoy.getUTCMonth();
      const vence = new Date(Date.UTC(y, mm, Math.min(f.diaVencimiento, new Date(Date.UTC(y, mm + 1, 0)).getUTCDate())));
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`select set_config('app.actor_id', ${actorId}, true)`;
        const m = await tx.movimiento.create({ data: {
          organizacionId: org, unidadId: u.id, granjaId: u.granjaId, fecha: vence, fechaVencimiento: vence, tipo: cat.tipo,
          concepto: f.concepto, categoriaId: f.categoriaId, contraparteId: f.contraparteId, montoGs: f.montoGs, estado: "PENDIENTE",
          origen: "PROVISION", origenId: f.id, observacion: "Gasto fijo del mes", creadoPor: actorId,
        } });
        await tx.gastoFijoMes.create({ data: { gastoFijoId: f.id, mes, movimientoId: m.id } });
      });
    } catch (e) {
      console.error("[gastos fijos]", f.id, e instanceof Error ? e.message : e);
    }
  }
}

/** Préstamos con sus cuotas y si cada una está pagada (su movimiento quedó PAGADO). */
async function prestamosDeSin(org: string) {
  const prestamos = await prisma.prestamo.findMany({ where: { organizacionId: org }, orderBy: { primerVencimiento: "asc" }, include: { cuotas: { orderBy: { numero: "asc" } } } });
  const movIds = prestamos.flatMap(p => p.cuotas.map(c => c.movimientoId).filter((x): x is string => !!x));
  const movs = movIds.length ? await prisma.movimiento.findMany({ where: { id: { in: movIds } }, select: { id: true, estado: true } }) : [];
  const estado = new Map(movs.map(m => [m.id, m.estado]));
  const acreedores = await prisma.contraparte.findMany({ where: { id: { in: prestamos.map(p => p.acreedorId) } }, select: { id: true, nombre: true } });
  const nombre = new Map(acreedores.map(a => [a.id, a.nombre]));
  return prestamos.map(p => ({
    ...p, acreedor: nombre.get(p.acreedorId) ?? "—",
    cuotas: p.cuotas.map(c => ({ ...c, pagada: !!c.movimientoId && estado.get(c.movimientoId) === "PAGADO" })),
  }));
}

/** Todo lo que necesita la proyección de caja (8.15), desde el mes siguiente al corte. */
async function datosProyeccionSin(org: string, meses = 15) {
  const corte = hoyUTC();
  const desde = sumarMeses(mesDe(corte), 1);
  const hasta = sumarMeses(desde, meses - 1);
  const [params, presup, aportes, prestamos, cxp, cajas] = await Promise.all([
    prisma.parametrosFinancieros.findUnique({ where: { organizacionId: org } }),
    prisma.presupuesto.findMany({ where: { organizacionId: org, mes: { gte: desde, lte: hasta } }, select: { mes: true, montoGs: true, categoriaId: true } }),
    prisma.aporteCapitalPrevisto.findMany({ where: { organizacionId: org }, orderBy: { mes: "asc" } }),
    prestamosDe(org),
    pendientes(org, false),
    cuentasConSaldo(org),
  ]);
  const cats = await prisma.categoriaFinanciera.findMany({ where: { id: { in: Array.from(new Set(presup.map(p => p.categoriaId))) } }, select: { id: true, tipo: true } });
  const tipo = new Map(cats.map(c => [c.id, c.tipo]));
  const acum = (m: Map<number, bigint>, k: number, v: bigint) => m.set(k, (m.get(k) ?? 0n) + v);
  const gastoOperativo = new Map<number, bigint>(), inversion = new Map<number, bigint>(), cuotas = new Map<number, bigint>(), porPagar = new Map<number, bigint>(), aportesMes = new Map<number, bigint>();
  for (const p of presup) {
    const t = tipo.get(p.categoriaId);
    if (t === "GASTO") acum(gastoOperativo, p.mes, p.montoGs);
    else if (t === "INVERSION") acum(inversion, p.mes, p.montoGs);
  }
  for (const a of aportes) if (a.mes >= desde && a.mes <= hasta) acum(aportesMes, a.mes, a.montoGs);
  // Cuotas no pagadas: las vencidas se proyectan al mes que viene
  for (const p of prestamos) for (const c of p.cuotas) if (!c.pagada) acum(cuotas, Math.max(mesDeFecha(c.vencimiento), desde), c.montoGs);
  // Cuentas por pagar (sin las cuotas, que ya están en el calendario) por mes de pago
  for (const m of cxp) {
    if (m.origen === "CUOTA_PRESTAMO") continue;
    acum(porPagar, mesDePago(m.fechaVencimiento, corte) ?? desde, m.saldoGs);
  }
  const cajaHoy = cajas.cuentas.filter(c => c.activa).reduce((s, c) => s + c.saldoGs, 0n) + cajas.sinAsignarGs;
  const ventasParametro = BigInt(params?.lechonesAVenderMes ?? 0) * (params?.precioEsperadoLechonGs ?? 0n);
  // CALENDARIO_BANDAS (Fase 9): lechones de los partos que vienen + cerdos terminados por la curva;
  // después del último destete conocido, el parámetro de lechones por mes
  const bandas = params?.modoProyeccionVentas === "CALENDARIO_BANDAS" ? await ventasPorBandas(org) : null;
  const ventasMes = (mes: number) => bandas ? (bandas.porMes.get(mes) ?? 0n) + (mes > bandas.cubreHasta ? ventasParametro : 0n) : ventasParametro;
  const base = {
    desde, meses, saldoInicial: cajaHoy, ventasMes, otrosIngresosMes: params?.otrosIngresosMesGs ?? 0n,
    gastoOperativo, inversion, cuotas, porPagar, colchonMeses: Number(params?.colchonMesesEgreso ?? 1),
  };
  const proyeccion = proyectar({ ...base, aportes: aportesMes });
  const sinAportes = proyectar({ ...base, aportes: new Map() });
  const totalAportes = Array.from(aportesMes.values()).reduce((s, v) => s + v, 0n);
  return {
    corte, desde, cajaHoy, proyeccion, sinAportes, aportes, params, prestamos, bandas,
    preguntas: preguntasProyeccion(proyeccion, cajaHoy, totalAportes),
    // Para "¿Entra en la caja?" (8.18): flujo operativo mensual promedio proyectado, sin aportes y sin las cuotas actuales
    flujoOperativoPromedio: sinAportes.length ? sinAportes.reduce((s, m) => s + m.flujo + m.cuotas, 0n) / BigInt(sinAportes.length) : 0n,
    cuotaActual: cuotas.get(desde) ?? 0n,
  };
}

/** prestamosDe una sola vez por pantalla (varios indicadores lo piden en el mismo pedido). */
export const prestamosDe = cache(prestamosDeSin);

/** datosProyeccion una sola vez por pantalla (varios indicadores lo piden en el mismo pedido). */
export const datosProyeccion = cache(datosProyeccionSin);

/** Guarda en cada cuota cuánto es capital y cuánto interés (sistema francés con la tasa implícita del préstamo). */
export async function guardarDesglose(tx: Prisma.TransactionClient, prestamoId: string) {
  const p = await tx.prestamo.findUnique({ where: { id: prestamoId }, include: { cuotas: { select: { id: true, numero: true, montoGs: true } } } });
  if (!p) return;
  const d = desgloseCuotas(p.montoRecibidoGs, p.cuotas, tasaImplicita(Number(p.montoRecibidoGs), Number(p.cuotaMensualGs), p.numeroCuotas));
  for (const c of p.cuotas) {
    const x = d.get(c.numero)!;
    await tx.cuotaPrestamo.update({ where: { id: c.id }, data: { capitalGs: x.capital, interesGs: x.interes } });
  }
}

/**
 * Intereses (gasto financiero) y capital devuelto por mes, por lo devengado: cada cuota en el mes en que vence.
 * Solo cuotas que ya vencieron (hasta fin del mes actual).
 */
async function financierosPorMesSin(org: string) {
  const hoy = hoyUTC();
  const finMes = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() + 1, 0));
  const cuotas = await prisma.cuotaPrestamo.findMany({ where: { prestamo: { organizacionId: org }, vencimiento: { lte: finMes } }, select: { vencimiento: true, montoGs: true, capitalGs: true, interesGs: true } });
  const interes = new Map<number, bigint>(), capital = new Map<number, bigint>(), cuota = new Map<number, bigint>();
  for (const c of cuotas) {
    const m = mesDeFecha(c.vencimiento);
    interes.set(m, (interes.get(m) ?? 0n) + (c.interesGs ?? 0n));
    capital.set(m, (capital.get(m) ?? 0n) + (c.capitalGs ?? c.montoGs));
    cuota.set(m, (cuota.get(m) ?? 0n) + c.montoGs);
  }
  return { interes, capital, cuota };
}
export const financierosPorMes = cache(financierosPorMesSin);
