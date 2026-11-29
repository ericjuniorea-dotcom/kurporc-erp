"use server";
// Finanzas · Gastos fijos (sueldos, internet, contadora…) y datos para pagar a cada proveedor o acreedor.
// Un gasto fijo genera cada mes su cuenta por pagar (ver materializarCuotas en plan-datos).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import prisma from "@/lib/db/prisma";
import { conActor } from "@/lib/db/actor";
import { ErrorPermiso, requirePermiso } from "@/lib/permisos/servidor";
import { hoyUTC, mesDe } from "@/lib/finanzas/calculos";

type R = { ok: true } | { ok: false; error: string };

function manejar(e: unknown): { ok: false; error: string } {
  if (e instanceof ErrorPermiso) return { ok: false, error: "No tenés permiso para hacer esto." };
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Datos inválidos" };
  const msg = e instanceof Error ? e.message : "";
  if (msg.startsWith("•")) return { ok: false, error: msg.slice(1) };
  console.error("[gastos fijos]", e);
  return { ok: false, error: "No se pudo guardar. Probá de nuevo." };
}

const texto = (max: number) => z.string().trim().max(max).optional().transform(v => v || null);

const gastoSchema = z.object({
  id: z.string().uuid().optional(),
  concepto: z.string().trim().min(2, "Escribí qué se paga").max(120),
  categoriaId: z.string().uuid("Elegí la categoría"),
  proveedor: z.string().trim().max(120).optional(),
  montoGs: z.string().trim().regex(/^\d{1,15}$/, "El monto va en guaraníes, sin puntos").refine(v => BigInt(v) > 0n, "El monto tiene que ser mayor a cero"),
  diaVencimiento: z.coerce.number().int().min(1, "El día va del 1 al 31").max(31, "El día va del 1 al 31"),
});

export async function guardarGastoFijo(datos: z.input<typeof gastoSchema>): Promise<R> {
  try {
    const d = gastoSchema.parse(datos);
    const { session, permisos } = await requirePermiso("finanzas.presupuesto.editar");
    const org = permisos.organizacionId;
    const cat = await prisma.categoriaFinanciera.findFirst({ where: { id: d.categoriaId, OR: [{ organizacionId: null }, { organizacionId: org }] } });
    if (!cat || (cat.tipo !== "GASTO" && cat.tipo !== "FINANCIAMIENTO")) throw new Error("•Elegí una categoría de gasto.");
    if (cat.nombre === "Pago de cuota de préstamo") throw new Error("•Las cuotas de préstamos ya aparecen solas desde Deudas: no hace falta cargarlas como gasto fijo.");
    await conActor(session.user.id, async tx => {
      const contraparteId = d.proveedor
        ? (await tx.contraparte.upsert({ where: { organizacionId_nombre: { organizacionId: org, nombre: d.proveedor } }, create: { organizacionId: org, nombre: d.proveedor, tipo: "PROVEEDOR" }, update: {} })).id
        : null;
      const data = { concepto: d.concepto, categoriaId: d.categoriaId, contraparteId, montoGs: BigInt(d.montoGs), diaVencimiento: d.diaVencimiento };
      if (d.id) {
        const x = await tx.gastoFijo.findFirst({ where: { id: d.id, organizacionId: org } });
        if (!x) throw new Error("•Ese gasto fijo no existe.");
        await tx.gastoFijo.update({ where: { id: d.id }, data }); // vale desde el mes que viene: lo ya generado no cambia
      } else {
        await tx.gastoFijo.create({ data: { ...data, organizacionId: org, desdeMes: mesDe(hoyUTC()), creadoPor: session.user.id } });
      }
    });
    revalidatePath("/finanzas", "layout");
    return { ok: true };
  } catch (e) { return manejar(e); }
}

/** Activar o dar de baja un gasto fijo (no se borra: deja de generarse desde el mes que viene). */
export async function activarGastoFijo(id: string, activo: boolean): Promise<R> {
  try {
    const { session, permisos } = await requirePermiso("finanzas.presupuesto.editar");
    const x = await prisma.gastoFijo.findFirst({ where: { id, organizacionId: permisos.organizacionId } });
    if (!x) throw new Error("•Ese gasto fijo no existe.");
    await conActor(session.user.id, tx => tx.gastoFijo.update({ where: { id }, data: { activo } }));
    revalidatePath("/finanzas", "layout");
    return { ok: true };
  } catch (e) { return manejar(e); }
}

const pagoSchema = z.object({
  contraparteId: z.string().uuid(),
  banco: texto(80), numeroCuenta: texto(60), titularCuenta: texto(120), ruc: texto(30),
});

/** Datos para pagarle a un proveedor o acreedor: banco, número de cuenta y a nombre de quién. */
export async function guardarDatosPago(datos: z.input<typeof pagoSchema>): Promise<R> {
  try {
    const d = pagoSchema.parse(datos);
    const { session, permisos } = await requirePermiso("finanzas.movimientos.crear");
    const x = await prisma.contraparte.findFirst({ where: { id: d.contraparteId, organizacionId: permisos.organizacionId } });
    if (!x) throw new Error("•Ese proveedor no existe.");
    await conActor(session.user.id, tx => tx.contraparte.update({ where: { id: d.contraparteId }, data: { banco: d.banco, numeroCuenta: d.numeroCuenta, titularCuenta: d.titularCuenta, ruc: d.ruc } }));
    revalidatePath("/finanzas", "layout");
    return { ok: true };
  } catch (e) { return manejar(e); }
}

/** Número de operación de un préstamo (para pagar la cuota en el banco). */
export async function guardarOperacionPrestamo(prestamoId: string, numero: string): Promise<R> {
  try {
    const { session, permisos } = await requirePermiso("finanzas.deudas.crear");
    const p = await prisma.prestamo.findFirst({ where: { id: prestamoId, organizacionId: permisos.organizacionId } });
    if (!p) throw new Error("•Ese préstamo no existe.");
    const n = numero.trim().slice(0, 60) || null;
    await conActor(session.user.id, tx => tx.prestamo.update({ where: { id: prestamoId }, data: { numeroOperacion: n } }));
    revalidatePath("/finanzas", "layout");
    return { ok: true };
  } catch (e) { return manejar(e); }
}
