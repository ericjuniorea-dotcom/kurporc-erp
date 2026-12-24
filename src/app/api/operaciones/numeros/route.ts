// Números de operación de varios registros de una tabla, para mostrarlos en cualquier lista (OP-000123 → su detalle).
// POST { tabla, ids } → { numeros: { [registroId]: numero } }. Solo de la granja de quien consulta.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import prisma from "@/lib/db/prisma";

export const dynamic = "force-dynamic";
const cuerpo = z.object({ tabla: z.string().regex(/^[a-z_]{2,60}$/), ids: z.array(z.string().min(1).max(60)).max(1000) });

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!(await getPermisos())) return NextResponse.json({ error: "Sin acceso" }, { status: 403 });
  const p = cuerpo.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  const ids = [...new Set(p.data.ids)];
  const ops = ids.length ? await prisma.operacion.findMany({ where: { organizacionId: session.user.tenantId, tabla: p.data.tabla, registroId: { in: ids } }, select: { registroId: true, numero: true } }) : [];
  return NextResponse.json({ numeros: Object.fromEntries(ops.map(o => [o.registroId, o.numero])) });
}
