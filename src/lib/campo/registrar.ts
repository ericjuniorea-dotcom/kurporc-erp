// KurPorc Campo · las cargas del celular. Todas pasan por /api/campo/enviar con una clave única (así una carga que
// se manda dos veces por la señal se guarda una sola vez). Cada una devuelve el número de operación.
import "server-only";
import { z } from "zod";
import prisma from "@/lib/db/prisma";
import { puede, type Permisos } from "@/lib/permisos/servidor";
import { getGestacionStates } from "@/lib/gestacion/sow-state";
import { registrarRepeticion } from "@/lib/gestacion/repeticion";
import { createServiceEventForSow } from "@/lib/gestacion/create-service-event";
import { aplicarVacuna } from "@/lib/sanidad/aplicar-vacuna";
import { registrarConsumo } from "@/app/acciones/nutricion";
import { codigoDe } from "@/lib/operaciones/servicio";
import { NextRequest, after } from "next/server";
import { avisarAlModulo } from "@/lib/campo/asignacion";
import { esModuloCampo } from "@/lib/campo/hoy";
import { idsCamadasAbiertas } from "@/lib/maternidad/camadas";
// Partos, muertes, destetes y diagnósticos usan exactamente la misma lógica que la web (mismas reglas, tareas y avisos)
import { POST as postParto } from "@/app/api/farrowing-events/route";
import { POST as postMuerte } from "@/app/api/farrowing-events/[id]/deaths/route";
import { POST as postDestete } from "@/app/api/farrowing-events/[id]/weaning/route";
import { POST as postDiagnostico } from "@/app/api/gestacion/diagnostico-prenez/route";
// Transferencias: las mismas acciones que la web (enviar, recibir, rechazar)
import { enviarTransferencia, recibirTransferencia, rechazarTransferencia } from "@/app/acciones/transferencias";
import { MODULOS_TRANSFERENCIA, PERMISOS_MODULO, type ModuloTransferencia } from "@/lib/transferencias/tipos";

export type Respuesta = { titulo: string; codigo: string | null; mensaje?: string; avisos?: string[]; siguiente?: { etiqueta: string; cerda: { id: string; caravana: string } } };
export class FallaCampo extends Error { constructor(m: string, public status = 400) { super(m); } }
type Quien = { tenantId: string; userId: string; nombre: string; permisos: Permisos | null };

const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.");
const hoyPY = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date());
const noFutura = (f: string) => { if (f > hoyPY()) throw new FallaCampo("La fecha no puede ser futura."); };
const permiso = (q: Quien, clave: string, que: string) => { if (!puede(q.permisos, clave)) throw new FallaCampo(`No tenés permiso para cargar ${que}.`, 403); };
async function cerdaActiva(q: Quien, sowId: string) {
  const s = await prisma.sow.findFirst({ where: { id: sowId, tenantId: q.tenantId, isActive: true }, select: { id: true, caravanaCode: true, identCode: true } });
  if (!s) throw new FallaCampo("Esa cerda no está activa en tu granja.", 404);
  return { id: s.id, caravana: s.caravanaCode || s.identCode };
}

