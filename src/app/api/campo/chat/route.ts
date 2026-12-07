// KurPorc Campo · chat.
//   GET  ?canal=X&desde=ISO → mensajes del canal (los últimos 80, o los posteriores a «desde») y lo marca leído.
//   GET  (sin canal)        → los canales que ve la persona, con el último mensaje y cuántos sin leer.
//   POST {id, canal, texto} → manda un mensaje (el id lo genera el celular: si llega dos veces no se repite).
import { NextRequest, NextResponse, after } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import prisma from "@/lib/db/prisma";
import { avisarMensaje, canalesDe, ETIQUETA_CANAL, type Canal, type MensajeChat } from "@/lib/campo/chat";

export const dynamic = "force-dynamic";

async function contexto() {
  const session = await getSession();
  if (!session) return null;
  const canales = canalesDe(await getPermisos());
  return { org: session.user.tenantId, yo: session.user.id, nombre: session.user.name ?? "", plataforma: !!session.modoPlataforma, canales };
}

async function nombres(ids: string[]) {
  const us = await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true, nombres: true, apellidos: true } });
  return new Map(us.map(u => [u.id, [u.nombres, u.apellidos].filter(Boolean).join(" ") || u.name]));
}

/** El rol de cada persona en la granja: el cargo que le puso el administrador, o el nombre de su rol. */
async function roles(org: string, ids: string[]) {
  const ms = await prisma.miembro.findMany({
    where: { organizacionId: org, userId: { in: [...new Set(ids)] } },
    select: { userId: true, cargo: true, esPropietario: true, rol: { select: { nombre: true } } },
  });
  const prolijo = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s); // "JEFE DE PRODUCCION" → "Jefe de produccion"
  return new Map(ms.map(m => [m.userId, prolijo(m.cargo?.trim() || m.rol?.nombre || (m.esPropietario ? "Administrador General" : ""))]));
}

export async function GET(req: NextRequest) {
  const c = await contexto();
  if (!c) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const canal = req.nextUrl.searchParams.get("canal") as Canal | null;

  if (!canal) {
    const leidos = await prisma.chatLeido.findMany({ where: { organizacionId: c.org, usuarioId: c.yo } });
    const hasta = new Map(leidos.map(l => [l.canal, l.leidoHasta]));
    const filas = await Promise.all(c.canales.map(async k => {
      const [ultimo, sinLeer] = await Promise.all([
        prisma.chatMensaje.findFirst({ where: { organizacionId: c.org, canal: k }, orderBy: { createdAt: "desc" } }),
        prisma.chatMensaje.count({ where: { organizacionId: c.org, canal: k, usuarioId: { not: c.yo }, ...(hasta.has(k) ? { createdAt: { gt: hasta.get(k)! } } : {}) } }),
      ]);
      return { k, ultimo, sinLeer };
    }));
    const ns = await nombres(filas.flatMap(f => (f.ultimo ? [f.ultimo.usuarioId] : [])));
    return NextResponse.json({
      canales: filas.map(f => ({
        canal: f.k, etiqueta: ETIQUETA_CANAL(f.k), sinLeer: f.sinLeer,
        ultimo: f.ultimo ? { autor: f.ultimo.usuarioId === c.yo ? "Vos" : (ns.get(f.ultimo.usuarioId) ?? "—").split(" ")[0], texto: f.ultimo.texto, at: f.ultimo.createdAt.toISOString() } : null,
      })),
    });
  }

  if (!c.canales.includes(canal)) return NextResponse.json({ error: "No tenés acceso a este canal." }, { status: 403 });
  const desde = req.nextUrl.searchParams.get("desde");
  const fecha = desde ? new Date(desde) : null;
  const ms = await prisma.chatMensaje.findMany({
    where: { organizacionId: c.org, canal, ...(fecha && !isNaN(+fecha) ? { createdAt: { gt: fecha } } : {}) },
    orderBy: { createdAt: "desc" }, take: 80,
  });
  ms.reverse();
  const [ns, rs] = await Promise.all([nombres(ms.map(m => m.usuarioId)), roles(c.org, ms.map(m => m.usuarioId))]);
  if (!c.plataforma) {
    const ahora = new Date();
    await prisma.chatLeido.upsert({
      where: { organizacionId_usuarioId_canal: { organizacionId: c.org, usuarioId: c.yo, canal } },
      create: { organizacionId: c.org, usuarioId: c.yo, canal, leidoHasta: ahora }, update: { leidoHasta: ahora },
    });
  }
  const mensajes: MensajeChat[] = ms.map(m => ({ id: m.id, canal, autor: ns.get(m.usuarioId) ?? "Usuario dado de baja", rol: rs.get(m.usuarioId) || undefined, autorId: m.usuarioId, yo: m.usuarioId === c.yo, texto: m.texto, at: m.createdAt.toISOString() }));
  return NextResponse.json({ mensajes });
}

const nuevo = z.object({ id: z.string().uuid(), canal: z.string(), texto: z.string().trim().min(1, "Escribí un mensaje.").max(2000, "El mensaje es muy largo (máximo 2.000 letras).") });

export async function POST(req: NextRequest) {
  const c = await contexto();
  if (!c) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (c.plataforma) return NextResponse.json({ error: "Modo solo lectura." }, { status: 403 });
  const p = nuevo.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Mensaje inválido." }, { status: 400 });
  const canal = p.data.canal as Canal;
  if (!c.canales.includes(canal)) return NextResponse.json({ error: "No tenés acceso a este canal." }, { status: 403 });
  try {
    const m = await prisma.chatMensaje.create({ data: { id: p.data.id, organizacionId: c.org, canal, usuarioId: c.yo, texto: p.data.texto } });
    after(() => avisarMensaje(c.org, canal, c.yo, c.nombre, m.texto).catch(e => console.error("[chat aviso]", e)));
    return NextResponse.json({ id: m.id, at: m.createdAt.toISOString() });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const m = await prisma.chatMensaje.findUnique({ where: { id: p.data.id } });
      if (m && m.usuarioId === c.yo) return NextResponse.json({ id: m.id, at: m.createdAt.toISOString() });
    }
    throw e;
  }
}
