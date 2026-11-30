// Fase 9 · Proyección de ventas en modo CALENDARIO_BANDAS (8.15):
//  - Lechones: la proyección de Gestación (partos esperados con la tasa real, destete, días en Iniciación hasta la venta)
//    × precio promedio de las ventas. Más allá de lo que cubre el calendario
//    (los meses sin servicios conocidos) se usa el parámetro "lechones a vender por mes".
//  - Cerdos terminados: cada lote de engorde propio abierto sale el mes en que su curva llega al peso
//    objetivo, presentes × peso objetivo × precio del kg vivo. Los lotes integrados no se cuentan
//    (los paga el integrador según su tarifa).
import "server-only";
import prisma from "@/lib/db/prisma";
import { hoyUTC, mesDe } from "./calculos";
import { analizarLote } from "@/lib/engorde/lote";
import { proyeccionProduccion } from "@/lib/gestacion/proyeccion";

const DIA = 86_400_000;

export type VentasBandas = { porMes: Map<number, bigint>; lechones: Map<number, number>; cerdos: Map<number, number>; cubreHasta: number; detalle: string };

export async function ventasPorBandas(org: string): Promise<VentasBandas> {
  const hoy = hoyUTC();
  const [params, lotes] = await Promise.all([
    prisma.parametrosFinancieros.findUnique({ where: { organizacionId: org } }),
    prisma.growingBatch.findMany({ where: { tenantId: org, status: "ACTIVE", modalidad: { not: "INTEGRADO" } }, select: { id: true } }),
  ]);
  const precioLechon = params?.precioEsperadoLechonGs ?? 0n;
  const precioKg = Number(params?.precioKgVivoGs ?? 0n);

  const lechones = new Map<number, number>(), cerdos = new Map<number, number>(), porMes = new Map<number, bigint>();
  const sumar = (m: Map<number, number>, k: number, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const sumarGs = (k: number, v: bigint) => porMes.set(k, (porMes.get(k) ?? 0n) + v);
  let ultimaVenta = hoy.getTime();

  // Lechones: la misma proyección de Gestación (partos con la probabilidad real de llegar, destete, días en Iniciación hasta
  // la venta y precio promedio de las ventas); si no hay historial de precio, el precio esperado de Parámetros
  const proy = await proyeccionProduccion(org, 26);
  const precioProy = proy.supuestos.precio > 0 ? proy.supuestos.precio : Number(precioLechon);
  for (const w of proy.semanas) {
    if (!w.lechonesVenta) continue;
    const fecha = new Date(`${w.inicio}T00:00:00Z`);
    const mes = mesDe(fecha);
    sumar(lechones, mes, w.lechonesVenta);
    sumarGs(mes, BigInt(Math.round(w.lechonesVenta * precioProy)));
    ultimaVenta = Math.max(ultimaVenta, fecha.getTime());
  }

  for (const { id } of lotes) {
    const a = await analizarLote(org, id);
    if (!a || a.ind.presentes <= 0) continue;
    const salida = new Date(hoy.getTime() + (a.diasFaltan ?? 0) * DIA);
    const mes = mesDe(salida);
    sumar(cerdos, mes, a.ind.presentes);
    sumarGs(mes, BigInt(Math.round(a.ind.presentes * a.objetivo * precioKg)));
  }

  const cubreHasta = mesDe(new Date(ultimaVenta));
  const totalLech = Array.from(lechones.values()).reduce((s, x) => s + x, 0), totalCerdos = Array.from(cerdos.values()).reduce((s, x) => s + x, 0);
  return {
    porMes, lechones, cerdos, cubreHasta,
    detalle: `${Math.round(totalLech)} lechones para vender según la proyección de Gestación (partos con la tasa real, destete y días en Iniciación) y ${totalCerdos} cerdos terminados de los lotes de engorde según su curva`,
  };
}
