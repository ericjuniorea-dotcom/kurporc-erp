// Gestación · Central de análisis → Mapa de servicios (y previsión de partos). Solo lectura.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { mapaServicios } from "@/lib/gestacion/mapa-servicios";
import { accionesGestacion } from "@/lib/gestacion/acciones";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["gestacion.servicios.ver", "gestacion.diagnosticos.ver", "plantel.animales.ver"])) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  const meses = Math.min(24, Math.max(1, Number(req.nextUrl.searchParams.get("meses")) || 6));
  const agrupar = req.nextUrl.searchParams.get("agrupar") === "semana" ? "semana" : "mes";
  const hoy = new Date();
  const desde = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - (meses - 1), 1));
  const hasta = new Date(hoy.getTime() + 86_400_000);
  const [mapa, acciones] = await Promise.all([mapaServicios(session.user.tenantId, { desde, hasta, agrupar }), accionesGestacion(session.user.tenantId)]);
  const porTipo: Record<string, number> = {};
  for (const a of acciones) porTipo[a.tipo] = (porTipo[a.tipo] ?? 0) + 1;
  return NextResponse.json({ ...mapa, acciones: porTipo }, { headers: { "Cache-Control": "no-store" } });
}
