-- Auditoría de la granja: conteos físicos por módulo (Plantel, Maternidad…) contra lo que dice el sistema.
-- Al abrir un conteo se guarda la foto del sistema (lo esperado); quien cuenta anota lo que ve; las diferencias se
-- resuelven con la carga que faltaba (nunca se «acomoda» el sistema). Cerrado, el conteo no se modifica.
CREATE TABLE "conteo_granja" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizacion_id" TEXT NOT NULL,
  "numero" INTEGER NOT NULL,
  "modulo" TEXT NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'ABIERTO',
  "ciego" BOOLEAN NOT NULL DEFAULT true,
  "nota" TEXT,
  "creado_por" TEXT NOT NULL,
  "cerrado_por" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cerrado_en" TIMESTAMPTZ(3),
  "resumen" JSONB,
  CONSTRAINT "conteo_granja_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "conteo_granja_organizacion_id_numero_key" ON "conteo_granja"("organizacion_id", "numero");
CREATE INDEX "conteo_granja_organizacion_id_estado_idx" ON "conteo_granja"("organizacion_id", "estado");

CREATE TABLE "conteo_granja_item" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "conteo_id" UUID NOT NULL,
  "tipo" TEXT NOT NULL,
  "referencia_id" TEXT,
  "etiqueta" TEXT NOT NULL,
  "detalle" TEXT,
  "orden" INTEGER NOT NULL DEFAULT 0,
  "esperado" INTEGER NOT NULL,
  "contado" INTEGER,
  "nota" TEXT,
  "contado_por" TEXT,
  "contado_en" TIMESTAMPTZ(3),
  "resuelto_op" INTEGER,
  CONSTRAINT "conteo_granja_item_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "conteo_granja_item_conteo_id_fkey" FOREIGN KEY ("conteo_id") REFERENCES "conteo_granja"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "conteo_granja_item_conteo_id_idx" ON "conteo_granja_item"("conteo_id");

ALTER TABLE "conteo_granja" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "conteo_granja_item" ENABLE ROW LEVEL SECURITY;
