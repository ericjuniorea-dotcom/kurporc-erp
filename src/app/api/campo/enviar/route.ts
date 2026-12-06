// KurPorc Campo · recibe una carga del celular (en el momento o la que quedó guardada sin señal). La clave única hace
// que si el celular la manda dos veces (se cortó la señal antes de la respuesta) se guarde una sola: la segunda vez
// devuelve la misma respuesta.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { getPermisos } from "@/lib/permisos/servidor";
import { ESQUEMAS, FallaCampo, registrarCarga, type TipoCarga } from "@/lib/campo/registrar";

export const dynamic = "force-dynamic";
const cuerpo = z.object({ clave: z.string().uuid(), tipo: z.enum(Object.keys(ESQUEMAS) as [TipoCarga, ...TipoCarga[]]), datos: z.unknown() });

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Tu sesión se cerró: volvé a ingresar." }, { status: 401 });
  if (session.modoPlataforma) return NextResponse.json({ error: "En solo lectura no se puede cargar." }, { status: 403 });
  const p = cuerpo.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Carga incompleta." }, { status: 400 });
  const { clave, tipo, datos } = p.data;
  const tenantId = session.user.tenantId;

  // Reservar la clave; si ya existe, es un reenvío
  try {
    await prisma.campoEnvio.create({ data: { clave, organizacionId: tenantId, usuarioId: session.user.id, tipo } });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    const previo = await prisma.campoEnvio.findUnique({ where: { clave } });
    if (!previo || previo.organizacionId !== tenantId) return NextResponse.json({ error: "Carga inválida." }, { status: 400 });
    if (previo.estado === null) return NextResponse.json({ error: "Esta carga se está guardando. Probá en un momento.", enProceso: true }, { status: 409 });
    return NextResponse.json(previo.respuesta, { status: previo.estado });
  }

  try {
    const r = await registrarCarga({ tenantId, userId: session.user.id, nombre: session.user.name ?? "Operador", permisos: await getPermisos() }, tipo, datos);
    await prisma.campoEnvio.update({ where: { clave }, data: { estado: 200, respuesta: r } });
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof FallaCampo) {
      const r = { error: e.message };
      await prisma.campoEnvio.update({ where: { clave }, data: { estado: e.status, respuesta: r } });
      return NextResponse.json(r, { status: e.status });
    }
    // Falla inesperada: se libera la clave para que el celular pueda reintentar
    await prisma.campoEnvio.delete({ where: { clave } }).catch(() => {});
    console.error("[campo/enviar]", e);
    return NextResponse.json({ error: "No se pudo guardar. Probá de nuevo." }, { status: 500 });
  }
}
