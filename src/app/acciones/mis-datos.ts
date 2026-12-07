"use server";
// Datos de la persona (nombre, apellido, fecha de nacimiento, cédula y celular). Cada uno carga los suyos; se piden
// una vez antes de usar la granja y se pueden cambiar desde Mi cuenta → Mis datos.
import { z } from "zod";
import prisma from "@/lib/db/prisma";
import { getUsuario } from "@/lib/auth/config";

const nombre = (que: string) => z.string().trim().min(2, `Escribí ${que}.`).max(80).regex(/^[\p{L}' .-]+$/u, `${que[0].toUpperCase()}${que.slice(1)}: solo letras.`);
const esquema = z.object({
  nombres: nombre("tu nombre"),
  apellidos: nombre("tu apellido"),
  fechaNacimiento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elegí tu fecha de nacimiento."),
  documento: z.string().trim().transform(s => s.replace(/[.\s]/g, "")).pipe(z.string().regex(/^[0-9A-Za-z-]{5,15}$/, "Escribí tu número de cédula.")),
  celular: z.string().trim().transform(s => s.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^\+?\d{8,15}$/, "Escribí tu número de celular (ej. 0981 123 456).")),
});
const titulo = (s: string) => s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

export async function guardarMisDatos(datos: z.input<typeof esquema>): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await getUsuario();
  if (!u) return { ok: false, error: "Tu sesión se cerró: volvé a ingresar." };
  const p = esquema.safeParse(datos);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Revisá los datos." };
  const d = p.data;
  const nac = new Date(`${d.fechaNacimiento}T00:00:00Z`);
  const edad = (Date.now() - nac.getTime()) / (365.25 * 86_400_000);
  if (edad < 18) return { ok: false, error: "Tenés que ser mayor de 18 años." };
  if (edad > 100) return { ok: false, error: "Revisá la fecha de nacimiento." };
  const nombres = titulo(d.nombres), apellidos = titulo(d.apellidos);
  await prisma.user.update({
    where: { id: u.id },
    data: { nombres, apellidos, name: `${nombres} ${apellidos}`, fechaNacimiento: nac, documento: d.documento.toUpperCase(), phone: d.celular, declaraMayorEdad: true },
  });
  return { ok: true };
}
