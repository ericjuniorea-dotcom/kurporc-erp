-- Cada cuota de préstamo separada en capital (devuelve deuda: no es gasto) e interés (gasto financiero)
ALTER TABLE "cuota_prestamo" ADD COLUMN "capital_gs" BIGINT, ADD COLUMN "interes_gs" BIGINT;
