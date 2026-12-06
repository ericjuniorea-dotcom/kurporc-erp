export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puede } from "@/lib/permisos/servidor";
import { aplicarVacuna } from "@/lib/sanidad/aplicar-vacuna";

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!puede(await getPermisos(), "sanidad.aplicaciones.crear")) return NextResponse.json({ error: "No tenés permiso para esta acción", permiso: "sanidad.aplicaciones.crear" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const r = await aplicarVacuna(session.user.tenantId, session.user.id, params.id, {
    loteVacunaId: body.loteVacunaId, dosisAplicadas: Number(body.dosisAplicadas), responsable: body.responsable,
    fechaAplicacion: body.fechaAplicacion, observaciones: body.observaciones,
  });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ success: true, mensaje: "Vacunación registrada correctamente.", id: r.id, codigo: r.codigo });
}
