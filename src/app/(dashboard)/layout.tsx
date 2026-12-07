import { after } from "next/server";
import { redirect } from "next/navigation";
import { registrarActividad } from "@/lib/admin/actividad";
import { avisarCerdasParadas } from "@/lib/cerdas-paradas/avisos";
import { getSession, getUsuario } from "@/lib/auth/config";
import { MOTIVOS, type Motivo } from "@/lib/admin/acceso";
import { SesionProvider } from "@/lib/auth/sesion-cliente";
import { getPermisos } from "@/lib/permisos/servidor";
import { Sidebar } from "@/components/layout/sidebar";
import { AyudaSoporte } from "@/components/layout/ayuda-soporte";
import { LatidoUso } from "@/components/layout/latido-uso";
import { CierreInactividad } from "@/components/layout/cierre-inactividad";
import { PreferenciasProvider } from "@/components/indicadores/ayuda";
import { VersionNueva } from "@/components/layout/version-nueva";
import { DiagnosticoAcciones } from "@/components/layout/diagnostico-acciones";

import { esCuentaDePlataforma } from "@/lib/admin/cuenta-plataforma";
export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const usuario = await getUsuario();
  if (!usuario) redirect("/login");
  if (usuario.faltaSegundoFactor) redirect("/auth/segundo-factor");
  if (usuario.faltaAceptarContrato) redirect("/legal/aceptar");
  // Cuenta gestionada con contraseña temporal: primero la cambia (Fase 3)
  if (usuario.debeCambiarClave) redirect("/cuenta/cambiar-clave");
  // Datos de la persona (nombre, apellido, nacimiento, cédula, celular): se piden una vez, antes de usar la granja
  if (usuario.faltanDatos) redirect("/cuenta/mis-datos");

  const session = await getSession();
  // Autenticado pero sin ninguna organización activa: primeros pasos o su cuenta (Fase 6)
  // El Super Administrador no es una granja: no usa los módulos; solo ve una granja con «Ver ERP» (modo plataforma)
  if (esCuentaDePlataforma(usuario) && !session?.modoPlataforma) redirect("/admin");
  if (!session) redirect(usuario.onboardingCompleto ? "/cuenta/sin-organizacion" : "/onboarding");
  // Una tienda no usa el ERP productivo: tiene su propio panel
  const activa = session.membresias.find(m => m.organizacionId === session.user.tenantId);
  if (activa?.tipo === "VENDEDOR") redirect("/vendedor");

  // En modo plataforma (Super Administrador en solo lectura) no se registra uso ni se generan avisos
  const plataforma = session.modoPlataforma;
  if (!plataforma) {
    // Uso diario para el panel de plataforma: después de responder, sin demorar la pantalla
    after(() => registrarActividad(usuario.id, session.user.tenantId));
    // Aviso diario de cerdas paradas (Fase 10): una vez por día y organización
    after(() => avisarCerdasParadas(session.user.tenantId).catch((e: unknown) => console.error("[cerdas-paradas]", e)));
  }

  const permisos = await getPermisos();
  const claves = permisos ? Array.from(permisos.claves) : [];
  const sesionCliente = { ...session, permisos: claves, esPropietario: !!permisos?.esPropietario };

  return (
    <SesionProvider session={sesionCliente}>
    <PreferenciasProvider ayudaIndicadores={usuario.ayudaIndicadores}>
      {/* Modo plataforma (solo lectura): se esconden los botones para registrar, guardar o anular */}
      <div className={plataforma ? "kp-solo-lectura" : undefined} style={{ display: "flex", height: "100vh", overflow: "hidden", background: "var(--bg-base)" }}>
        <Sidebar
          farmName={session.user.farmName}
          permisos={claves}
          esSuperadmin={usuario.esSuperadmin}
          organizacionActiva={session.user.tenantId}
          membresias={session.membresias}
        />
        <main
          className="sidebar-main"
          style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}
        >
          {plataforma && (
            <div role="status" style={{ padding: "8px 20px", fontSize: 12, background: "var(--danger-subtle)", color: "var(--danger-text)", borderBottom: "0.5px solid var(--border-default)", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <strong>Modo plataforma · solo lectura</strong>
              <span>{session.user.farmName} · motivo: {MOTIVOS[plataforma.motivo as Motivo] ?? plataforma.motivo}{plataforma.detalle ? ` (${plataforma.detalle})` : ""} · cada página queda registrada y la organización la ve.</span>
              <a href={`/admin/organizaciones/${plataforma.org}`} style={{ color: "inherit", fontWeight: 600, marginLeft: "auto" }}>Volver a la ficha</a>
              <a href="/admin/salir-modo-plataforma" style={{ color: "inherit", fontWeight: 600 }}>Salir del modo plataforma</a>
            </div>
          )}
          {!plataforma && permisos && permisos.bloqueadosPorSegundoFactor.length > 0 && (
            <div role="status" style={{ padding: "8px 20px", fontSize: 12, background: "var(--warning-subtle)", color: "var(--warning-text)", borderBottom: "0.5px solid var(--border-default)" }}>
              {permisos.esPropietario
                ? "Tenés acceso a plata, sueldos y permisos del equipo. Protegé tu cuenta activando el segundo factor."
                : `${permisos.bloqueadosPorSegundoFactor.length} permiso(s) sensibles (finanzas, sueldos o equipo) están en pausa hasta que actives el segundo factor.`}{" "}
              <a href="/cuenta/seguridad" style={{ color: "inherit", fontWeight: 500 }}>Activarlo ahora</a>
            </div>
          )}
          {/* Cada página incluye su propio Topbar + contenido */}
          <div style={{ flex: 1, overflowY: "auto" }}>
            {children}
          </div>
        </main>
      </div>
      <AyudaSoporte oculto={!!plataforma} />
      {!plataforma && <LatidoUso />}
      <CierreInactividad />
      <VersionNueva />
      <DiagnosticoAcciones />
    </PreferenciasProvider>
    </SesionProvider>
  );
}
