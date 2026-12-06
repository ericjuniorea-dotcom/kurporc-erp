// Operaciones: cómo se describe cada carga y qué se puede corregir de ella (con sus recálculos y validaciones).
// Cada corrección se aplica dentro de una transacción y devuelve los cambios (antes → después) para el historial.
import "server-only";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/db/prisma";

type Tx = Prisma.TransactionClient;
export type Grupo = "produccion" | "finanzas";
export type Campo = { clave: string; etiqueta: string; tipo: "fecha" | "entero" | "decimal" | "texto" | "select"; valor: string; opciones?: { valor: string; texto: string }[]; ayuda?: string };
export type Cambio = { campo: string; antes: string; despues: string };
export type Descripcion = { titulo: string; detalle: string; anulada: boolean; href?: string };

const DIA = 86_400_000;
const fISO = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
const fTxt = (d: Date | null | undefined) => (d ? `${d.toISOString().slice(8, 10)}/${d.toISOString().slice(5, 7)}/${d.toISOString().slice(0, 4)}` : "—");
const num = (v: unknown) => (v === null || v === undefined ? "" : String(Number(v)));
const gs = (v: unknown) => `₲ ${Number(v ?? 0).toLocaleString("es-PY")}`;
const car = (s: { caravanaCode: string | null; identCode: string } | null | undefined) => (s ? s.caravanaCode || s.identCode : "?");
export class ErrorCorreccion extends Error {}
const falla = (t: string): never => { throw new ErrorCorreccion(t); };

/** Fecha nueva (YYYY-MM-DD) conservando la hora del registro original. */
function nuevaFecha(valor: string, original: Date, minimo?: Date | null, nombreMin?: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) falla("Fecha inválida.");
  const d = new Date(`${valor}T00:00:00.000Z`);
  d.setUTCHours(original.getUTCHours(), original.getUTCMinutes(), original.getUTCSeconds());
  if (d.getTime() > Date.now() + DIA) falla("La fecha no puede ser futura.");
  if (d.getUTCFullYear() < 2000) falla("Fecha inválida.");
  if (minimo && d.getTime() < new Date(Date.UTC(minimo.getUTCFullYear(), minimo.getUTCMonth(), minimo.getUTCDate())).getTime()) falla(`La fecha no puede ser anterior ${nombreMin ?? "al evento anterior"} (${fTxt(minimo)}).`);
  return d;
}
const entero = (v: string, min = 0, max = 10_000) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) falla(`Cantidad inválida (entre ${min} y ${max}).`); return n; };
const decimal = (v: string) => { const n = Number(String(v).replace(",", ".")); if (!(n >= 0) || !Number.isFinite(n)) falla("Número inválido."); return n; };

type Def = {
  grupo: Grupo;
  describir: (ids: string[]) => Promise<Map<string, Descripcion>>;
  campos?: (id: string) => Promise<Campo[] | null>;
  aplicar?: (tx: Tx, id: string, v: Record<string, string>) => Promise<Cambio[]>;
};

const CAUSAS: Record<string, string> = { WEAKNESS: "Flaqueza", CRUSHING: "Aplastamiento", DIARRHEA: "Diarrea", DEFICIENT: "Deficiente", DISEASE: "Enfermedad", SHELTER: "Refugio", HYPOTHERMIA: "Hipotermia", ACCIDENT: "Accidente", CONGENITAL: "Defecto congénito", ELIMINATED: "Eliminado", OTHER: "Otra" };
const RESULTADOS: Record<string, string> = { PREGNANT: "Preñada", NOT_PREGNANT: "Vacía", RECHECK: "Repetir diagnóstico" };

/** Descripción genérica (tipos sin descripción propia): fecha de la operación. */
const generica = (tabla: string): Def["describir"] => async ids => new Map(ids.map(id => [id, { titulo: tabla, detalle: "", anulada: false }]));

