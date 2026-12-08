// KurPorc Campo · Plantel: todas las hembras de la granja, en qué fase está cada una y hace cuántos días, y la ficha
// individual con su historial. El estado sale de los mismos datos que usa Gestación y Maternidad:
//   · Lactando: tiene una camada abierta en Maternidad → días de lactancia.
//   · Preñada: su último servicio tiene diagnóstico positivo → días de gestación.
//   · Servida: servida hace menos de 28 días (todavía no toca el diagnóstico) → días desde el servicio.
//   · Servida sin confirmar: servida hace 28 días o más y sin diagnóstico → días desde el servicio.
//   · Disponible (vacía): destetada, repitió celo o dio vacía → días vacía (desde el último de esos hechos).
//   · Cachorra: reposición que todavía no se sirvió → días desde que entró.
import "server-only";
import prisma from "@/lib/db/prisma";
import { repitioCelo } from "@/lib/gestacion/sow-state";
import { SELECT_STOCK_CAMADA } from "@/lib/maternidad/camadas";
import { stockCamada } from "@/lib/auditoria/granja";

const DIA = 86_400_000;
const dias = (d: Date) => Math.max(0, Math.floor((Date.now() - d.getTime()) / DIA));
export type EstadoHembra = "Lactando" | "Preñada" | "Servida" | "Servida sin confirmar" | "Disponible" | "Cachorra";
export type FilaPlantel = { id: string; caravana: string; estado: EstadoHembra; dias: number | null; diasQue: string; partos: number; donde: string | null };
export type ResumenPlantel = { stock: number; servidas: number; preñadas: number; disponibles: number; lactando: number; cachorras: number; lechones: number; reproductores: number };

