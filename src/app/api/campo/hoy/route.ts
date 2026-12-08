// KurPorc Campo · orden de trabajo del día de un módulo: solo lo que le toca a la persona (el jefe ve todo).
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { esModuloCampo, modulosDe, tareasDelDia } from "@/lib/campo/hoy";
import { filtrarPorAsignacion } from "@/lib/campo/asignacion";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const permisos = await getPermisos();
  const modulo = req.nextUrl.searchParams.get("modulo");
  if (!esModuloCampo(modulo) || !modulosDe(permisos).includes(modulo)) return NextResponse.json({ error: "No tenés acceso a ese módulo." }, { status: 403 });
  const todas = await tareasDelDia(session.user.tenantId, modulo);
  const r = await filtrarPorAsignacion(session.user.tenantId, modulo, session.user.id, permisos, todas);
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
