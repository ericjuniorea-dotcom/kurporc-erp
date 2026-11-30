// Finanzas · Costo de producción para la pantalla de Ventas: costo por lechón de cada lote de hoy y precios mínimos. Solo lectura.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { costoProduccion } from "@/lib/finanzas/costeo/costo-lechon";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["finanzas.costos.ver", "ventas.ventas.ver"])) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  const c = await costoProduccion(session.user.tenantId, 6);
  return NextResponse.json({
    lotes: Object.fromEntries(c.lotesHoy.map(l => [l.id, { costo: l.costoLechon, minimo: l.minimoCuotas }])),
    costoDia: c.indicadores.costo_dia_iniciacion, cuotaPorLechon: c.bases.cuotaPorLechon,
  }, { headers: { "Cache-Control": "no-store" } });
}
