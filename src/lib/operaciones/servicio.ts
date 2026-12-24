// Operaciones: listado con búsqueda y filtros, detalle con historial de cambios y quién puede ver o corregir qué.
import "server-only";
import prisma from "@/lib/db/prisma";
import type { Permisos } from "@/lib/permisos/servidor";
import { puede } from "@/lib/permisos/servidor";
import { DEFINICIONES, type Grupo } from "./tipos";

export const formatoNumero = (n: number) => `OP-${String(n).padStart(6, "0")}`;

/** Ver: producción (dueño, Administrador General, Jefe de producción o quien ve el plantel); finanzas (quien ve Finanzas). */
export function puedeVer(p: Permisos, g: Grupo) {
  if (p.esPropietario || p.rol === "ADMIN_GENERAL") return true;
  return g === "finanzas" ? puede(p, "finanzas.movimientos.ver") : p.rol === "JEFE_PRODUCCION" || puede(p, "plantel.animales.ver");
}
/** Corregir: dueño o Administrador General todo; Jefe de producción lo productivo; Finanzas quien puede anular movimientos. */
export function puedeCorregir(p: Permisos, g: Grupo) {
  if (p.esPropietario || p.rol === "ADMIN_GENERAL") return true;
  return g === "finanzas" ? puede(p, "finanzas.movimientos.anular") : p.rol === "JEFE_PRODUCCION";
}
const tablasVisibles = (p: Permisos) => Object.entries(DEFINICIONES).filter(([, d]) => puedeVer(p, d.grupo)).map(([t]) => t);

export const ORDENES_OP = { fecha_desc: "Fecha: más nueva primero", fecha_asc: "Fecha: más vieja primero", carga_desc: "Cargada: más reciente primero", carga_asc: "Cargada: más antigua primero" } as const;
export type OrdenOp = keyof typeof ORDENES_OP;
export const esOrdenOp = (x: unknown): x is OrdenOp => typeof x === "string" && x in ORDENES_OP;
export type FiltrosOp = { q?: string; modulo?: string; desde?: string; hasta?: string; pagina?: number; orden?: OrdenOp };
const POR_PAGINA = 40;

export async function listarOperaciones(org: string, p: Permisos, f: FiltrosOp) {
  const tablas = tablasVisibles(p);
  const q = (f.q ?? "").trim();
  // Un número puede ser de operación o una caravana, un lote o un monto: se busca las dos cosas
  const numero = /^(op-?)?0*(\d{1,7})$/i.exec(q)?.[2];
  const base = {
    organizacionId: org, tabla: { in: tablas },
    ...(f.modulo ? { modulo: f.modulo } : {}),
    ...(f.desde || f.hasta ? { fecha: { ...(f.desde ? { gte: new Date(`${f.desde}T00:00:00Z`) } : {}), ...(f.hasta ? { lt: new Date(new Date(`${f.hasta}T00:00:00Z`).getTime() + 86_400_000) } : {}) } } : {}),
  };
  const pagina = Math.max(0, f.pagina ?? 0);
  // Fecha de la operación (la que se cargó: día del servicio, del parto…) o momento en que se cargó; el número desempata
  const dir = f.orden?.endsWith("_asc") ? ("asc" as const) : ("desc" as const);
  const orden = f.orden?.startsWith("carga") ? [{ createdAt: dir }, { numero: dir }] : [{ fecha: { sort: dir, nulls: "last" as const } }, { numero: dir }];
  const inc = { _count: { select: { cambios: true } } };
  if (!q) {
    const [ops, total] = await Promise.all([prisma.operacion.findMany({ where: base, orderBy: orden, skip: pagina * POR_PAGINA, take: POR_PAGINA, include: inc }), prisma.operacion.count({ where: base })]);
    return { filas: await describir(ops), total, porPagina: POR_PAGINA, modulos: await modulos(org, tablas), exacto: null as number | null };
  }
  // Texto libre: se describen las operaciones (las más recientes primero) y se filtra por lo que dicen
  const ops = await prisma.operacion.findMany({ where: base, orderBy: orden, take: 1500, include: inc });
  const t = q.toLowerCase().replace(/^op-?0*/, "");
  let filas = (await describir(ops)).filter(x => `${x.tipo} ${x.modulo} ${x.titulo} ${x.detalle}`.toLowerCase().includes(numero && !/^op/i.test(q) ? q.toLowerCase() : t));
  let exacto: number | null = null;
  if (numero) {
    const op = await prisma.operacion.findFirst({ where: { ...base, numero: Number(numero) }, include: inc });
    if (op) { exacto = op.numero; filas = [...(await describir([op])), ...filas.filter(x => x.numero !== op.numero)]; }
  }
  return { filas: filas.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA), total: filas.length, porPagina: POR_PAGINA, modulos: await modulos(org, tablas), exacto };
}

