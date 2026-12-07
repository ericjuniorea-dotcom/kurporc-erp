-- Datos de cada persona de la granja (se piden al aceptar la invitación y a quien ya está, al entrar):
-- nombre, apellido, fecha de nacimiento y cédula. El celular ya existía (users.phone).
ALTER TABLE "users" ADD COLUMN "nombres" TEXT;
ALTER TABLE "users" ADD COLUMN "apellidos" TEXT;
ALTER TABLE "users" ADD COLUMN "fecha_nacimiento" DATE;
ALTER TABLE "users" ADD COLUMN "documento" TEXT;
