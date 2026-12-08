// KurPorc Campo · avisos en el celular (Web Push, gratis: no usa ningún servicio pago). La clave del servidor (VAPID)
// se genera una sola vez y queda en la base; cada celular que acepta los avisos guarda su suscripción.
import "server-only";
import webpush from "web-push";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/db/prisma";

export type Aviso = { titulo: string; cuerpo: string; url?: string; etiqueta?: string };

export async function clavesPush(): Promise<{ publica: string; privada: string }> {
  const c = await prisma.pushClave.findUnique({ where: { id: 1 } });
  if (c) return c;
  const k = webpush.generateVAPIDKeys();
  try { return await prisma.pushClave.create({ data: { id: 1, publica: k.publicKey, privada: k.privateKey } }); }
  catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return (await prisma.pushClave.findUnique({ where: { id: 1 } }))!;
    throw e;
  }
}

/** Manda el aviso a todos los celulares del usuario. Las suscripciones vencidas (el celular la borró) se eliminan. */
export async function avisarUsuario(organizacionId: string, usuarioId: string, aviso: Aviso, errores?: string[]): Promise<number> {
  const subs = await prisma.pushSuscripcion.findMany({ where: { organizacionId, usuarioId } });
  if (!subs.length) return 0;
  const { publica, privada } = await clavesPush();
  const cuerpo = JSON.stringify(aviso);
  let enviados = 0;
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, cuerpo,
        { TTL: 12 * 3600, urgency: "normal", vapidDetails: { subject: "mailto:info@kurporc.com", publicKey: publica, privateKey: privada } });
      enviados++;
      await prisma.pushSuscripcion.update({ where: { id: s.id }, data: { ultimoAviso: new Date() } });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      errores?.push(status === 404 || status === 410 ? "Este celular ya no acepta los avisos (se reinstaló la app o se bloquearon): volvé a activarlos." : `El servicio de avisos respondió ${status ?? "sin respuesta"}.`);
      if (status === 404 || status === 410) await prisma.pushSuscripcion.delete({ where: { id: s.id } }).catch(() => {});
      else console.error("[push]", status, (e as Error).message?.slice(0, 200));
    }
  }));
  return enviados;
}
