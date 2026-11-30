// Historial de la cerda (ficha → Historial): eventos con ciclo, fecha, cantidad y complemento. Solo lectura.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { historialCerda } from "@/lib/plantel/historial-cerda";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["plantel.animales.ver", "gestacion.servicios.ver", "maternidad.partos.ver", "sanidad.aplicaciones.ver", "destete.lotes.ver"])) return NextResponse.json({ error: "No tenés permiso para ver esto" }, { status: 403 });
  const filas = await historialCerda(session.user.tenantId, id);
  if (!filas) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  return NextResponse.json({ filas }, { headers: { "Cache-Control": "no-store" } });
}
