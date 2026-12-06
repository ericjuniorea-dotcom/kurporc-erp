// KurPorc Campo · inseminación o monta. Cada dosis es una carga: la app dice cuál del ciclo es (1.ª de 3…).
// Quién sirvió queda solo: es el usuario que carga (así se mide la parición por operario).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { getPermisos, puede } from "@/lib/permisos/servidor";
import { createServiceEventForSow } from "@/lib/gestacion/create-service-event";
import { codigoDe } from "@/lib/operaciones/servicio";

export const dynamic = "force-dynamic";
const esquema = z.object({
  sowId: z.string().min(1).max(40), fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tipo: z.enum(["AI", "NATURAL_MOUNT"]), verraco: z.string().min(1, "Elegí el verraco o el semen.").max(60),
  dosis: z.string().max(60).optional(), peso: z.number().positive().max(500).optional(), nota: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puede(await getPermisos(), "gestacion.servicios.crear")) return NextResponse.json({ error: "No tenés permiso para cargar servicios." }, { status: 403 });
  const p = esquema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Datos incompletos." }, { status: 400 });
  const d = p.data;
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date());
  if (d.fecha > hoy) return NextResponse.json({ error: "La fecha no puede ser futura." }, { status: 400 });
  const tenantId = session.user.tenantId;
  if (!(await prisma.sow.findFirst({ where: { id: d.sowId, tenantId, isActive: true }, select: { id: true } }))) return NextResponse.json({ error: "Esa cerda no está activa en tu granja." }, { status: 404 });

  const r = await createServiceEventForSow(tenantId, session.user.id, {
    sowId: d.sowId, serviceDate: d.fecha, serviceType: d.tipo, boarCode: d.verraco, doseCode: d.dosis || undefined,
    currentWeightKg: d.peso, notes: d.nota ? `${d.nota} (KurPorc Campo)` : "KurPorc Campo",
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  const id = (r.event as { id: string }).id;
  const c = r.cicloInfo;
  return NextResponse.json({
    ok: true, codigo: await codigoDe("service_events", id),
    mensaje: `${c.numeroInseminacion}.ª ${d.tipo === "AI" ? "inseminación" : "monta"} de ${c.total} del ciclo.${c.numeroInseminacion < c.total ? " Repetí en unas 12 a 24 horas." : ""}`,
    avisos: [...(r.heatRepeatAlert ? ["Quedó anotada la repetición del servicio anterior."] : []), ...(r.doseExpiredAlert ? ["La dosis estaba vencida."] : [])],
  });
}