export const ESQUEMAS = {
  celo: z.object({ sowId: z.string().min(1).max(40), fecha: FECHA, nota: z.string().max(300).optional() }),
  servicio: z.object({
    sowId: z.string().min(1).max(40), fecha: FECHA, tipo: z.enum(["AI", "NATURAL_MOUNT"]), verraco: z.string().min(1, "Elegí el verraco o el semen.").max(60),
    dosis: z.string().max(60).optional(), peso: z.number().positive().max(500).optional(), nota: z.string().max(300).optional(),
  }),
  vacuna: z.object({ eventoId: z.string().min(1).max(40), dosis: z.number().positive().max(100_000), loteId: z.string().max(40).optional(), fecha: FECHA, nota: z.string().max(300).optional() }),
  alimento: z.object({ feedTypeId: z.string().min(1).max(40), farrowingId: z.string().max(40).nullable().optional(), kg: z.number().positive().max(100_000), fecha: FECHA, nombre: z.string().max(120).optional() }),
  tarea: z.object({ tareaId: z.string().min(1).max(40), titulo: z.string().max(300).optional() }),
  diagnostico: z.object({ sowId: z.string().min(1).max(40), fecha: FECHA, resultado: z.enum(["Positivo", "Negativo", "Dudoso"]), metodo: z.enum(["Ecografía", "Visual"]).default("Ecografía"), nota: z.string().max(300).optional() }),
  parto: z.object({
    sowId: z.string().min(1).max(40), fecha: FECHA, hora: z.string().regex(/^\d{2}:\d{2}$/).optional(), tipo: z.enum(["NORMAL", "ASSISTED", "CESAREAN", "DYSTOCIA"]).default("NORMAL"),
    vivos: z.number().int().min(0).max(40), muertos: z.number().int().min(0).max(40), momificados: z.number().int().min(0).max(40),
    pesoTotal: z.number().min(0).max(200).optional(), nota: z.string().max(300).optional(),
  }),
  muerte: z.object({
    farrowingId: z.string().min(1).max(40), fecha: FECHA, cantidad: z.number().int().min(1).max(30),
    causa: z.enum(["WEAKNESS", "CRUSHING", "DIARRHEA", "DEFICIENT", "DISEASE", "SHELTER", "HYPOTHERMIA", "ACCIDENT", "CONGENITAL", "ELIMINATED", "OTHER"]), nota: z.string().max(300).optional(),
  }),
  traslado_enviar: z.object({ id: z.string().uuid(), nota: z.string().max(300).optional(), titulo: z.string().max(200).optional() }),
  traslado_recibir: z.object({ id: z.string().uuid(), cantidad: z.number().int().min(1).max(100_000), peso: z.number().min(0).max(1_000_000).optional(), ubicacion: z.string().max(120).optional(), nota: z.string().max(300).optional(), titulo: z.string().max(200).optional() }),
  traslado_rechazar: z.object({ id: z.string().uuid(), motivo: z.string().trim().min(3, "Contá por qué no la recibís.").max(300), titulo: z.string().max(200).optional() }),
  traslado_nuevo: z.object({ sowId: z.string().min(1).max(40), nota: z.string().max(300).optional() }),
  destete: z.object({
    farrowingId: z.string().min(1).max(40), fecha: FECHA, destetados: z.number().int().min(1).max(40), pesoTotal: z.number().positive("Cargá el peso total de la camada.").max(500),
    destino: z.enum(["GESTATION", "CULL", "OTHER"]).default("GESTATION"), condicion: z.enum(["SCORE_1", "SCORE_2", "SCORE_3", "SCORE_4", "SCORE_5"]).optional(), nota: z.string().max(300).optional(),
  }),
};
export type TipoCarga = keyof typeof ESQUEMAS;
const UUID = z.string().uuid("Transferencia inválida.");

export async function registrarCarga(q: Quien, tipo: TipoCarga, datos: unknown): Promise<Respuesta> {
  const p = ESQUEMAS[tipo].safeParse(datos);
  if (!p.success) throw new FallaCampo(p.error.issues[0]?.message ?? "Datos incompletos.");
  switch (tipo) {
    case "celo": return celo(q, p.data as z.infer<typeof ESQUEMAS.celo>);
    case "servicio": return servicio(q, p.data as z.infer<typeof ESQUEMAS.servicio>);
    case "vacuna": return vacuna(q, p.data as z.infer<typeof ESQUEMAS.vacuna>);
    case "alimento": return alimento(q, p.data as z.infer<typeof ESQUEMAS.alimento>);
    case "tarea": return tarea(q, p.data as z.infer<typeof ESQUEMAS.tarea>);
    case "diagnostico": return diagnostico(q, p.data as z.infer<typeof ESQUEMAS.diagnostico>);
    case "parto": return parto(q, p.data as z.infer<typeof ESQUEMAS.parto>);
    case "muerte": return muerte(q, p.data as z.infer<typeof ESQUEMAS.muerte>);
    case "destete": return destete(q, p.data as z.infer<typeof ESQUEMAS.destete>);
    case "traslado_enviar": return trasladoEnviar(p.data as z.infer<typeof ESQUEMAS.traslado_enviar>, q);
    case "traslado_recibir": return trasladoRecibir(p.data as z.infer<typeof ESQUEMAS.traslado_recibir>);
    case "traslado_rechazar": return trasladoRechazar(p.data as z.infer<typeof ESQUEMAS.traslado_rechazar>);
    case "traslado_nuevo": return trasladoNuevo(q, p.data as z.infer<typeof ESQUEMAS.traslado_nuevo>);
  }
}

