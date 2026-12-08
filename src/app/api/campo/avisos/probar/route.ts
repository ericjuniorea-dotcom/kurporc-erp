// KurPorc Campo · aviso de prueba a los celulares del usuario. Devuelve a cuántos llegó y, si falló, por qué.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { avisarUsuario } from "@/lib/campo/push";

export const dynamic = "force-dynamic";
export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const errores: string[] = [];
  const n = await avisarUsuario(session.user.tenantId, session.user.id, { titulo: "KurPorc", cuerpo: "Los avisos funcionan en este celular.", url: "/campo", etiqueta: "prueba" }, errores);
  if (n) return NextResponse.json({ ok: true, enviados: n });
  const quedan = await prisma.pushSuscripcion.count({ where: { organizacionId: session.user.tenantId, usuarioId: session.user.id } });
  return NextResponse.json({ error: errores[0] ?? (quedan ? "No se pudo enviar el aviso." : "Este celular no está suscripto a los avisos: tocá «Activar avisos».") }, { status: 404 });
}
