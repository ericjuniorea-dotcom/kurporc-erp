// Auditoría de la granja · conteos físicos. Cómo lo hacen las granjas que no pierden animales «sin explicación»:
//   · cuenta alguien distinto de quien carga, y a ciegas (sin ver lo que dice el sistema);
//   · la diferencia nunca se acomoda: se busca qué carga faltó (la muerte, la baja, el traslado) y se carga;
//   · controles chicos y frecuentes: Maternidad cada semana, el plantel cada mes.
// Al abrir un conteo se guarda la foto del sistema; el conteo se anota animal por animal; al cerrar queda el acta.
import "server-only";
import prisma from "@/lib/db/prisma";
import { puede, type Permisos } from "@/lib/permisos/servidor";
import { plantelHembras } from "@/lib/campo/plantel";

export const MODULOS_CONTEO = {
  PLANTEL: { etiqueta: "Plantel", detalle: "Cada hembra y cada verraco por caravana: está o no está" },
  MATERNIDAD: { etiqueta: "Maternidad", detalle: "Los lechones de cada madre" },
  INICIACION: { etiqueta: "Iniciación", detalle: "Los lechones de cada lote (corral)" },
  ENGORDE: { etiqueta: "Engorde", detalle: "Los cerdos de cada lote (corral)" },
} as const;
/** En qué se cuenta cada módulo: animal por animal (está / no está) o una cantidad por renglón. */
export const porCantidad = (modulo: string) => modulo !== "PLANTEL";
export type ModuloConteo = keyof typeof MODULOS_CONTEO;
export const esModuloConteo = (x: unknown): x is ModuloConteo => typeof x === "string" && x in MODULOS_CONTEO;

/** Abre y cierra conteos el Administrador General o quien reparte las tareas (jefe). Contar puede cualquiera. */
export const puedeDirigir = (p: Permisos | null) => !!p && (p.esPropietario || puede(p, "tareas.tareas.asignar"));

export const codigoConteo = (n: number) => `AUD-${String(n).padStart(4, "0")}`;

type ItemNuevo = { tipo: string; referenciaId: string | null; etiqueta: string; detalle: string | null; orden: number; esperado: number };

async function fotoDelSistema(org: string, modulo: ModuloConteo): Promise<ItemNuevo[]> {
  if (modulo === "PLANTEL") {
    const [{ hembras }, verracos] = await Promise.all([
      plantelHembras(org),
      prisma.boar.findMany({ where: { tenantId: org, isActive: true, OR: [{ plantelState: null }, { plantelState: { notIn: ["CULLED", "DEAD"] } }] }, select: { id: true, caravanaCode: true, identCode: true, galponAssigned: true } }),
    ]);
    return [
      ...hembras.map((h, i) => ({ tipo: "HEMBRA", referenciaId: h.id, etiqueta: h.caravana, detalle: [h.estado, h.donde].filter(Boolean).join(" · "), orden: i, esperado: 1 })),
      ...verracos.map((v, i) => ({ tipo: "VERRACO", referenciaId: v.id, etiqueta: v.caravanaCode || v.identCode, detalle: ["Verraco", v.galponAssigned && `Galpón ${v.galponAssigned}`].filter(Boolean).join(" · "), orden: 10_000 + i, esperado: 1 })),
    ];
  }
  if (modulo === "INICIACION") {
    const ls = await prisma.nurseryBatch.findMany({ where: { tenantId: org, isActive: true, currentCount: { gt: 0 } }, orderBy: { entryDate: "asc" },
      select: { id: true, batchCode: true, phase: true, entryDate: true, currentCount: true, pen: { select: { number: true } } } });
    return ls.map((l, i) => ({ tipo: "LOTE", referenciaId: l.id, etiqueta: l.batchCode,
      detalle: [l.phase === "PHASE_2" ? "Fase 2" : "Fase 1", l.pen?.number && `Corral ${l.pen.number}`, `día ${Math.floor((Date.now() - l.entryDate.getTime()) / 86_400_000)}`].filter(Boolean).join(" · "), orden: i, esperado: l.currentCount }));
  }
  if (modulo === "ENGORDE") {
    const ls = await prisma.growingBatch.findMany({ where: { tenantId: org, status: "ACTIVE", currentCount: { gt: 0 } }, orderBy: { entryDate: "asc" },
      select: { id: true, batchCode: true, entryDate: true, currentCount: true, sitio: true } });
    return ls.map((l, i) => ({ tipo: "LOTE", referenciaId: l.id, etiqueta: l.batchCode,
      detalle: [l.sitio, `día ${Math.floor((Date.now() - l.entryDate.getTime()) / 86_400_000)}`].filter(Boolean).join(" · "), orden: i, esperado: l.currentCount }));
  }
  const { hembras } = await plantelHembras(org);
  return hembras.filter(h => h.estado === "Lactando").map((h, i) => ({
    tipo: "CAMADA", referenciaId: h.id, etiqueta: h.caravana, detalle: [`día ${h.dias} de lactancia`, h.donde].filter(Boolean).join(" · "), orden: i, esperado: h.lechones ?? 0,
  }));
}

