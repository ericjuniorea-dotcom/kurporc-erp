// KurPorc Campo · transferencias del módulo: órdenes para enviar (salen de acá), lo que está por recibir (llega acá)
// y lo resuelto en la última semana. Es el mismo panel que la web.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import { panelTransferencias } from "@/app/acciones/transferencias";
import { esModuloCampo } from "@/lib/campo/hoy";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const modulo = req.nextUrl.searchParams.get("modulo");
  if (!esModuloCampo(modulo)) return NextResponse.json({ error: "Módulo inválido." }, { status: 400 });
  try {
    return NextResponse.json(await panelTransferencias(modulo), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message.replace(/^•/, "") : "No se pudo cargar." }, { status: 500 });
  }
}
