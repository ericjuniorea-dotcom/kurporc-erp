// KurPorc Campo · celo detectado. Si la cerda estaba servida, es una repetición (queda vacía para volver a servirla);
// si no, queda anotado el celo para servirla. Las dos cargas reciben número de operación.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { getPermisos, puede } from "@/lib/permisos/servidor";
import { getGestacionStates } from "@/lib/gestacion/sow-state";
import { registrarRepeticion } from "@/lib/gestacion/repeticion";
import { codigoDe } from "@/lib/operaciones/servicio";

export const dynamic = "force-dynamic";
const esquema = z.object({ sowId: z.string().min(1).max(40), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), nota: z.string().max(300).optional() });

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puede(await getPermisos(), "gestacion.servicios.crear")) return NextResponse.json({ error: "No tenés permiso para cargar celos." }, { status: 403 });
  const p = esquema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Elegí la cerda y la fecha." }, { status: 400 });
  const { sowId, fecha, nota } = p.data;
  const tenantId = session.user.tenantId;
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date());
  if (fecha > hoy) return NextResponse.json({ error: "La fecha no puede ser futura." }, { status: 400 });
  const sow = await prisma.sow.findFirst({ where: { id: sowId, tenantId, isActive: true }, select: { id: true, caravanaCode: true, identCode: true } });
  if (!sow) return NextResponse.json({ error: "Esa cerda no está activa en tu granja." }, { status: 404 });
  const caravana = sow.caravanaCode || sow.identCode;

  const estado = (await getGestacionStates(tenantId)).find(s => s.sowId === sowId);
  if (estado && (estado.estado === "SERVIDA" || estado.estado === "PRENADA")) {
    const r = await registrarRepeticion(tenantId, session.user.id, { sowId, serviceEventId: estado.serviceEventId, fechaIso: fecha, causa: nota || "Celo detectado (KurPorc Campo)" });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json({ ok: true, repeticion: true, codigo: await codigoDe("heat_repeats", r.id),
      mensaje: `La ${caravana} repitió celo (día ${estado.diasDesdeServ} del servicio). Quedó vacía: servila ahora.` });
  }
  const ev = await prisma.animalEvent.create({
    data: { tenantId, sowId, eventType: "HEAT_OBSERVED", eventDate: new Date(`${fecha}T12:00:00Z`), description: nota ? `Celo observado · ${nota}` : "Celo observado",
      moduleSource: "GESTACION", userId: session.user.id },
    select: { id: true },
  });
  return NextResponse.json({ ok: true, repeticion: false, codigo: await codigoDe("animal_events", ev.id), mensaje: `Celo de la ${caravana} anotado. ¿La servís ahora?` });
}