export async function abrirConteo(org: string, usuarioId: string, modulo: ModuloConteo, ciego: boolean, nota?: string) {
  const items = await fotoDelSistema(org, modulo);
  if (!items.length) throw new Error(modulo === "MATERNIDAD" ? "No hay madres con lechones para contar." : modulo === "PLANTEL" ? "No hay animales en el plantel." : `No hay lotes con animales en ${MODULOS_CONTEO[modulo].etiqueta}.`);
  return prisma.$transaction(async tx => {
    const ultimo = await tx.conteoGranja.aggregate({ where: { organizacionId: org }, _max: { numero: true } });
    const c = await tx.conteoGranja.create({ data: { organizacionId: org, numero: (ultimo._max.numero ?? 0) + 1, modulo, ciego, nota: nota || null, creadoPor: usuarioId } });
    await tx.conteoGranjaItem.createMany({ data: items.map(i => ({ ...i, conteoId: c.id })) });
    return c;
  });
}

export type Diferencia = { tipo: "falta" | "sobra" | "no_aparecio" | "no_registrada"; cantidad: number; texto: string; sugerencia: string };

/** La diferencia de un renglón contado (null si coincide o todavía no se contó) y qué carga la explicaría. */
export function diferenciaDe(i: { tipo: string; etiqueta: string; esperado: number; contado: number | null }): Diferencia | null {
  if (i.contado === null) return null;
  if (i.tipo === "EXTRA") return { tipo: "no_registrada", cantidad: 1, texto: `${i.etiqueta}: está en el galpón y no en el sistema`, sugerencia: "Revisá la caravana (¿se leyó mal?) o dala de alta en Plantel." };
  if (i.tipo === "HEMBRA" || i.tipo === "VERRACO") {
    if (i.contado >= 1) return null;
    return { tipo: "no_aparecio", cantidad: 1, texto: `${i.tipo === "VERRACO" ? "Verraco" : "Cerda"} ${i.etiqueta}: no apareció`, sugerencia: "¿Murió, se vendió o se descartó? Cargá la baja. Si está en otro galpón, corregí su ubicación." };
  }
  const d = i.contado - i.esperado;
  if (d === 0) return null;
  if (i.tipo === "LOTE") return d < 0
    ? { tipo: "falta", cantidad: -d, texto: `Lote ${i.etiqueta}: faltan ${-d} (sistema ${i.esperado}, contados ${i.contado})${i.contado === 0 ? " · el corral está vacío" : ""}`, sugerencia: "¿Muertes sin cargar? ¿Se vendieron o pasaron a otro lote sin cargarlo? Si nada lo explica, son animales no contabilizados." }
    : { tipo: "sobra", cantidad: d, texto: `Lote ${i.etiqueta}: sobran ${d} (sistema ${i.esperado}, contados ${i.contado})`, sugerencia: "¿Entró un traslado o un destete sin cargar a este lote, o se cargaron muertes de más?" };
  return d < 0
    ? { tipo: "falta", cantidad: -d, texto: `Madre ${i.etiqueta}: faltan ${-d} lechón${d === -1 ? "" : "es"} (sistema ${i.esperado}, contados ${i.contado})`, sugerencia: "¿Murieron y no se cargó? Cargá la muerte con la causa. Si se donaron a otra madre, cargá la adopción." }
    : { tipo: "sobra", cantidad: d, texto: `Madre ${i.etiqueta}: sobran ${d} lechón${d === 1 ? "" : "es"} (sistema ${i.esperado}, contados ${i.contado})`, sugerencia: "¿Recibió lechones de otra madre (adopción sin cargar) o el parto se cargó con menos vivos?" };
}