export const DEFINICIONES: Record<string, Def> = {
  // ── Maternidad ───────────────────────────────────────────────────────────────
  weaning_events: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.weaningEvent.findMany({ where: { id: { in: ids } }, select: { id: true, weaningDate: true, pigletsWeaned: true, lactationDays: true, nurseryBatch: { select: { batchCode: true } }, farrowing: { select: { sow: { select: { caravanaCode: true, identCode: true } } } } } }))
      .map(w => [w.id, { titulo: `Destete de la cerda ${car(w.farrowing.sow)}`, detalle: `${w.pigletsWeaned} lechones · ${w.lactationDays} días de lactancia${w.nurseryBatch ? ` · lote ${w.nurseryBatch.batchCode}` : ""}`, anulada: false, href: "/maternidad" }])),
    campos: async id => {
      const w = await prisma.weaningEvent.findUnique({ where: { id }, select: { weaningDate: true, pigletsWeaned: true, totalLitterWeightKg: true } });
      return w && [
        { clave: "fecha", etiqueta: "Fecha del destete", tipo: "fecha", valor: fISO(w.weaningDate), ayuda: "Se recalculan los días de lactancia." },
        { clave: "destetados", etiqueta: "Lechones destetados", tipo: "entero", valor: String(w.pigletsWeaned), ayuda: "La diferencia se corrige también en el lote de Iniciación." },
        { clave: "peso", etiqueta: "Peso total de la camada (kg)", tipo: "decimal", valor: num(w.totalLitterWeightKg) },
      ];
    },
    aplicar: async (tx, id, v) => {
      const w = await tx.weaningEvent.findUnique({ where: { id }, include: { farrowing: { select: { startDatetime: true, bornAlive: true } } } });
      if (!w) return falla("El destete no existe.");
      const out: Cambio[] = []; const data: Prisma.WeaningEventUpdateInput = {};
      let destetados = w.pigletsWeaned, peso = Number(w.totalLitterWeightKg);
      if (v.fecha !== undefined && v.fecha !== fISO(w.weaningDate)) {
        const f = nuevaFecha(v.fecha, w.weaningDate, w.farrowing.startDatetime, "al parto");
        const lact = Math.floor((f.getTime() - w.farrowing.startDatetime.getTime()) / DIA);
        data.weaningDate = f; data.lactationDays = lact;
        out.push({ campo: "Fecha del destete", antes: fTxt(w.weaningDate), despues: fTxt(f) }, { campo: "Días de lactancia", antes: String(w.lactationDays), despues: String(lact) });
      }
      if (v.destetados !== undefined && Number(v.destetados) !== w.pigletsWeaned) {
        destetados = entero(v.destetados, 0, 40);
        const delta = destetados - w.pigletsWeaned;
        if (w.nurseryBatchId) {
          const lote = await tx.nurseryBatch.findUnique({ where: { id: w.nurseryBatchId }, select: { currentCount: true, batchCode: true } });
          if (lote && lote.currentCount + delta < 0) falla(`El lote ${lote.batchCode} tiene ${lote.currentCount} lechones: no se pueden sacar ${-delta}.`);
          if (lote) await tx.nurseryBatch.update({ where: { id: w.nurseryBatchId }, data: { currentCount: { increment: delta }, isActive: true } });
          out.push({ campo: `Lechones en el lote ${lote?.batchCode ?? ""}`.trim(), antes: String(lote?.currentCount ?? ""), despues: String((lote?.currentCount ?? 0) + delta) });
        }
        data.pigletsWeaned = destetados;
        out.push({ campo: "Lechones destetados", antes: String(w.pigletsWeaned), despues: String(destetados) });
      }
      if (v.peso !== undefined && decimal(v.peso) !== peso) { out.push({ campo: "Peso total de la camada (kg)", antes: num(peso), despues: num(decimal(v.peso)) }); peso = decimal(v.peso); data.totalLitterWeightKg = peso; }
      if (data.pigletsWeaned !== undefined || data.totalLitterWeightKg !== undefined) data.avgPigletWeightKg = destetados ? Math.round((peso / destetados) * 1000) / 1000 : 0;
      if (out.length) await tx.weaningEvent.update({ where: { id }, data });
      return out;
    },
  },
  farrowing_events: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.farrowingEvent.findMany({ where: { id: { in: ids } }, select: { id: true, codigo: true, bornAlive: true, bornDead: true, mummified: true, sow: { select: { caravanaCode: true, identCode: true } } } }))
      .map(p => [p.id, { titulo: `Parto ${p.codigo ?? ""} de la cerda ${car(p.sow)}`.replace("  ", " "), detalle: `${p.bornAlive} vivos · ${p.bornDead} muertos · ${p.mummified} momias`, anulada: false, href: "/maternidad" }])),
    campos: async id => {
      const p = await prisma.farrowingEvent.findUnique({ where: { id }, select: { startDatetime: true, bornAlive: true, bornDead: true, mummified: true, totalLitterWeightKg: true } });
      return p && [
        { clave: "fecha", etiqueta: "Fecha del parto", tipo: "fecha", valor: fISO(p.startDatetime), ayuda: "Se recalculan los días de gestación y, si ya se destetó, los de lactancia." },
        { clave: "vivos", etiqueta: "Nacidos vivos", tipo: "entero", valor: String(p.bornAlive) },
        { clave: "muertos", etiqueta: "Nacidos muertos", tipo: "entero", valor: String(p.bornDead) },
        { clave: "momias", etiqueta: "Momificados", tipo: "entero", valor: String(p.mummified) },
        { clave: "peso", etiqueta: "Peso total de la camada (kg)", tipo: "decimal", valor: num(p.totalLitterWeightKg) },
      ];
    },
    aplicar: async (tx, id, v) => {
      const p = await tx.farrowingEvent.findUnique({ where: { id }, include: { serviceEvent: { select: { serviceDate: true } }, weaning: { select: { id: true, weaningDate: true, lactationDays: true } } } });
      if (!p) return falla("El parto no existe.");
      const out: Cambio[] = []; const data: Prisma.FarrowingEventUpdateInput = {};
      if (v.fecha !== undefined && v.fecha !== fISO(p.startDatetime)) {
        const f = nuevaFecha(v.fecha, p.startDatetime, p.serviceEvent?.serviceDate ?? null, "al servicio");
        if (p.weaning && f.getTime() > p.weaning.weaningDate.getTime()) falla("El parto no puede ser después del destete.");
        data.startDatetime = f; out.push({ campo: "Fecha del parto", antes: fTxt(p.startDatetime), despues: fTxt(f) });
        if (p.serviceEvent) { const g = Math.round((f.getTime() - p.serviceEvent.serviceDate.getTime()) / DIA); data.gestationDays = g; out.push({ campo: "Días de gestación", antes: String(p.gestationDays ?? ""), despues: String(g) }); }
        if (p.weaning) { const l = Math.floor((p.weaning.weaningDate.getTime() - f.getTime()) / DIA); await tx.weaningEvent.update({ where: { id: p.weaning.id }, data: { lactationDays: l } }); out.push({ campo: "Días de lactancia", antes: String(p.weaning.lactationDays), despues: String(l) }); }
      }
      let vivos = p.bornAlive, muertos = p.bornDead, momias = p.mummified;
      if (v.vivos !== undefined && Number(v.vivos) !== vivos) { vivos = entero(v.vivos, 0, 40); out.push({ campo: "Nacidos vivos", antes: String(p.bornAlive), despues: String(vivos) }); }
      if (v.muertos !== undefined && Number(v.muertos) !== muertos) { muertos = entero(v.muertos, 0, 40); out.push({ campo: "Nacidos muertos", antes: String(p.bornDead), despues: String(muertos) }); }
      if (v.momias !== undefined && Number(v.momias) !== momias) { momias = entero(v.momias, 0, 40); out.push({ campo: "Momificados", antes: String(p.mummified), despues: String(momias) }); }
      if (vivos !== p.bornAlive || muertos !== p.bornDead || momias !== p.mummified) { data.bornAlive = vivos; data.bornDead = muertos; data.mummified = momias; data.totalBorn = vivos + muertos + momias; }
      let peso = Number(p.totalLitterWeightKg ?? 0);
      if (v.peso !== undefined && v.peso !== "" && decimal(v.peso) !== peso) { out.push({ campo: "Peso total de la camada (kg)", antes: num(p.totalLitterWeightKg), despues: num(decimal(v.peso)) }); peso = decimal(v.peso); data.totalLitterWeightKg = peso; }
      if (data.bornAlive !== undefined || data.totalLitterWeightKg !== undefined) data.avgPigletWeightKg = vivos && peso ? Math.round((peso / vivos) * 1000) / 1000 : null;
      if (out.length) await tx.farrowingEvent.update({ where: { id }, data });
      return out;
    },
  },
  piglet_deaths: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.pigletDeath.findMany({ where: { id: { in: ids } }, select: { id: true, quantity: true, cause: true, farrowing: { select: { sow: { select: { caravanaCode: true, identCode: true } } } } } }))
      .map(d => [d.id, { titulo: `Muerte de lechón de la cerda ${car(d.farrowing.sow)}`, detalle: `${d.quantity} · ${CAUSAS[d.cause] ?? d.cause}`, anulada: false, href: "/maternidad" }])),
    campos: async id => {
      const d = await prisma.pigletDeath.findUnique({ where: { id }, select: { deathDatetime: true, quantity: true, cause: true } });
      return d && [
        { clave: "fecha", etiqueta: "Fecha", tipo: "fecha", valor: fISO(d.deathDatetime) },
        { clave: "cantidad", etiqueta: "Cantidad", tipo: "entero", valor: String(d.quantity) },
        { clave: "causa", etiqueta: "Causa", tipo: "select", valor: d.cause, opciones: Object.entries(CAUSAS).map(([valor, texto]) => ({ valor, texto })) },
      ];
    },
    aplicar: async (tx, id, v) => {
      const d = await tx.pigletDeath.findUnique({ where: { id }, include: { farrowing: { select: { startDatetime: true } } } });
      if (!d) return falla("El registro no existe.");
      const out: Cambio[] = []; const data: Prisma.PigletDeathUpdateInput = {};
      if (v.fecha !== undefined && v.fecha !== fISO(d.deathDatetime)) { const f = nuevaFecha(v.fecha, d.deathDatetime, d.farrowing.startDatetime, "al parto"); data.deathDatetime = f; data.ageAtDeathDays = Math.floor((f.getTime() - d.farrowing.startDatetime.getTime()) / DIA); out.push({ campo: "Fecha", antes: fTxt(d.deathDatetime), despues: fTxt(f) }); }
      if (v.cantidad !== undefined && Number(v.cantidad) !== d.quantity) { const c = entero(v.cantidad, 1, 30); data.quantity = c; out.push({ campo: "Cantidad", antes: String(d.quantity), despues: String(c) }); }
      if (v.causa !== undefined && v.causa !== d.cause) { if (!CAUSAS[v.causa]) falla("Causa inválida."); data.cause = v.causa as never; out.push({ campo: "Causa", antes: CAUSAS[d.cause] ?? d.cause, despues: CAUSAS[v.causa] }); }
      if (out.length) await tx.pigletDeath.update({ where: { id }, data });
      return out;
    },
  },
  piglet_movements: { grupo: "produccion", describir: async ids => new Map((await prisma.pigletMovement.findMany({ where: { id: { in: ids } }, select: { id: true, quantity: true, origin: { select: { sow: { select: { caravanaCode: true, identCode: true } } } }, destination: { select: { sow: { select: { caravanaCode: true, identCode: true } } } } } })).map(m => [m.id, { titulo: `Adopción: ${m.quantity} lechones`, detalle: `de la cerda ${car(m.origin.sow)} a la ${car(m.destination.sow)}`, anulada: false, href: "/maternidad" }])) },
  procedimientos_maternidad: { grupo: "produccion", describir: generica("Procedimiento de maternidad") },

  // ── Gestación ────────────────────────────────────────────────────────────────
  service_events: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.serviceEvent.findMany({ where: { id: { in: ids } }, select: { id: true, codigo: true, serviceType: true, sow: { select: { caravanaCode: true, identCode: true } }, boar: { select: { caravanaCode: true, identCode: true } } } }))
      .map(s => [s.id, { titulo: `Servicio ${s.codigo ?? ""} de la cerda ${car(s.sow)}`.replace("  ", " "), detalle: `${s.serviceType === "AI" ? "Inseminación" : "Monta"}${s.boar ? ` · verraco ${car(s.boar)}` : ""}`, anulada: false, href: "/gestacion" }])),
    campos: async id => {
      const s = await prisma.serviceEvent.findUnique({ where: { id }, select: { serviceDate: true, boarId: true, employeeId: true, tenantId: true } });
      if (!s) return null;
      const [verracos, gente] = await Promise.all([
        prisma.boar.findMany({ where: { tenantId: s.tenantId }, select: { id: true, caravanaCode: true, identCode: true, geneticLine: true } }),
        prisma.employee.findMany({ where: { tenantId: s.tenantId, isActive: true }, select: { id: true, name: true } }),
      ]);
      return [
        { clave: "fecha", etiqueta: "Fecha del servicio", tipo: "fecha", valor: fISO(s.serviceDate), ayuda: "Cambia el parto previsto y el ciclo." },
        { clave: "verraco", etiqueta: "Verraco", tipo: "select", valor: s.boarId ?? "", opciones: [{ valor: "", texto: "Sin verraco (inseminación sin dosis)" }, ...verracos.map(b => ({ valor: b.id, texto: `${car(b)}${b.geneticLine ? ` · ${b.geneticLine}` : ""}` }))] },
        { clave: "empleado", etiqueta: "Lo hizo", tipo: "select", valor: s.employeeId ?? "", opciones: [{ valor: "", texto: "Sin dato" }, ...gente.map(g => ({ valor: g.id, texto: g.name }))] },
      ];
    },
    aplicar: async (tx, id, v) => {
      const s = await tx.serviceEvent.findUnique({ where: { id }, include: { farrowing: { select: { startDatetime: true } }, boar: { select: { caravanaCode: true, identCode: true } } } });
      if (!s) return falla("El servicio no existe.");
      const out: Cambio[] = []; const data: Prisma.ServiceEventUncheckedUpdateInput = {};
      if (v.fecha !== undefined && v.fecha !== fISO(s.serviceDate)) {
        const f = nuevaFecha(v.fecha, s.serviceDate);
        if (s.farrowing && f.getTime() >= s.farrowing.startDatetime.getTime()) falla("El servicio no puede ser después del parto.");
        data.serviceDate = f; out.push({ campo: "Fecha del servicio", antes: fTxt(s.serviceDate), despues: fTxt(f) });
      }
      if (v.verraco !== undefined && (v.verraco || null) !== s.boarId) {
        const b = v.verraco ? await tx.boar.findFirst({ where: { id: v.verraco, tenantId: s.tenantId } }) : null;
        if (v.verraco && !b) falla("Ese verraco no existe.");
        data.boarId = b?.id ?? null; out.push({ campo: "Verraco", antes: s.boar ? car(s.boar) : "—", despues: b ? car(b) : "—" });
      }
      if (v.empleado !== undefined && (v.empleado || null) !== s.employeeId) {
        const [a, b] = await Promise.all([s.employeeId ? tx.employee.findUnique({ where: { id: s.employeeId }, select: { name: true } }) : null, v.empleado ? tx.employee.findFirst({ where: { id: v.empleado, tenantId: s.tenantId }, select: { name: true } }) : null]);
        if (v.empleado && !b) falla("Esa persona no existe.");
        data.employeeId = v.empleado || null; out.push({ campo: "Lo hizo", antes: a?.name ?? "—", despues: b?.name ?? "—" });
      }
      if (out.length) await tx.serviceEvent.update({ where: { id }, data });
      return out;
    },
  },
  heat_repeats: fechaSimple("heatRepeat", "repeatDate", "Repetición de celo", "/gestacion"),
  abortion_events: fechaSimple("abortionEvent", "abortionDate", "Aborto", "/gestacion"),
  pregnancy_checks: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.pregnancyCheck.findMany({ where: { id: { in: ids } }, select: { id: true, result: true, sow: { select: { caravanaCode: true, identCode: true } } } }))
      .map(c => [c.id, { titulo: `Diagnóstico de la cerda ${car(c.sow)}`, detalle: RESULTADOS[c.result] ?? c.result, anulada: false, href: "/gestacion" }])),
    campos: async id => {
      const c = await prisma.pregnancyCheck.findUnique({ where: { id }, select: { checkDate: true, result: true } });
      return c && [
        { clave: "fecha", etiqueta: "Fecha", tipo: "fecha", valor: fISO(c.checkDate) },
        { clave: "resultado", etiqueta: "Resultado", tipo: "select", valor: c.result, opciones: Object.entries(RESULTADOS).map(([valor, texto]) => ({ valor, texto })) },
      ];
    },
    aplicar: async (tx, id, v) => {
      const c = await tx.pregnancyCheck.findUnique({ where: { id } });
      if (!c) return falla("El diagnóstico no existe.");
      const out: Cambio[] = []; const data: Prisma.PregnancyCheckUpdateInput = {};
      if (v.fecha !== undefined && v.fecha !== fISO(c.checkDate)) { const f = nuevaFecha(v.fecha, c.checkDate); data.checkDate = f; out.push({ campo: "Fecha", antes: fTxt(c.checkDate), despues: fTxt(f) }); }
      if (v.resultado !== undefined && v.resultado !== c.result) { if (!RESULTADOS[v.resultado]) falla("Resultado inválido."); data.result = v.resultado as never; out.push({ campo: "Resultado", antes: RESULTADOS[c.result] ?? c.result, despues: RESULTADOS[v.resultado] }); }
      if (out.length) await tx.pregnancyCheck.update({ where: { id }, data });
      return out;
    },
  },

  // ── Plantel ──────────────────────────────────────────────────────────────────
  sows: { grupo: "produccion", describir: async ids => new Map((await prisma.sow.findMany({ where: { id: { in: ids } }, select: { id: true, caravanaCode: true, identCode: true, geneticLine: true } })).map(s => [s.id, { titulo: `Alta de la reproductora ${car(s)}`, detalle: s.geneticLine ?? "", anulada: false, href: "/plantel" }])) },
  boars: { grupo: "produccion", describir: async ids => new Map((await prisma.boar.findMany({ where: { id: { in: ids } }, select: { id: true, caravanaCode: true, identCode: true, geneticLine: true } })).map(s => [s.id, { titulo: `Alta del verraco ${car(s)}`, detalle: s.geneticLine ?? "", anulada: false, href: "/plantel" }])) },
  sow_discards: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.sowDiscard.findMany({ where: { id: { in: ids } }, select: { id: true, reason: true, motivoPrincipal: true, sow: { select: { caravanaCode: true, identCode: true } } } })).map(d => [d.id, { titulo: `Descarte de la cerda ${car(d.sow)}`, detalle: d.motivoPrincipal || d.reason, anulada: false, href: "/plantel" }])),
    campos: async id => { const d = await prisma.sowDiscard.findUnique({ where: { id }, select: { discardDate: true, reason: true } }); return d && [{ clave: "fecha", etiqueta: "Fecha del descarte", tipo: "fecha", valor: fISO(d.discardDate) }, { clave: "motivo", etiqueta: "Motivo", tipo: "texto", valor: d.reason }]; },
    aplicar: async (tx, id, v) => {
      const d = await tx.sowDiscard.findUnique({ where: { id } });
      if (!d) return falla("El descarte no existe.");
      const out: Cambio[] = []; const data: Prisma.SowDiscardUpdateInput = {};
      if (v.fecha !== undefined && v.fecha !== fISO(d.discardDate)) { const f = nuevaFecha(v.fecha, d.discardDate); data.discardDate = f; out.push({ campo: "Fecha del descarte", antes: fTxt(d.discardDate), despues: fTxt(f) }); }
      if (v.motivo !== undefined && v.motivo.trim() && v.motivo.trim() !== d.reason) { data.reason = v.motivo.trim().slice(0, 200); out.push({ campo: "Motivo", antes: d.reason, despues: v.motivo.trim() }); }
      if (out.length) await tx.sowDiscard.update({ where: { id }, data });
      return out;
    },
  },

  // ── Iniciación y Engorde ────────────────────────────────────────────────────
  weight_records: { grupo: "produccion", describir: async ids => new Map((await prisma.weightRecord.findMany({ where: { id: { in: ids } }, select: { id: true, animalCount: true, totalWeightKg: true, nurseryBatch: { select: { batchCode: true } }, growingBatch: { select: { batchCode: true } } } })).map(w => [w.id, { titulo: `Pesaje del lote ${w.nurseryBatch?.batchCode ?? w.growingBatch?.batchCode ?? ""}`, detalle: `${w.animalCount} animales · ${num(w.totalWeightKg)} kg`, anulada: false }])) },
  phase_changes: { grupo: "produccion", describir: generica("Cambio de fase") },
  animal_events: { grupo: "produccion", describir: async ids => new Map((await prisma.animalEvent.findMany({ where: { id: { in: ids } }, select: { id: true, description: true, eventType: true, sow: { select: { caravanaCode: true, identCode: true } } } })).map(e => [e.id, e.eventType === "HEAT_OBSERVED"
    ? { titulo: `Celo de la cerda ${e.sow ? e.sow.caravanaCode || e.sow.identCode : ""}`.trim(), detalle: e.description ?? "", anulada: false, href: "/gestacion" }
    : { titulo: "Muerte en lote de Iniciación", detalle: e.description ?? "", anulada: false, href: "/recria" }])) },
  growing_batches: { grupo: "produccion", describir: async ids => new Map((await prisma.growingBatch.findMany({ where: { id: { in: ids } }, select: { id: true, batchCode: true, currentCount: true } })).map(g => [g.id, { titulo: `Ingreso del lote de engorde ${g.batchCode}`, detalle: `${g.currentCount} animales hoy`, anulada: false, href: "/engorde" }])) },
  growing_deaths: { grupo: "produccion", describir: generica("Muerte en engorde") },
  growing_transfers: { grupo: "produccion", describir: generica("Transferencia entre lotes") },
  growing_other_exits: { grupo: "produccion", describir: generica("Otra salida de engorde") },
  feed_records: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.feedRecord.findMany({ where: { id: { in: ids } }, select: { id: true, quantityKg: true, anuladoEn: true, feedType: { select: { name: true } } } })).map(f => [f.id, { titulo: `Entrega de ${f.feedType.name}`, detalle: `${num(f.quantityKg)} kg`, anulada: !!f.anuladoEn, href: "/sanidad" }])),
    campos: async id => { const f = await prisma.feedRecord.findUnique({ where: { id }, select: { recordDate: true, quantityKg: true } }); return f && [{ clave: "fecha", etiqueta: "Fecha", tipo: "fecha", valor: fISO(f.recordDate) }, { clave: "kg", etiqueta: "Cantidad (kg)", tipo: "decimal", valor: num(f.quantityKg) }]; },
    aplicar: async (tx, id, v) => {
      const f = await tx.feedRecord.findUnique({ where: { id } });
      if (!f) return falla("La entrega no existe.");
      if (f.anuladoEn) falla("Esta entrega está anulada.");
      const out: Cambio[] = []; const data: Prisma.FeedRecordUpdateInput = {};
      if (v.fecha !== undefined && v.fecha !== fISO(f.recordDate)) { const d = nuevaFecha(v.fecha, f.recordDate); data.recordDate = d; out.push({ campo: "Fecha", antes: fTxt(f.recordDate), despues: fTxt(d) }); }
      if (v.kg !== undefined && decimal(v.kg) !== Number(f.quantityKg)) { data.quantityKg = decimal(v.kg); out.push({ campo: "Cantidad (kg)", antes: num(f.quantityKg), despues: num(decimal(v.kg)) }); }
      if (out.length) await tx.feedRecord.update({ where: { id }, data });
      return out;
    },
  },

  // ── Sanidad ─────────────────────────────────────────────────────────────────
  aplicaciones_vacunas: {
    grupo: "produccion",
    describir: async ids => new Map((await prisma.aplicacionVacuna.findMany({ where: { id: { in: ids } }, select: { id: true, dosisAplicadas: true, anuladaEn: true, vacuna: { select: { nombre: true } }, evento: { select: { targetLabel: true, sector: true } } } }))
      .map(a => [a.id, { titulo: `Vacunación: ${a.vacuna.nombre}`, detalle: `${a.evento.targetLabel ?? a.evento.sector} · ${num(a.dosisAplicadas)} dosis`, anulada: !!a.anuladaEn, href: "/sanidad" }])),
    campos: async id => { const a = await prisma.aplicacionVacuna.findUnique({ where: { id }, select: { fechaAplicacion: true } }); return a && [{ clave: "fecha", etiqueta: "Fecha de aplicación", tipo: "fecha", valor: fISO(a.fechaAplicacion) }]; },
    aplicar: async (tx, id, v) => {
      const a = await tx.aplicacionVacuna.findUnique({ where: { id } });
      if (!a) return falla("La aplicación no existe.");
      if (a.anuladaEn) falla("Esta aplicación está anulada.");
      if (v.fecha === undefined || v.fecha === fISO(a.fechaAplicacion)) return [];
      const f = nuevaFecha(v.fecha, a.fechaAplicacion);
      await tx.aplicacionVacuna.update({ where: { id }, data: { fechaAplicacion: f } });
      return [{ campo: "Fecha de aplicación", antes: fTxt(a.fechaAplicacion), despues: fTxt(f) }];
    },
  },
  curative_treatments: { grupo: "produccion", describir: generica("Tratamiento") },
  necropsias: { grupo: "produccion", describir: generica("Necropsia") },

  // ── Inventario y transferencias ─────────────────────────────────────────────
  movimientos_inventario: { grupo: "produccion", describir: async ids => new Map((await prisma.movimientoInventario.findMany({ where: { id: { in: ids } }, select: { id: true, tipo: true, cantidad: true, motivo: true, producto: { select: { nombre: true, unidadMedida: true } } } } as never) as unknown as { id: string; tipo: string; cantidad: unknown; motivo: string | null; producto: { nombre: string; unidadMedida: string } }[]).map(m => [m.id, { titulo: `${m.tipo === "ENTRADA" ? "Entrada" : "Salida"} de ${m.producto.nombre}`, detalle: `${num(m.cantidad)} ${m.producto.unidadMedida.toLowerCase()}${m.motivo ? ` · ${m.motivo}` : ""}`, anulada: false, href: "/inventario" }])) },
  recepcion_inventario: { grupo: "produccion", describir: generica("Recepción de compra") },
  conteo_inventario: { grupo: "produccion", describir: generica("Conteo de inventario") },
  transferencias_animales: { grupo: "produccion", describir: async ids => new Map((await prisma.transferenciaAnimal.findMany({ where: { id: { in: ids } }, select: { id: true, origen: true, destino: true, cantidad: true, categoria: true, estado: true, motivo: true } } as never) as unknown as { id: string; origen: string; destino: string; cantidad: number; categoria: string; estado: string; motivo: string }[]).map(t => [t.id, { titulo: `Traslado ${t.origen.toLowerCase()} → ${t.destino.toLowerCase()}`, detalle: `${t.cantidad} · ${t.estado.toLowerCase()} · ${t.motivo}`, anulada: t.estado === "ANULADA", href: "/transferencias" }])) },

  // ── Finanzas ────────────────────────────────────────────────────────────────
  movimiento: {
    grupo: "finanzas",
    describir: async ids => new Map((await prisma.movimiento.findMany({ where: { id: { in: ids } }, select: { id: true, concepto: true, montoGs: true, estado: true, tipo: true, origen: true, contraparte: { select: { nombre: true } }, categoria: { select: { nombre: true } } } }))
      .map(m => [m.id, { titulo: `${m.origen === "CUOTA_PRESTAMO" ? "Cuota de préstamo" : m.origen === "PROVISION" ? "Gasto fijo" : m.tipo === "INGRESO" ? "Ingreso" : m.tipo === "INVERSION" ? "Inversión" : m.tipo === "FINANCIAMIENTO" ? "Financiamiento" : "Gasto"}: ${m.concepto}`, detalle: `${gs(m.montoGs)} · ${m.categoria.nombre}${m.contraparte ? ` · ${m.contraparte.nombre}` : ""} · ${m.estado.toLowerCase().replace("_", " ")}`, anulada: m.estado === "ANULADO", href: "/finanzas/movimientos" }])),
    campos: async id => {
      const m = await prisma.movimiento.findUnique({ where: { id }, select: { fecha: true, concepto: true, montoGs: true, facturaNumero: true, observacion: true, contraparte: { select: { nombre: true } }, pagos: { select: { id: true } } } });
      return m && [
        { clave: "fecha", etiqueta: "Fecha", tipo: "fecha", valor: fISO(m.fecha), ayuda: "Si cambia de mes, pasa al mes nuevo (los dos tienen que estar abiertos)." },
        { clave: "concepto", etiqueta: "Concepto", tipo: "texto", valor: m.concepto },
        { clave: "contraparte", etiqueta: "Proveedor o cliente", tipo: "texto", valor: m.contraparte?.nombre ?? "" },
        { clave: "factura", etiqueta: "Nº de factura o remito", tipo: "texto", valor: m.facturaNumero ?? "" },
        { clave: "observacion", etiqueta: "Observación", tipo: "texto", valor: m.observacion ?? "" },
        ...(m.pagos.length ? [] : [{ clave: "monto", etiqueta: "Monto (₲)", tipo: "entero" as const, valor: m.montoGs.toString(), ayuda: "Solo mientras no tenga pagos registrados." }]),
      ];
    },
    aplicar: async (tx, id, v) => {
      const m = await tx.movimiento.findUnique({ where: { id }, include: { contraparte: { select: { nombre: true } }, pagos: { select: { id: true } } } });
      if (!m) return falla("El movimiento no existe.");
      if (m.estado === "ANULADO") falla("Este movimiento está anulado: no se corrige.");
      const out: Cambio[] = []; const data: Prisma.MovimientoUncheckedUpdateInput = {};
      if (v.fecha !== undefined && v.fecha !== fISO(m.fecha)) { if (!/^\d{4}-\d{2}-\d{2}$/.test(v.fecha)) falla("Fecha inválida."); data.fecha = new Date(`${v.fecha}T00:00:00.000Z`); out.push({ campo: "Fecha", antes: fTxt(m.fecha), despues: fTxt(new Date(`${v.fecha}T00:00:00Z`)) }); }
      if (v.concepto !== undefined && v.concepto.trim() && v.concepto.trim() !== m.concepto) { data.concepto = v.concepto.trim().slice(0, 200); out.push({ campo: "Concepto", antes: m.concepto, despues: v.concepto.trim() }); }
      if (v.contraparte !== undefined && v.contraparte.trim() !== (m.contraparte?.nombre ?? "")) {
        const nombre = v.contraparte.trim();
        const c = nombre ? await tx.contraparte.upsert({ where: { organizacionId_nombre: { organizacionId: m.organizacionId, nombre } }, create: { organizacionId: m.organizacionId, nombre, tipo: m.tipo === "INGRESO" ? "CLIENTE" : "PROVEEDOR" }, update: {} }) : null;
        data.contraparteId = c?.id ?? null; out.push({ campo: "Proveedor o cliente", antes: m.contraparte?.nombre ?? "—", despues: nombre || "—" });
      }
      if (v.factura !== undefined && v.factura.trim() !== (m.facturaNumero ?? "")) { data.facturaNumero = v.factura.trim() || null; out.push({ campo: "Factura o remito", antes: m.facturaNumero ?? "—", despues: v.factura.trim() || "—" }); }
      if (v.observacion !== undefined && v.observacion.trim() !== (m.observacion ?? "")) { data.observacion = v.observacion.trim() || null; out.push({ campo: "Observación", antes: m.observacion ?? "—", despues: v.observacion.trim() || "—" }); }
      if (v.monto !== undefined && v.monto !== m.montoGs.toString()) {
        if (m.pagos.length) falla("El monto no se corrige si ya tiene pagos: anulá el movimiento y cargalo de nuevo.");
        if (!/^\d{1,15}$/.test(v.monto) || BigInt(v.monto) <= 0n) falla("Monto inválido.");
        data.montoGs = BigInt(v.monto); out.push({ campo: "Monto", antes: gs(m.montoGs), despues: gs(v.monto) });
      }
      if (out.length) await tx.movimiento.update({ where: { id }, data });
      return out;
    },
  },
  venta: {
    grupo: "finanzas",
    describir: async ids => new Map((await prisma.venta.findMany({ where: { id: { in: ids } }, select: { id: true, cantidad: true, tipoVenta: true, importeGs: true, estado: true, remitoFactura: true } })).map(v => [v.id, { titulo: `Venta de ${v.cantidad} ${v.tipoVenta === "LECHONES" ? "lechones" : "animales"}`, detalle: `${gs(v.importeGs)}${v.remitoFactura ? ` · remito ${v.remitoFactura}` : ""}`, anulada: v.estado === "ANULADA", href: "/finanzas/ventas" }])),
    campos: async id => { const v = await prisma.venta.findUnique({ where: { id }, select: { remitoFactura: true, guiaTraslado: true, recibePor: true } }); return v && [{ clave: "remito", etiqueta: "Nº de remito o factura", tipo: "texto", valor: v.remitoFactura ?? "" }, { clave: "guia", etiqueta: "Guía de traslado", tipo: "texto", valor: v.guiaTraslado ?? "" }, { clave: "recibe", etiqueta: "Entrega (puesto)", tipo: "texto", valor: v.recibePor ?? "" }]; },
    aplicar: async (tx, id, val) => {
      const v = await tx.venta.findUnique({ where: { id } });
      if (!v) return falla("La venta no existe.");
      if (v.estado === "ANULADA") falla("Esta venta está anulada.");
      const out: Cambio[] = []; const data: Prisma.VentaUpdateInput = {};
      const t = (k: string, campo: keyof typeof v, nombre: string, dk: "remitoFactura" | "guiaTraslado" | "recibePor") => { if (val[k] !== undefined && val[k].trim() !== ((v[campo] as string | null) ?? "")) { data[dk] = val[k].trim() || null; out.push({ campo: nombre, antes: (v[campo] as string | null) ?? "—", despues: val[k].trim() || "—" }); } };
      t("remito", "remitoFactura", "Remito o factura", "remitoFactura"); t("guia", "guiaTraslado", "Guía de traslado", "guiaTraslado"); t("recibe", "recibePor", "Entrega", "recibePor");
      if (out.length) { await tx.venta.update({ where: { id }, data }); if (data.remitoFactura !== undefined) await tx.movimiento.update({ where: { id: v.movimientoId }, data: { facturaNumero: data.remitoFactura as string | null } }); }
      return out;
    },
  },
  pago_movimiento: { grupo: "finanzas", describir: async ids => new Map((await prisma.pagoMovimiento.findMany({ where: { id: { in: ids } }, select: { id: true, montoGs: true, medioPago: true, movimiento: { select: { concepto: true, signo: true, estado: true } } } })).map(p => [p.id, { titulo: `${p.movimiento.signo > 0 ? "Cobro" : "Pago"}: ${p.movimiento.concepto}`, detalle: `${gs(p.montoGs)}${p.medioPago ? ` · ${p.medioPago.toLowerCase().replace("_", " ")}` : ""}`, anulada: p.movimiento.estado === "ANULADO", href: "/finanzas/movimientos" }])) },
  prestamo: { grupo: "finanzas", describir: async ids => new Map((await prisma.prestamo.findMany({ where: { id: { in: ids } }, select: { id: true, concepto: true, montoRecibidoGs: true, numeroCuotas: true } })).map(p => [p.id, { titulo: `Préstamo: ${p.concepto}`, detalle: `${gs(p.montoRecibidoGs)} en ${p.numeroCuotas} cuotas`, anulada: false, href: "/finanzas/deudas" }])) },
};

