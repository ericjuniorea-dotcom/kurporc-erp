// KurPorc Campo · orden de trabajo del día de un módulo.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { esModuloCampo, modulosDe, tareasDelDia } from "@/lib/campo/hoy";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const modulo = req.nextUrl.searchParams.get("modulo");
  if (!esModuloCampo(modulo) || !modulosDe(await getPermisos()).includes(modulo)) return NextResponse.json({ error: "No tenés acceso a ese módulo." }, { status: 403 });
  return NextResponse.json({ tareas: await tareasDelDia(session.user.tenantId, modulo) }, { headers: { "Cache-Control": "no-store" } });
}
