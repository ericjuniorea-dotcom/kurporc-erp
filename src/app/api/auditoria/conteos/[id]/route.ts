// Auditoría · un conteo.
//   GET   → el conteo con sus renglones y diferencias (a ciegas: quien cuenta no ve lo esperado mientras está abierto).
//   PATCH {itemId, contado, nota?} → anota lo contado (cualquiera de la granja, mientras esté abierto).
//   POST  {accion: "extra", etiqueta, nota?} → un animal que está en el galpón y no en el sistema.
//   POST  {accion: "cerrar"} → cierra (Administrador General o jefe): queda el acta y no se modifica más.
//   POST  {accion: "resolver", itemId, op} → anota la operación que explica una diferencia.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import prisma from "@/lib/db/prisma";
import { detalleConteo, puedeDirigir, resumirConteo } from "@/lib/auditoria/conteo";
import { registrarAuditoria } from "@/lib/seguridad/auditoria";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function contexto() {
  const session = await getSession();
  if (!session) return null;
  const permisos = await getPermisos();
  if (!permisos) return null;
  return { session, org: session.user.tenantId, yo: session.user.id, dirige: puedeDirigir(permisos), lectura: !!session.modoPlataforma };
}
async function abierto(org: string, id: string) {
  const c = await prisma.conteoGranja.findFirst({ where: { id, organizacionId: org }, select: { id: true, estado: true, numero: true } });
  if (!c) return { error: NextResponse.json({ error: "Ese conteo no existe." }, { status: 404 }) };
  return { c };
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const x = await contexto();
  if (!x) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const d = await detalleConteo(x.org, (await params).id, x.dirige);
  return d ? NextResponse.json({ ...d, dirige: x.dirige }, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "Ese conteo no existe." }, { status: 404 });
}

const anotar = z.object({ itemId: z.string().uuid(), contado: z.number().int().min(0).max(100_000).nullable(), nota: z.string().trim().max(300).optional() });

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const x = await contexto();
  if (!x) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (x.lectura) return NextResponse.json({ error: "Modo solo lectura." }, { status: 403 });
  const a = await abierto(x.org, (await params).id);
  if (a.error) return a.error;
  if (a.c.estado !== "ABIERTO") return NextResponse.json({ error: "El conteo ya está cerrado." }, { status: 409 });
  const p = anotar.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Dato inválido." }, { status: 400 });
  const r = await prisma.conteoGranjaItem.updateMany({
    where: { id: p.data.itemId, conteoId: a.c.id },
    data: { contado: p.data.contado, ...(p.data.nota !== undefined ? { nota: p.data.nota || null } : {}), contadoPor: p.data.contado === null ? null : x.yo, contadoEn: p.data.contado === null ? null : new Date() },
  });
  return r.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Ese renglón no es de este conteo." }, { status: 404 });
}

const accion = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("extra"), etiqueta: z.string().trim().min(1, "Escribí la caravana.").max(40), nota: z.string().trim().max(300).optional() }),
  z.object({ accion: z.literal("cerrar") }),
  z.object({ accion: z.literal("resolver"), itemId: z.string().uuid(), op: z.number().int().positive().nullable() }),
]);

export async function POST(req: NextRequest, { params }: Ctx) {
  const x = await contexto();
  if (!x) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (x.lectura) return NextResponse.json({ error: "Modo solo lectura." }, { status: 403 });
  const a = await abierto(x.org, (await params).id);
  if (a.error) return a.error;
  const p = accion.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Dato inválido." }, { status: 400 });
  const d = p.data;

  if (d.accion === "extra") {
    if (a.c.estado !== "ABIERTO") return NextResponse.json({ error: "El conteo ya está cerrado." }, { status: 409 });
    await prisma.conteoGranjaItem.create({ data: { conteoId: a.c.id, tipo: "EXTRA", etiqueta: d.etiqueta, detalle: "No está en el sistema", orden: 20_000, esperado: 0, contado: 1, nota: d.nota || null, contadoPor: x.yo, contadoEn: new Date() } });
    return NextResponse.json({ ok: true });
  }
  if (d.accion === "resolver") {
    if (!x.dirige) return NextResponse.json({ error: "Lo resuelve el Administrador General o el jefe." }, { status: 403 });
    if (d.op) {
      const op = await prisma.operacion.findFirst({ where: { organizacionId: x.org, numero: d.op }, select: { id: true } });
      if (!op) return NextResponse.json({ error: `No existe la operación OP-${String(d.op).padStart(6, "0")}.` }, { status: 404 });
    }
    await prisma.conteoGranjaItem.updateMany({ where: { id: d.itemId, conteoId: a.c.id }, data: { resueltoOp: d.op } });
    return NextResponse.json({ ok: true });
  }
  // cerrar
  if (!x.dirige) return NextResponse.json({ error: "Cierra el conteo el Administrador General o el jefe." }, { status: 403 });
  if (a.c.estado !== "ABIERTO") return NextResponse.json({ error: "El conteo ya está cerrado." }, { status: 409 });
  const items = await prisma.conteoGranjaItem.findMany({ where: { conteoId: a.c.id }, select: { tipo: true, etiqueta: true, esperado: true, contado: true } });
  const resumen = resumirConteo(items);
  await prisma.conteoGranja.update({ where: { id: a.c.id }, data: { estado: "CERRADO", cerradoPor: x.yo, cerradoEn: new Date(), resumen } });
  await registrarAuditoria("CONTEO_CERRADO", "conteo_granja", a.c.id, { numero: a.c.numero, ...resumen }, { actorId: x.yo, organizacionId: x.org });
  return NextResponse.json({ ok: true, resumen });
}
