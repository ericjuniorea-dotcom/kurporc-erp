import { getSession } from "@/lib/auth/config";
import { getPermisos, puede } from "@/lib/permisos/servidor";
import { MODULOS_CAMPO, modulosDe } from "@/lib/campo/hoy";
import { AppCampo } from "@/components/campo/app-campo";

export default async function CampoPage() {
  const session = await getSession();
  const permisos = await getPermisos();
  const modulos = modulosDe(permisos).map(m => ({ clave: m, etiqueta: MODULOS_CAMPO[m].etiqueta }));
  return (
    <AppCampo
      granja={session?.user.farmName ?? "KurPorc"}
      nombre={(session?.user.name ?? "").split(" ")[0] || "Hola"}
      nombreCompleto={session?.user.name ?? "Operador"}
      modulos={modulos}
      puede={{
        servicio: puede(permisos, "gestacion.servicios.crear"),
        vacuna: puede(permisos, "sanidad.aplicaciones.crear"),
        alimento: puede(permisos, "alimentacion.consumos.crear"),
        tarea: puede(permisos, "tareas.tareas.completar"),
      }}
      soloLectura={!!session?.modoPlataforma}
    />
  );
}