/** Celo detectado: si la cerda estaba servida es una repetición (queda vacía); si no, queda anotado para servirla. */
async function celo(q: Quien, d: z.infer<typeof ESQUEMAS.celo>): Promise<Respuesta> {
  permiso(q, "gestacion.servicios.crear", "celos"); noFutura(d.fecha);
  const cerda = await cerdaActiva(q, d.sowId);
  const siguiente = { etiqueta: `Servir la ${cerda.caravana}`, cerda };
  const estado = (await getGestacionStates(q.tenantId)).find(s => s.sowId === d.sowId);
  if (estado && (estado.estado === "SERVIDA" || estado.estado === "PRENADA")) {
    const r = await registrarRepeticion(q.tenantId, q.userId, { sowId: d.sowId, serviceEventId: estado.serviceEventId, fechaIso: d.fecha, causa: d.nota || "Celo detectado (KurPorc Campo)" });
    if (!r.ok) throw new FallaCampo(r.error, r.status);
    return { titulo: `Repetición de celo · ${cerda.caravana}`, codigo: await codigoDe("heat_repeats", r.id), mensaje: `Día ${estado.diasDesdeServ} del servicio. Quedó vacía para volver a servirla.`, siguiente };
  }
  const ev = await prisma.animalEvent.create({
    data: { tenantId: q.tenantId, sowId: d.sowId, eventType: "HEAT_OBSERVED", eventDate: new Date(`${d.fecha}T12:00:00Z`), description: d.nota ? `Celo observado · ${d.nota}` : "Celo observado", moduleSource: "GESTACION", userId: q.userId },
    select: { id: true },
  });
  return { titulo: `Celo · ${cerda.caravana}`, codigo: await codigoDe("animal_events", ev.id), siguiente };
}

/** Inseminación o monta: cada dosis es una carga; quién sirvió es el usuario que carga. */
async function servicio(q: Quien, d: z.infer<typeof ESQUEMAS.servicio>): Promise<Respuesta> {
  permiso(q, "gestacion.servicios.crear", "servicios"); noFutura(d.fecha);
  const cerda = await cerdaActiva(q, d.sowId);
  const r = await createServiceEventForSow(q.tenantId, q.userId, {
    sowId: d.sowId, serviceDate: d.fecha, serviceType: d.tipo, boarCode: d.verraco, doseCode: d.dosis || undefined,
    currentWeightKg: d.peso, notes: d.nota ? `${d.nota} (KurPorc Campo)` : "KurPorc Campo",
  });
  if (!r.ok) throw new FallaCampo(r.error, 422);
  const c = r.cicloInfo;
  return {
    titulo: `${d.tipo === "AI" ? "Inseminación" : "Monta"} · ${cerda.caravana}`, codigo: await codigoDe("service_events", (r.event as { id: string }).id),
    mensaje: `Dosis ${c.numeroInseminacion} de ${c.total} del ciclo · verraco ${d.verraco}.${c.numeroInseminacion < c.total ? " La próxima, en 12 a 24 horas." : ""}`,
    avisos: [...(r.heatRepeatAlert ? ["Se anotó la repetición del servicio anterior."] : []), ...(r.doseExpiredAlert ? ["La dosis estaba vencida."] : [])],
  };
}

