-- KurPorc Campo · reparto de tareas: el jefe de producción decide quién hace cada tipo de tarea en cada módulo
-- (ej.: vacunas de Gestación → Juan; diagnósticos → Pedro). Cada operador ve en «Hoy» solo lo que le toca.
CREATE TABLE "campo_asignacion" (
  "organizacion_id" TEXT NOT NULL,
  "modulo" TEXT NOT NULL,
  "grupo" TEXT NOT NULL,
  "usuario_id" TEXT NOT NULL,
  "asignado_por" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campo_asignacion_pkey" PRIMARY KEY ("organizacion_id", "modulo", "grupo", "usuario_id")
);
ALTER TABLE "campo_asignacion" ENABLE ROW LEVEL SECURITY;
