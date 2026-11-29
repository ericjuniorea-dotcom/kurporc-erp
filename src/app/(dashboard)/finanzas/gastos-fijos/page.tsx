import prisma from "@/lib/db/prisma";
import { puede } from "@/lib/permisos/servidor";
import { paginaFinanzas } from "@/lib/finanzas/pagina";
import { prestamosDe } from "@/lib/finanzas/plan-datos";
import { sumarMeses, mesDeFecha } from "@/lib/finanzas/planificacion";
import { PanelGastosFijos } from "./panel";

export const metadata = { title: "Gastos fijos · Finanzas · KurPorc" };

export default async function GastosFijosPage() {
  const { permisos, org, mesCorte } = await paginaFinanzas("finanzas.pagar.ver");
  const [fijos, categorias, contrapartes, prestamos] = await Promise.all([
    prisma.gastoFijo.findMany({ where: { organizacionId: org }, orderBy: [{ activo: "desc" }, { diaVencimiento: "asc" }] }),
    prisma.categoriaFinanciera.findMany({ where: { OR: [{ organizacionId: null }, { organizacionId: org }], tipo: "GASTO", activa: true }, orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }),
    prisma.contraparte.findMany({ where: { organizacionId: org, activa: true, tipo: { in: ["PROVEEDOR", "ACREEDOR", "AMBOS"] } }, orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, tipo: true, ruc: true, banco: true, numeroCuenta: true, titularCuenta: true } }),
    prestamosDe(org),
  ]);
  const nombreCat = new Map(categorias.map(c => [c.id, c.nombre]));
  const nombreContra = new Map(contrapartes.map(c => [c.id, c.nombre]));
  const proximo = sumarMeses(mesCorte, 1);
  const vigentes = prestamos.filter(p => p.estado === "VIGENTE");
  const cuotasDe = (mes: number) => vigentes.reduce((s, p) => s + p.cuotas.filter(c => !c.pagada && mesDeFecha(c.vencimiento) === mes).reduce((t, c) => t + c.montoGs, 0n), 0n);
  return (
    <PanelGastosFijos
      puedeEditar={puede(permisos, "finanzas.presupuesto.editar")}
      puedeDatosPago={puede(permisos, "finanzas.movimientos.crear")}
      puedePrestamos={puede(permisos, "finanzas.deudas.crear")}
      categorias={categorias}
      fijos={fijos.map(f => ({ id: f.id, concepto: f.concepto, categoriaId: f.categoriaId, categoria: nombreCat.get(f.categoriaId) ?? "—",
        proveedor: f.contraparteId ? nombreContra.get(f.contraparteId) ?? "" : "", montoGs: f.montoGs.toString(), dia: f.diaVencimiento, activo: f.activo }))}
      contrapartes={contrapartes.map(c => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, ruc: c.ruc ?? "", banco: c.banco ?? "", numeroCuenta: c.numeroCuenta ?? "", titularCuenta: c.titularCuenta ?? "" }))}
      prestamos={vigentes.map(p => ({ id: p.id, concepto: p.concepto, acreedor: p.acreedor, operacion: p.numeroOperacion ?? "", cuotaGs: p.cuotaMensualGs.toString(),
        debito: p.debitoAutomatico, pendientes: p.cuotas.filter(c => !c.pagada).length }))}
      cuotasMes={cuotasDe(mesCorte).toString()} cuotasProximo={cuotasDe(proximo).toString()} mes={mesCorte} proximo={proximo}
    />
  );
}
