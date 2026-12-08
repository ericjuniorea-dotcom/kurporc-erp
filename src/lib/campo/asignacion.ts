// KurPorc Campo · reparto de tareas. El jefe de producción (quien tiene el permiso «Asignar tareas») decide quién hace
// cada tipo de tarea en cada módulo. En «Hoy»:
//   · el jefe ve todo, con a quién le toca cada tipo;
//   · el operador ve solo los tipos que le asignaron. Un tipo que todavía nadie tiene asignado lo ve todo el módulo,
//     para que ninguna tarea quede sin hacer mientras se termina de repartir.
import "server-only";
import prisma from "@/lib/db/prisma";
import { puede, type Permisos } from "@/lib/permisos/servidor";
import type { ModuloCampo, TareaCampo } from "./hoy";

export const GRUPOS_TAREA: TareaCampo["grupo"][] = ["Servicios y celos", "Diagnósticos", "Partos y destetes", "Vacunas", "Traslados", "Otras tareas"];
export const esJefe = (p: Permisos | null) => puede(p, "tareas.tareas.asignar");

/** Quiénes tienen asignado cada tipo de tarea del módulo (nombre corto para mostrar). */
export async function asignacionesDelModulo(organizacionId: string, modulo: ModuloCampo): Promise<Map<string, { id: string; nombre: string }[]>> {
  const xs = await prisma.campoAsignacion.findMany({ where: { organizacionId, modulo } }).catch(() => []);
  const us = xs.length ? await prisma.user.findMany({ where: { id: { in: [...new Set(xs.map(x => x.usuarioId))] } }, select: { id: true, name: true, nombres: true } }) : [];
  const nombre = new Map(us.map(u => [u.id, (u.nombres || u.name).split(" ")[0]]));
  const m = new Map<string, { id: string; nombre: string }[]>();
  for (const x of xs) m.set(x.grupo, [...(m.get(x.grupo) ?? []), { id: x.usuarioId, nombre: nombre.get(x.usuarioId) ?? "—" }]);
  return m;
}

export type TareaAsignada = TareaCampo & { asignadaA?: string[] };

/** Deja solo lo que le toca a la persona (el jefe ve todo) y anota a quién le toca cada tarea. */
export async function filtrarPorAsignacion(organizacionId: string, modulo: ModuloCampo, usuarioId: string, permisos: Permisos | null, tareas: TareaCampo[]) {
  const asig = await asignacionesDelModulo(organizacionId, modulo);
  const jefe = esJefe(permisos);
  const visibles: TareaAsignada[] = [];
  for (const t of tareas) {
    const quienes = asig.get(t.grupo);
    if (!jefe && quienes?.length && !quienes.some(q => q.id === usuarioId)) continue;
    visibles.push(quienes?.length ? { ...t, asignadaA: quienes.map(q => q.nombre) } : t);
  }
  return { tareas: visibles, jefe, ocultas: tareas.length - visibles.length };
}

/**
 * Aviso al celular de quienes hacen ese tipo de tarea en el módulo: los asignados por el jefe o, si nadie la tiene
 * asignada, todos los del módulo. Nunca a quien la originó.
 */
export async function avisarAlModulo(organizacionId: string, modulo: ModuloCampo, grupo: TareaCampo["grupo"], excepto: string, aviso: { titulo: string; cuerpo: string; etiqueta?: string }) {
  const { integrantesDelCanal } = await import("./chat");
  const { avisarUsuario } = await import("./push");
  const asignados = (await asignacionesDelModulo(organizacionId, modulo)).get(grupo)?.map(a => a.id);
  const destinos = (asignados?.length ? asignados : await integrantesDelCanal(organizacionId, modulo)).filter(u => u !== excepto);
  await Promise.all(destinos.map(u => avisarUsuario(organizacionId, u, { ...aviso, url: "/campo" }).catch(() => 0)));
}