export function resumirConteo(items: { tipo: string; etiqueta: string; esperado: number; contado: number | null }[]) {
  const reales = items.filter(i => i.tipo !== "EXTRA");
  const contados = reales.filter(i => i.contado !== null);
  const difs = items.map(diferenciaDe).filter((d): d is Diferencia => !!d);
  return {
    renglones: reales.length, contados: contados.length, sinContar: reales.length - contados.length,
    esperadoTotal: reales.reduce((s, i) => s + i.esperado, 0),
    contadoTotal: contados.reduce((s, i) => s + (i.contado ?? 0), 0) + items.filter(i => i.tipo === "EXTRA" && i.contado !== null).length,
    diferencias: difs.length,
    faltan: difs.filter(d => d.tipo === "falta" || d.tipo === "no_aparecio").reduce((s, d) => s + d.cantidad, 0),
    sobran: difs.filter(d => d.tipo === "sobra" || d.tipo === "no_registrada").reduce((s, d) => s + d.cantidad, 0),
  };
}
export type ResumenConteo = ReturnType<typeof resumirConteo>;

/** El conteo con sus renglones, nombres y diferencias. Si es a ciegas y está abierto, quien cuenta no ve lo esperado. */
export async function detalleConteo(org: string, id: string, verEsperado: boolean) {
  const c = await prisma.conteoGranja.findFirst({ where: { id, organizacionId: org }, include: { items: { orderBy: [{ orden: "asc" }, { etiqueta: "asc" }] } } });
  if (!c) return null;
  const ids = [...new Set([c.creadoPor, c.cerradoPor, ...c.items.map(i => i.contadoPor)].filter((x): x is string => !!x))];
  const us = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, nombres: true, apellidos: true } }) : [];
  const nombre = new Map(us.map(u => [u.id, [u.nombres, u.apellidos].filter(Boolean).join(" ") || u.name]));
  const ocultar = c.ciego && c.estado === "ABIERTO" && !verEsperado;
  return {
    id: c.id, numero: c.numero, codigo: codigoConteo(c.numero), modulo: c.modulo as ModuloConteo, etiquetaModulo: MODULOS_CONTEO[c.modulo as ModuloConteo]?.etiqueta ?? c.modulo,
    estado: c.estado, ciego: c.ciego, nota: c.nota, abierto: c.createdAt.toISOString(), cerrado: c.cerradoEn?.toISOString() ?? null,
    creadoPor: nombre.get(c.creadoPor) ?? "—", cerradoPor: c.cerradoPor ? nombre.get(c.cerradoPor) ?? "—" : null,
    contaron: [...new Set(c.items.map(i => i.contadoPor).filter((x): x is string => !!x))].map(x => nombre.get(x) ?? "—"),
    ocultaEsperado: ocultar,
    resumen: resumirConteo(c.items),
    items: c.items.map(i => ({
      id: i.id, tipo: i.tipo, referenciaId: i.referenciaId, etiqueta: i.etiqueta, detalle: ocultar && i.tipo === "CAMADA" ? (i.detalle ?? "").replace(/^día \d+ de lactancia · ?/, "") : i.detalle,
      esperado: ocultar ? null : i.esperado, contado: i.contado, nota: i.nota, contadoPor: i.contadoPor ? nombre.get(i.contadoPor) ?? "—" : null, contadoEn: i.contadoEn?.toISOString() ?? null,
      resueltoOp: i.resueltoOp, diferencia: ocultar ? null : diferenciaDe(i),
    })),
  };
}
export type DetalleConteo = NonNullable<Awaited<ReturnType<typeof detalleConteo>>>;