async function vacuna(q: Quien, d: z.infer<typeof ESQUEMAS.vacuna>): Promise<Respuesta> {
  permiso(q, "sanidad.aplicaciones.crear", "vacunas"); noFutura(d.fecha);
  const r = await aplicarVacuna(q.tenantId, q.userId, d.eventoId, { dosisAplicadas: d.dosis, loteVacunaId: d.loteId || null, responsable: q.nombre, fechaAplicacion: `${d.fecha}T12:00:00Z`, observaciones: d.nota ? `${d.nota} (KurPorc Campo)` : "KurPorc Campo" });
  if (!r.ok) throw new FallaCampo(r.error, r.status);
  return { titulo: `${r.vacuna} · ${r.a}`, codigo: r.codigo, mensaje: `${d.dosis.toLocaleString("es-PY")} dosis aplicadas.` };
}

async function alimento(q: Quien, d: z.infer<typeof ESQUEMAS.alimento>): Promise<Respuesta> {
  permiso(q, "alimentacion.consumos.crear", "alimento");
  const r = await registrarConsumo({ fecha: d.fecha, feedTypeId: d.feedTypeId, farrowingId: d.farrowingId ?? null, kg: d.kg });
  if (!r.ok) throw new FallaCampo(r.error);
  return { titulo: `${d.kg.toLocaleString("es-PY")} kg${d.nombre ? ` · ${d.nombre}` : ""}`, codigo: r.codigo ?? null, mensaje: "Descontado del inventario.", avisos: r.aviso ? [r.aviso] : undefined };
}

async function tarea(q: Quien, d: z.infer<typeof ESQUEMAS.tarea>): Promise<Respuesta> {
  permiso(q, "tareas.tareas.completar", "tareas");
  const t = await prisma.task.findFirst({ where: { id: d.tareaId, tenantId: q.tenantId }, select: { id: true, titulo: true, fechaCompletada: true } });
  if (!t) throw new FallaCampo("Esa tarea ya no existe.", 404);
  if (!t.fechaCompletada) await prisma.task.update({ where: { id: t.id }, data: { fechaCompletada: new Date(), prioridad: "completada", completadaPor: q.nombre, notas: "Hecha desde KurPorc Campo" } });
  return { titulo: t.titulo, codigo: null, mensaje: "Tarea hecha." };
}

// ─── Maternidad y diagnósticos: llaman a la misma función que usa la web, dentro de este mismo pedido ─────────────
type Manejador = (req: NextRequest, props: { params: Promise<{ id: string }> }) => Promise<Response>;
async function llamar(fn: Manejador | ((req: NextRequest) => Promise<Response>), cuerpo: unknown, id?: string): Promise<Record<string, unknown>> {
  const req = new NextRequest("http://kurporc.local/campo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  const r = await (fn as Manejador)(req, { params: Promise.resolve({ id: id ?? "" }) });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) {
    const e = j.error;
    const msg = typeof e === "string" ? e
      : e && typeof e === "object" ? Object.values((e as { fieldErrors?: Record<string, string[]> }).fieldErrors ?? {}).flat()[0] ?? (e as { formErrors?: string[] }).formErrors?.[0]
      : undefined;
    throw new FallaCampo(msg === "Sin permiso" ? "No tenés permiso para cargar esto." : msg ?? "No se pudo guardar.", r.status);
  }
  return j;
}
const enParaguay = (fecha: string, hora?: string) => `${fecha}T${hora ?? new Intl.DateTimeFormat("en-GB", { timeZone: "America/Asuncion", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date())}:00-03:00`;
async function camada(q: Quien, farrowingId: string) {
  const f = await prisma.farrowingEvent.findFirst({ where: { id: farrowingId, tenantId: q.tenantId }, select: { id: true, sow: { select: { caravanaCode: true, identCode: true } } } });
  if (!f) throw new FallaCampo("Esa camada no existe.", 404);
  return { id: f.id, caravana: f.sow.caravanaCode || f.sow.identCode };
}

