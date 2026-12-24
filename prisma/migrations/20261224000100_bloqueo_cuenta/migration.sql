-- Bloqueo de cuenta por intentos fallidos: a los 10 seguidos la cuenta queda bloqueada (no por un rato: hasta que el
-- Administrador General le da una contraseña nueva desde Equipo). Un ingreso correcto pone el contador en cero.
ALTER TABLE "users" ADD COLUMN "intentos_fallidos" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN "bloqueada_en" TIMESTAMPTZ(3);
