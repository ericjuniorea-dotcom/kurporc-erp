// Historial de una cerda (ficha → Historial): cada evento con su ciclo (parto | servicio), fecha, cantidad y complemento.
// Se arma con los datos de cada módulo (compra, servicios, repeticiones, partos, muertes, adopciones, destetes, descarte)
// y los demás eventos registrados (vacunas, tratamientos, observaciones). Solo servidor.
import "server-only";
import prisma from "@/lib/db/prisma";

const DIA = 86_400_000;
const dias = (a: Date, b: Date) => Math.max(0, Math.round((b.getTime() - a.getTime()) / DIA));
const kg = (v: unknown) => (v === null || v === undefined || !(Number(v) > 0) ? null : Number(v).toLocaleString("es-PY", { maximumFractionDigits: 2 }));
const CAUSA: Record<string, string> = {
  WEAKNESS: "Flaqueza", CRUSHING: "Aplastamiento", DIARRHEA: "Diarrea", DEFICIENT: "Deficiente", DISEASE: "Enfermedad", SHELTER: "Refugio",
  HYPOTHERMIA: "Hipotermia", ACCIDENT: "Accidente", CONGENITAL: "Defecto congénito", ELIMINATED: "Eliminado", OTHER: "Otra",
};
const OTROS: Record<string, string> = {
  VACCINATION: "Vacunación", TREATMENT: "Tratamiento", DIAGNOSIS: "Diagnóstico", HEALTH_ALERT: "Alerta sanitaria", OBSERVATION: "Observación",
  QUARANTINE_RELEASE: "Alta de cuarentena", HEAT_OBSERVED: "Celo observado", ELIGIBILITY_OVERRIDE: "Inseminación forzada",
  MATERNIDAD_PROCEDIMIENTO: "Procedimiento de maternidad", TRATAMIENTO_CLINICO: "Tratamiento clínico", NECROPSIA: "Necropsia", STATE_CHANGE: "Cambio de estado",
};

export type FilaHistorial = { ciclo: number; servicio: number; fecha: string; evento: string; cantidad: number | null; complemento: string; tipo: string; ref?: { tabla: string; id: string }; operacion?: number | null };