/** Diagnóstico de preñez del servicio abierto de la cerda. */
async function diagnostico(q: Quien, d: z.infer<typeof ESQUEMAS.diagnostico>): Promise<Respuesta> {
  permiso(q, "gestacion.diagnosticos.crear", "diagnósticos"); noFutura(d.fecha);
  const cerda = await cerdaActiva(q, d.sowId);
  const estado = (await getGestacionStates(q.tenantId)).find(s => s.sowId === d.sowId);
  if (!estado?.serviceEventId || estado.estado === "DISPONIBLE") throw new FallaCampo(`La ${cerda.caravana} no tiene un servicio abierto para diagnosticar.`, 422);
  const desde = new Date();
  const j = await llamar(postDiagnostico, { serviceEventId: estado.serviceEventId, sowId: d.sowId, fechaDiagnostico: `${d.fecha}T12:00:00Z`, resultado: d.resultado, metodo: d.metodo, observaciones: d.nota ? `${d.nota} (KurPorc Campo)` : "KurPorc Campo", veterinario: q.nombre });
  const chk = await prisma.pregnancyCheck.findFirst({ where: { tenantId: q.tenantId, serviceEventId: estado.serviceEventId, createdAt: { gte: new Date(desde.getTime() - 2000) } }, orderBy: { createdAt: "desc" }, select: { id: true } });
  return {
    titulo: `Diagnóstico ${d.resultado.toLowerCase()} · ${cerda.caravana}`, codigo: chk ? await codigoDe("pregnancy_checks", chk.id) : null,
    mensaje: `Día ${estado.diasDesdeServ} del servicio. ${typeof j.mensaje === "string" ? j.mensaje : ""}`.trim(),
    siguiente: d.resultado === "Negativo" ? { etiqueta: `Servir la ${cerda.caravana}`, cerda } : undefined,
  };
}

/** Parto: se vincula solo al servicio de la cerda. No deja cargar un segundo parto con la camada todavía abierta. */
async function parto(q: Quien, d: z.infer<typeof ESQUEMAS.parto>): Promise<Respuesta> {
  permiso(q, "maternidad.partos.crear", "partos"); noFutura(d.fecha);
  const cerda = await cerdaActiva(q, d.sowId);
  if ((await idsCamadasAbiertas(q.tenantId, d.sowId)).length) throw new FallaCampo(`La ${cerda.caravana} ya tiene una camada en Maternidad (falta el destete).`, 409);
  const estado = (await getGestacionStates(q.tenantId)).find(s => s.sowId === d.sowId);
  const j = await llamar(postParto, {
    sowId: d.sowId, serviceEventId: estado && estado.estado !== "DISPONIBLE" ? estado.serviceEventId ?? undefined : undefined, farrowingType: d.tipo,
    startDatetime: enParaguay(d.fecha, d.hora), bornAlive: d.vivos, bornDead: d.muertos, mummified: d.momificados, totalLitterWeightKg: d.pesoTotal ?? 0,
    notes: d.nota ? `${d.nota} (KurPorc Campo)` : "KurPorc Campo",
  });
  const total = d.vivos + d.muertos + d.momificados;
  const avisos = [
    ...(estado && estado.estado !== "DISPONIBLE" ? [] : ["No se encontró el servicio de esta cerda: el parto quedó sin vincular a un servicio."]),
    ...(d.pesoTotal ? [] : ["Sin peso de la camada: cargalo en la web si lo tenés."]),
  ];
  return {
    titulo: `Parto · ${cerda.caravana}`, codigo: await codigoDe("farrowing_events", String(j.id)),
    mensaje: `${d.vivos} vivos${d.muertos ? ` · ${d.muertos} muertos` : ""}${d.momificados ? ` · ${d.momificados} momificados` : ""} (${total} en total). Se programaron las tareas de la camada.`,
    avisos: avisos.length ? avisos : undefined,
  };
}

