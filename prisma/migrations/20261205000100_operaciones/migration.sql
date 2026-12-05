-- Número de operación: cada carga de cualquier módulo recibe un número correlativo por organización (OP-000123),
-- se ve en el módulo Operaciones y se puede corregir con motivo (queda el historial: quién, cuándo, antes y después).
CREATE TABLE "operacion" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizacion_id" TEXT NOT NULL,
  "numero" INTEGER NOT NULL,
  "modulo" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "tabla" TEXT NOT NULL,
  "registro_id" TEXT NOT NULL,
  "fecha" TIMESTAMP(3),
  "creado_por" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "operacion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "operacion_organizacion_id_numero_key" ON "operacion"("organizacion_id", "numero");
CREATE UNIQUE INDEX "operacion_tabla_registro_id_key" ON "operacion"("tabla", "registro_id");
CREATE INDEX "operacion_organizacion_id_fecha_idx" ON "operacion"("organizacion_id", "fecha" DESC);

CREATE TABLE "operacion_contador" (
  "organizacion_id" TEXT NOT NULL,
  "ultimo" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "operacion_contador_pkey" PRIMARY KEY ("organizacion_id")
);

CREATE TABLE "operacion_cambio" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "operacion_id" UUID NOT NULL,
  "campo" TEXT NOT NULL,
  "antes" TEXT,
  "despues" TEXT,
  "motivo" TEXT NOT NULL,
  "usuario_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "operacion_cambio_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "operacion_cambio" ADD CONSTRAINT "operacion_cambio_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "operacion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "operacion_cambio_operacion_id_idx" ON "operacion_cambio"("operacion_id");

-- Próximo número de la organización (sin huecos por carreras: la fila del contador se bloquea)
CREATE OR REPLACE FUNCTION kp_siguiente_operacion(org TEXT) RETURNS INTEGER
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE n INTEGER;
BEGIN
  INSERT INTO operacion_contador (organizacion_id, ultimo) VALUES (org, 1)
  ON CONFLICT (organizacion_id) DO UPDATE SET ultimo = operacion_contador.ultimo + 1
  RETURNING ultimo INTO n;
  RETURN n;
END $$;

