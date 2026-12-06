// KurPorc Campo · aviso de prueba a los celulares del usuario.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { avisarUsuario } from "@/lib/campo/push";

export const dynamic = "force-dynamic";
export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const n = await avisarUsuario(session.user.tenantId, session.user.id, { titulo: "KurPorc Campo", cuerpo: "Los avisos funcionan en este celular.", url: "/campo", etiqueta: "prueba" });
  return n ? NextResponse.json({ ok: true, enviados: n }) : NextResponse.json({ error: "Este celular no está suscripto a los avisos." }, { status: 404 });
}
