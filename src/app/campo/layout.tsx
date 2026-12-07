// KurPorc Campo: la app del operador (se instala en el celular desde el navegador). Sin menú lateral: lo justo para el día.
import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { getSession, getUsuario } from "@/lib/auth/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "KurPorc Campo",
  description: "Órdenes de trabajo y cargas de la granja.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "KurPorc", statusBarStyle: "default" },
  icons: { icon: "/favicon.svg", apple: "/iconos/campo-180.png" },
};
export const viewport: Viewport = { themeColor: "#f2f2f7", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function CampoLayout({ children }: { children: React.ReactNode }) {
  const usuario = await getUsuario();
  if (!usuario) redirect("/login?next=/campo");
  if (usuario.faltaSegundoFactor) redirect("/auth/segundo-factor");
  if (usuario.faltaAceptarContrato) redirect("/legal/aceptar");
  if (usuario.debeCambiarClave) redirect("/cuenta/cambiar-clave");
  // Datos de la persona (nombre, apellido, nacimiento, cédula, celular): se piden una vez, antes de usar la granja
  if (usuario.faltanDatos) redirect("/cuenta/mis-datos?next=/campo");
  const session = await getSession();
  if (!session) redirect("/dashboard");
  return children;
}