-- Registro automático: argumentos (módulo, tipo, columna de la fecha de la operación). Nunca frena la carga original.
CREATE OR REPLACE FUNCTION kp_registrar_operacion() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE j JSONB := to_jsonb(NEW); org TEXT; f TIMESTAMP(3);
BEGIN
  BEGIN
    org := coalesce(j->>'tenantId', j->>'tenant_id', j->>'organizacion_id');
    IF org IS NULL AND TG_TABLE_NAME = 'pago_movimiento' THEN
      SELECT organizacion_id INTO org FROM movimiento WHERE id = NEW.movimiento_id;
    END IF;
    IF org IS NULL THEN RETURN NULL; END IF;
    f := nullif(j->>TG_ARGV[2], '')::TIMESTAMP(3);
    IF f IS NULL THEN f := coalesce(nullif(j->>'createdAt', '')::TIMESTAMP(3), nullif(j->>'created_at', '')::TIMESTAMP(3), now()); END IF;
    INSERT INTO operacion (organizacion_id, numero, modulo, tipo, tabla, registro_id, fecha, creado_por)
    VALUES (org, kp_siguiente_operacion(org), TG_ARGV[0], TG_ARGV[1], TG_TABLE_NAME, j->>'id', f,
            coalesce(nullif(current_setting('app.actor_id', true), ''), j->>'creado_por', j->>'creadoPor'))
    ON CONFLICT (tabla, registro_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'kp_registrar_operacion %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END $$;

-- Qué se registra (tabla, módulo, tipo, columna de la fecha, condición). Lo que la app genera como parte de otra carga
-- no se numera aparte (el ingreso de una venta va con la venta; los consumos automáticos de inventario, con su carga).
CREATE TEMP TABLE kp_ops_def (tabla TEXT, modulo TEXT, tipo TEXT, col_fecha TEXT, condicion TEXT);
INSERT INTO kp_ops_def VALUES
  ('sows', 'Plantel', 'Alta de reproductora', 'entryDate', NULL),
  ('boars', 'Plantel', 'Alta de verraco', 'entryDate', NULL),
  ('sow_discards', 'Plantel', 'Descarte', 'discardDate', NULL),
  ('service_events', 'Gestación', 'Servicio', 'serviceDate', NULL),
  ('pregnancy_checks', 'Gestación', 'Diagnóstico de preñez', 'checkDate', NULL),
  ('heat_repeats', 'Gestación', 'Repetición de celo', 'repeatDate', NULL),
  ('abortion_events', 'Gestación', 'Aborto', 'abortionDate', NULL),
  ('farrowing_events', 'Maternidad', 'Parto', 'startDatetime', NULL),
  ('piglet_deaths', 'Maternidad', 'Muerte de lechón', 'deathDatetime', NULL),
  ('piglet_movements', 'Maternidad', 'Adopción de lechones', 'movementDate', NULL),
  ('weaning_events', 'Maternidad', 'Destete', 'weaningDate', NULL),
  ('procedimientos_maternidad', 'Maternidad', 'Procedimiento', 'fecha', NULL),
  ('weight_records', 'Iniciación y Engorde', 'Pesaje', 'recordDate', NULL),
  ('phase_changes', 'Iniciación', 'Cambio de fase', 'changeDate', NULL),
  ('animal_events', 'Iniciación', 'Muerte en lote', 'eventDate', $c$"eventType" = 'DEATH' AND "moduleSource" = 'RECRIA'$c$),
  ('growing_batches', 'Engorde', 'Ingreso de lote', 'entryDate', NULL),
  ('growing_deaths', 'Engorde', 'Muerte', 'deathDate', NULL),
  ('growing_transfers', 'Engorde', 'Transferencia entre lotes', 'transferDate', NULL),
  ('growing_other_exits', 'Engorde', 'Otra salida', 'exitDate', NULL),
  ('feed_records', 'Alimentación', 'Entrega de alimento', 'recordDate', NULL),
  ('aplicaciones_vacunas', 'Sanidad', 'Vacunación', 'fechaAplicacion', NULL),
  ('curative_treatments', 'Sanidad', 'Tratamiento', 'startDate', NULL),
  ('necropsias', 'Sanidad', 'Necropsia', 'fecha', NULL),
  ('movimientos_inventario', 'Inventario', 'Ajuste o salida de inventario', 'fecha', $c$origen = 'AJUSTE_MANUAL'$c$),
  ('recepcion_inventario', 'Inventario', 'Recepción de compra', 'created_at', NULL),
  ('conteo_inventario', 'Inventario', 'Conteo de inventario', 'fecha', NULL),
  ('transferencias_animales', 'Transferencias', 'Traslado de animales', 'fecha_programada', NULL),
  ('movimiento', 'Finanzas', 'Movimiento', 'fecha', $c$origen <> 'VENTA'$c$),
  ('venta', 'Finanzas', 'Venta', 'fecha_salida', NULL),
  ('pago_movimiento', 'Finanzas', 'Pago o cobro', 'fecha_pago', NULL),
  ('prestamo', 'Finanzas', 'Préstamo', 'created_at', NULL);

-- Triggers (en la condición, cada columna con NEW. delante)
DO $$
DECLARE d RECORD; cond TEXT;
BEGIN
  FOR d IN SELECT * FROM kp_ops_def LOOP
    cond := CASE d.tabla
      WHEN 'animal_events' THEN $c$NEW."eventType" = 'DEATH' AND NEW."moduleSource" = 'RECRIA'$c$
      WHEN 'movimientos_inventario' THEN $c$NEW.origen = 'AJUSTE_MANUAL'$c$
      WHEN 'movimiento' THEN $c$NEW.origen <> 'VENTA'$c$
      ELSE NULL END;
    EXECUTE format('DROP TRIGGER IF EXISTS kp_operacion ON %I', d.tabla);
    EXECUTE format('CREATE TRIGGER kp_operacion AFTER INSERT ON %I FOR EACH ROW %s EXECUTE FUNCTION kp_registrar_operacion(%L, %L, %L)',
      d.tabla, CASE WHEN cond IS NULL THEN '' ELSE 'WHEN (' || cond || ')' END, d.modulo, d.tipo, d.col_fecha);
  END LOOP;
END $$;

-- Numerar lo que ya está cargado, en orden de fecha (y de carga) dentro de cada organización
CREATE TEMP TABLE kp_ops_previas (organizacion_id TEXT, modulo TEXT, tipo TEXT, tabla TEXT, registro_id TEXT, fecha TIMESTAMP(3), creado TIMESTAMP(3), creado_por TEXT);
DO $$
DECLARE d RECORD;
BEGIN
  FOR d IN SELECT * FROM kp_ops_def LOOP
    EXECUTE format($q$
      INSERT INTO kp_ops_previas
      SELECT coalesce(j->>'tenantId', j->>'tenant_id', j->>'organizacion_id', (SELECT m.organizacion_id FROM movimiento m WHERE m.id::text = j->>'movimiento_id' AND %L = 'pago_movimiento')),
             %L, %L, %L, j->>'id',
             coalesce(nullif(j->>%L, '')::TIMESTAMP(3), nullif(j->>'createdAt', '')::TIMESTAMP(3), nullif(j->>'created_at', '')::TIMESTAMP(3)),
             coalesce(nullif(j->>'createdAt', '')::TIMESTAMP(3), nullif(j->>'created_at', '')::TIMESTAMP(3)),
             coalesce(j->>'creado_por', j->>'creadoPor')
      FROM (SELECT to_jsonb(t) AS j FROM %I t %s) x
    $q$, d.tabla, d.modulo, d.tipo, d.tabla, d.col_fecha, d.tabla, CASE WHEN d.condicion IS NULL THEN '' ELSE 'WHERE ' || d.condicion END);
  END LOOP;
END $$;
INSERT INTO operacion (organizacion_id, numero, modulo, tipo, tabla, registro_id, fecha, creado_por, created_at)
SELECT organizacion_id, row_number() OVER (PARTITION BY organizacion_id ORDER BY fecha NULLS FIRST, creado NULLS FIRST, tabla, registro_id),
       modulo, tipo, tabla, registro_id, fecha, creado_por, coalesce(creado, now())
FROM kp_ops_previas WHERE organizacion_id IS NOT NULL
ON CONFLICT (tabla, registro_id) DO NOTHING;
INSERT INTO operacion_contador (organizacion_id, ultimo)
SELECT organizacion_id, max(numero) FROM operacion GROUP BY organizacion_id
ON CONFLICT (organizacion_id) DO UPDATE SET ultimo = excluded.ultimo;

DROP TABLE kp_ops_previas;
DROP TABLE kp_ops_def;
