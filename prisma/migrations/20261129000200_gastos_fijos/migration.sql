-- Datos para pagar a cada proveedor o acreedor (banco, número de cuenta, titular) y número de operación del préstamo
ALTER TABLE "contraparte" ADD COLUMN "banco" TEXT, ADD COLUMN "numero_cuenta" TEXT, ADD COLUMN "titular_cuenta" TEXT;
ALTER TABLE "prestamo" ADD COLUMN "numero_operacion" TEXT;

-- Gastos fijos del mes (sueldos, internet, contadora, alquiler…): cada mes generan su cuenta por pagar
CREATE TABLE "gasto_fijo" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizacion_id" TEXT NOT NULL,
  "concepto" TEXT NOT NULL,
  "categoria_id" UUID NOT NULL,
  "contraparte_id" UUID,
  "monto_gs" BIGINT NOT NULL,
  "dia_vencimiento" INTEGER NOT NULL,
  "desde_mes" INTEGER NOT NULL,
  "activo" BOOLEAN NOT NULL DEFAULT true,
  "creado_por" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "gasto_fijo_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "gasto_fijo_dia_check" CHECK ("dia_vencimiento" BETWEEN 1 AND 31),
  CONSTRAINT "gasto_fijo_monto_check" CHECK ("monto_gs" > 0)
);
ALTER TABLE "gasto_fijo" ADD CONSTRAINT "gasto_fijo_organizacion_id_fkey" FOREIGN KEY ("organizacion_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "gasto_fijo_organizacion_id_idx" ON "gasto_fijo"("organizacion_id");

-- Qué mes ya generó cada gasto fijo (uno por mes, nunca dos)
CREATE TABLE "gasto_fijo_mes" (
  "gasto_fijo_id" UUID NOT NULL,
  "mes" INTEGER NOT NULL,
  "movimiento_id" UUID NOT NULL,
  CONSTRAINT "gasto_fijo_mes_pkey" PRIMARY KEY ("gasto_fijo_id", "mes")
);
ALTER TABLE "gasto_fijo_mes" ADD CONSTRAINT "gasto_fijo_mes_gasto_fijo_id_fkey" FOREIGN KEY ("gasto_fijo_id") REFERENCES "gasto_fijo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
