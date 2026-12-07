-- Operaciones: quién cargó cada una. El registro automático toma el usuario de la sesión (app.actor_id) y, si no
-- está, la columna de la carga que dice quién la hizo (empleado, usuario, creado_por). Además se completa hacia atrás.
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
            coalesce(nullif(current_setting('app.actor_id', true), ''), j->>'creado_por', j->>'creadoPor', j->>'employeeId', j->>'userId',
                     j->>'usuario_id', j->>'usuarioId', j->>'registrado_por'))
    ON CONFLICT (tabla, registro_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'kp_registrar_operacion %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END $$;

-- Completar hacia atrás con la columna de cada carga que dice quién la hizo
DO $$
DECLARE t TEXT; c TEXT;
BEGIN
  FOR t IN SELECT DISTINCT tabla FROM operacion WHERE creado_por IS NULL LOOP
    FOR c IN SELECT column_name FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = t AND column_name IN ('employeeId', 'userId', 'usuario_id', 'usuarioId', 'creado_por', 'creadoPor')
    LOOP
      EXECUTE format('UPDATE operacion o SET creado_por = x.%1$I::text FROM %2$I x WHERE o.tabla = %3$L AND o.registro_id = x.id::text AND o.creado_por IS NULL AND x.%1$I IS NOT NULL', c, t, t);
    END LOOP;
  END LOOP;
END $$;

-- Vacunas: el campo «responsable» es el nombre de quien aplicó; si es un usuario de la granja, se toma ese
UPDATE operacion o SET creado_por = u.id
FROM aplicaciones_vacunas a, users u, miembro m
WHERE o.tabla = 'aplicaciones_vacunas' AND o.registro_id = a.id AND o.creado_por IS NULL
  AND m.organizacion_id = o.organizacion_id AND m.user_id = u.id AND lower(trim(u.name)) = lower(trim(a.responsable));