async function modulos(org: string, tablas: string[]) {
  return (await prisma.operacion.groupBy({ by: ["modulo"], where: { organizacionId: org, tabla: { in: tablas } }, _count: true, orderBy: { modulo: "asc" } })).map(m => ({ modulo: m.modulo, n: m._count }));
}

type OpBase = { id: string; numero: number; modulo: string; tipo: string; tabla: string; registroId: string; fecha: Date | null; creadoPor: string | null; createdAt: Date; _count?: { cambios: number } };
async function describir(ops: OpBase[]) {
  const porTabla = new Map<string, string[]>();
  for (const o of ops) porTabla.set(o.tabla, [...(porTabla.get(o.tabla) ?? []), o.registroId]);
  const desc = new Map<string, { titulo: string; detalle: string; anulada: boolean; href?: string }>();
  await Promise.all(Array.from(porTabla).map(async ([t, ids]) => {
    const d = DEFINICIONES[t];
    if (!d) return;
    const m = await d.describir(ids).catch(() => new Map());
    for (const [id, x] of m) desc.set(`${t}:${id}`, x);
  }));
  const usuarios = Array.from(new Set(ops.map(o => o.creadoPor).filter((x): x is string => !!x)));
  const nombres = new Map((usuarios.length ? await prisma.user.findMany({ where: { id: { in: usuarios } }, select: { id: true, name: true } }) : []).map(u => [u.id, u.name]));
  return ops.map(o => {
    const d = desc.get(`${o.tabla}:${o.registroId}`);
    const def = DEFINICIONES[o.tabla];
    return {
      numero: o.numero, codigo: formatoNumero(o.numero), modulo: o.modulo, tipo: o.tipo, fecha: o.fecha?.toISOString() ?? null,
      titulo: d?.titulo ?? (d === undefined ? `${o.tipo} (registro borrado)` : o.tipo), detalle: d?.detalle ?? "", anulada: d?.anulada ?? false, href: d?.href ?? null,
      quien: o.creadoPor ? nombres.get(o.creadoPor) ?? "Usuario dado de baja" : null, cargada: o.createdAt.toISOString(), cambios: o._count?.cambios ?? 0, corregible: !!def?.aplicar, existe: !!d, grupo: def?.grupo ?? "produccion",
    };
  });
}

export async function detalleOperacion(org: string, p: Permisos, numero: number) {
  const op = await prisma.operacion.findUnique({ where: { organizacionId_numero: { organizacionId: org, numero } }, include: { cambios: { orderBy: { createdAt: "desc" } }, _count: { select: { cambios: true } } } });
  if (!op) return null;
  const def = DEFINICIONES[op.tabla];
  if (!def || !puedeVer(p, def.grupo)) return null;
  const [fila] = await describir([op]);
  const corregir = !!def.aplicar && puedeCorregir(p, def.grupo) && fila.existe && !fila.anulada;
  const campos = corregir && def.campos ? await def.campos(op.registroId) : null;
  const ids = Array.from(new Set(op.cambios.map(c => c.usuarioId)));
  const nombres = new Map((ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map(u => [u.id, u.name]));
  return {
    ...fila, creada: op.createdAt.toISOString(), campos,
    motivoNoCorregible: !def.aplicar ? "Este tipo de operación se corrige anulándola en su módulo y cargándola de nuevo." : !puedeCorregir(p, def.grupo) ? (def.grupo === "finanzas" ? "Solo quien puede anular movimientos de Finanzas, el Administrador General o el dueño." : "Solo el Jefe de producción, el Administrador General o el dueño.") : fila.anulada ? "Está anulada: no se corrige." : !fila.existe ? "El registro ya no existe." : null,
    cambios: op.cambios.map(c => ({ campo: c.campo, antes: c.antes, despues: c.despues, motivo: c.motivo, quien: nombres.get(c.usuarioId) ?? "—", cuando: c.createdAt.toISOString() })),
  };
}

/** Número de operación (OP-000123) que la base le asignó a un registro recién guardado, o null si esa tabla no numera. */
export async function codigoDe(tabla: string, registroId: string): Promise<string | null> {
  const o = await prisma.operacion.findUnique({ where: { tabla_registroId: { tabla, registroId } }, select: { numero: true } });
  return o ? formatoNumero(o.numero) : null;
}

/** Las operaciones cargadas hoy (hora de Paraguay), de la persona o de toda la granja. Para «Hechas» de KurPorc Campo. */
export async function operacionesDeHoy(org: string, p: Permisos, usuarioId: string | null) {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date());
  const desde = new Date(`${hoy}T00:00:00-03:00`);
  const ops = await prisma.operacion.findMany({
    where: { organizacionId: org, tabla: { in: tablasVisibles(p) }, createdAt: { gte: desde }, ...(usuarioId ? { creadoPor: usuarioId } : {}) },
    orderBy: [{ createdAt: "desc" }, { numero: "desc" }], take: 300, include: { _count: { select: { cambios: true } } },
  });
  return describir(ops);
}
