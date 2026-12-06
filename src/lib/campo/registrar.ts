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
};
export type TipoCarga = keyof typeof ESQUEMAS;

export async function registrarCarga(q: Quien, tipo: TipoCarga, datos: unknown): Promise<Respuesta> {
  const p = ESQUEMAS[tipo].safeParse(datos);
  if (!p.success) throw new FallaCampo(p.error.issues[0]?.message ?? "Datos incompletos.");
  switch (tipo) {
    case "celo": return celo(q, p.data as z.infer<typeof ESQUEMAS.celo>);
    case "servicio": return servicio(q, p.data as z.infer<typeof ESQUEMAS.servicio>);
    case "vacuna": return vacuna(q, p.data as z.infer<typeof ESQUEMAS.vacuna>);
    case "alimento": return alimento(q, p.data as z.infer<typeof ESQUEMAS.alimento>);
    case "tarea": return tarea(q, p.data as z.infer<typeof ESQUEMAS.tarea>);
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
