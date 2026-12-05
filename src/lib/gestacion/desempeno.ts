// Gestación · Central de análisis → Desempeño de la gestación, entre dos fechas: servicios (tipo, después del destete,
// reservicios, primerizas, montas), pérdidas reproductivas del período, intervalos (destete-servicio, destete-preñez,
// entrada y edad al primer servicio) e índices complementarios (peso de la madre, alimento de gestación). Con filtro por
// línea genética y la opción de ver los mismos números agrupados por línea, número de parto o reproductor.
import "server-only";
import prisma from "@/lib/db/prisma";
import { mapaServicios, type Servida, type Causa } from "./mapa-servicios";

const DIA = 86_400_000;
const enRango = (iso: string | null, d: Date, h: Date) => !!iso && new Date(`${iso}T00:00:00Z`) >= d && new Date(`${iso}T00:00:00Z`) < h;
const prom = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export type Fila = { clave: string; etiqueta: string; cantidad: number | null; pct: number | null; ayuda?: string; lista?: { sowId: string; caravana: string; fecha: string; texto: string }[]; meta?: string; estado?: "ok" | "mal" | null };

function bloques(servidas: Servida[], todas: Servida[], desde: Date, hasta: Date, compras: { sowId: string; caravana: string; fecha: string }[], metas: { ids: number; repeticion: number }) {
  const serv = servidas.filter(s => enRango(s.fecha, desde, hasta));
  const total = serv.length;
  const lista = (xs: Servida[], texto: (s: Servida) => string) => xs.map(s => ({ sowId: s.sowId, caravana: s.caravana, fecha: s.fecha, texto: texto(s) }));
  const pct = (n: number, d: number) => (d ? (n / d) * 100 : null);
  const ia = serv.filter(s => s.tipo === "IA"), monta = serv.filter(s => s.tipo !== "IA");
  const postDestete = serv.filter(s => s.ciclo > 1 && s.servicioN === 1 && s.ids !== null);
  const hasta7 = postDestete.filter(s => (s.ids ?? 0) <= 7), mas7 = postDestete.filter(s => (s.ids ?? 0) > 7);
  const reservicios = serv.filter(s => s.servicioN > 1);
  const primerizas = serv.filter(s => s.ciclo === 1 && s.servicioN === 1);
  const multiples = serv.filter(s => s.montas > 1);
  const servicios: Fila[] = [
    { clave: "ia", etiqueta: "Inseminación artificial", cantidad: ia.length, pct: pct(ia.length, total), lista: lista(ia, s => `${s.montas} dosis · ${s.reproductores}`) },
    { clave: "monta", etiqueta: "Monta natural", cantidad: monta.length, pct: pct(monta.length, total), lista: lista(monta, s => `${s.montas} montas · ${s.reproductores}`) },
    { clave: "compra", etiqueta: "Compra de gestante", cantidad: compras.length, pct: pct(compras.length, total + compras.length), ayuda: "Cerdas compradas ya preñadas (parieron sin servicio cargado en la granja).", lista: compras.map(c => ({ ...c, texto: "Comprada preñada" })) },
    { clave: "total", etiqueta: "Total de servicios", cantidad: total, pct: null, ayuda: "Un servicio = un celo servido (las montas o dosis del mismo celo cuentan una vez).", lista: lista(serv, s => `${s.tipo === "IA" ? "IA" : "Monta"} · ${s.resultado.texto}`) },
    { clave: "hasta7", etiqueta: "Servidas hasta 7 días del destete", cantidad: hasta7.length, pct: pct(hasta7.length, postDestete.length), ayuda: "Del total de cerdas servidas después de un destete. Lo ideal es más del 85 %.", lista: lista(hasta7, s => `IDS ${s.ids} días`) },
    { clave: "mas7", etiqueta: "Servidas después de 7 días del destete", cantidad: mas7.length, pct: pct(mas7.length, postDestete.length), lista: lista(mas7, s => `IDS ${s.ids} días`) },
    { clave: "reservicios", etiqueta: "Reservicios", cantidad: reservicios.length, pct: pct(reservicios.length, total), ayuda: "Cerdas que se volvieron a servir en el mismo ciclo porque el servicio anterior no prendió.", lista: lista(reservicios, s => `${s.servicioN}.º servicio del ciclo`) },
    { clave: "primerizas", etiqueta: "Primerizas servidas", cantidad: primerizas.length, pct: pct(primerizas.length, total), lista: lista(primerizas, s => `${s.nacimiento ? `${Math.round((new Date(`${s.fecha}T00:00:00Z`).getTime() - new Date(`${s.nacimiento}T00:00:00Z`).getTime()) / DIA)} días de edad` : "sin fecha de nacimiento"}`) },
    { clave: "multiples", etiqueta: "Servicios con más de una monta o dosis", cantidad: multiples.length, pct: pct(multiples.length, total), ayuda: "Lo recomendado es 2 o 3 dosis o montas por celo, con 12 a 24 horas entre una y otra." },
    { clave: "montasPorServicio", etiqueta: "Montas o dosis por servicio", cantidad: null, pct: prom(serv.map(s => s.montas)), ayuda: "Promedio de montas o dosis por celo servido." },
  ];
  // Pérdidas: las que pasaron en el período (sobre todas las servidas, aunque el servicio haya sido antes)
  const perd = (causa: Causa) => todas.filter(s => s.resultado.tipo === "PERDIDA" && s.resultado.causa === causa && enRango(s.resultado.fecha, desde, hasta));
  const filasPerdida: [Causa, string][] = [["REPETICION", "Repetición de celo"], ["ABORTO", "Aborto"], ["VACIA", "Detectada vacía"], ["DESCARTE", "Descarte de gestante"], ["MUERTE", "Muerte de gestante"], ["SIN_REGISTRO", "Se volvió a servir sin registrar la pérdida"]];
  const perdidas: Fila[] = filasPerdida.map(([c, et]) => { const xs = perd(c); return { clave: c, etiqueta: et, cantidad: xs.length, pct: pct(xs.length, total), lista: lista(xs, s => `${s.resultado.texto} (servida el ${s.fecha.split("-").reverse().join("/")})`) }; })
    .filter(f => f.clave !== "SIN_REGISTRO" || (f.cantidad ?? 0) > 0);
  const totalPerdidas = perdidas.reduce((a, f) => a + (f.cantidad ?? 0), 0);
  const rep = perdidas.find(f => f.clave === "REPETICION");
  if (rep) { rep.meta = `meta ≤ ${metas.repeticion} %`; rep.estado = rep.pct === null ? null : rep.pct <= metas.repeticion ? "ok" : "mal"; }
  perdidas.push({ clave: "total", etiqueta: "Total de pérdidas", cantidad: totalPerdidas, pct: pct(totalPerdidas, total) });
  // Intervalos
  const preñez = serv.filter(s => s.ciclo > 1 && s.ids !== null && (s.resultado.tipo === "PARIO" || s.resultado.tipo === "EN_CURSO"));
  const dias = (a: string, b: string) => (new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / DIA;
  const ids = prom(postDestete.map(s => s.ids!));
  const intervalos: Fila[] = [
    { clave: "ids", etiqueta: "Destete → servicio", cantidad: null, pct: ids, ayuda: "Días promedio entre el destete y el primer servicio (IDS).", meta: `meta ≤ ${metas.ids} días`, estado: ids === null ? null : ids <= metas.ids ? "ok" : "mal", lista: lista(postDestete, s => `IDS ${s.ids} días`) },
    { clave: "idp", etiqueta: "Destete → preñez", cantidad: null, pct: prom(preñez.map(s => s.ids!)), ayuda: "Días promedio entre el destete y el servicio que quedó preñada (incluye las repeticiones en el medio). Son los días no productivos después del destete.", lista: lista(preñez, s => `${s.ids} días`) },
    { clave: "entrada", etiqueta: "Entrada → 1.er servicio", cantidad: null, pct: prom(primerizas.map(s => dias(s.entrada, s.fecha)).filter(x => x >= 0)), ayuda: "Días de adaptación de las primerizas: desde que entraron a la granja hasta el primer servicio." },
    { clave: "edad", etiqueta: "Edad al 1.er servicio", cantidad: null, pct: prom(primerizas.filter(s => s.nacimiento).map(s => dias(s.nacimiento!, s.fecha))), ayuda: "Edad promedio de las primerizas al primer servicio. Meta: 220 a 240 días (al segundo o tercer celo)." },
  ];
  return { servicios, perdidas, intervalos, total };
}

export async function desempenoGestacion(org: string, opciones: { desde: Date; hasta: Date; genetica?: string; agrupar?: "genetica" | "parto" | "reproductor" | "" }) {
  const { desde, hasta } = opciones;
  const [mapa, metas, pesos, alimento, compradas] = await Promise.all([
    mapaServicios(org, { desde: new Date(desde.getTime() - 140 * DIA), hasta, agrupar: "mes" }),
    prisma.configMeta.findMany({ where: { tenantId: org, modulo: "GESTACION" }, select: { kpiKey: true, valor: true } }),
    prisma.weaningEvent.findMany({ where: { tenantId: org, weaningDate: { gte: desde, lt: hasta }, sowWeightKg: { not: null } }, select: { sowWeightKg: true, farrowing: { select: { sow: { select: { geneticLine: true } } } } } }),
    prisma.feedRecord.aggregate({ where: { tenantId: org, anuladoEn: null, recordDate: { gte: desde, lt: hasta }, feedType: { modulo: "GESTACION" } }, _sum: { quantityKg: true } }),
    // Compradas preñadas: entraron en el período por compra y parieron sin servicio cargado
    prisma.sow.findMany({ where: { tenantId: org, entryDate: { gte: desde, lt: hasta }, OR: [{ purchasePriceGs: { not: null } }, { sourceProvider: { not: null } }] },
      select: { id: true, caravanaCode: true, identCode: true, entryDate: true, geneticLine: true, sourceProvider: true, farrowings: { select: { serviceEventId: true, startDatetime: true }, orderBy: { startDatetime: "asc" }, take: 1 }, serviceEvents: { select: { serviceDate: true }, orderBy: { serviceDate: "asc" }, take: 1 } } }),
  ]);
  const meta = (k: string, d: number) => { const m = metas.find(x => x.kpiKey === k); return m ? Number(m.valor) : d; };
  const filtro = (s: { genetica: string }) => !opciones.genetica || s.genetica === opciones.genetica;
  const todas = mapa.servidas.filter(filtro);
  const compras = compradas.filter(s => !/propia/i.test(s.sourceProvider ?? "") && (!opciones.genetica || (s.geneticLine || "Sin línea cargada") === opciones.genetica))
    .filter(s => s.farrowings[0] && !s.farrowings[0].serviceEventId && (!s.serviceEvents[0] || s.serviceEvents[0].serviceDate > s.farrowings[0].startDatetime))
    .map(s => ({ sowId: s.id, caravana: s.caravanaCode || s.identCode, fecha: s.entryDate.toISOString().slice(0, 10) }));
  const metasB = { ids: meta("dias_open_max", 5), repeticion: meta("repeticion_celo_pct_max", 10) };
  const principal = bloques(todas, todas, desde, hasta, compras, metasB);

  // Índices complementarios
  const pesosF = pesos.filter(p => !opciones.genetica || (p.farrowing.sow.geneticLine || "Sin línea cargada") === opciones.genetica);
  const kg = Number(alimento._sum.quantityKg ?? 0);
  // Cerdas gestando por día dentro del período (desde el servicio hasta el parto, la pérdida o hoy)
  let cerdaDias = 0;
  const fin = Math.min(hasta.getTime(), Date.now());
  for (const s of todas) {
    const ini = new Date(`${s.fecha}T00:00:00Z`).getTime();
    const hastaS = s.resultado.fecha ? new Date(`${s.resultado.fecha}T00:00:00Z`).getTime() : fin;
    const a = Math.max(ini, desde.getTime()), b = Math.min(hastaS, fin);
    if (b > a) cerdaDias += (b - a) / DIA;
  }
  const indices: Fila[] = [
    { clave: "peso", etiqueta: "Peso de la madre al destete (kg)", cantidad: null, pct: prom(pesosF.map(p => Number(p.sowWeightKg))), ayuda: pesosF.length ? `${pesosF.length} cerdas pesadas al destete en el período.` : "Ninguna cerda pesada al destete en el período: se carga en el destete." },
    { clave: "alimento", etiqueta: "Alimento de gestación entregado (kg)", cantidad: null, pct: kg || null, ayuda: kg ? "Entregas de Nutrición a Gestación en el período." : "Sin entregas de alimento de Gestación cargadas en el período (Sanidad y Nutrición)." },
    { clave: "consumo", etiqueta: "Consumo por cerda gestante y día (kg)", cantidad: null, pct: kg && cerdaDias ? kg / cerdaDias : null, ayuda: `Alimento ÷ ${Math.round(cerdaDias).toLocaleString("es-PY")} días de cerda gestante en el período. Lo habitual es 2,2 a 3 kg.` },
  ];

  // Agrupado: los números principales por grupo
  const porParto = (s: Servida) => (s.ciclo === 1 ? "Primerizas (1.er ciclo)" : s.ciclo >= 6 ? "6.º parto o más" : `${s.ciclo - 1}.º parto`);
  const agrupado = (claveDe: (s: Servida) => string) => {
    const claves = Array.from(new Set(todas.filter(s => enRango(s.fecha, desde, hasta)).map(claveDe)));
    return claves.map(g => {
      const sub = todas.filter(s => claveDe(s) === g);
      const b = bloques(sub, sub, desde, hasta, [], metasB);
      const v = (arr: Fila[], k: string) => arr.find(f => f.clave === k);
      return { grupo: g, servicios: b.total, pctHasta7: v(b.servicios, "hasta7")?.pct ?? null, ids: v(b.intervalos, "ids")?.pct ?? null, repeticion: v(b.perdidas, "REPETICION")?.pct ?? null, perdidas: v(b.perdidas, "total")?.pct ?? null, primerizas: v(b.servicios, "primerizas")?.cantidad ?? 0 };
    }).sort((a, b) => (a.grupo.startsWith("Primerizas") ? -1 : b.grupo.startsWith("Primerizas") ? 1 : a.grupo.localeCompare(b.grupo)));
  };
  const grupos = opciones.agrupar ? agrupado(opciones.agrupar === "genetica" ? s => s.genetica : opciones.agrupar === "parto" ? porParto : s => s.reproductorClave) : [];
  const geneticas = Array.from(new Set(mapa.servidas.map(s => s.genetica))).sort();
  // La lectura compara siempre primerizas contra adultas, aunque no se haya elegido agrupar por parto
  const lectura = leer({ ...principal, indices, grupos: opciones.agrupar === "parto" ? grupos : agrupado(porParto) }, metasB);
  return { ...principal, indices, grupos, geneticas, metas: metasB, lectura };
}

/** Lo que dicen los números del período, en palabras y con qué hacer. */
function leer(r: { servicios: Fila[]; perdidas: Fila[]; intervalos: Fila[]; indices: Fila[]; total: number; grupos: { grupo: string; servicios: number; perdidas: number | null }[] }, metas: { ids: number; repeticion: number }) {
  const v = (arr: Fila[], k: string) => arr.find(f => f.clave === k);
  const out: { nivel: "alta" | "media" | "ok" | "info"; titulo: string; detalle: string }[] = [];
  if (r.total < 3) return out;
  const mps = v(r.servicios, "montasPorServicio")?.pct ?? null;
  if (mps !== null && mps < 1.8) out.push({ nivel: "alta", titulo: `${mps.toLocaleString("es-PY", { maximumFractionDigits: 2 })} dosis o montas por servicio`, detalle: "Casi todas las cerdas se sirven una sola vez por celo. Con 2 o 3 dosis (o montas) separadas 12 a 24 horas, desde que la cerda acepta al macho, la fertilidad sube mucho: es la mejora más barata para bajar las repeticiones." });
  const rep = v(r.perdidas, "REPETICION");
  if (rep?.pct != null && rep.pct > metas.repeticion) out.push({ nivel: "alta", titulo: `Repetición de celo ${rep.pct.toLocaleString("es-PY", { maximumFractionDigits: 1 })} % (meta ≤ ${metas.repeticion} %)`, detalle: "Revisá el momento de la inseminación, la detección de celo con el macho dos veces al día, la conservación del semen (15–17 °C, sin golpes de temperatura) y el número de dosis por celo." });
  const ids = v(r.intervalos, "ids")?.pct ?? null;
  if (ids !== null && ids > metas.ids) out.push({ nivel: "media", titulo: `Destete → servicio en ${ids.toLocaleString("es-PY", { maximumFractionDigits: 1 })} días (meta ≤ ${metas.ids})`, detalle: "Estimulá el celo con el macho desde el día siguiente al destete, alimentación a voluntad entre el destete y el servicio, y revisá la condición corporal al destete." });
  const prim = r.grupos.find(g => g.grupo.startsWith("Primerizas"));
  const adultas = r.grupos.filter(g => !g.grupo.startsWith("Primerizas") && g.perdidas !== null);
  const pAd = adultas.length ? adultas.reduce((s, g) => s + (g.perdidas ?? 0) * g.servicios, 0) / Math.max(1, adultas.reduce((s, g) => s + g.servicios, 0)) : null;
  if (prim?.perdidas != null && prim.servicios >= 3 && pAd !== null && prim.perdidas > pAd * 1.5) out.push({ nivel: "media", titulo: `Las primerizas pierden el ${prim.perdidas.toLocaleString("es-PY", { maximumFractionDigits: 0 })} % de los servicios (las adultas ${pAd.toLocaleString("es-PY", { maximumFractionDigits: 0 })} %)`, detalle: "Servilas al segundo o tercer celo, con 220–240 días y 135–150 kg, después de la adaptación con el macho. Las primerizas necesitan sí o sí 2 o 3 dosis por celo." });
  const edad = v(r.intervalos, "edad")?.pct ?? null;
  if (edad !== null && edad > 260) out.push({ nivel: "info", titulo: `Las primerizas se sirven a los ${Math.round(edad)} días de edad`, detalle: "Más allá de 260 días son días de cerda comiendo sin producir. Revisá la detección del primer celo y la estimulación con el macho desde los 160–180 días." });
  const consumo = v(r.indices, "consumo")?.pct ?? null;
  if (consumo !== null && consumo < 1.5) out.push({ nivel: "info", titulo: `Consumo cargado: ${consumo.toLocaleString("es-PY", { maximumFractionDigits: 2 })} kg por cerda gestante y día`, detalle: "Es mucho menos que lo normal (2,2 a 3 kg): casi seguro faltan entregas de alimento de Gestación cargadas en Sanidad y Nutrición." });
  if (!out.length) out.push({ nivel: "ok", titulo: "Sin desvíos importantes en el período", detalle: "Los números están dentro de las metas." });
  return out;
}
