// Gestación · Proyecciones: lo que va a pasar las próximas semanas, con el historial real de la granja.
// · Partos: cada cerda gestando × probabilidad de llegar al parto según el día en que está (curva de pérdidas real);
//   más allá de las que ya están servidas, los servicios al ritmo de las últimas 8 semanas (estimado, con *).
// · Nacidos vivos y destetes: promedios reales de los últimos partos y destetes; las camadas en lactancia, con lo que tienen.
// · Venta de lechones: destete + días promedio en Iniciación, menos la mortalidad de Iniciación; ₲ al precio promedio de venta
//   y margen contra el costo de producción.
// · Jaulas de parto: cerdas en Maternidad cada semana (desde el traslado hasta el destete) contra las jaulas que tiene la granja.
// · Reposición: descartes de los últimos 12 meses y cerdas para servir contra la meta.
import "server-only";
import { cache } from "react";
import prisma from "@/lib/db/prisma";
import { mapaServicios } from "./mapa-servicios";
import { costoProduccion } from "@/lib/finanzas/costeo/costo-lechon";

const DIA = 86_400_000;
const lunes = (d: Date) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); return new Date(x.getTime() - ((x.getUTCDay() + 6) % 7) * DIA); };
const semanaISO = (d: Date) => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - (((d.getUTCDay() + 6) % 7) + 1))); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t.getTime() - y.getTime()) / DIA + 1) / 7); };
const ISO = (d: Date) => d.toISOString().slice(0, 10);

export type SemanaProy = {
  inicio: string; semana: number; partosSeguros: number; partosEsperados: number; partosEstimados: number; nacidosVivos: number;
  destetes: number; lechonesDestetados: number; lechonesVenta: number; ingresosGs: number; margenGs: number | null; jaulas: number; estimado: boolean;
};

