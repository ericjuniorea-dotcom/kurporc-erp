// KurPorc Campo · buscar una cerda por su caravana (alcanza con los últimos números) y ver en qué está.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { getPermisos, puedeAlguno } from "@/lib/permisos/servidor";

export const dynamic = "force-dynamic";
const DIA = 86_400_000;
const ESTADO: Record<string, string> = {
  QUARANTINE: "Cuarentena", REPLACEMENT_DEVELOPING: "Reposición", REPLACEMENT_READY: "Reposición lista", MATED: "Servida", PREGNANT: "Preñada",
  FARROWING: "Maternidad", LACTATING: "Lactando", EMPTY: "Vacía",
};

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!puedeAlguno(await getPermisos(), ["plantel.animales.ver", "gestacion.servicios.ver", "maternidad.partos.ver"])) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) return NextResponse.json({ cerdas: [] });
  const sows = await prisma.sow.findMany({
    where: { tenantId: session.user.tenantId, isActive: true, OR: [{ caravanaCode: { contains: q, mode: "insensitive" } }, { identCode: { contains: q, mode: "insensitive" } }] },
    select: { id: true, caravanaCode: true, identCode: true, plantelState: true, currentParityCount: true, galponAssigned: true, corralAssigned: true, geneticLine: true,
      serviceEvents: { orderBy: { serviceDate: "desc" }, take: 1, select: { serviceDate: true } } },
    take: 40,
  });
  const cod = (s: (typeof sows)[number]) => s.caravanaCode || s.identCode;
  // Primero las que terminan en lo escrito (así «46» trae la 1446 antes que la 4612)
  const orden = (s: (typeof sows)[number]) => (cod(s) === q ? 0 : cod(s).endsWith(q) ? 1 : 2);
  const cerdas = sows.sort((a, b) => orden(a) - orden(b) || cod(a).localeCompare(cod(b))).slice(0, 12).map(s => {
    const ultimo = s.serviceEvents[0]?.serviceDate;
    const dias = ultimo ? Math.floor((Date.now() - ultimo.getTime()) / DIA) : null;
    const estado = ESTADO[s.plantelState ?? ""] ?? "Sin estado";
    return {
      id: s.id, caravana: cod(s), partos: s.currentParityCount, genetica: s.geneticLine,
      estado: (s.plantelState === "MATED" || s.plantelState === "PREGNANT") && dias !== null ? `${estado} · día ${dias}` : estado,
      servida: s.plantelState === "MATED" || s.plantelState === "PREGNANT",
      donde: [s.galponAssigned && `Galpón ${s.galponAssigned}`, s.corralAssigned && `Corral ${s.corralAssigned}`].filter(Boolean).join(" · ") || null,
    };
  });
  return NextResponse.json({ cerdas }, { headers: { "Cache-Control": "no-store" } });
}
