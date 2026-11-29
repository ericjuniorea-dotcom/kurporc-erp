-- Cada salida de lote (batch_sales) sabe qué venta de Finanzas la generó: al anular la venta, la salida se quita
ALTER TABLE "batch_sales" ADD COLUMN "venta_id" UUID;
ALTER TABLE "batch_sales" ADD CONSTRAINT "batch_sales_venta_id_fkey" FOREIGN KEY ("venta_id") REFERENCES "venta"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "batch_sales_venta_id_idx" ON "batch_sales"("venta_id");
