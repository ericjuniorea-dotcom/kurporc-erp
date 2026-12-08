// KurPorc Campo · Plantel: GET → resumen y todas las hembras con su estado; GET ?id= → la ficha de una hembra.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { fichaHembra, plantelHembras } from "@/lib/campo/plantel";

export const dynamic = "force-dynamic";
const PERMISOS_PLANTEL = ["plantel.animales.ver", "gestacion.servicios.ver", "maternidad.partos.ver"];

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), PERMISOS_PLANTEL)) return NextResponse.json({ error: "No tenés permiso para ver el plantel." }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const f = await fichaHembra(session.user.tenantId, id);
    return f ? NextResponse.json(f, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "No se encontró la hembra." }, { status: 404 });
  }
  return NextResponse.json(await plantelHembras(session.user.tenantId), { headers: { "Cache-Control": "no-store" } });
}
