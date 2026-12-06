export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { prisma } from "@/lib/db/prisma";
import { getPermisos, puede } from "@/lib/permisos/servidor";
import { registrarRepeticion } from "@/lib/gestacion/repeticion";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!puede(await getPermisos(), "gestacion.diagnosticos.crear")) {
    return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  }

  const { tenantId } = session.user;
  const body = await req.json();
  const {
    sowId, serviceEventId, fechaDeteccion, diasPostServicio,
    causaProbable, repiteServicio, nuevaFecha, reproductor, observaciones,
  } = body;

  if (!sowId) return NextResponse.json({ error: "sowId requerido" }, { status: 400 });

  // Fecha al mediodía UTC (se ve el mismo día en cualquier zona horaria)
  const hoyIso = new Date().toISOString().slice(0, 10);
  const fechaIso = typeof fechaDeteccion === "string" && /^\d{4}-\d{2}-\d{2}/.test(fechaDeteccion) ? fechaDeteccion.slice(0, 10) : hoyIso;
  const r = await registrarRepeticion(tenantId, session.user.id ?? undefined, { sowId, serviceEventId, fechaIso, causa: causaProbable });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });

  // Crear tarea de nuevo servicio si repite
  const sow = await prisma.sow.findUnique({ where: { id: sowId }, select: { identCode: true } });
  if (repiteServicio && nuevaFecha) {
    const fechaNuevo = new Date(nuevaFecha);
    await prisma.task.create({
      data: {
        tenantId,
        tipo:              "repeticion-celo",
        sector:            "gestacion",
        alcance:           "animal",
        titulo:            `Nuevo servicio — Cerda ${sow?.identCode ?? sowId}`,
        descripcion:       `Repetición de celo. Nuevo servicio programado${reproductor ? ` con ${reproductor}` : ""}.`,
        instrucciones:     causaProbable ? `Causa probable: ${causaProbable}` : undefined,
        prioridad:         "programada",
        fechaVencimiento:  fechaNuevo,
        animalId:          sowId,
        targetLabel:       `Cerda ${sow?.identCode ?? sowId}`,
        responsableNombre: "Encargado de Gestación",
        responsableKey:    "gestacion",
        generadaPor:       "repeticion-celo",
        disparador:        `rep-celo-${sowId}-${fechaNuevo.toISOString().slice(0, 10)}`,
      },
    }).catch(() => {});
  }

  return NextResponse.json({
    success: true,
    mensaje: repiteServicio
      ? "Repetición de celo registrada. Nuevo servicio programado."
      : "Repetición de celo registrada. Cerda en estado vacía.",
  });
}
