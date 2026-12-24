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
} as const;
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
  const { hembras } = await plantelHembras(org);
  return hembras.filter(h => h.estado === "Lactando").map((h, i) => ({
    tipo: "CAMADA", referenciaId: h.id, etiqueta: h.caravana, detalle: [`día ${h.dias} de lactancia`, h.donde].filter(Boolean).join(" · "), orden: i, esperado: h.lechones ?? 0,
  }));
}

export async function abrirConteo(org: string, usuarioId: string, modulo: ModuloConteo, ciego: boolean, nota?: string) {
  const items = await fotoDelSistema(org, modulo);
  if (!items.length) throw new Error(modulo === "MATERNIDAD" ? "No hay madres con lechones para contar." : "No hay animales en el plantel.");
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
