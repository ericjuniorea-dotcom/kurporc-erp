// KurPorc Campo · activar o desactivar los avisos en este celular.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { clavesPush } from "@/lib/campo/push";

export const dynamic = "force-dynamic";
const sub = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }) });

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  return NextResponse.json({ publica: (await clavesPush()).publica });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const p = sub.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Suscripción inválida." }, { status: 400 });
  const datos = { organizacionId: session.user.tenantId, usuarioId: session.user.id, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth, dispositivo: (req.headers.get("user-agent") ?? "").slice(0, 200) };
  await prisma.pushSuscripcion.upsert({ where: { endpoint: p.data.endpoint }, create: { endpoint: p.data.endpoint, ...datos }, update: datos });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const endpoint = String((await req.json().catch(() => ({})))?.endpoint ?? "");
  await prisma.pushSuscripcion.deleteMany({ where: { endpoint, usuarioId: session.user.id } });
  return NextResponse.json({ ok: true });
}