export async function historialCerda(org: string, sowId: string): Promise<FilaHistorial[] | null> {
  const sow = await prisma.sow.findFirst({ where: { id: sowId, tenantId: org }, select: { entryDate: true, birthDate: true, purchasePriceGs: true, sourceProvider: true } });
  if (!sow) return null;
  const [servicios, repeticiones, vacias, abortos, partos, descartes, otros] = await Promise.all([
    prisma.serviceEvent.findMany({ where: { tenantId: org, sowId }, orderBy: { serviceDate: "asc" },
      select: { id: true, serviceDate: true, serviceType: true, boar: { select: { caravanaCode: true, identCode: true } }, semenDose: { select: { boar: { select: { caravanaCode: true, identCode: true } } } } } }),
    prisma.heatRepeat.findMany({ where: { tenantId: org, sowId }, select: { id: true, repeatDate: true, serviceEventId: true } }),
    prisma.pregnancyCheck.findMany({ where: { tenantId: org, sowId, result: "NOT_PREGNANT" }, select: { id: true, checkDate: true, serviceEventId: true } }),
    prisma.abortionEvent.findMany({ where: { tenantId: org, sowId }, select: { id: true, abortionDate: true, serviceEventId: true } }),
    prisma.farrowingEvent.findMany({ where: { tenantId: org, sowId }, orderBy: { startDatetime: "asc" },
      select: { id: true, serviceEventId: true, startDatetime: true, bornAlive: true, bornDead: true, mummified: true, avgPigletWeightKg: true, gestationDays: true, durationMinutes: true,
        deaths: { select: { id: true, deathDatetime: true, quantity: true, cause: true, ageAtDeathDays: true } },
        movementsAsOrigin: { select: { id: true, movementDate: true, quantity: true, destination: { select: { sow: { select: { caravanaCode: true, identCode: true } } } } } },
        movementsAsDestination: { select: { id: true, movementDate: true, quantity: true, origin: { select: { sow: { select: { caravanaCode: true, identCode: true } } } } } },
        weaning: { select: { id: true, weaningDate: true, pigletsWeaned: true, avgPigletWeightKg: true, lactationDays: true, lastMinuteReceived: true, lastMinuteDonated: true, nurseryBatch: { select: { batchCode: true } } } } } }),
    prisma.sowDiscard.findMany({ where: { tenantId: org, sowId }, select: { id: true, discardDate: true, reason: true, motivoPrincipal: true, destination: true } }),
    prisma.animalEvent.findMany({ where: { tenantId: org, sowId, eventType: { in: Object.keys(OTROS) } }, select: { eventDate: true, eventType: true, description: true, metadata: true } }),
  ]);

  // Celos: servicios dentro de 4 días = un mismo celo con varias montas o inseminaciones
  const celos: { fecha: Date; ids: string[]; servicios: typeof servicios }[] = [];
  for (const s of servicios) {
    const c = celos[celos.length - 1];
    if (c && s.serviceDate.getTime() - c.fecha.getTime() <= 4 * DIA) { c.ids.push(s.id); c.servicios.push(s); }
    else celos.push({ fecha: s.serviceDate, ids: [s.id], servicios: [s] });
  }
  // Ciclo de cada celo: el número del parto al que lleva (los fallidos quedan en el ciclo del parto siguiente)
  const partoDe = (c: (typeof celos)[number], sig: Date | null) => partos.find(p => (p.serviceEventId && c.ids.includes(p.serviceEventId))
    || (p.startDatetime > c.fecha && (!sig || p.startDatetime < sig) && dias(c.fecha, p.startDatetime) <= 130));
  const cicloDeCelo = new Map<number, { ciclo: number; servicio: number }>();
  let ciclo = 1, nServ = 0;
  celos.forEach((c, i) => {
    nServ++;
    cicloDeCelo.set(i, { ciclo, servicio: nServ });
    if (partoDe(c, celos[i + 1]?.fecha ?? null)) { ciclo++; nServ = 0; }
  });
  const celoDeServicio = (id: string | null, fecha: Date) => {
    let k = id ? celos.findIndex(c => c.ids.includes(id)) : -1;
    if (k < 0) { for (let i = celos.length - 1; i >= 0; i--) if (celos[i].fecha <= fecha) { k = i; break; } }
    return k;
  };
  const cicloEn = (fecha: Date, servicioId: string | null = null) => {
    const k = celoDeServicio(servicioId, fecha);
    return k < 0 ? { ciclo: 0, servicio: 0 } : cicloDeCelo.get(k)!;
  };
  const caravana = (b: { caravanaCode: string | null; identCode: string } | null | undefined) => (b ? b.caravanaCode || b.identCode : null);

  const filas: FilaHistorial[] = [];
  const add = (f: Omit<FilaHistorial, "fecha"> & { fecha: Date }) => filas.push({ ...f, fecha: f.fecha.toISOString() });

  // Compra o ingreso
  const compra = !!sow.purchasePriceGs || (!!sow.sourceProvider && !/propia/i.test(sow.sourceProvider));
  add({ ciclo: 0, servicio: 0, fecha: sow.entryDate, evento: compra ? "Compra" : "Ingreso", cantidad: null, tipo: "INGRESO", ref: { tabla: "sows", id: sowId },
    complemento: [sow.birthDate ? `Edad: ${dias(sow.birthDate, sow.entryDate)} días` : null, sow.sourceProvider ? `Origen: ${sow.sourceProvider}` : null].filter(Boolean).join(", ") });

  // Servicios (un renglón por celo: reproductor × montas, IDS)
  celos.forEach((c, i) => {
    const cs = cicloDeCelo.get(i)!;
    const machos = new Map<string, number>();
    for (const s of c.servicios) { const m = caravana(s.boar) ?? caravana(s.semenDose?.boar) ?? (s.serviceType === "AI" ? "IA" : "sin dato"); machos.set(m, (machos.get(m) ?? 0) + 1); }
    const destetePrevio = partos.filter(p => p.weaning && p.weaning.weaningDate <= c.fecha).at(-1)?.weaning?.weaningDate ?? null;
    const ids = destetePrevio ? dias(destetePrevio, c.fecha) : null;
    add({ ...cs, fecha: c.fecha, evento: "Servicio", cantidad: null, tipo: "SERVICIO", ref: { tabla: "service_events", id: c.ids[0] },
      complemento: [`Reproductor: ${Array.from(machos).map(([m, n]) => `${m} (x${n})`).join(", ")}`, `${c.servicios[0].serviceType === "AI" ? "Inseminaciones" : "Montas"}: ${c.servicios.length}`, ids !== null ? `IDS: ${ids}` : null].filter(Boolean).join(", ") });
  });
  // Repeticiones, vacías y abortos
  for (const r of repeticiones) { const k = celoDeServicio(r.serviceEventId, r.repeatDate); add({ ...cicloEn(r.repeatDate, r.serviceEventId), fecha: r.repeatDate, evento: "Repetición de celo", cantidad: null, tipo: "REPETICION", ref: { tabla: "heat_repeats", id: r.id }, complemento: k >= 0 ? `Días de gestación: ${dias(celos[k].fecha, r.repeatDate)}` : "" }); }
  for (const v of vacias) { const k = celoDeServicio(v.serviceEventId, v.checkDate); add({ ...cicloEn(v.checkDate, v.serviceEventId), fecha: v.checkDate, evento: "Diagnóstico: vacía", cantidad: null, tipo: "VACIA", ref: { tabla: "pregnancy_checks", id: v.id }, complemento: k >= 0 ? `Días de gestación: ${dias(celos[k].fecha, v.checkDate)}` : "" }); }
  for (const a of abortos) { const k = celoDeServicio(a.serviceEventId, a.abortionDate); add({ ...cicloEn(a.abortionDate, a.serviceEventId), fecha: a.abortionDate, evento: "Aborto", cantidad: null, tipo: "ABORTO", ref: { tabla: "abortion_events", id: a.id }, complemento: k >= 0 ? `Días de gestación: ${dias(celos[k].fecha, a.abortionDate)}` : "" }); }

  // Partos y lo que pasa en la lactancia
  for (const p of partos) {
    const cs = cicloEn(p.startDatetime, p.serviceEventId);
    const k = celoDeServicio(p.serviceEventId, p.startDatetime);
    const gest = p.gestationDays ?? (k >= 0 ? dias(celos[k].fecha, p.startDatetime) : null);
    add({ ...cs, fecha: p.startDatetime, evento: "Parto", cantidad: p.bornAlive, tipo: "PARTO", ref: { tabla: "farrowing_events", id: p.id },
      complemento: [kg(p.avgPigletWeightKg) ? `Peso medio (kg): ${kg(p.avgPigletWeightKg)}` : null, `Pérdidas: ${p.bornDead + p.mummified}${p.mummified ? ` (${p.mummified} momias)` : ""}`, gest !== null ? `Días de gestación: ${gest}` : null,
        p.durationMinutes ? `Duración: ${Math.floor(p.durationMinutes / 60)}:${String(p.durationMinutes % 60).padStart(2, "0")}` : null].filter(Boolean).join(", ") });
    for (const d of p.deaths) add({ ...cs, fecha: d.deathDatetime, evento: "Muerte de lechón", cantidad: d.quantity, tipo: "MUERTE", ref: { tabla: "piglet_deaths", id: d.id },
      complemento: [`Causa: ${CAUSA[d.cause] ?? d.cause}`, `Edad: ${d.ageAtDeathDays ?? dias(p.startDatetime, d.deathDatetime)}`].join(", ") });
    for (const m of p.movementsAsOrigin) add({ ...cs, fecha: m.movementDate, evento: "Donación de lechón", cantidad: m.quantity, tipo: "DONACION", ref: { tabla: "piglet_movements", id: m.id }, complemento: caravana(m.destination.sow) ? `Receptora: ${caravana(m.destination.sow)}` : "" });
    for (const m of p.movementsAsDestination) add({ ...cs, fecha: m.movementDate, evento: "Recibimiento de lechón", cantidad: m.quantity, tipo: "RECIBIDO", ref: { tabla: "piglet_movements", id: m.id }, complemento: caravana(m.origin.sow) ? `Donadora: ${caravana(m.origin.sow)}` : "" });
    const w = p.weaning;
    if (w) {
      if (w.lastMinuteDonated) add({ ...cs, fecha: w.weaningDate, evento: "Donación de lechón", cantidad: w.lastMinuteDonated, tipo: "DONACION", complemento: "Al destete" });
      if (w.lastMinuteReceived) add({ ...cs, fecha: w.weaningDate, evento: "Recibimiento de lechón", cantidad: w.lastMinuteReceived, tipo: "RECIBIDO", complemento: "Al destete" });
      add({ ...cs, fecha: w.weaningDate, evento: "Destete", cantidad: w.pigletsWeaned, tipo: "DESTETE", ref: { tabla: "weaning_events", id: w.id },
        complemento: [kg(w.avgPigletWeightKg) ? `Peso medio (kg): ${kg(w.avgPigletWeightKg)}` : null, `Edad lechones: ${w.lactationDays}`, w.nurseryBatch ? `Lote: ${w.nurseryBatch.batchCode}` : null].filter(Boolean).join(", ") });
    }
  }
  for (const d of descartes) add({ ...cicloEn(d.discardDate), fecha: d.discardDate, evento: "Descarte", cantidad: null, tipo: "DESCARTE", ref: { tabla: "sow_discards", id: d.id }, complemento: [d.motivoPrincipal || d.reason, d.destination ? `Destino: ${d.destination}` : null].filter(Boolean).join(", ") });
  for (const o of otros) {
    // Vacunas y tratamientos guardan el detalle en metadata (aplicación, ml, producto)
    const md = (o.metadata ?? {}) as Record<string, unknown>;
    const detalle = o.description || [md.aplicacion ?? md.nombreVacuna ?? md.producto ?? md.medicamento, md.ml ? `${md.ml} ml` : null, md.estimada ? "estimada" : null].filter(Boolean).join(", ");
    add({ ...cicloEn(o.eventDate), fecha: o.eventDate, evento: OTROS[o.eventType] ?? o.eventType, cantidad: null, tipo: "OTRO", complemento: String(detalle) });
  }

  // Número de operación de cada fila (para buscarla y corregirla en Operaciones)
  const refs = filas.filter(x => x.ref).map(x => x.ref!);
  const ops = refs.length ? await prisma.operacion.findMany({ where: { organizacionId: org, OR: refs.map(r => ({ tabla: r.tabla, registroId: r.id })) }, select: { tabla: true, registroId: true, numero: true } }) : [];
  const numOp = new Map(ops.map(o => [`${o.tabla}:${o.registroId}`, o.numero]));
  for (const x of filas) { x.operacion = x.ref ? numOp.get(`${x.ref.tabla}:${x.ref.id}`) ?? null : null; delete x.ref; }

  // Más nuevo arriba; el mismo día, el orden natural del ciclo al revés (destete sobre donación, parto sobre servicio)
  const ORDEN: Record<string, number> = { INGRESO: 0, SERVICIO: 1, REPETICION: 2, VACIA: 2, ABORTO: 2, PARTO: 3, MUERTE: 4, DONACION: 5, RECIBIDO: 5, DESTETE: 6, DESCARTE: 7, OTRO: 8 };
  return filas.sort((a, b) => b.fecha.localeCompare(a.fecha) || (ORDEN[b.tipo] ?? 9) - (ORDEN[a.tipo] ?? 9));
}
