// KurPorc Campo instalable: el operador la agrega a la pantalla de inicio (Android: «Instalar»; iPhone: Compartir → Agregar a inicio).
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/campo",
    name: "KurPorc Campo",
    short_name: "KurPorc",
    description: "Órdenes de trabajo y cargas de la granja: celos, servicios, vacunas y alimento.",
    start_url: "/campo",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    lang: "es",
    icons: [
      { src: "/iconos/campo-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/iconos/campo-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/iconos/campo-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
