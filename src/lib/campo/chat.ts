// KurPorc Campo · chat de la granja. Canales: «Toda la granja» (todos los integrantes) y uno por módulo, que ven
// solo quienes trabajan en ese módulo. Los mensajes nuevos avisan al celular de los demás (Web Push).
import "server-only";
import prisma from "@/lib/db/prisma";
import { permisosDeMiembro, type Permisos } from "@/lib/permisos/servidor";
import { MODULOS_CAMPO, modulosDe, type ModuloCampo } from "@/lib/campo/hoy";
import { avisarUsuario } from "@/lib/campo/push";

export type Canal = "GENERAL" | ModuloCampo;
export const ETIQUETA_CANAL = (c: Canal) => (c === "GENERAL" ? "Toda la granja" : MODULOS_CAMPO[c].etiqueta);

export function canalesDe(p: Permisos | null): Canal[] {
  return ["GENERAL", ...modulosDe(p)];
}

export type MensajeChat = { id: string; canal: Canal; autor: string; rol?: string; autorId: string; yo: boolean; texto: string; at: string };

/** Integrantes activos de la granja que ven el canal. */
export async function integrantesDelCanal(organizacionId: string, canal: Canal): Promise<string[]> {
  const ms = await prisma.miembro.findMany({ where: { organizacionId, estado: "ACTIVO" }, select: { userId: true } });
  if (canal === "GENERAL") return ms.map(m => m.userId);
  const con = await Promise.all(ms.map(async m => (modulosDe(await permisosDeMiembro(m.userId, organizacionId)).includes(canal) ? m.userId : null)));
  return con.filter((x): x is string => !!x);
}

/** Aviso al celular de los demás integrantes del canal (uno por canal: el nuevo reemplaza al anterior). */
export async function avisarMensaje(organizacionId: string, canal: Canal, autorId: string, autor: string, texto: string) {
  const destinos = (await integrantesDelCanal(organizacionId, canal)).filter(u => u !== autorId);
  const subs = await prisma.pushSuscripcion.findMany({ where: { organizacionId, usuarioId: { in: destinos } }, select: { usuarioId: true }, distinct: ["usuarioId"] });
  const cuerpo = `${autor.split(" ")[0]}: ${texto.length > 140 ? `${texto.slice(0, 139)}…` : texto}`;
  await Promise.all(subs.map(s => avisarUsuario(organizacionId, s.usuarioId, { titulo: `Chat · ${ETIQUETA_CANAL(canal)}`, cuerpo, url: `/campo?chat=${canal}`, etiqueta: `chat-${canal}` }).catch(() => 0)));
}