async function proyeccionSin(org: string, semanas = 26) {
  const hoy = new Date();
  const hace = (d: number) => new Date(hoy.getTime() - d * DIA);
  const [mapa, metas, partos, destetes, lactando, muertesIni, ventas, params, descartes, sows, costo] = await Promise.all([
    mapaServicios(org, { desde: hace(400), hasta: new Date(hoy.getTime() + DIA), agrupar: "semana" }),
    prisma.configMeta.findMany({ where: { tenantId: org }, select: { modulo: true, kpiKey: true, valor: true } }),
    prisma.farrowingEvent.findMany({ where: { tenantId: org, startDatetime: { gte: hace(365) } }, orderBy: { startDatetime: "desc" }, take: 20, select: { bornAlive: true } }),
    prisma.weaningEvent.findMany({ where: { tenantId: org, weaningDate: { gte: hace(365) } }, select: { pigletsWeaned: true, lactationDays: true, farrowing: { select: { bornAlive: true } } } }),
    prisma.farrowingEvent.findMany({ where: { tenantId: org, weaning: null, sow: { isActive: true } }, select: { startDatetime: true, bornAlive: true, deaths: { select: { quantity: true } },
      movementsAsOrigin: { select: { quantity: true } }, movementsAsDestination: { select: { quantity: true } } } }),
    prisma.animalEvent.findMany({ where: { tenantId: org, moduleSource: "RECRIA", eventType: "DEATH", eventDate: { gte: hace(365) } }, select: { metadata: true } }),
    prisma.venta.findMany({ where: { organizacionId: org, estado: "CONFIRMADA", tipoVenta: "LECHONES", fechaSalida: { gte: hace(180) } }, select: { cantidad: true, importeGs: true } }),
    prisma.parametrosFinancieros.findUnique({ where: { organizacionId: org }, select: { precioEsperadoLechonGs: true } }),
    prisma.sowDiscard.count({ where: { tenantId: org, discardDate: { gte: hace(365) } } }),
    prisma.sow.findMany({ where: { tenantId: org, isActive: true }, select: { plantelState: true } }),
    costoProduccion(org, 6),
  ]);
  const meta = (m: string, k: string, d: number) => { const x = metas.find(v => v.modulo === m && v.kpiKey === k); return x ? Number(x.valor) : d; };
  const lactancia = destetes.length ? destetes.reduce((s, w) => s + w.lactationDays, 0) / destetes.length : meta("MATERNIDAD", "dias_lactancia", 21);
  const traslado = meta("GESTACION", "dias_traslado_maternidad", 5);
  const jaulasGranja = meta("MATERNIDAD", "jaulas_maternidad", 0);
  const nvParto = partos.length >= 3 ? partos.reduce((s, p) => s + p.bornAlive, 0) / partos.length : meta("MATERNIDAD", "nacidos_vivos_meta", 13);
  const vivosDestetados = destetes.reduce((s, w) => s + w.farrowing.bornAlive, 0);
  const pctDestete = vivosDestetados ? Math.min(1, destetes.reduce((s, w) => s + w.pigletsWeaned, 0) / vivosDestetados) : 1 - meta("MATERNIDAD", "mortalidad_pct_max", 8) / 100;
  const muertosIni = muertesIni.reduce((s, m) => s + Number(((m.metadata ?? {}) as { quantity?: number }).quantity ?? 1), 0);
  const destetadosAnio = destetes.reduce((s, w) => s + w.pigletsWeaned, 0);
  const supIni = destetadosAnio ? Math.max(0, 1 - muertosIni / destetadosAnio) : 0.98;
  const diasVenta = costo.bases.diasVenta;
  const vendidos = ventas.reduce((s, v) => s + v.cantidad, 0);
  const precio = vendidos ? ventas.reduce((s, v) => s + Number(v.importeGs), 0) / vendidos : Number(params?.precioEsperadoLechonGs ?? 0);
  const costoVenta = costo.indicadores.costo_lechon_venta;

  // Curva real de pérdidas: probabilidad de parir si la cerda ya llegó al día d sin perderse
  const resueltas = mapa.servidas.filter(s => s.resultado.tipo === "PARIO" || s.resultado.tipo === "PERDIDA");
  const parieron = resueltas.filter(s => s.resultado.tipo === "PARIO").length;
  const pParir = (d: number) => {
    const perdidasDespues = resueltas.filter(s => s.resultado.tipo === "PERDIDA" && (s.resultado.dia ?? 0) > d).length;
    return parieron + perdidasDespues ? parieron / (parieron + perdidasDespues) : 0.85;
  };
  // Ritmo de servicios de las últimas 8 semanas (para lo que todavía no se sirvió)
  const servidas8 = mapa.servidas.filter(s => new Date(`${s.fecha}T00:00:00Z`).getTime() >= hace(56).getTime()).length;
  const ritmo = servidas8 / 8;
  const pServicio = pParir(0);

  const base = lunes(hoy);
  const filas: SemanaProy[] = Array.from({ length: semanas }, (_, i) => {
    const ini = new Date(base.getTime() + i * 7 * DIA);
    return { inicio: ISO(ini), semana: semanaISO(ini), partosSeguros: 0, partosEsperados: 0, partosEstimados: 0, nacidosVivos: 0, destetes: 0, lechonesDestetados: 0, lechonesVenta: 0, ingresosGs: 0, margenGs: null, jaulas: 0, estimado: false };
  });
  const idx = (d: Date) => Math.floor((lunes(d).getTime() - base.getTime()) / (7 * DIA));
  const enRango = (k: number) => k >= 0 && k < semanas;
  const partoEn: { fecha: Date; peso: number; vivos: number; estimado: boolean }[] = [];

  // 1) Cerdas gestando: parto previsto × probabilidad de llegar
  for (const s of mapa.servidas) {
    if (s.resultado.tipo !== "EN_CURSO") continue;
    const f = new Date(`${s.prevParto}T00:00:00Z`);
    const p = pParir(s.diasGestacion);
    const k = idx(f);
    if (enRango(k)) { filas[k].partosSeguros++; filas[k].partosEsperados += p; }
    partoEn.push({ fecha: f, peso: p, vivos: nvParto, estimado: false });
  }
  // 2) Servicios que todavía no se hicieron, al ritmo actual (desde la semana que viene)
  const gest = mapa.gestacion;
  for (let i = 1; i < semanas; i++) {
    const serv = new Date(base.getTime() + i * 7 * DIA);
    const f = new Date(serv.getTime() + gest * DIA);
    const k = idx(f);
    if (enRango(k)) { filas[k].partosEstimados += ritmo * pServicio; filas[k].estimado = true; }
    partoEn.push({ fecha: f, peso: ritmo * pServicio, vivos: nvParto, estimado: true });
  }
  // 3) Camadas en lactancia hoy (con lo que tienen)
  const camadas = lactando.map(c => ({ fecha: c.startDatetime, lechones: Math.max(0, c.bornAlive - c.deaths.reduce((s, d) => s + d.quantity, 0) - c.movementsAsOrigin.reduce((s, m) => s + m.quantity, 0) + c.movementsAsDestination.reduce((s, m) => s + m.quantity, 0)) }));

  // Nacidos, destetes, ventas y jaulas
  const agregarDestete = (parto: Date, peso: number, lechonesDestete: number, esEstimado: boolean) => {
    const destete = new Date(parto.getTime() + Math.round(lactancia) * DIA);
    const kd = idx(destete);
    if (enRango(kd)) { filas[kd].destetes += peso; filas[kd].lechonesDestetados += lechonesDestete; if (esEstimado) filas[kd].estimado = true; }
    const venta = new Date(destete.getTime() + diasVenta * DIA);
    const kv = idx(venta);
    if (enRango(kv)) { const l = lechonesDestete * supIni; filas[kv].lechonesVenta += l; filas[kv].ingresosGs += l * precio; if (esEstimado) filas[kv].estimado = true; }
    // Jaulas: desde el traslado (parto − días de traslado) hasta el destete
    for (let t = parto.getTime() - traslado * DIA; t <= destete.getTime(); t += 7 * DIA) { const k = idx(new Date(t)); if (enRango(k)) filas[k].jaulas += peso; }
  };
  for (const p of partoEn) {
    const k = idx(p.fecha);
    if (enRango(k)) filas[k].nacidosVivos += p.peso * p.vivos;
    agregarDestete(p.fecha, p.peso, p.peso * p.vivos * pctDestete, p.estimado);
  }
  for (const c of camadas) agregarDestete(c.fecha, 1, c.lechones, false); // ya nacidos: se cuentan los que tiene hoy
  for (const f of filas) f.margenGs = costoVenta !== null ? f.lechonesVenta * (precio - costoVenta) : null;

  // Reposición: lo que hay para servir contra la meta
  const disponibles = sows.filter(s => s.plantelState === "EMPTY" || s.plantelState === "REPLACEMENT_READY").length;
  const enDesarrollo = sows.filter(s => s.plantelState === "REPLACEMENT_DEVELOPING" || s.plantelState === "QUARANTINE").length;
  const cerdas = sows.length;
  return {
    semanas: filas,
    supuestos: { lactancia, traslado, jaulasGranja, nvParto, pctDestete, supIni, diasVenta, precio, costoVenta, ritmo, pServicio, gestacion: gest },
    reposicion: { cerdas, descartesAnio: descartes, tasaReposicion: cerdas ? descartes / cerdas : 0, porMes: descartes / 12, disponibles, enDesarrollo, metaSemana: mapa.metaSemana, ritmo },
  };
}
export const proyeccionProduccion = cache(proyeccionSin);
