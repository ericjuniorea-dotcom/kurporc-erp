// Aplicar una vacuna programada (evento de vacunación): descuenta el frasco del botiquín si se eligió, registra la
// aplicación y marca el evento como aplicado. La usan Sanidad (web) y KurPorc Campo.
import "server-only";
import prisma from "@/lib/db/prisma";
import { invalidateInventario } from "@/lib/cache";
import { codigoDe } from "@/lib/operaciones/servicio";

export type DatosAplicacion = { loteVacunaId?: string | null; dosisAplicadas: number; responsable: string; fechaAplicacion?: string | null; observaciones?: string | null };
export type ResultadoAplicacion = { ok: true; id: string; codigo: string | null; vacuna: string; a: string } | { ok: false; error: string; status: number };

export async function aplicarVacuna(tenantId: string, userId: string, eventoId: string, d: DatosAplicacion): Promise<ResultadoAplicacion> {
  if (!d.dosisAplicadas || d.dosisAplicadas <= 0 || !d.responsable) return { ok: false, error: "Faltan las dosis o quién aplicó.", status: 400 };
  const evento = await prisma.eventoVacunacion.findFirst({ where: { id: eventoId, tenantId }, include: { vacuna: { select: { nombre: true } } } });
  if (!evento) return { ok: false, error: "Esa vacunación programada no existe.", status: 404 };
  if (evento.estado === "aplicado") return { ok: false, error: "Esta vacuna ya figura como aplicada.", status: 409 };
  const fechaApp = d.fechaAplicacion ? new Date(d.fechaAplicacion) : new Date();

  if (d.loteVacunaId) {
    const lote = await prisma.loteInventario.findFirst({ where: { id: d.loteVacunaId, tenantId } });
    if (!lote) return { ok: false, error: "Ese frasco o lote no existe.", status: 404 };
    if (lote.fechaVencimiento < new Date()) return { ok: false, error: "El lote de vacuna está vencido. No se puede aplicar.", status: 422 };
    if (Number(lote.cantidadActual) < d.dosisAplicadas) return { ok: false, error: `Stock insuficiente. Disponible: ${Number(lote.cantidadActual)} dosis.`, status: 422 };
    await prisma.loteInventario.update({ where: { id: d.loteVacunaId }, data: { cantidadActual: { decrement: d.dosisAplicadas }, abierto: true } });
    await prisma.movimientoInventario.create({
      data: { tenantId, productoId: evento.vacunaId, loteId: d.loteVacunaId, tipo: "SALIDA", cantidad: d.dosisAplicadas, origen: "VACUNACION", referenciaId: evento.id, usuarioId: userId, nota: `Aplicó: ${d.responsable}` },
    });
  }

  const [aplicacion] = await Promise.all([
    prisma.aplicacionVacuna.create({
      data: { tenantId, eventoId: evento.id, loteVacunaId: d.loteVacunaId || undefined, vacunaId: evento.vacunaId, dosisAplicadas: d.dosisAplicadas, fechaAplicacion: fechaApp, responsable: d.responsable, observaciones: d.observaciones ?? undefined },
      select: { id: true },
    }),
    prisma.eventoVacunacion.update({ where: { id: evento.id }, data: { estado: "aplicado", updatedAt: new Date() } }),
  ]);
  if (d.loteVacunaId) invalidateInventario(tenantId);
  return { ok: true, id: aplicacion.id, codigo: await codigoDe("aplicaciones_vacunas", aplicacion.id), vacuna: evento.vacuna.nombre, a: evento.targetLabel ?? evento.sector };
}
