import { getSession } from "@/lib/auth/config";
import prisma from "@/lib/db/prisma";
import { getPermisos, puede } from "@/lib/permisos/servidor";
import { MODULOS_CAMPO, modulosDe } from "@/lib/campo/hoy";
import { AppCampo } from "@/components/campo/app-campo";

export default async function CampoPage() {
  const session = await getSession();
  const permisos = await getPermisos();
  // Nombre y apellido de «Mis datos» (si todavía no los cargó, el nombre de la cuenta)
  const u = session ? await prisma.user.findUnique({ where: { id: session.user.id }, select: { nombres: true, apellidos: true } }) : null;
  const nombreCompleto = [u?.nombres, u?.apellidos].filter(Boolean).join(" ");
  const modulos = modulosDe(permisos).map(m => ({ clave: m, etiqueta: MODULOS_CAMPO[m].etiqueta }));
  return (
    <AppCampo
      granja={session?.user.farmName ?? "KurPorc"}
      nombre={nombreCompleto || session?.user.name || "Hola"}
      modulos={modulos}
      puede={{
        servicio: puede(permisos, "gestacion.servicios.crear"),
        vacuna: puede(permisos, "sanidad.aplicaciones.crear"),
        alimento: puede(permisos, "alimentacion.consumos.crear"),
        tarea: puede(permisos, "tareas.tareas.completar"),
        diagnostico: puede(permisos, "gestacion.diagnosticos.crear"),
        parto: puede(permisos, "maternidad.partos.crear"),
        muerte: puede(permisos, "maternidad.lechones.crear"),
        destete: puede(permisos, "maternidad.destetes.crear"),
        asignar: puede(permisos, "tareas.tareas.asignar"),
        plantel: !!permisos, // ver el plantel y las fichas: cualquier integrante de la granja
      }}
      soloLectura={!!session?.modoPlataforma}
    />
  );
}