const CAUSAS: Record<string, string> = { WEAKNESS: "debilidad", CRUSHING: "aplastamiento", DIARRHEA: "diarrea", DEFICIENT: "deficiente", DISEASE: "enfermedad", SHELTER: "frío / abrigo", HYPOTHERMIA: "hipotermia", ACCIDENT: "accidente", CONGENITAL: "defecto congénito", ELIMINATED: "eliminado", OTHER: "otra causa" };
async function muerte(q: Quien, d: z.infer<typeof ESQUEMAS.muerte>): Promise<Respuesta> {
  permiso(q, "maternidad.lechones.crear", "muertes de lechones"); noFutura(d.fecha);
  const c = await camada(q, d.farrowingId);
  const j = await llamar(postMuerte, { quantity: d.cantidad, cause: d.causa, deathDatetime: enParaguay(d.fecha), notes: d.nota }, d.farrowingId);
  const death = j.death as { id: string } | undefined;
  const stock = (j.updatedStock as { currentStock?: number } | undefined)?.currentStock;
  return {
    titulo: `${d.cantidad} lechón${d.cantidad === 1 ? "" : "es"} muerto${d.cantidad === 1 ? "" : "s"} · ${c.caravana}`, codigo: death ? await codigoDe("piglet_deaths", death.id) : null,
    mensaje: `Causa: ${CAUSAS[d.causa]}.${stock != null ? ` Quedan ${stock} lechones con la madre.` : ""}`,
  };
}

async function destete(q: Quien, d: z.infer<typeof ESQUEMAS.destete>): Promise<Respuesta> {
  permiso(q, "maternidad.destetes.crear", "destetes"); noFutura(d.fecha);
  const c = await camada(q, d.farrowingId);
  const j = await llamar(postDestete, {
    weaningDate: `${d.fecha}T12:00:00Z`, pigletsWeaned: d.destetados, totalLitterWeightKg: d.pesoTotal, sowDestination: d.destino,
    bodyConditionScore: d.condicion, notes: d.nota ? `${d.nota} (KurPorc Campo)` : "KurPorc Campo",
  }, d.farrowingId);
  const w = j.weaning as { id: string } | undefined;
  const lote = (j.nurseryBatch as { batchCode?: string } | undefined)?.batchCode;
  const prom = typeof j.avgPigletWeightKg === "number" ? j.avgPigletWeightKg : null;
  return {
    titulo: `Destete · ${c.caravana}`, codigo: w ? await codigoDe("weaning_events", w.id) : null,
    mensaje: `${d.destetados} lechones${prom ? ` · ${prom.toLocaleString("es-PY", { maximumFractionDigits: 2 })} kg promedio` : ""}${typeof j.lactationDays === "number" ? ` · ${j.lactationDays} días de lactancia` : ""}.${lote ? ` Van al lote ${lote} (Iniciación los tiene que recibir).` : ""}${d.destino === "GESTATION" ? " La madre vuelve a Gestación." : ""}`,
  };
}

