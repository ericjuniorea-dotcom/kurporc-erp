// KurPorc Campo · Plantel: GET → resumen y todas las hembras con su estado.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { plantelHembras } from "@/lib/campo/plantel";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!(await getPermisos())) // cualquier integrante de la granja
    return NextResponse.json({ error: "No tenés permiso para ver el plantel." }, { status: 403 });
  return NextResponse.json(await plantelHembras(session.user.tenantId), { headers: { "Cache-Control": "no-store" } });
}
