-- Dashboard personalizable: qué indicadores (KPI) y qué bloques ve cada persona en cada granja.
-- Quien no eligió nada ve lo que elige la mayoría de los usuarios (calculado con esta misma tabla).
CREATE TABLE "tablero_preferencia" (
  "usuario_id" TEXT NOT NULL,
  "organizacion_id" TEXT NOT NULL,
  "kpis" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "bloques" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tablero_preferencia_pkey" PRIMARY KEY ("usuario_id", "organizacion_id")
);
ALTER TABLE "tablero_preferencia" ENABLE ROW LEVEL SECURITY;