/** Tipos que solo cambian la fecha. */
function fechaSimple(modelo: "heatRepeat" | "abortionEvent", campo: "repeatDate" | "abortionDate", nombre: string, href: string): Def {
  const m = prisma[modelo] as unknown as { findMany: (a: unknown) => Promise<{ id: string; sow: { caravanaCode: string | null; identCode: string } }[]>; findUnique: (a: unknown) => Promise<Record<string, Date> | null> };
  return {
    grupo: "produccion",
    describir: async ids => new Map((await m.findMany({ where: { id: { in: ids } }, select: { id: true, sow: { select: { caravanaCode: true, identCode: true } } } })).map(x => [x.id, { titulo: `${nombre} de la cerda ${car(x.sow)}`, detalle: "", anulada: false, href }])),
    campos: async id => { const x = await m.findUnique({ where: { id }, select: { [campo]: true } }); return x && [{ clave: "fecha", etiqueta: "Fecha", tipo: "fecha", valor: fISO(x[campo]) }]; },
    aplicar: async (tx, id, v) => {
      const t = tx[modelo] as unknown as { findUnique: (a: unknown) => Promise<Record<string, Date> | null>; update: (a: unknown) => Promise<unknown> };
      const x = await t.findUnique({ where: { id } });
      if (!x) return falla("El registro no existe.");
      if (v.fecha === undefined || v.fecha === fISO(x[campo])) return [];
      const f = nuevaFecha(v.fecha, x[campo]);
      await t.update({ where: { id }, data: { [campo]: f } });
      return [{ campo: "Fecha", antes: fTxt(x[campo]), despues: fTxt(f) }];
    },
  };
}
