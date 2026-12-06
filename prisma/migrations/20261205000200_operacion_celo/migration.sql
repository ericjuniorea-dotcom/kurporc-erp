-- KurPorc Campo: el celo observado de una cerda (no servida) también recibe número de operación.
DROP TRIGGER IF EXISTS kp_operacion_celo ON animal_events;
CREATE TRIGGER kp_operacion_celo AFTER INSERT ON animal_events FOR EACH ROW
  WHEN (NEW."eventType" = 'HEAT_OBSERVED')
  EXECUTE FUNCTION kp_registrar_operacion('Gestación', 'Celo', 'eventDate');

-- Numerar los celos ya cargados (en orden de fecha, a continuación del último número de cada granja)
INSERT INTO operacion (organizacion_id, numero, modulo, tipo, tabla, registro_id, fecha, creado_por)
SELECT e."tenantId", kp_siguiente_operacion(e."tenantId"), 'Gestación', 'Celo', 'animal_events', e.id, e."eventDate", e."userId"
FROM (SELECT * FROM animal_events WHERE "eventType" = 'HEAT_OBSERVED' ORDER BY "eventDate", "createdAt") e
WHERE NOT EXISTS (SELECT 1 FROM operacion o WHERE o.tabla = 'animal_events' AND o.registro_id = e.id);
