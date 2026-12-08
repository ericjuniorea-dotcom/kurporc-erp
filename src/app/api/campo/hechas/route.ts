// KurPorc Campo · «Hechas»: lo cargado hoy según la base (desde cualquier celular, la web o el bot), no solo lo que
// guardó este celular. ?quien=mias (lo mío) o ?quien=todas (toda la granja).
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { operacionesDeHoy } from "@/lib/operaciones/servicio";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const permisos = await getPermisos();
  if (!permisos) return NextResponse.json({ filas: [] });
  const todas = req.nextUrl.searchParams.get("quien") === "todas";
  const filas = await operacionesDeHoy(session.user.tenantId, permisos, todas ? null : session.user.id);
  return NextResponse.json({ filas: filas.map(f => ({ codigo: f.codigo, numero: f.numero, titulo: f.titulo, detalle: f.detalle, modulo: f.modulo, quien: f.quien, cargada: f.cargada, anulada: f.anulada })) }, { headers: { "Cache-Control": "no-store" } });
}
