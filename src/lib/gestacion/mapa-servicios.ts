// Gestación · Mapa de servicios: cada tanda de cerdas servidas en la misma semana (o mes) seguida semana a semana durante
// la gestación: cuántas se pierden y en qué semana (repetición, vacía, aborto, descarte o un nuevo servicio sin registrar
// la pérdida), cuántas van a parir y con qué tasa. En qué semana se pierde la cerda dice la causa: semana 3 = el servicio no
// prendió; semana 5-6 = pérdida embrionaria o segundo retorno; un aborto registrado = sanitario. Una repetición o vacía
// después del día 45 es una pérdida temprana detectada tarde. Solo servidor.
import "server-only";
import prisma from "@/lib/db/prisma";

const DIA = 86_400_000;
const dias = (a: Date, b: Date) => Math.floor((b.getTime() - a.getTime()) / DIA);
export const SEMANAS = 16;
/** Servicio con resultado completo: ya pasó el tiempo de parir (más de 120 días), así la tasa no queda sesgada por los
 *  servicios recientes, que solo pueden sumar pérdidas todavía. */
export const madura = (s: { resultado: { tipo: string }; diasGestacion: number }) => s.diasGestacion > 120 && (s.resultado.tipo === "PARIO" || s.resultado.tipo === "PERDIDA"); // la última junta todo lo que pasa desde el día 106
const ISO = (d: Date) => d.toISOString().slice(0, 10);

export type Causa = "REPETICION" | "VACIA" | "ABORTO" | "DESCARTE" | "MUERTE" | "SIN_REGISTRO";
export const NOMBRE_CAUSA: Record<Causa, string> = {
  REPETICION: "Repitió celo", VACIA: "Vacía (diagnóstico)", ABORTO: "Aborto", DESCARTE: "Descarte", MUERTE: "Muerte", SIN_REGISTRO: "Se volvió a servir sin registrar la pérdida",
};
const ESTADO: Record<string, string> = {
  QUARANTINE: "Cuarentena", REPLACEMENT_DEVELOPING: "Reposición", REPLACEMENT_READY: "Lista para servir", MATED: "Servida", PREGNANT: "Preñada",
  FARROWING: "Por parir", LACTATING: "Lactante", EMPTY: "Vacía", CULLED: "Descartada", DEAD: "Muerta",
};

export type Servida = {
  sowId: string; caravana: string; estado: string; ciclo: number; servicioN: number; fecha: string; reproductores: string; empleado: string;
  ultimaOperacion: string; ids: number | null; prevParto: string; diasGestacion: number;
  resultado: { tipo: "PARIO" | "PERDIDA" | "EN_CURSO" | "ATRASADA"; fecha: string | null; dia: number | null; causa: Causa | null; texto: string };
  parto: { fecha: string; diasGest: number; vivos: number; muertos: number; momias: number; pesoMedio: number | null } | null;
  tanda: string; semanaPerdida: number | null; nulipara: boolean; reproductorClave: string; empleadoClave: string;
  tipo: "IA" | "MONTA" | "MIXTO"; montas: number; genetica: string; entrada: string; nacimiento: string | null;
  diasDesdeAnterior: number | null; causaAnterior: Causa | null; empleadoId: string | null;
};
export type Tanda = {
  clave: string; etiqueta: string; desde: string; hasta: string; servidas: number; perdidasPorSemana: number[]; perdidas: number; parieron: number;
  enCurso: number; atrasadas: number; previstos: number; tasa: number | null; completa: boolean; metaPeriodo: number;
};

