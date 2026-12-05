// Gestación · Central de análisis → Análisis de servicios. Todos los servicios entre dos fechas (por defecto desde que
// arrancó la granja): resumen, evolución por semana / mes / trimestre / año, distribución por montas, ciclo, raza,
// empleado, reproductor y día de la semana; primerizas (edad), reservicios (causa e intervalo) y destetadas (IDS); listado
// completo. Para cada grupo, la TASA DE PARICIÓN (de los servicios con resultado): quién y qué sirve mejor.
import "server-only";
import prisma from "@/lib/db/prisma";
import { madura, mapaServicios, NOMBRE_CAUSA, type Servida } from "./mapa-servicios";

const DIA = 86_400_000;
const DIAS_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
export type Grupo = { clave: string; n: number; pct: number; resueltos: number; parieron: number; tasa: number | null };

const resuelta = (s: Servida) => madura(s);
function agrupar(lista: Servida[], clave: (s: Servida) => string | null, orden?: string[]): Grupo[] {
  const m = new Map<string, Servida[]>();
  for (const s of lista) { const k = clave(s); if (k === null) continue; m.set(k, [...(m.get(k) ?? []), s]); }
  const total = Array.from(m.values()).reduce((a, x) => a + x.length, 0);
  const filas = Array.from(m).map(([k, xs]) => {
    const r = xs.filter(resuelta), p = r.filter(s => s.resultado.tipo === "PARIO").length;
    return { clave: k, n: xs.length, pct: total ? (xs.length / total) * 100 : 0, resueltos: r.length, parieron: p, tasa: r.length ? (p / r.length) * 100 : null };
  });
  return orden ? orden.map(o => filas.find(f => f.clave === o)).filter((x): x is Grupo => !!x) : filas.sort((a, b) => b.n - a.n);
}
const tramo = (v: number, cortes: [number, string][], ultimo: string) => { for (const [max, et] of cortes) if (v <= max) return et; return ultimo; };
const lunes = (d: Date) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); return new Date(x.getTime() - ((x.getUTCDay() + 6) % 7) * DIA); };

