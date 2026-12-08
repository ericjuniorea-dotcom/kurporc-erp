// KurPorc Campo · repartir tareas (solo el jefe de producción: permiso «Asignar tareas»).
//   GET  ?modulo=X → quiénes trabajan en el módulo y qué tipo de tarea tiene cada uno.
//   POST {modulo, grupo, usuarioId, asignado} → le da o le saca ese tipo de tarea.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { getPermisos, permisosDeMiembro } from "@/lib/permisos/servidor";
import { esModuloCampo, modulosDe, MODULOS_CAMPO } from "@/lib/campo/hoy";
import { esJefe, GRUPOS_TAREA } from "@/lib/campo/asignacion";

export const dynamic = "force-dynamic";

async function jefe() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "No autenticado" }, { status: 401 }) };
  if (session.modoPlataforma || !esJefe(await getPermisos())) return { error: NextResponse.json({ error: "Solo el jefe de producción reparte las tareas." }, { status: 403 }) };
  return { session };
}

export async function GET(req: NextRequest) {
  const j = await jefe();
  if (j.error) return j.error;
  const org = j.session.user.tenantId;
  const modulo = req.nextUrl.searchParams.get("modulo");
  if (!esModuloCampo(modulo)) return NextResponse.json({ error: "Módulo inválido." }, { status: 400 });
  const ms = await prisma.miembro.findMany({
    where: { organizacionId: org, estado: "ACTIVO" },
    select: { userId: true, cargo: true, esPropietario: true, rol: { select: { nombre: true } }, perfil: { select: { name: true, nombres: true, apellidos: true } } },
  });
  const delModulo = (await Promise.all(ms.map(async m => (modulosDe(await permisosDeMiembro(m.userId, org)).includes(modulo) ? m : null)))).filter((m): m is (typeof ms)[number] => !!m);
  const asig = await prisma.campoAsignacion.findMany({ where: { organizacionId: org, modulo } });
  return NextResponse.json({
    modulo, etiqueta: MODULOS_CAMPO[modulo].etiqueta, grupos: GRUPOS_TAREA,
    miembros: delModulo.map(m => ({
      id: m.userId,
      nombre: [m.perfil.nombres, m.perfil.apellidos].filter(Boolean).join(" ") || m.perfil.name,
      rol: m.cargo?.trim() || m.rol?.nombre || (m.esPropietario ? "Administrador General" : ""),
    })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    asignaciones: Object.fromEntries(GRUPOS_TAREA.map(g => [g, asig.filter(a => a.grupo === g).map(a => a.usuarioId)])),
  });
}

const cambio = z.object({ modulo: z.string(), grupo: z.enum(GRUPOS_TAREA as [string, ...string[]]), usuarioId: z.string().min(1).max(60), asignado: z.boolean() });

export async function POST(req: NextRequest) {
  const j = await jefe();
  if (j.error) return j.error;
  const org = j.session.user.tenantId;
  const p = cambio.safeParse(await req.json().catch(() => null));
  if (!p.success || !esModuloCampo(p.data.modulo)) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  const { modulo, grupo, usuarioId, asignado } = p.data;
  const miembro = await prisma.miembro.findUnique({ where: { organizacionId_userId: { organizacionId: org, userId: usuarioId } }, select: { estado: true } });
  if (!miembro || miembro.estado !== "ACTIVO") return NextResponse.json({ error: "Esa persona no está activa en la granja." }, { status: 404 });
  const clave = { organizacionId: org, modulo, grupo, usuarioId };
  if (asignado) await prisma.campoAsignacion.upsert({ where: { organizacionId_modulo_grupo_usuarioId: clave }, create: { ...clave, asignadoPor: j.session.user.id }, update: { asignadoPor: j.session.user.id } });
  else await prisma.campoAsignacion.deleteMany({ where: clave });
  return NextResponse.json({ ok: true });
}