export async function plantelHembras(tenantId: string): Promise<{ resumen: ResumenPlantel; hembras: FilaPlantel[] }> {
  const desde = new Date(Date.now() - 150 * DIA);
  const [sows, servicios, repeticiones, camadas, destetes, verracos] = await Promise.all([
    prisma.sow.findMany({ where: { tenantId, isActive: true }, select: { id: true, caravanaCode: true, identCode: true, currentParityCount: true, plantelState: true, entryDate: true, galponAssigned: true, corralAssigned: true } }),
    prisma.serviceEvent.findMany({
      where: { tenantId, serviceDate: { gte: desde }, sow: { isActive: true } }, orderBy: { serviceDate: "desc" },
      select: { id: true, sowId: true, serviceDate: true, farrowing: { select: { id: true } }, pregnancyChecks: { orderBy: { checkDate: "desc" }, take: 1, select: { result: true, checkDate: true } } },
    }),
    prisma.heatRepeat.findMany({ where: { tenantId, repeatDate: { gte: desde } }, select: { sowId: true, repeatDate: true, serviceEventId: true } }),
    prisma.farrowingEvent.findMany({ where: { tenantId, weaning: null, sow: { isActive: true } }, select: { id: true, sowId: true, startDatetime: true, ...SELECT_STOCK_CAMADA } }),
    prisma.weaningEvent.findMany({ where: { tenantId, farrowing: { sow: { isActive: true } } }, orderBy: { weaningDate: "desc" }, select: { weaningDate: true, farrowing: { select: { sowId: true } } } }),
    prisma.boar.count({ where: { tenantId, isActive: true, OR: [{ plantelState: null }, { plantelState: { notIn: ["CULLED", "DEAD"] } }] } }),
  ]);

  const ultimoServ = new Map<string, (typeof servicios)[number]>();
  for (const s of servicios) if (!ultimoServ.has(s.sowId)) ultimoServ.set(s.sowId, s);
  const reps = new Map<string, typeof repeticiones>();
  for (const r of repeticiones) reps.set(r.sowId, [...(reps.get(r.sowId) ?? []), r]);
  const abierta = new Map(camadas.filter(c => stockCamada(c) > 0).map(c => [c.sowId, c]));
  const ultimoDestete = new Map<string, Date>();
  for (const w of destetes) if (!ultimoDestete.has(w.farrowing.sowId)) ultimoDestete.set(w.farrowing.sowId, w.weaningDate);

  const hembras = sows.map((s): FilaPlantel => {
    const base = { id: s.id, caravana: s.caravanaCode || s.identCode, partos: s.currentParityCount, donde: [s.galponAssigned && `Galpón ${s.galponAssigned}`, s.corralAssigned && `Corral ${s.corralAssigned}`].filter(Boolean).join(" · ") || null };
    const c = abierta.get(s.id);
    if (c) return { ...base, estado: "Lactando", dias: dias(c.startDatetime), diasQue: "de lactancia" };
    const sv = ultimoServ.get(s.id);
    const destete = ultimoDestete.get(s.id);
    if (sv && !sv.farrowing && (!destete || destete < sv.serviceDate)) {
      const chk = sv.pregnancyChecks[0];
      const repitio = repitioCelo(reps.get(s.id), sv);
      const d = dias(sv.serviceDate);
      if (!repitio && (chk?.result === "PREGNANT" || (!chk && s.plantelState === "PREGNANT"))) return { ...base, estado: "Preñada", dias: d, diasQue: "de gestación" };
      if (!repitio && chk?.result !== "NOT_PREGNANT") return { ...base, estado: d >= 28 ? "Servida sin confirmar" : "Servida", dias: d, diasQue: "de servida" };
      // Repitió celo o dio vacía: disponible desde ese día
      const r = reps.get(s.id)?.filter(x => x.repeatDate >= sv.serviceDate).sort((a, b) => +b.repeatDate - +a.repeatDate)[0]?.repeatDate;
      const vaciaDesde = r ?? (chk?.result === "NOT_PREGNANT" ? chk.checkDate : sv.serviceDate);
      return { ...base, estado: "Disponible", dias: dias(vaciaDesde), diasQue: "vacía" };
    }
    if (destete) return { ...base, estado: "Disponible", dias: dias(destete), diasQue: "vacía" };
    if (s.currentParityCount === 0 && !sv) return { ...base, estado: "Cachorra", dias: dias(s.entryDate), diasQue: "desde que entró" };
    return { ...base, estado: "Disponible", dias: null, diasQue: "vacía" };
  }).sort((a, b) => a.caravana.localeCompare(b.caravana, "es", { numeric: true }));

  const n = (e: EstadoHembra) => hembras.filter(h => h.estado === e).length;
  return {
    resumen: {
      stock: hembras.length, servidas: n("Servida") + n("Servida sin confirmar"), preñadas: n("Preñada"), disponibles: n("Disponible"), lactando: n("Lactando"), cachorras: n("Cachorra"),
      lechones: [...abierta.values()].reduce((t, c) => t + stockCamada(c), 0), reproductores: verracos,
    },
    hembras,
  };
}

