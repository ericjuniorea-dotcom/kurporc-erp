// Auditoría de la granja: conteos físicos por módulo contra el sistema, planilla imprimible y acta de cierre.
import { redirect } from "next/navigation";
import { IconClipboardCheck } from "@tabler/icons-react";
import { getSession } from "@/lib/auth/config";
import { getPermisos } from "@/lib/permisos/servidor";
import { Topbar } from "@/components/layout/topbar";
import { PanelAuditoria } from "./panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Auditoría · KurPorc" };

export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<{ conteo?: string }> }) {
  const [session, permisos] = await Promise.all([getSession(), getPermisos()]);
  if (!session || !permisos) redirect("/login");
  const { conteo } = await searchParams;
  return (
    <>
      <Topbar title="Auditoría de la granja" icon={IconClipboardCheck} iconColor="var(--accent)" />
      <div style={{ padding: "16px 20px 28px", maxWidth: 1180 }}>
        <PanelAuditoria inicial={conteo ?? null} soloLectura={!!session.modoPlataforma} />
      </div>
    </>
  );
}
