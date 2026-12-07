// KurPorc Campo · la orden de trabajo del día de un módulo: lo que hay que hacer, con qué cerda o lote y dónde.
// Junta el manejo calculado (servir, controlar celo, diagnosticar, trasladar, partos, destetes), las vacunas
// programadas en Sanidad y las tareas manuales. Cada ítem dice qué carga lo resuelve en la app.
import "server-only";
import prisma from "@/lib/db/prisma";
import { accionesGestacion } from "@/lib/gestacion/acciones";
import { accionesMaternidad } from "@/lib/maternidad/acciones";
import type { Permisos } from "@/lib/permisos/servidor";
import { puede } from "@/lib/permisos/servidor";

export const MODULOS_CAMPO = {
  GESTACION:  { etiqueta: "Gestación",  sector: "gestacion",  permiso: "gestacion.servicios.ver" },
  MATERNIDAD: { etiqueta: "Maternidad", sector: "maternidad", permiso: "maternidad.partos.ver" },
  INICIACION: { etiqueta: "Iniciación", sector: "iniciacion", permiso: "destete.lotes.ver" },
  ENGORDE:    { etiqueta: "Engorde",    sector: "engorde",    permiso: "engorde.lotes.ver" },
} as const;
export type ModuloCampo = keyof typeof MODULOS_CAMPO;
export const esModuloCampo = (x: unknown): x is ModuloCampo => typeof x === "string" && x in MODULOS_CAMPO;

export function modulosDe(p: Permisos | null): ModuloCampo[] {
  return (Object.keys(MODULOS_CAMPO) as ModuloCampo[]).filter(m => puede(p, MODULOS_CAMPO[m].permiso));
}

/** Qué carga de la app resuelve la tarea. «web» = se hace en la web (por ahora). */
export type AccionCampo =
  | { tipo: "servicio"; sowId: string; caravana: string }
  | { tipo: "celo"; sowId: string; caravana: string }
  | { tipo: "vacuna"; eventoId: string; vacunaId: string; vacuna: string; dosis: number; a: string }
  | { tipo: "diagnostico"; sowId: string; caravana: string }
  | { tipo: "parto"; sowId: string; caravana: string }
  | { tipo: "destete"; farrowingId: string; caravana: string }
  | { tipo: "tilde"; tareaId: string }
  | { tipo: "web"; href: string };

export type TareaCampo = {
  id: string; nivel: "atrasado" | "hoy" | "pronto"; enDias: number;
  grupo: "Servicios y celos" | "Diagnósticos" | "Traslados" | "Partos y destetes" | "Vacunas" | "Otras tareas";
  titulo: string; detalle: string; donde: string | null; accion: AccionCampo;
};