// ─── Transferencias entre módulos (con aceptación de quien recibe) ─────────────────────────────────────────────
/** Aviso al celular de quien tiene que recibir (los asignados a Traslados en ese módulo, o todo el módulo). */
async function avisarEnvio(q: Quien, id: string) {
  const t = await prisma.transferenciaAnimal.findUnique({ where: { id }, select: { destino: true, origen: true, cantidad: true, categoria: true, sowId: true } });
  if (!t || !esModuloCampo(t.destino)) return;
  const sow = t.sowId ? await prisma.sow.findUnique({ where: { id: t.sowId }, select: { caravanaCode: true, identCode: true } }) : null;
  const que = sow ? `La cerda ${sow.caravanaCode || sow.identCode}` : `${t.cantidad} ${t.categoria === "LECHONES" ? "lechones" : "animales"}`;
  const destino = t.destino;
  after(() => avisarAlModulo(q.tenantId, destino, "Traslados", q.userId, { titulo: "Para recibir", cuerpo: `${que} viene de ${MODULOS_TRANSFERENCIA[t.origen as ModuloTransferencia]?.etiqueta ?? t.origen}. Recibila en Traslados.`, etiqueta: `traslado-${id}` }).catch(e => console.error("[aviso traslado]", e)));
}
async function trasladoEnviar(d: z.infer<typeof ESQUEMAS.traslado_enviar>, q?: Quien): Promise<Respuesta> {
  UUID.parse(d.id);
  const r = await enviarTransferencia(d.id, d.nota);
  if (!r.ok) throw new FallaCampo(r.error, 422);
  if (q) await avisarEnvio(q, d.id).catch(() => {});
  return { titulo: d.titulo ? `Enviada · ${d.titulo}` : "Transferencia enviada", codigo: await codigoDe("transferencias_animales", d.id), mensaje: "Queda «por recibir» en el módulo de destino hasta que la acepten." };
}
async function trasladoRecibir(d: z.infer<typeof ESQUEMAS.traslado_recibir>): Promise<Respuesta> {
  const r = await recibirTransferencia({ id: d.id, cantidadRecibida: d.cantidad, pesoRecibidoKg: d.peso ?? null, ubicacion: d.ubicacion ?? "", nota: d.nota ?? "" });
  if (!r.ok) throw new FallaCampo(r.error, 422);
  return { titulo: d.titulo ? `Recibida · ${d.titulo}` : "Transferencia recibida", codigo: await codigoDe("transferencias_animales", d.id), mensaje: d.ubicacion ? `Quedó en ${d.ubicacion}.` : undefined };
}
async function trasladoRechazar(d: z.infer<typeof ESQUEMAS.traslado_rechazar>): Promise<Respuesta> {
  const r = await rechazarTransferencia(d.id, d.motivo);
  if (!r.ok) throw new FallaCampo(r.error, 422);
  return { titulo: d.titulo ? `Rechazada · ${d.titulo}` : "Transferencia rechazada", codigo: await codigoDe("transferencias_animales", d.id), mensaje: `Motivo: ${d.motivo}` };
}
/** Gestación manda una reproductora a Maternidad sin esperar la orden automática (si ya tiene una orden, se envía esa). */
async function trasladoNuevo(q: Quien, d: z.infer<typeof ESQUEMAS.traslado_nuevo>): Promise<Respuesta> {
  if (!PERMISOS_MODULO.GESTACION.some(c => puede(q.permisos, c))) throw new FallaCampo("No tenés permiso para enviar desde Gestación.", 403);
  const cerda = await cerdaActiva(q, d.sowId);
  if ((await idsCamadasAbiertas(q.tenantId, d.sowId)).length) throw new FallaCampo(`La ${cerda.caravana} ya está en Maternidad con su camada.`, 409);
  const abierta = await prisma.transferenciaAnimal.findFirst({ where: { tenantId: q.tenantId, sowId: d.sowId, destino: "MATERNIDAD", estado: { in: ["ORDEN", "EN_CAMINO"] } }, select: { id: true, estado: true } });
  if (abierta?.estado === "EN_CAMINO") throw new FallaCampo(`La ${cerda.caravana} ya fue enviada: falta que Maternidad la reciba.`, 409);
  if (abierta) return trasladoEnviar({ id: abierta.id, nota: d.nota, titulo: cerda.caravana }, q);
  const estado = (await getGestacionStates(q.tenantId)).find(s => s.sowId === d.sowId);
  const t = await prisma.transferenciaAnimal.create({
    data: { tenantId: q.tenantId, origen: "GESTACION", destino: "MATERNIDAD", categoria: "REPRODUCTORAS", estado: "EN_CAMINO", cantidad: 1, sowId: d.sowId,
      motivo: `Enviada a Maternidad desde KurPorc Campo${estado && estado.estado !== "DISPONIBLE" ? ` · día ${estado.diasDesdeServ} de gestación` : ""}`,
      creadaPor: q.userId, enviadaPor: q.userId, enviadaEn: new Date(), nota: d.nota || null },
    select: { id: true },
  });
  await avisarEnvio(q, t.id).catch(() => {});
  return {
    titulo: `Enviada a Maternidad · ${cerda.caravana}`, codigo: await codigoDe("transferencias_animales", t.id),
    mensaje: "Queda «por recibir» en Maternidad hasta que la acepten.",
    avisos: estado && estado.estado !== "DISPONIBLE" ? undefined : ["Esta cerda no figura servida ni preñada: revisá que sea la correcta."],
  };
}