export type EventoFicha = { fecha: string; tipo: string; texto: string };
export async function fichaHembra(tenantId: string, sowId: string) {
  const s = await prisma.sow.findFirst({
    where: { id: sowId, tenantId },
    select: {
      id: true, caravanaCode: true, identCode: true, tattooCode: true, breed: true, geneticLine: true, birthDate: true, entryDate: true, currentParityCount: true, isActive: true,
      galponAssigned: true, corralAssigned: true, currentWeightKg: true, plantelNotes: true, sourceProvider: true,
      serviceEvents: { orderBy: { serviceDate: "desc" }, take: 40, select: { serviceDate: true, serviceType: true, boar: { select: { caravanaCode: true, identCode: true } } } },
      pregnancyChecks: { orderBy: { checkDate: "desc" }, take: 30, select: { checkDate: true, result: true, method: true } },
      heatRepeats: { orderBy: { repeatDate: "desc" }, take: 30, select: { repeatDate: true } },
      abortions: { orderBy: { abortionDate: "desc" }, take: 10, select: { abortionDate: true } },
      farrowings: {
        orderBy: { startDatetime: "desc" }, take: 20,
        select: { startDatetime: true, bornAlive: true, bornDead: true, mummified: true, totalLitterWeightKg: true, deaths: { select: { quantity: true } },
          weaning: { select: { weaningDate: true, pigletsWeaned: true, totalLitterWeightKg: true, lactationDays: true } } },
      },
    },
  });
  if (!s) return null;
  const vacunas = await prisma.aplicacionVacuna.findMany({
    where: { tenantId, anuladaEn: null, evento: { animalId: sowId } }, orderBy: { fechaAplicacion: "desc" }, take: 30,
    select: { fechaAplicacion: true, vacuna: { select: { nombre: true } } },
  });
  const num = (v: unknown) => Number(v ?? 0).toLocaleString("es-PY", { maximumFractionDigits: 1 });
  const ev: EventoFicha[] = [
    ...s.serviceEvents.map(x => ({ fecha: x.serviceDate.toISOString(), tipo: "Servicio", texto: `${x.serviceType === "AI" ? "Inseminación" : "Monta"}${x.boar ? ` · verraco ${x.boar.caravanaCode || x.boar.identCode}` : ""}` })),
    ...s.pregnancyChecks.map(x => ({ fecha: x.checkDate.toISOString(), tipo: "Diagnóstico", texto: x.result === "PREGNANT" ? "Preñada" : x.result === "NOT_PREGNANT" ? "Vacía" : "Dudoso" })),
    ...s.heatRepeats.map(x => ({ fecha: x.repeatDate.toISOString(), tipo: "Repetición", texto: "Repitió celo" })),
    ...s.abortions.map(x => ({ fecha: x.abortionDate.toISOString(), tipo: "Aborto", texto: "Aborto" })),
    ...s.farrowings.flatMap(f => [
      { fecha: f.startDatetime.toISOString(), tipo: "Parto", texto: `${f.bornAlive} vivos · ${f.bornDead} muertos · ${f.mummified} momificados${Number(f.totalLitterWeightKg) ? ` · ${num(f.totalLitterWeightKg)} kg` : ""}` },
      ...(f.weaning ? [{ fecha: f.weaning.weaningDate.toISOString(), tipo: "Destete", texto: `${f.weaning.pigletsWeaned} destetados · ${f.weaning.lactationDays} días${Number(f.weaning.totalLitterWeightKg) ? ` · ${num(f.weaning.totalLitterWeightKg)} kg` : ""}` }] : []),
    ]),
    ...vacunas.map(x => ({ fecha: x.fechaAplicacion.toISOString(), tipo: "Vacuna", texto: x.vacuna.nombre })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));

  const partos = s.farrowings;
  const prom = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    id: s.id, caravana: s.caravanaCode || s.identCode, tatuaje: s.tattooCode, raza: [s.breed, s.geneticLine].filter(Boolean).join(" · ") || null,
    nacimiento: s.birthDate?.toISOString() ?? null, ingreso: s.entryDate.toISOString(), partos: s.currentParityCount, activa: s.isActive,
    donde: [s.galponAssigned && `Galpón ${s.galponAssigned}`, s.corralAssigned && `Corral ${s.corralAssigned}`].filter(Boolean).join(" · ") || null,
    peso: s.currentWeightKg ? Number(s.currentWeightKg) : null, origen: s.sourceProvider, nota: s.plantelNotes,
    produccion: {
      vivosPromedio: prom(partos.map(f => f.bornAlive)), totalesPromedio: prom(partos.map(f => f.bornAlive + f.bornDead + f.mummified)),
      destetadosPromedio: prom(partos.filter(f => f.weaning).map(f => f.weaning!.pigletsWeaned)),
      lactanciaPromedio: prom(partos.filter(f => f.weaning).map(f => f.weaning!.lactationDays)),
    },
    historial: ev,
  };
}