const DIA = 86_400_000;
const hoyPY = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(new Date());
const diasHasta = (d: Date) => Math.round((new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Asuncion" }).format(d)}T00:00:00Z`).getTime() - new Date(`${hoyPY()}T00:00:00Z`).getTime()) / DIA);
const nivelDe = (n: number): TareaCampo["nivel"] => (n < 0 ? "atrasado" : n === 0 ? "hoy" : "pronto");

// Tareas que la app ya muestra por otro lado (manejo calculado, vacunas de Sanidad) o que no son del operador
const TIPOS_FUERA = /^(vacuna|hierro|diagnostico-prenez|parto-esperado|destete|alimentacion|control-temperatura|limpieza|desinfeccion|revision-datos)/;

export async function tareasDelDia(tenantId: string, modulo: ModuloCampo): Promise<TareaCampo[]> {
  const sector = MODULOS_CAMPO[modulo].sector;
  const hasta = new Date(Date.now() + 2 * DIA);
  const [manejo, vacunas, tareas] = await Promise.all([
    modulo === "GESTACION" ? accionesGestacion(tenantId) : modulo === "MATERNIDAD" ? accionesMaternidad(tenantId) : Promise.resolve([]),
    prisma.eventoVacunacion.findMany({
      where: { tenantId, sector, estado: { in: ["pendiente", "retrasado"] }, fecha: { lte: hasta } },
      orderBy: { fecha: "asc" }, take: 200,
      select: { id: true, vacunaId: true, fecha: true, targetLabel: true, dosisNecesarias: true, animalId: true, vacuna: { select: { nombre: true, viaAplicacion: true, dosisMl: true } } },
    }),
    prisma.task.findMany({
      where: { tenantId, sector, fechaCompletada: null, fechaVencimiento: { lte: hasta } },
      orderBy: { fechaVencimiento: "asc" }, take: 100,
      select: { id: true, tipo: true, titulo: true, descripcion: true, instrucciones: true, fechaVencimiento: true, targetLabel: true },
    }),
  ]);

  // Dónde está cada cerda (galpón / corral)
  const sowIds = Array.from(new Set([...manejo.map(a => a.sowId), ...vacunas.map(v => v.animalId)].filter((x): x is string => !!x)));
  const ubic = new Map((sowIds.length ? await prisma.sow.findMany({ where: { id: { in: sowIds } }, select: { id: true, galponAssigned: true, corralAssigned: true } }) : [])
    .map(s => [s.id, [s.galponAssigned && `Galpón ${s.galponAssigned}`, s.corralAssigned && `Corral ${s.corralAssigned}`].filter(Boolean).join(" · ") || null]));

  const out: TareaCampo[] = [];
  for (const a of manejo) {
    const donde = a.sowId ? ubic.get(a.sowId) ?? null : null;
    const caravana = a.caravana ?? "";
    const base = { id: a.id, nivel: a.nivel, enDias: a.enDias, titulo: a.titulo, detalle: a.detalle, donde };
    if (a.tipo === "servicio" && a.sowId) out.push({ ...base, grupo: "Servicios y celos", accion: { tipo: "servicio", sowId: a.sowId, caravana } });
    else if (a.tipo === "celo" && a.sowId) out.push({ ...base, grupo: "Servicios y celos", accion: { tipo: "celo", sowId: a.sowId, caravana } });
    else if (a.tipo === "diagnostico" && a.sowId) out.push({ ...base, grupo: "Diagnósticos", accion: { tipo: "diagnostico", sowId: a.sowId, caravana } });
    else if (a.tipo === "traslado" || a.tipo === "recibir") out.push({ ...base, grupo: "Traslados", accion: { tipo: "web", href: a.tipo === "recibir" ? "/maternidad" : "/gestacion" } });
    else if (a.tipo === "parto" && a.sowId) out.push({ ...base, grupo: "Partos y destetes", accion: { tipo: "parto", sowId: a.sowId, caravana } });
    else if (a.tipo === "destete" && a.id.startsWith("destete-")) out.push({ ...base, grupo: "Partos y destetes", accion: { tipo: "destete", farrowingId: a.id.slice("destete-".length), caravana } });
    else out.push({ ...base, grupo: "Partos y destetes", accion: { tipo: "web", href: "/maternidad?tab=ingreso" } });
  }
  for (const v of vacunas) {
    const n = diasHasta(v.fecha);
    const a = v.targetLabel ?? MODULOS_CAMPO[modulo].etiqueta;
    out.push({
      id: `vac-${v.id}`, nivel: nivelDe(n), enDias: n, grupo: "Vacunas",
      titulo: `${v.vacuna.nombre} · ${a}`,
      detalle: [`${v.dosisNecesarias} dosis`, v.vacuna.dosisMl ? `${Number(v.vacuna.dosisMl).toLocaleString("es-PY")} ml c/u` : null, v.vacuna.viaAplicacion].filter(Boolean).join(" · "),
      donde: v.animalId ? ubic.get(v.animalId) ?? null : null,
      accion: { tipo: "vacuna", eventoId: v.id, vacunaId: v.vacunaId, vacuna: v.vacuna.nombre, dosis: v.dosisNecesarias, a },
    });
  }
  for (const t of tareas) {
    if (TIPOS_FUERA.test(t.tipo)) continue;
    const n = diasHasta(t.fechaVencimiento);
    out.push({ id: `tarea-${t.id}`, nivel: nivelDe(n), enDias: n, grupo: t.tipo === "repeticion-celo" ? "Servicios y celos" : "Otras tareas",
      titulo: t.titulo, detalle: [t.descripcion, t.instrucciones].filter(Boolean).join(" "), donde: t.targetLabel, accion: { tipo: "tilde", tareaId: t.id } });
  }
  const orden = { atrasado: 0, hoy: 1, pronto: 2 };
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel] || a.enDias - b.enDias);
}