export async function analisisServicios(org: string, o: { desde?: Date; hasta: Date; genetica?: string; cicloMin?: number; cicloMax?: number; periodo: "semana" | "mes" | "trimestre" | "anio" }) {
  const primero = await prisma.serviceEvent.findFirst({ where: { tenantId: org }, orderBy: { serviceDate: "asc" }, select: { serviceDate: true } });
  const inicioGranja = primero?.serviceDate ?? new Date();
  const desde = o.desde ?? new Date(Date.UTC(inicioGranja.getUTCFullYear(), inicioGranja.getUTCMonth(), inicioGranja.getUTCDate()));
  const [mapa, empleados] = await Promise.all([
    mapaServicios(org, { desde: new Date(Math.min(desde.getTime(), inicioGranja.getTime())), hasta: o.hasta, agrupar: "mes" }),
    prisma.employee.findMany({ where: { tenantId: org }, select: { id: true, name: true } }),
  ]);
  const enPeriodo = (s: Servida) => { const t = new Date(`${s.fecha}T00:00:00Z`).getTime(); return t >= desde.getTime() && t < o.hasta.getTime(); };
  const lista = mapa.servidas.filter(s => enPeriodo(s) && (!o.genetica || s.genetica === o.genetica) && s.ciclo - 1 >= (o.cicloMin ?? 0) && s.ciclo - 1 <= (o.cicloMax ?? 99));
  const total = lista.length;
  const prim = lista.filter(s => s.ciclo === 1 && s.servicioN === 1);
  const reserv = lista.filter(s => s.servicioN > 1);
  const destet = lista.filter(s => s.ciclo > 1 && s.servicioN === 1 && s.ids !== null);
  const edad = (s: Servida) => (s.nacimiento ? Math.round((new Date(`${s.fecha}T00:00:00Z`).getTime() - new Date(`${s.nacimiento}T00:00:00Z`).getTime()) / DIA) : null);
  const prom = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const pct = (a: number) => (total ? (a / total) * 100 : null);
  const resueltas = lista.filter(resuelta);
  const tasa = resueltas.length ? (resueltas.filter(s => s.resultado.tipo === "PARIO").length / resueltas.length) * 100 : null;
  const diasPeriodo = Math.max(1, (Math.min(o.hasta.getTime(), Date.now()) - desde.getTime()) / DIA);

  // Evolución por período
  const claveP = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    if (o.periodo === "anio") return String(y);
    if (o.periodo === "trimestre") return `T${Math.ceil(m / 3)} ${y}`;
    if (o.periodo === "mes") return `${String(m).padStart(2, "0")}/${y}`;
    const l = lunes(d); return `${String(l.getUTCDate()).padStart(2, "0")}/${String(l.getUTCMonth() + 1).padStart(2, "0")}/${String(l.getUTCFullYear()).slice(2)}`;
  };
  const ordenP = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return o.periodo === "semana" ? lunes(d).getTime() : o.periodo === "anio" ? d.getUTCFullYear() : o.periodo === "trimestre" ? d.getUTCFullYear() * 10 + Math.ceil((d.getUTCMonth() + 1) / 3) : d.getUTCFullYear() * 100 + d.getUTCMonth(); };
  const mp = new Map<string, { orden: number; xs: Servida[] }>();
  for (const s of lista) { const k = claveP(s.fecha); const v = mp.get(k) ?? { orden: ordenP(s.fecha), xs: [] }; v.xs.push(s); mp.set(k, v); }
  const evolucion = Array.from(mp).sort((a, b) => a[1].orden - b[1].orden).map(([k, { xs }]) => {
    const r = xs.filter(resuelta);
    return { periodo: k, total: xs.length, primerizas: (xs.filter(s => s.ciclo === 1 && s.servicioN === 1).length / xs.length) * 100, reservicios: (xs.filter(s => s.servicioN > 1).length / xs.length) * 100,
      destetadas: (xs.filter(s => s.ciclo > 1 && s.servicioN === 1).length / xs.length) * 100, tasa: r.length ? (r.filter(s => s.resultado.tipo === "PARIO").length / r.length) * 100 : null };
  });
  const nombreEmp = new Map(empleados.map(e => [e.id, e.name]));
  const cicloTramo = (s: Servida) => tramo(s.ciclo - 1, [[0, "Primeriza (0)"], [1, "1 parto"], [2, "2 partos"], [6, "3 a 6 partos"]], "7 partos o más");

  const categorias = {
    montas: agrupar(lista, s => (s.montas >= 3 ? "3 o más" : String(s.montas)), ["1", "2", "3 o más"]),
    ciclo: agrupar(lista, cicloTramo, ["Primeriza (0)", "1 parto", "2 partos", "3 a 6 partos", "7 partos o más"]),
    genetica: agrupar(lista, s => s.genetica),
    empleado: agrupar(lista, s => (s.empleadoId ? nombreEmp.get(s.empleadoId) ?? "Sin dato" : "Sin dato")),
    reproductor: agrupar(lista, s => s.reproductorClave),
    diaSemana: agrupar(lista, s => DIAS_SEMANA[(new Date(`${s.fecha}T00:00:00Z`).getUTCDay() + 6) % 7], DIAS_SEMANA),
    tipo: agrupar(lista, s => (s.tipo === "IA" ? "Inseminación" : s.tipo === "MONTA" ? "Monta natural" : "Mixto")),
  };
  const edades = prim.map(edad).filter((x): x is number => x !== null);
  const primerizas = {
    edadMedia: prom(edades),
    porEdad: agrupar(prim, s => { const e = edad(s); return e === null ? "Sin fecha de nacimiento" : tramo(e, [[210, "Hasta 210"], [220, "211 a 220"], [230, "221 a 230"], [260, "231 a 260"]], "Más de 260"); }, ["Hasta 210", "211 a 220", "221 a 230", "231 a 260", "Más de 260", "Sin fecha de nacimiento"]),
    histograma: Array.from(edades.reduce((m, e) => m.set(e, (m.get(e) ?? 0) + 1), new Map<number, number>())).sort((a, b) => a[0] - b[0]).map(([edad, n]) => ({ x: edad, n })),
    porGenetica: agrupar(prim, s => s.genetica),
    adaptacion: prom(prim.map(s => (new Date(`${s.fecha}T00:00:00Z`).getTime() - new Date(`${s.entrada}T00:00:00Z`).getTime()) / DIA).filter(x => x >= 0)),
  };
  const reservicios = {
    diasEntreServicios: prom(reserv.map(s => s.diasDesdeAnterior).filter((x): x is number => x !== null)),
    porCausa: agrupar(reserv, s => (s.causaAnterior ? NOMBRE_CAUSA[s.causaAnterior] : "Sin dato")),
    porCiclo: agrupar(reserv, cicloTramo, ["Primeriza (0)", "1 parto", "2 partos", "3 a 6 partos", "7 partos o más"]),
    intervalo: agrupar(reserv, s => (s.diasDesdeAnterior === null ? null : tramo(s.diasDesdeAnterior, [[17, "Hasta 17"], [24, "18 a 24"], [35, "25 a 35"], [48, "36 a 48"]], "49 o más")), ["Hasta 17", "18 a 24", "25 a 35", "36 a 48", "49 o más"]),
  };
  const destetadas = {
    idsMedio: prom(destet.map(s => s.ids!)),
    porIds: agrupar(destet, s => tramo(s.ids!, [[1, "0 a 1"], [2, "2"], [6, "3 a 6"], [10, "7 a 10"]], "Más de 10"), ["0 a 1", "2", "3 a 6", "7 a 10", "Más de 10"]),
    histograma: Array.from(destet.reduce((m, s) => m.set(s.ids!, (m.get(s.ids!) ?? 0) + 1), new Map<number, number>())).sort((a, b) => a[0] - b[0]).map(([x, n]) => ({ x, n })),
  };
  const metaSemana = mapa.metaSemana;

  // Lectura: quién y qué sirve mejor (solo con muestras suficientes)
  const lectura: { nivel: "alta" | "media" | "ok" | "info"; titulo: string; detalle: string }[] = [];
  const conMuestra = (g: Grupo[]) => g.filter(x => x.resueltos >= 4 && x.tasa !== null);
  const fmt = (v: number) => `${Math.round(v)} %`;
  const m1 = categorias.montas.find(x => x.clave === "1"), m2 = [...categorias.montas.filter(x => x.clave !== "1")];
  const m2res = m2.reduce((a, x) => a + x.resueltos, 0), m2par = m2.reduce((a, x) => a + x.parieron, 0);
  if (m1 && m1.resueltos >= 4 && m2res >= 4) lectura.push({ nivel: m1.tasa! < (m2par / m2res) * 100 - 10 ? "alta" : "info", titulo: `Con una sola dosis paren el ${fmt(m1.tasa!)}; con dos o más, el ${fmt((m2par / m2res) * 100)}`, detalle: `${m1.n} de tus ${total} servicios fueron con una sola dosis o monta. Pasar a 2–3 dosis por celo es la forma más rápida de subir la parición.` });
  else if (m1 && m1.n / Math.max(1, total) > 0.5) lectura.push({ nivel: "alta", titulo: `El ${fmt((m1.n / total) * 100)} de los servicios se hacen con una sola dosis o monta`, detalle: "Lo recomendado son 2 o 3 dosis por celo, separadas 12 a 24 horas. Cuando haya más servicios con 2 dosis vas a ver acá la diferencia de parición." });
  const emp = conMuestra(categorias.empleado.filter(x => x.clave !== "Sin dato"));
  if (emp.length >= 2) { const s = [...emp].sort((a, b) => b.tasa! - a.tasa!); lectura.push({ nivel: s[0].tasa! - s[s.length - 1].tasa! > 15 ? "media" : "ok", titulo: `Mejor efectividad: ${s[0].clave} (${fmt(s[0].tasa!)}); menor: ${s[s.length - 1].clave} (${fmt(s[s.length - 1].tasa!)})`, detalle: "Tasa de parición de los servicios de cada persona. Si la diferencia es grande, repasen juntos la detección de celo y la técnica de inseminación." }); }
  const sinEmp = categorias.empleado.find(x => x.clave === "Sin dato");
  if (sinEmp && sinEmp.n / Math.max(1, total) > 0.5) lectura.push({ nivel: "info", titulo: `${sinEmp.n} de ${total} servicios no dicen quién los hizo`, detalle: "Cargá quién sirvió en cada servicio (o corregilo en Operaciones) para medir la efectividad de cada persona." });
  const rep = conMuestra(categorias.reproductor.filter(x => !/sin d/i.test(x.clave)));
  if (rep.length >= 2) { const s = [...rep].sort((a, b) => a.tasa! - b.tasa!); if (s[0].tasa! < (tasa ?? 0) - 15) lectura.push({ nivel: "media", titulo: `El reproductor ${s[0].clave} pare solo el ${fmt(s[0].tasa!)}`, detalle: `El promedio de la granja es ${fmt(tasa ?? 0)}. Pedí un análisis de semen o cambiá de macho.` }); }
  const ids36 = destetadas.porIds.find(x => x.clave === "3 a 6"), ids7 = destetadas.porIds.filter(x => x.clave === "7 a 10" || x.clave === "Más de 10");
  const r7 = ids7.reduce((a, x) => a + x.resueltos, 0), p7 = ids7.reduce((a, x) => a + x.parieron, 0);
  if (ids36 && ids36.resueltos >= 4 && r7 >= 3 && ids36.tasa! - (p7 / r7) * 100 > 10) lectura.push({ nivel: "info", titulo: `Las servidas a los 3–6 días del destete paren el ${fmt(ids36.tasa!)}; las de 7 días o más, el ${fmt((p7 / r7) * 100)}`, detalle: "Las cerdas que tardan en volver al celo son más difíciles de preñar: revisá su condición corporal y estimulalas con el macho desde el día siguiente al destete." });
  const gen = conMuestra(categorias.genetica);
  if (gen.length >= 2) { const s = [...gen].sort((a, b) => b.tasa! - a.tasa!); if (s[0].tasa! - s[s.length - 1].tasa! > 15) lectura.push({ nivel: "info", titulo: `${s[0].clave} pare el ${fmt(s[0].tasa!)} y ${s[s.length - 1].clave} el ${fmt(s[s.length - 1].tasa!)}`, detalle: "Diferencia de parición entre líneas genéticas. Tenelo en cuenta para la reposición." }); }

  return {
    desde: desde.toISOString().slice(0, 10), inicioGranja: inicioGranja.toISOString().slice(0, 10),
    resumen: {
      total, metaPeriodo: metaSemana * diasPeriodo / 7, tasa, resueltos: resueltas.length,
      primerizasPct: pct(prim.length), primerizas: prim.length, edadMedia: primerizas.edadMedia,
      reserviciosPct: pct(reserv.length), reservicios: reserv.length, diasEntreServicios: reservicios.diasEntreServicios,
      destetadasPct: pct(destet.length), destetadas: destet.length, idsMedio: destetadas.idsMedio,
      montasMedia: prom(lista.map(s => s.montas)), cicloMedio: prom(lista.map(s => s.ciclo - 1)),
    },
    evolucion, categorias, primerizas, reservicios, destetadas, lectura,
    geneticas: Array.from(new Set(mapa.servidas.map(s => s.genetica))).sort(),
    lista: lista.sort((a, b) => b.fecha.localeCompare(a.fecha)).map(s => ({
      sowId: s.sowId, caravana: s.caravana, fecha: s.fecha, ciclo: s.ciclo - 1, servicioN: s.servicioN, genetica: s.genetica, montas: s.montas, tipo: s.tipo,
      reproductores: s.reproductores, empleado: s.empleadoId ? nombreEmp.get(s.empleadoId) ?? "—" : "—",
      composicion: s.ciclo === 1 && s.servicioN === 1 ? "Primeriza" : s.servicioN > 1 ? "Reservicio" : "Destete", ids: s.ids, resultado: s.resultado.texto, resultadoTipo: s.resultado.tipo,
    })),
  };
}