export async function listarConteos(org: string) {
  const cs = await prisma.conteoGranja.findMany({ where: { organizacionId: org }, orderBy: { numero: "desc" }, take: 60, include: { items: { select: { tipo: true, etiqueta: true, esperado: true, contado: true } } } });
  const ids = [...new Set(cs.flatMap(c => [c.creadoPor, c.cerradoPor]).filter((x): x is string => !!x))];
  const us = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nombre = new Map(us.map(u => [u.id, u.name]));
  return cs.map(c => ({
    id: c.id, numero: c.numero, codigo: codigoConteo(c.numero), modulo: c.modulo, etiquetaModulo: MODULOS_CONTEO[c.modulo as ModuloConteo]?.etiqueta ?? c.modulo,
    estado: c.estado, ciego: c.ciego, abierto: c.createdAt.toISOString(), cerrado: c.cerradoEn?.toISOString() ?? null,
    creadoPor: nombre.get(c.creadoPor) ?? "—", cerradoPor: c.cerradoPor ? nombre.get(c.cerradoPor) ?? null : null, resumen: resumirConteo(c.items),
  }));
}
export type FilaConteo = Awaited<ReturnType<typeof listarConteos>>[number];

/**
 * Animales no contabilizados: los que faltaron en los conteos cerrados (por mes y módulo) y cuántos siguen sin una
 * operación que los explique. Es el indicador que siguen las granjas que no pierden animales sin saber por qué.
 */
export async function noContabilizados(org: string, meses = 6) {
  const desde = new Date(); desde.setMonth(desde.getMonth() - (meses - 1)); desde.setDate(1); desde.setHours(0, 0, 0, 0);
  const cs = await prisma.conteoGranja.findMany({ where: { organizacionId: org, estado: "CERRADO", cerradoEn: { gte: desde } },
    select: { modulo: true, cerradoEn: true, items: { select: { tipo: true, etiqueta: true, esperado: true, contado: true, resueltoOp: true } } } });
  const mes = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion", year: "numeric", month: "2-digit" }).format(d);
  const filas = new Map<string, { mes: string; modulo: string; faltan: number; sinResolver: number; conteos: number }>();
  for (const c of cs) {
    const k = `${mes(c.cerradoEn!)}|${c.modulo}`;
    const f = filas.get(k) ?? { mes: mes(c.cerradoEn!), modulo: c.modulo, faltan: 0, sinResolver: 0, conteos: 0 };
    f.conteos++;
    for (const i of c.items) {
      const d = diferenciaDe(i);
      if (!d || (d.tipo !== "falta" && d.tipo !== "no_aparecio")) continue;
      f.faltan += d.cantidad;
      if (!i.resueltoOp) f.sinResolver += d.cantidad;
    }
    filas.set(k, f);
  }
  return [...filas.values()].sort((a, b) => b.mes.localeCompare(a.mes) || a.modulo.localeCompare(b.modulo));
}

/** Para los avisos del tablero: diferencias sin resolver y módulos que hace mucho no se cuentan. */
export async function avisosAuditoria(org: string) {
  const [abiertasSinResolver, ultimos, camadas] = await Promise.all([
    prisma.conteoGranjaItem.findMany({ where: { resueltoOp: null, contado: { not: null }, conteo: { organizacionId: org, estado: "CERRADO" } }, select: { tipo: true, etiqueta: true, esperado: true, contado: true } }),
    prisma.conteoGranja.groupBy({ by: ["modulo"], where: { organizacionId: org }, _max: { createdAt: true } }),
    prisma.farrowingEvent.count({ where: { tenantId: org, weaning: null, sow: { isActive: true } } }),
  ]);
  const sinResolver = abiertasSinResolver.filter(i => diferenciaDe(i)).length;
  const ultimo = (m: string) => ultimos.find(u => u.modulo === m)?._max.createdAt ?? null;
  const dias = (d: Date | null) => (d ? Math.floor((Date.now() - d.getTime()) / 86_400_000) : null);
  return { sinResolver, diasMaternidad: camadas ? dias(ultimo("MATERNIDAD")) : null, diasPlantel: dias(ultimo("PLANTEL")), hayConteos: ultimos.length > 0 };
}
