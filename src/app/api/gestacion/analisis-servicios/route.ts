// Gestación · Central de análisis → Análisis de servicios (por defecto, desde que arrancó la granja). Solo lectura.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { analisisServicios } from "@/lib/gestacion/analisis-servicios";

export const dynamic = "force-dynamic";
const fecha = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null);

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["gestacion.servicios.ver", "gestacion.diagnosticos.ver", "plantel.animales.ver"])) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const hasta = fecha(p.get("hasta")) ?? new Date();
  const periodo = (["semana", "mes", "trimestre", "anio"] as const).find(x => x === p.get("periodo")) ?? "mes";
  const num = (k: string) => (p.get(k) !== null && p.get(k) !== "" && Number.isFinite(Number(p.get(k))) ? Number(p.get(k)) : undefined);
  const r = await analisisServicios(session.user.tenantId, { desde: fecha(p.get("desde")) ?? undefined, hasta: new Date(hasta.getTime() + 86_400_000), genetica: p.get("genetica") || undefined, cicloMin: num("cicloMin"), cicloMax: num("cicloMax"), periodo });
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
