// KurPorc Campo · aviso de la mañana (Vercel Cron, 09:00 UTC = 06:00 en Asunción): a cada operador con avisos
// activados, lo atrasado y lo de hoy de sus módulos. Sin nada pendiente no se manda. También limpia los envíos viejos.
// Protegido con CRON_SECRET: Vercel manda "Authorization: Bearer <CRON_SECRET>".
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import prisma from "@/lib/db/prisma";
import { permisosDeMiembro } from "@/lib/permisos/servidor";
import { MODULOS_CAMPO, modulosDe, tareasDelDia, type ModuloCampo, type TareaCampo } from "@/lib/campo/hoy";
import { avisarUsuario } from "@/lib/campo/push";
import { filtrarPorAsignacion } from "@/lib/campo/asignacion";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function autorizado(req: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return false;
  const dado = Buffer.from(req.headers.get("authorization") ?? ""), esperado = Buffer.from(`Bearer ${secreto}`);
  return dado.length === esperado.length && timingSafeEqual(dado, esperado);
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const usuarios = await prisma.pushSuscripcion.groupBy({ by: ["organizacionId", "usuarioId"] });
  const cache = new Map<string, Promise<TareaCampo[]>>();
  const tareas = (org: string, m: ModuloCampo) => { const k = `${org}:${m}`; if (!cache.has(k)) cache.set(k, tareasDelDia(org, m)); return cache.get(k)!; };
  let enviados = 0, fallas = 0;
  for (const u of usuarios) {
    try {
      const permisos = await permisosDeMiembro(u.usuarioId, u.organizacionId);
      const modulos = modulosDe(permisos);
      const partes: string[] = [];
      for (const m of modulos) {
        // Solo lo que le toca a esta persona (el reparto del jefe de producción)
        const ts = (await filtrarPorAsignacion(u.organizacionId, m, u.usuarioId, permisos, await tareas(u.organizacionId, m))).tareas;
        const atr = ts.filter(t => t.nivel === "atrasado").length, hoy = ts.filter(t => t.nivel === "hoy").length;
        if (atr || hoy) partes.push(`${MODULOS_CAMPO[m].etiqueta}: ${[hoy && `${hoy} para hoy`, atr && `${atr} atrasada${atr === 1 ? "" : "s"}`].filter(Boolean).join(", ")}`);
      }
      if (partes.length) enviados += await avisarUsuario(u.organizacionId, u.usuarioId, { titulo: "Orden de trabajo de hoy", cuerpo: partes.join(" · "), url: "/campo", etiqueta: "orden-del-dia" });
    } catch (e) { fallas++; console.error("[cron campo-avisos]", e); }
  }
  // Las claves de envío solo sirven para reenvíos cercanos
  const borrados = await prisma.campoEnvio.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } });
  return NextResponse.json({ usuarios: usuarios.length, enviados, fallas, enviosBorrados: borrados.count });
}
