// Auditoría · conteos. GET → los últimos conteos con su resumen. POST {modulo, ciego, nota?} → abre un conteo
// (foto del sistema). Abrir: el Administrador General o el jefe (quien reparte las tareas).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { abrirConteo, esModuloConteo, listarConteos, noContabilizados, puedeDirigir } from "@/lib/auditoria/conteo";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const permisos = await getPermisos();
  if (!permisos) return NextResponse.json({ error: "Sin acceso" }, { status: 403 });
  const [conteos, noCont] = await Promise.all([listarConteos(session.user.tenantId), noContabilizados(session.user.tenantId)]);
  return NextResponse.json({ conteos, noContabilizados: noCont, dirige: puedeDirigir(permisos) }, { headers: { "Cache-Control": "no-store" } });
}

const nuevo = z.object({ modulo: z.string(), ciego: z.boolean().default(true), nota: z.string().trim().max(300).optional() });

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (session.modoPlataforma || !puedeDirigir(await getPermisos())) return NextResponse.json({ error: "Abre los conteos el Administrador General o el jefe de producción." }, { status: 403 });
  const p = nuevo.safeParse(await req.json().catch(() => null));
  if (!p.success || !esModuloConteo(p.data.modulo)) return NextResponse.json({ error: "Elegí qué módulo contar." }, { status: 400 });
  try {
    const c = await abrirConteo(session.user.tenantId, session.user.id, p.data.modulo, p.data.ciego, p.data.nota);
    return NextResponse.json({ id: c.id, numero: c.numero });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo abrir el conteo." }, { status: 422 });
  }
}
