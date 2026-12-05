"use server";
// Operaciones · corregir una carga por su número: valida, aplica los recálculos y deja el historial (quién, cuándo, antes,
// después y motivo) en la operación y en la auditoría.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import prisma from "@/lib/db/prisma";
import { conActor } from "@/lib/db/actor";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { DEFINICIONES, ErrorCorreccion } from "@/lib/operaciones/tipos";
import { formatoNumero, puedeCorregir } from "@/lib/operaciones/servicio";

const schema = z.object({
  numero: z.number().int().positive(),
  valores: z.record(z.string()),
  motivo: z.string().trim().min(5, "Escribí el motivo (al menos 5 letras).").max(300),
});

export async function corregirOperacion(datos: z.input<typeof schema>): Promise<{ ok: true; cambios: number } | { ok: false; error: string }> {
  try {
    const d = schema.parse(datos);
    const [session, permisos] = await Promise.all([getSession(), getPermisos()]);
    if (!session || !permisos) return { ok: false, error: "No tenés permiso para hacer esto." };
    const org = permisos.organizacionId;
    const op = await prisma.operacion.findUnique({ where: { organizacionId_numero: { organizacionId: org, numero: d.numero } } });
    if (!op) return { ok: false, error: "Esa operación no existe." };
    const def = DEFINICIONES[op.tabla];
    if (!def?.aplicar) return { ok: false, error: "Este tipo de operación se corrige anulándola en su módulo y cargándola de nuevo." };
    if (!puedeCorregir(permisos, def.grupo)) return { ok: false, error: "No tenés permiso para corregir esta operación." };
    const cambios = await conActor(session.user.id, async tx => {
      const c = await def.aplicar!(tx, op.registroId, d.valores);
      if (!c.length) return c;
      await tx.operacionCambio.createMany({ data: c.map(x => ({ operacionId: op.id, campo: x.campo, antes: x.antes, despues: x.despues, motivo: d.motivo, usuarioId: session.user.id })) });
      await tx.auditoria.create({ data: { organizacionId: org, accion: "CORRECCION_DATOS", entidad: op.tabla, entidadId: op.registroId, actorId: session.user.id,
        detalle: { operacion: formatoNumero(op.numero), tipo: op.tipo, motivo: d.motivo, cambios: c } } as never });
      return c;
    });
    if (!cambios.length) return { ok: false, error: "No cambiaste ningún dato." };
    revalidatePath("/", "layout");
    return { ok: true, cambios: cambios.length };
  } catch (e) {
    if (e instanceof ErrorCorreccion) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Datos inválidos" };
    const msg = e instanceof Error ? e.message : "";
    const m = /(El mes \d+ está cerrado[^\n"]*|Un movimiento anulado no se modifica|La categoría no corresponde[^\n"]*)/.exec(msg);
    if (m) return { ok: false, error: m[1] };
    console.error("[operaciones]", e);
    return { ok: false, error: "No se pudo guardar la corrección. Probá de nuevo." };
  }
}