/** Lunes de la semana de una fecha (UTC). */
const lunes = (d: Date) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const w = (x.getUTCDay() + 6) % 7; return new Date(x.getTime() - w * DIA); };
const semanaISO = (d: Date) => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - (((d.getUTCDay() + 6) % 7) + 1))); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t.getTime() - y.getTime()) / DIA + 1) / 7); };
const fmt = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export async function mapaServicios(org: string, opciones: { desde: Date; hasta: Date; agrupar: "semana" | "mes" }) {
  const hoy = new Date();
  const [sows, servicios, partos, repeticiones, vacias, abortos, descartes, metas, empleados] = await Promise.all([
    prisma.sow.findMany({ where: { tenantId: org }, select: { id: true, identCode: true, caravanaCode: true, plantelState: true, isActive: true, entryDate: true, birthDate: true, geneticLine: true } }),
    prisma.serviceEvent.findMany({ where: { tenantId: org }, orderBy: { serviceDate: "asc" },
      select: { id: true, sowId: true, serviceDate: true, serviceType: true, employeeId: true, boar: { select: { caravanaCode: true, identCode: true } }, semenDose: { select: { doseCode: true, boar: { select: { caravanaCode: true, identCode: true } } } } } }),
    prisma.farrowingEvent.findMany({ where: { tenantId: org }, select: { sowId: true, serviceEventId: true, startDatetime: true, bornAlive: true, bornDead: true, mummified: true, avgPigletWeightKg: true, gestationDays: true, weaning: { select: { weaningDate: true } } } }),
    prisma.heatRepeat.findMany({ where: { tenantId: org }, select: { sowId: true, serviceEventId: true, repeatDate: true } }),
    prisma.pregnancyCheck.findMany({ where: { tenantId: org, result: "NOT_PREGNANT" }, select: { sowId: true, serviceEventId: true, checkDate: true } }),
    prisma.abortionEvent.findMany({ where: { tenantId: org }, select: { sowId: true, serviceEventId: true, abortionDate: true } }),
    prisma.sowDiscard.findMany({ where: { tenantId: org }, select: { sowId: true, discardDate: true, reason: true } }),
    prisma.configMeta.findMany({ where: { tenantId: org, modulo: "GESTACION" }, select: { kpiKey: true, valor: true } }),
    prisma.employee.findMany({ where: { tenantId: org }, select: { id: true, name: true } }),
  ]);
  const meta = (k: string, d: number) => { const m = metas.find(x => x.kpiKey === k); return m ? Number(m.valor) : d; };
  const gestacion = meta("dias_gestacion", 115);
  const metaTasa = meta("tasa_parto_pct", 88);
  const cerdasActivas = sows.filter(s => s.isActive).length;
  // Meta de servicios por semana: la cargada, o la que mantiene el ritmo de partos del plantel
  const metaSemana = meta("servicios_semana", 0) || (cerdasActivas * meta("partos_cerda_anio", 2.4)) / (metaTasa / 100) / 52;
  const nombreSow = new Map(sows.map(s => [s.id, s.caravanaCode || s.identCode]));
  const sowDe = new Map(sows.map(s => [s.id, s]));
  const nombreEmp = new Map(empleados.map(e => [e.id, e.name]));

  // Servicios agrupados por celo (montas dentro de 4 días) y por cerda
  const porCerda = new Map<string, { fecha: Date; ids: string[]; servicios: typeof servicios }[]>();
  for (const s of servicios) {
    const lista = porCerda.get(s.sowId) ?? [];
    const ult = lista[lista.length - 1];
    if (ult && s.serviceDate.getTime() - ult.fecha.getTime() <= 4 * DIA) { ult.ids.push(s.id); ult.servicios.push(s); }
    else lista.push({ fecha: s.serviceDate, ids: [s.id], servicios: [s] });
    porCerda.set(s.sowId, lista);
  }

  const servidas: Servida[] = [];
  for (const [sowId, celos] of porCerda) {
    const sow = sowDe.get(sowId);
    const partosSow = partos.filter(p => p.sowId === sowId).sort((a, b) => a.startDatetime.getTime() - b.startDatetime.getTime());
    // Número de servicio dentro del ciclo: vuelve a 1 después de cada parto
    const numero: number[] = [];
    celos.forEach((c, i) => { const huboParto = i > 0 && partosSow.some(p => p.startDatetime > celos[i - 1].fecha && p.startDatetime < c.fecha); numero.push(i === 0 || huboParto ? 1 : numero[i - 1] + 1); });
    celos.forEach((c, i) => {
      if (c.fecha < opciones.desde || c.fecha >= opciones.hasta) return;
      const servicioN = numero[i];
      const siguiente = celos[i + 1]?.fecha ?? null;
      const ultParto = partosSow.filter(p => p.startDatetime < c.fecha).at(-1) ?? null;
      const ciclo = partosSow.filter(p => p.startDatetime < c.fecha).length + 1;
      const parto = partosSow.find(p => (p.serviceEventId && c.ids.includes(p.serviceEventId))
        || (p.startDatetime > c.fecha && (!siguiente || p.startDatetime < siguiente) && dias(c.fecha, p.startDatetime) <= 130)) ?? null;
      const enRango = (d: Date, servicioId: string | null) => (servicioId ? c.ids.includes(servicioId) : false) || (d > c.fecha && (!siguiente || d <= siguiente) && dias(c.fecha, d) <= 130);
      const fallos: { fecha: Date; causa: Causa }[] = [
        ...repeticiones.filter(r => r.sowId === sowId && enRango(r.repeatDate, r.serviceEventId)).map(r => ({ fecha: r.repeatDate, causa: "REPETICION" as const })),
        ...vacias.filter(r => r.sowId === sowId && enRango(r.checkDate, r.serviceEventId)).map(r => ({ fecha: r.checkDate, causa: "VACIA" as const })),
        ...abortos.filter(r => r.sowId === sowId && enRango(r.abortionDate, r.serviceEventId)).map(r => ({ fecha: r.abortionDate, causa: "ABORTO" as const })),
        ...descartes.filter(r => r.sowId === sowId && r.discardDate > c.fecha && (!parto || r.discardDate < parto.startDatetime) && dias(c.fecha, r.discardDate) <= 130).map(r => ({ fecha: r.discardDate, causa: (/muert|muri|falleci/i.test(r.reason) ? "MUERTE" : "DESCARTE") as Causa })),
      ].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
      let resultado: Servida["resultado"];
      if (parto) resultado = { tipo: "PARIO", fecha: ISO(parto.startDatetime), dia: dias(c.fecha, parto.startDatetime), causa: null, texto: `Parió a los ${dias(c.fecha, parto.startDatetime)} días` };
      else if (fallos[0]) resultado = { tipo: "PERDIDA", fecha: ISO(fallos[0].fecha), dia: dias(c.fecha, fallos[0].fecha), causa: fallos[0].causa, texto: `${NOMBRE_CAUSA[fallos[0].causa]} a los ${dias(c.fecha, fallos[0].fecha)} días` };
      else if (siguiente) resultado = { tipo: "PERDIDA", fecha: ISO(siguiente), dia: dias(c.fecha, siguiente), causa: "SIN_REGISTRO", texto: `Se volvió a servir a los ${dias(c.fecha, siguiente)} días sin registrar la pérdida` };
      else if (dias(c.fecha, hoy) > gestacion + 5) resultado = { tipo: "ATRASADA", fecha: null, dia: null, causa: null, texto: `Pasaron ${dias(c.fecha, hoy)} días: registrá el parto o la pérdida` };
      else resultado = { tipo: "EN_CURSO", fecha: null, dia: null, causa: null, texto: `Gestando: día ${dias(c.fecha, hoy)}` };
      // Lo que pasó antes del servicio y los días vacía (IDS) desde el último destete
      const destete = ultParto?.weaning?.weaningDate ?? null;
      const falloPrevio = i > 0 ? celos[i - 1].fecha : null;
      const ultimaOperacion = destete && (!falloPrevio || destete > falloPrevio) ? "Destete" : falloPrevio ? "Servicio anterior que no prendió" : "Entrada en la granja";
      const machos = new Map<string, number>();
      for (const s of c.servicios) { const m = s.boar ? s.boar.caravanaCode || s.boar.identCode : s.semenDose?.boar ? `${s.semenDose.boar.caravanaCode || s.semenDose.boar.identCode} (IA)` : s.serviceType === "AI" ? "IA sin dosis" : "sin dato"; machos.set(m, (machos.get(m) ?? 0) + 1); }
      const reproductores = Array.from(machos).map(([m, n]) => (n > 1 ? `${m} (x${n})` : m)).join(", ");
      const emps = Array.from(new Set(c.servicios.map(s => (s.employeeId ? nombreEmp.get(s.employeeId) ?? "" : "")).filter(Boolean)));
      servidas.push({
        sowId, caravana: nombreSow.get(sowId) ?? "?", estado: ESTADO[sow?.plantelState ?? ""] ?? "—", ciclo, servicioN, fecha: ISO(c.fecha), reproductores, empleado: emps.join(", ") || "—",
        ultimaOperacion, ids: destete ? dias(destete, c.fecha) : null, prevParto: ISO(new Date(c.fecha.getTime() + gestacion * DIA)), diasGestacion: dias(c.fecha, hoy),
        resultado,
        parto: parto ? { fecha: ISO(parto.startDatetime), diasGest: parto.gestationDays ?? dias(c.fecha, parto.startDatetime), vivos: parto.bornAlive, muertos: parto.bornDead, momias: parto.mummified, pesoMedio: parto.avgPigletWeightKg ? Number(parto.avgPigletWeightKg) || null : null } : null,
        tanda: "", semanaPerdida: resultado.tipo === "PERDIDA" && resultado.dia !== null ? Math.min(SEMANAS, Math.floor(Math.max(0, resultado.dia - 1) / 7) + 1) : null,
        nulipara: ciclo === 1, reproductorClave: Array.from(machos.keys())[0] ?? "sin dato", empleadoClave: emps[0] ?? "sin dato",
        tipo: c.servicios.every(x => x.serviceType === "AI") ? "IA" : c.servicios.every(x => x.serviceType !== "AI") ? "MONTA" : "MIXTO", montas: c.servicios.length,
        genetica: sow?.geneticLine || "Sin línea cargada", entrada: ISO(sow?.entryDate ?? c.fecha), nacimiento: sow?.birthDate ? ISO(sow.birthDate) : null,
        diasDesdeAnterior: i > 0 && servicioN > 1 ? dias(celos[i - 1].fecha, c.fecha) : null, causaAnterior: null, empleadoId: c.servicios.find(x => x.employeeId)?.employeeId ?? null,
      });
    });
  }

  // Reservicios: con qué causa se perdió el servicio anterior de la misma cerda
  const porSow = new Map<string, Servida[]>();
  for (const x of [...servidas].sort((a, b) => a.fecha.localeCompare(b.fecha))) porSow.set(x.sowId, [...(porSow.get(x.sowId) ?? []), x]);
  for (const lista of porSow.values()) lista.forEach((x, k) => { if (k > 0 && x.servicioN > 1) x.causaAnterior = lista[k - 1].resultado.causa; });

  // Tandas (semana o mes del servicio)
  const claveDe = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    if (opciones.agrupar === "mes") return { clave: iso.slice(0, 7), etiqueta: `${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`, desde: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)), hasta: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)) };
    const l = lunes(d);
    return { clave: ISO(l), etiqueta: `Semana ${semanaISO(l)} · ${fmt(l)}`, desde: l, hasta: new Date(l.getTime() + 6 * DIA) };
  };
  const mapa = new Map<string, Tanda>();
  for (const s of servidas) {
    const k = claveDe(s.fecha);
    s.tanda = k.clave;
    const t = mapa.get(k.clave) ?? { clave: k.clave, etiqueta: k.etiqueta, desde: ISO(k.desde), hasta: ISO(k.hasta), servidas: 0, perdidasPorSemana: Array(SEMANAS).fill(0), perdidas: 0, parieron: 0, enCurso: 0, atrasadas: 0, previstos: 0, tasa: null, completa: false,
      metaPeriodo: opciones.agrupar === "mes" ? metaSemana * ((k.hasta.getTime() - k.desde.getTime()) / DIA + 1) / 7 : metaSemana };
    t.servidas++;
    if (s.resultado.tipo === "PARIO") t.parieron++;
    else if (s.resultado.tipo === "PERDIDA") { t.perdidas++; t.perdidasPorSemana[(s.semanaPerdida ?? 1) - 1]++; }
    else if (s.resultado.tipo === "ATRASADA") t.atrasadas++;
    else t.enCurso++;
    mapa.set(k.clave, t);
  }
  const tandas = Array.from(mapa.values()).sort((a, b) => b.clave.localeCompare(a.clave));
  for (const t of tandas) { t.previstos = t.servidas - t.perdidas; t.tasa = t.servidas ? (t.servidas - t.perdidas) / t.servidas : null; t.completa = t.enCurso === 0 && t.atrasadas === 0; }

  return { tandas, servidas: servidas.sort((a, b) => b.fecha.localeCompare(a.fecha)), metaSemana, metaTasa, gestacion, cerdasActivas, diagnostico: diagnosticar(servidas, tandas, metaSemana, metaTasa, opciones.agrupar) };
}

