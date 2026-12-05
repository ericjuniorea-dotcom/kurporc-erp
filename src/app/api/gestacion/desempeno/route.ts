// Gestación · Central de análisis → Desempeño de la gestación entre dos fechas. Solo lectura.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { desempenoGestacion } from "@/lib/gestacion/desempeno";

export const dynamic = "force-dynamic";
const fecha = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null);

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["gestacion.servicios.ver", "gestacion.diagnosticos.ver", "plantel.animales.ver"])) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const desde = fecha(p.get("desde")), hasta = fecha(p.get("hasta"));
  if (!desde || !hasta || desde > hasta) return NextResponse.json({ error: "Elegí la fecha desde y hasta." }, { status: 400 });
  const agrupar = (["genetica", "parto", "reproductor"] as const).find(x => x === p.get("agrupar")) ?? "";
  const r = await desempenoGestacion(session.user.tenantId, { desde, hasta: new Date(hasta.getTime() + 86_400_000), genetica: p.get("genetica") || undefined, agrupar });
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
