// Repetición de celo de una cerda servida: una sola por servicio, la cerda queda vacía y el diagnóstico de ese
// servicio se da por hecho. La usan Gestación → Ingreso de datos y KurPorc Campo.
import "server-only";
import prisma from "@/lib/db/prisma";

const fechaTxt = (d: Date) => d.toISOString().slice(0, 10).split("-").reverse().join("/");

export type ResultadoRepeticion =
  | { ok: true; id: string; servicioId: string; caravana: string }
  | { ok: false; error: string; status: number };

export async function registrarRepeticion(tenantId: string, userId: string | undefined,
  d: { sowId: string; serviceEventId?: string | null; fechaIso: string; causa?: string | null }): Promise<ResultadoRepeticion> {
  const cerda = await prisma.sow.findFirst({ where: { id: d.sowId, tenantId }, select: { id: true, identCode: true, caravanaCode: true } });
  if (!cerda) return { ok: false, error: "Esa cerda no es de tu granja.", status: 404 };
  const hoyIso = new Date().toISOString().slice(0, 10);
  if (d.fechaIso > hoyIso) return { ok: false, error: "La fecha de la repetición no puede ser futura.", status: 400 };
  const detDate = new Date(`${d.fechaIso}T12:00:00Z`);

  // El servicio que repitió: el indicado o, si no vino, el último servicio de la cerda
  const servicio = d.serviceEventId
    ? await prisma.serviceEvent.findFirst({ where: { id: d.serviceEventId, tenantId, sowId: d.sowId }, select: { id: true, serviceDate: true } })
    : await prisma.serviceEvent.findFirst({ where: { tenantId, sowId: d.sowId }, orderBy: { serviceDate: "desc" }, select: { id: true, serviceDate: true } });
  if (!servicio) return { ok: false, error: "Esta cerda no tiene un servicio para marcar como repetido.", status: 400 };
  if (d.fechaIso < servicio.serviceDate.toISOString().slice(0, 10)) {
    return { ok: false, error: `La repetición no puede ser anterior al servicio (${fechaTxt(servicio.serviceDate)}).`, status: 400 };
  }
  const ya = await prisma.heatRepeat.findFirst({ where: { tenantId, serviceEventId: servicio.id }, select: { repeatDate: true } });
  if (ya) return { ok: false, error: `La repetición de este servicio ya está registrada (${fechaTxt(ya.repeatDate)}).`, status: 409 };

  const rep = await prisma.heatRepeat.create({
    data: { tenantId, sowId: d.sowId, serviceEventId: servicio.id, repeatDate: detDate, cause: d.causa || "Repetición de celo confirmada", employeeId: userId ?? undefined },
    select: { id: true },
  });
  await prisma.sow.update({ where: { id: d.sowId }, data: { plantelState: "EMPTY" } }).catch(() => {});

  // La repetición es un diagnóstico implícito: la tarea de diagnóstico de ese servicio queda hecha
  const tarea = await prisma.task.findFirst({ where: { tenantId, disparador: `servicio-${servicio.id}-diagnostico` }, select: { id: true } });
  if (tarea) {
    await prisma.task.update({ where: { id: tarea.id }, data: { fechaCompletada: detDate, prioridad: "completada", notas: `Repetición de celo detectada${d.causa ? ` — ${d.causa}` : ""}` } }).catch(() => {});
  }
  return { ok: true, id: rep.id, servicioId: servicio.id, caravana: cerda.caravanaCode || cerda.identCode };
}