/** Lectura automática del mapa: dónde y por qué se pierden las cerdas, y quién o qué se aparta del promedio. */
function diagnosticar(servidas: Servida[], tandas: Tanda[], metaSemana: number, metaTasa: number, agrupar: "semana" | "mes") {
  const out: { nivel: "alta" | "media" | "ok" | "info"; titulo: string; detalle: string }[] = [];
  const resueltas = servidas.filter(madura);
  const perdidas = servidas.filter(s => s.resultado.tipo === "PERDIDA");
  // La tasa se mide con los servicios maduros y SUS pérdidas; nunca con las pérdidas de servicios recientes.
  const perdidasMad = resueltas.filter(s => s.resultado.tipo === "PERDIDA");
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  if (resueltas.length >= 5) {
    const tasa = pct(resueltas.length - perdidasMad.length, resueltas.length);
    out.push(tasa >= metaTasa
      ? { nivel: "ok", titulo: `Tasa de parición ${tasa} % (meta ${metaTasa} %)`, detalle: `De ${resueltas.length} servicios de más de 120 días, ${resueltas.length - perdidasMad.length} parieron.` }
      : { nivel: tasa < metaTasa - 10 ? "alta" : "media", titulo: `Tasa de parición ${tasa} %: por debajo de la meta (${metaTasa} %)`, detalle: `De ${resueltas.length} servicios de más de 120 días, parieron ${resueltas.length - perdidasMad.length} y se perdieron ${perdidasMad.length}. Arriba está en qué semana y con qué causa.` });
  }
  if (perdidas.length >= 2) {
    // Una repetición o una vacía que aparece después del día 45 casi siempre es una cerda que quedó vacía al principio y no se
    // detectó: no es un aborto. Los abortos se cuentan aparte.
    const tarde = perdidas.filter(p => (p.resultado.dia ?? 0) > 45 && (p.resultado.causa === "REPETICION" || p.resultado.causa === "VACIA" || p.resultado.causa === "SIN_REGISTRO"));
    const abortosN = perdidas.filter(p => p.resultado.causa === "ABORTO").length;
    const temprana = perdidas.filter(p => (p.resultado.dia ?? 0) <= 28).length;
    const media = perdidas.filter(p => (p.resultado.dia ?? 0) > 28 && (p.resultado.dia ?? 0) <= 45).length;
    if (tarde.length >= 2) {
      const diasPerdidos = tarde.reduce((s2, p) => s2 + Math.max(0, (p.resultado.dia ?? 0) - 24), 0);
      out.push({ nivel: "alta", titulo: `${tarde.length} de ${perdidas.length} pérdidas se detectaron después del día 45`, detalle: `Una cerda que repite a los 60 u 80 días casi siempre quedó vacía al principio y nadie lo vio: son unos ${diasPerdidos.toLocaleString("es-PY")} días de cerda vacía comiendo y ocupando lugar. Revisá el celo con el macho los días 18 a 24 y 38 a 45 de cada servida, y hacé la ecografía entre los días 28 y 35 (están en Órdenes de trabajo).` });
    }
    if (abortosN >= 2) out.push({ nivel: "alta", titulo: `${abortosN} abortos`, detalle: "Suele ser sanitario (leptospirosis, parvovirus, PRRS, erisipela), golpes o peleas, o micotoxinas en el alimento. Revisá el plan de vacunas y consultá al veterinario." });
    if (temprana >= 2 && temprana >= media) out.push({ nivel: "media", titulo: `${temprana} pérdida(s) en las primeras 4 semanas`, detalle: "El servicio no prendió. Revisá: detección de celo (dos veces al día, con el macho), momento de la inseminación (12–24 h después del inicio del celo y repetir a las 24 h), conservación y vencimiento del semen, y la fertilidad del verraco." });
    else if (media >= 2) out.push({ nivel: "media", titulo: `${media} pérdida(s) entre la semana 5 y la 6`, detalle: "Pérdida del embrión o segundo retorno. Revisá estrés y calor en las primeras semanas, no mover ni mezclar cerdas después del servicio, la cantidad de alimento de las primeras semanas y micotoxinas." });
    const sinReg = perdidas.filter(p => p.resultado.causa === "SIN_REGISTRO").length;
    if (sinReg) out.push({ nivel: "info", titulo: `${sinReg} pérdida(s) sin registrar`, detalle: "Son cerdas que se volvieron a servir sin cargar antes la repetición, el diagnóstico de vacía o el aborto. Registrarlo dice en qué semana y por qué se perdió." });
  }
  // Por reproductor, por quién sirvió y por paridad: quién se aparta del promedio
  const comparar = (nombre: string, clave: (s: Servida) => string) => {
    const grupos = new Map<string, { n: number; p: number }>();
    for (const s of resueltas) { const k = clave(s); const g = grupos.get(k) ?? { n: 0, p: 0 }; g.n++; if (s.resultado.tipo === "PERDIDA") g.p++; grupos.set(k, g); }
    const promedio = resueltas.length ? perdidasMad.length / resueltas.length : 0;
    for (const [k, g] of grupos) {
      if (g.n >= 3 && g.p >= 2 && g.p / g.n >= Math.max(0.25, promedio * 1.8))
        out.push({ nivel: "media", titulo: `${nombre} ${k}: ${g.p} de ${g.n} servicios se perdieron (${pct(g.p, g.n)} %)`, detalle: `El promedio de la granja es ${pct(perdidasMad.length, resueltas.length)} %. ${nombre === "Reproductor" ? "Pedí un análisis de semen o probá con otro macho." : nombre === "Servido por" ? "Repasá con esa persona la detección de celo y la técnica de inseminación." : ""}` });
    }
  };
  comparar("Reproductor", s => s.reproductorClave);
  comparar("Servido por", s => s.empleadoClave);
  const nul = resueltas.filter(s => s.nulipara), mult = resueltas.filter(s => !s.nulipara);
  if (nul.length >= 3 && mult.length >= 3) {
    const pn = nul.filter(s => s.resultado.tipo === "PERDIDA").length / nul.length, pm = mult.filter(s => s.resultado.tipo === "PERDIDA").length / mult.length;
    if (pn > pm * 1.8 && pn >= 0.2) out.push({ nivel: "media", titulo: `Las primerizas pierden más: ${pct(pn * 100, 100)} % contra ${pct(pm * 100, 100)} % de las adultas`, detalle: "Revisá la edad y el peso al primer servicio (meta: 220–240 días y 135–150 kg, al segundo o tercer celo) y la adaptación de la reposición." });
  }
  // Ritmo de servicios contra la meta
  const recientes = tandas.slice(0, agrupar === "mes" ? 3 : 8).filter(t => t.servidas >= 0);
  if (recientes.length) {
    const prom = recientes.reduce((s, t) => s + t.servidas, 0) / recientes.length;
    const metaP = recientes[0].metaPeriodo;
    if (metaP > 0 && prom < metaP * 0.8) out.push({ nivel: "media", titulo: `Servís ${prom.toLocaleString("es-PY", { maximumFractionDigits: 1 })} cerdas por ${agrupar} y la meta es ${metaP.toLocaleString("es-PY", { maximumFractionDigits: 1 })}`, detalle: "Menos servicios hoy son menos partos en 4 meses y jaulas de maternidad vacías. Revisá las cerdas vacías y las de reposición listas para servir." });
  }
  const atrasadas = servidas.filter(s => s.resultado.tipo === "ATRASADA");
  if (atrasadas.length) out.push({ nivel: "info", titulo: `${atrasadas.length} cerda(s) pasaron la fecha de parto sin registro`, detalle: `${atrasadas.slice(0, 6).map(s => s.caravana).join(", ")}${atrasadas.length > 6 ? "…" : ""}: registrá el parto o la pérdida para que el mapa quede al día.` });
  return out;
}
