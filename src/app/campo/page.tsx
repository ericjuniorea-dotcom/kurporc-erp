import { getSession } from "@/lib/auth/config";
import { getPermisos, puede, puedeAlguno } from "@/lib/permisos/servidor";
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
        plantel: puedeAlguno(permisos, ["plantel.animales.ver", "gestacion.servicios.ver", "maternidad.partos.ver"]),
      }}
      soloLectura={!!session?.modoPlataforma}
    />
  );
}
