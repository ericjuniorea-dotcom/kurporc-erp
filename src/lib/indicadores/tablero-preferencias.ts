// Dashboard personalizable. Cada persona elige qué indicadores (KPI) y qué bloques ve en el Dashboard de cada granja;
// los puede quitar y volver a poner. Quien todavía no eligió ve «lo que elige la mayoría»:
//   · se cuentan las elecciones de todos los usuarios de KurPorc (sin datos de ninguna granja: solo qué KPI eligió);
//   · con 5 o más personas que eligieron, un KPI entra si lo eligió al menos la mitad, ordenado de más a menos elegido;
//   · con menos de 5, se usa la selección inicial de KurPorc (los indicadores clave de una granja de ciclo completo).
import "server-only";
import prisma from "@/lib/db/prisma";
import { BLOQUES, KPIS_ELEGIBLES, KPIS_INICIALES, BLOQUES_INICIALES, type Bloque, type KpiTablero } from "./tablero-opciones";

const MINIMO_PERSONAS = 5;
const MAXIMO_KPIS = 12;

export type PreferenciaTablero = { kpis: KpiTablero[]; bloques: Bloque[]; propia: boolean; porDefecto: { kpis: KpiTablero[]; bloques: Bloque[]; personas: number } };

/** Lo que elige la mayoría (o la selección inicial si todavía eligieron pocos). */
export async function porDefecto(): Promise<PreferenciaTablero["porDefecto"]> {
  // Si la tabla todavía no existe (base sin actualizar) se usa la selección inicial
  const filas = await prisma.tableroPreferencia.findMany({ select: { kpis: true, bloques: true } }).catch(() => [] as { kpis: string[]; bloques: string[] }[]);
  if (filas.length < MINIMO_PERSONAS) return { kpis: [...KPIS_INICIALES], bloques: [...BLOQUES_INICIALES], personas: filas.length };
  const mayoria = <T extends string>(elegibles: readonly T[], de: (f: { kpis: string[]; bloques: string[] }) => string[], inicial: readonly T[], max: number) => {
    const cuenta = new Map<string, number>();
    for (const f of filas) for (const k of new Set(de(f))) cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
    const elegidos = elegibles
      .filter(k => (cuenta.get(k) ?? 0) / filas.length >= 0.5)
      .sort((a, b) => (cuenta.get(b) ?? 0) - (cuenta.get(a) ?? 0) || inicial.indexOf(a) - inicial.indexOf(b))
      .slice(0, max);
    return elegidos.length ? elegidos : [...inicial];
  };
  return {
    kpis: mayoria(KPIS_ELEGIBLES, f => f.kpis, KPIS_INICIALES, MAXIMO_KPIS),
    bloques: mayoria(BLOQUES.map(b => b.clave), f => f.bloques, BLOQUES_INICIALES, BLOQUES.length),
    personas: filas.length,
  };
}

export async function preferenciaTablero(usuarioId: string, organizacionId: string): Promise<PreferenciaTablero> {
  const [propia, defecto] = await Promise.all([
    prisma.tableroPreferencia.findUnique({ where: { usuarioId_organizacionId: { usuarioId, organizacionId } } }).catch(() => null),
    porDefecto(),
  ]);
  if (!propia) return { kpis: defecto.kpis, bloques: defecto.bloques, propia: false, porDefecto: defecto };
  const kpis = propia.kpis.filter((k): k is KpiTablero => (KPIS_ELEGIBLES as readonly string[]).includes(k));
  const bloques = propia.bloques.filter((b): b is Bloque => BLOQUES.some(x => x.clave === b));
  return { kpis, bloques, propia: true, porDefecto: defecto };
}
