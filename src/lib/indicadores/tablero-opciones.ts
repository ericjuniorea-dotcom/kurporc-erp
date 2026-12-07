// Opciones del Dashboard personalizable (las usa el servidor y la pantalla).
import type { ClaveIndicador } from "./catalogo";

export const BLOQUES = [
  { clave: "avisos", nombre: "Hoy prestá atención a", detalle: "Lo que necesita acción hoy" },
  { clave: "kpis", nombre: "Mis indicadores", detalle: "Los KPI que elegiste, contra la meta" },
  { clave: "flujo", nombre: "Animales hoy, fase por fase", detalle: "Cuántos hay en cada fase y su mortalidad" },
  { clave: "perdidas", nombre: "¿Dónde se pierden los lechones?", detalle: "Mortalidad por fase contra la meta" },
  { clave: "eventos", nombre: "Próximos eventos y actividad del mes", detalle: "Partos, destetes, servicios, bajas" },
  { clave: "tabla", nombre: "Todos los indicadores vs meta", detalle: "La tabla completa (desplegable)" },
] as const;
export type Bloque = (typeof BLOQUES)[number]["clave"];
export const BLOQUES_INICIALES: readonly Bloque[] = ["avisos", "kpis", "flujo", "perdidas", "eventos", "tabla"];

/** Los indicadores que se pueden poner como KPI (tienen valor de 12 meses, últimos 3 y meta). */
export const KPIS_ELEGIBLES = [
  "tasa_parto", "repeticion_celo", "repeticion_tardia", "intervalo_destete_servicio", "partos_cerda_anio", "destetados_cerda_anio",
  "nacidos_totales_parto", "nacidos_vivos_parto", "muertos_al_nacer", "nacidos_muertos", "momificados", "peso_al_nacer",
  "mortalidad_predestete", "destetados_camada", "peso_destete", "dias_lactancia",
  "mortalidad_iniciacion", "mortalidad_engorde", "mortalidad_total",
] as const satisfies readonly ClaveIndicador[];
export type KpiTablero = (typeof KPIS_ELEGIBLES)[number];

/** Selección inicial de KurPorc: los indicadores clave de una granja de ciclo completo. */
export const KPIS_INICIALES: readonly KpiTablero[] = [
  "destetados_cerda_anio", "tasa_parto", "nacidos_vivos_parto", "mortalidad_predestete",
  "intervalo_destete_servicio", "partos_cerda_anio", "destetados_camada", "mortalidad_total",
];
