// KurPorc Campo · lo que el celular guarda para trabajar sin señal: las cerdas activas (con su estado y dónde están)
// los verracos y las camadas abiertas de Maternidad (para muertes y destetes). Así buscar una cerda es instantáneo y anda en el galpón sin cobertura.
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";
import { SELECT_STOCK_CAMADA } from "@/lib/maternidad/camadas";
import { stockCamada } from "@/lib/auditoria/granja";

export const dynamic = "force-dynamic";
const DIA = 86_400_000;
const ESTADO: Record<string, string> = {
  QUARANTINE: "Cuarentena", REPLACEMENT_DEVELOPING: "Reposición", REPLACEMENT_READY: "Reposición lista", MATED: "Servida", PREGNANT: "Preñada",
  FARROWING: "Maternidad", LACTATING: "Lactando", EMPTY: "Vacía",
};

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["plantel.animales.ver", "gestacion.servicios.ver", "maternidad.partos.ver"])) return NextResponse.json({ cerdas: [], verracos: [], camadas: [] });
  const tenantId = session.user.tenantId;
  const [sows, boars] = await Promise.all([
    prisma.sow.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, caravanaCode: true, identCode: true, plantelState: true, currentParityCount: true, galponAssigned: true, corralAssigned: true,
        serviceEvents: { orderBy: { serviceDate: "desc" }, take: 1, select: { serviceDate: true } } },
    }),
    prisma.boar.findMany({ where: { tenantId, isActive: true, OR: [{ plantelState: null }, { plantelState: { notIn: ["CULLED", "DEAD"] } }] }, select: { id: true, caravanaCode: true, identCode: true, geneticLine: true }, orderBy: { identCode: "asc" } }),
  ]);
  const cerdas = sows.map(s => {
    const servida = s.plantelState === "MATED" || s.plantelState === "PREGNANT";
    const u = s.serviceEvents[0]?.serviceDate;
    const estado = ESTADO[s.plantelState ?? ""] ?? "Sin estado";
    return {
      id: s.id, caravana: s.caravanaCode || s.identCode, partos: s.currentParityCount, servida,
      estado: servida && u ? `${estado} · día ${Math.floor((Date.now() - u.getTime()) / DIA)}` : estado,
      donde: [s.galponAssigned && `Galpón ${s.galponAssigned}`, s.corralAssigned && `Corral ${s.corralAssigned}`].filter(Boolean).join(" · ") || null,
    };
  }).sort((a, b) => a.caravana.localeCompare(b.caravana, "es", { numeric: true }));
  const abiertas = await prisma.farrowingEvent.findMany({
    where: { tenantId, weaning: null, sow: { isActive: true } },
    select: { id: true, startDatetime: true, sowId: true, sow: { select: { caravanaCode: true, identCode: true, galponAssigned: true, corralAssigned: true } }, pen: { select: { number: true } }, ...SELECT_STOCK_CAMADA },
    orderBy: { startDatetime: "asc" },
  });
  const camadas = abiertas.map(c => ({
    id: c.id, sowId: c.sowId, caravana: c.sow.caravanaCode || c.sow.identCode, lechones: stockCamada(c), nacidosVivos: c.bornAlive,
    dias: Math.floor((Date.now() - c.startDatetime.getTime()) / DIA),
    donde: [c.pen?.number && `Jaula ${c.pen.number}`, c.sow.galponAssigned && `Galpón ${c.sow.galponAssigned}`].filter(Boolean).join(" · ") || null,
  })).filter(c => c.lechones > 0);
  const verracos = boars.map(b => ({ id: b.id, codigo: b.caravanaCode || b.identCode, genetica: b.geneticLine }));
  return NextResponse.json({ cerdas, verracos, camadas, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
