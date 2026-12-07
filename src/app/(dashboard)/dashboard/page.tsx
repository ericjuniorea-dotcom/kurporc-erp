// Dashboard: se calcula en el servidor y llega armado en un solo viaje (sin pedidos desde el navegador).
// Cada persona ve los indicadores y bloques que eligió (o lo que elige la mayoría si todavía no eligió).
import { getSession } from "@/lib/auth/config";
import { redirect } from "next/navigation";
import { tableroGranja } from "@/lib/indicadores/granja";
import { preferenciaTablero } from "@/lib/indicadores/tablero-preferencias";
import Pantalla from "./pantalla";

export const dynamic = "force-dynamic";

export default async function Pagina() {
  const session = await getSession();
  if (!session) redirect("/login");
  const [datos, preferencia] = await Promise.all([tableroGranja(session.user.tenantId), preferenciaTablero(session.user.id, session.user.tenantId)]);
  return <Pantalla datos={datos} preferencia={preferencia} soloLectura={!!session.modoPlataforma} />;
}
