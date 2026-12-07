-- KurPorc Campo · etapa 3: chat de la granja. Un canal general y uno por módulo (Gestación, Maternidad, Iniciación, Engorde).
-- El id del mensaje lo genera el celular: si el mismo mensaje llega dos veces, no se repite.
CREATE TABLE "chat_mensaje" (
  "id" UUID NOT NULL,
  "organizacion_id" TEXT NOT NULL,
  "canal" TEXT NOT NULL,
  "usuario_id" TEXT NOT NULL,
  "texto" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_mensaje_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "chat_mensaje_organizacion_id_canal_created_at_idx" ON "chat_mensaje"("organizacion_id", "canal", "created_at");

-- Hasta dónde leyó cada persona cada canal (para los "sin leer")
CREATE TABLE "chat_leido" (
  "organizacion_id" TEXT NOT NULL,
  "usuario_id" TEXT NOT NULL,
  "canal" TEXT NOT NULL,
  "leido_hasta" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "chat_leido_pkey" PRIMARY KEY ("organizacion_id", "usuario_id", "canal")
);

ALTER TABLE "chat_mensaje" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "chat_leido" ENABLE ROW LEVEL SECURITY;
