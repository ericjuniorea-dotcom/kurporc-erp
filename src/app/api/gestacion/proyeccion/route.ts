// Gestación · Central de análisis → Proyecciones de producción. Solo lectura.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { proyeccionProduccion } from "@/lib/gestacion/proyeccion";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["gestacion.servicios.ver", "gestacion.diagnosticos.ver", "plantel.animales.ver"])) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  return NextResponse.json(await proyeccionProduccion(session.user.tenantId, 26), { headers: { "Cache-Control": "no-store" } });
}
