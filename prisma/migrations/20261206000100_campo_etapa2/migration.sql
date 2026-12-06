-- KurPorc Campo · etapa 2: cargas sin señal (cada envío lleva una clave única: si llega dos veces se guarda una sola)
-- y avisos en el celular (suscripciones Web Push y la clave VAPID del servidor).
CREATE TABLE "campo_envio" (
  "clave" UUID NOT NULL,
  "organizacion_id" TEXT NOT NULL,
  "usuario_id" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "estado" INTEGER,
  "respuesta" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campo_envio_pkey" PRIMARY KEY ("clave")
);
CREATE INDEX "campo_envio_organizacion_id_created_at_idx" ON "campo_envio"("organizacion_id", "created_at");

CREATE TABLE "push_suscripcion" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizacion_id" TEXT NOT NULL,
  "usuario_id" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "dispositivo" TEXT,
  "ultimo_aviso" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "push_suscripcion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "push_suscripcion_endpoint_key" ON "push_suscripcion"("endpoint");
CREATE INDEX "push_suscripcion_organizacion_id_usuario_id_idx" ON "push_suscripcion"("organizacion_id", "usuario_id");

CREATE TABLE "push_clave" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "publica" TEXT NOT NULL,
  "privada" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "push_clave_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "push_clave_una_sola" CHECK ("id" = 1)
);

-- Protección de filas (como el resto de las tablas): solo el servidor las usa
ALTER TABLE "campo_envio" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_suscripcion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_clave" ENABLE ROW LEVEL SECURITY;
-- Refuerzo: tablas de semanas anteriores que habían quedado sin RLS (ya sin permisos públicos)
ALTER TABLE "gasto_fijo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gasto_fijo_mes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operacion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operacion_cambio" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "operacion_contador" ENABLE ROW LEVEL SECURITY;
