"use server";
// Dashboard personalizable: guardar lo que eligió la persona, o volver a lo que elige la mayoría.
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { BLOQUES, KPIS_ELEGIBLES } from "@/lib/indicadores/tablero-opciones";

export async function guardarTablero(entrada: { kpis: string[]; bloques: string[] }) {
  const session = await getSession();
  if (!session || session.modoPlataforma) return { error: "No autorizado." };
  const kpis = [...new Set(entrada.kpis)].filter(k => (KPIS_ELEGIBLES as readonly string[]).includes(k)).slice(0, 24);
  const bloques = [...new Set(entrada.bloques)].filter(b => BLOQUES.some(x => x.clave === b));
  const clave = { usuarioId: session.user.id, organizacionId: session.user.tenantId };
  try { await prisma.tableroPreferencia.upsert({ where: { usuarioId_organizacionId: clave }, create: { ...clave, kpis, bloques }, update: { kpis, bloques } }); }
  catch { return { error: "Todavía no se puede guardar: falta una actualización de la base. Probá más tarde." }; }
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function restablecerTablero() {
  const session = await getSession();
  if (!session || session.modoPlataforma) return { error: "No autorizado." };
  await prisma.tableroPreferencia.deleteMany({ where: { usuarioId: session.user.id, organizacionId: session.user.tenantId } }).catch(() => null);
  revalidatePath("/dashboard");
  return { ok: true };
}
