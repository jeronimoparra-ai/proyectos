-- ============================================================
-- ROLLBACK de 011_daily_planner.sql
--
-- Devuelve el esquema al estado inmediatamente anterior a 011:
--   1. Quita el DEFAULT now() de academic_tasks.next_review_at.
--   2. Restaura record_review_atomic con el cuerpo de 006 (el que
--      provoca SQLSTATE 42702 en cualquier repaso).
--   3. Restaura claim_due_reminders con el cuerpo de 007 (sin filtro
--      remind_at <= now(), sin backoff y sin filtrar estado de tarea).
--   4. Restaura las ACL previas: EXECUTE para PUBLIC en las dos
--      funciones de 006 y el GRANT explícito a authenticated.
--
-- IRREVERSIBLE: el UPDATE de backfill de 011 (next_review_at NULL → now())
-- no se puede deshacer. Este script NO devuelve esos valores a NULL porque
-- ya no es posible distinguir cuáles eran NULL antes.
--
-- ADVERTENCIA: ejecutarlo reintroduce los defectos de 006 y 007
-- (repasos con 42702 y reclamo de recordatorios futuros). Solo sirve
-- para volver atrás de forma temporal y controlada.
--
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f 011_daily_planner.down.sql
-- ============================================================
BEGIN;

-- ------------------------------------------------------------
-- 1. DEFAULT de next_review_at (011:2)
-- ------------------------------------------------------------
ALTER TABLE academic_tasks ALTER COLUMN next_review_at DROP DEFAULT;

-- ------------------------------------------------------------
-- 2. record_review_atomic → cuerpo exacto de 006:98-279
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION record_review_atomic(
    p_user_id UUID,
    p_academic_task_id UUID,
    p_quality INTEGER,
    p_difficulty REAL DEFAULT NULL,
    p_time_spent_seconds INTEGER DEFAULT NULL,
    p_idempotency_key UUID DEFAULT NULL
)
RETURNS TABLE (
    review_id UUID,
    quality INTEGER,
    difficulty REAL,
    time_spent_seconds INTEGER,
    ease_factor REAL,
    "interval" INTEGER,
    repetitions INTEGER,
    next_review_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    is_duplicate BOOLEAN,
    sm2_repetitions INTEGER,
    total_reviews INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_existing_review RECORD;
    v_last_review RECORD;
    v_ease_factor REAL := 2.5;
    v_interval INTEGER := 0;
    v_repetitions INTEGER := 0;  -- SM-2 consecutive repetitions (streak)
    v_new_ease_factor REAL;
    v_new_interval INTEGER;
    v_new_repetitions INTEGER;
    v_next_review_at TIMESTAMPTZ;
    v_total_reviews INTEGER;
BEGIN
    -- Authenticated callers may only act within their own identity.
    -- service_role (auth.uid() is NULL) bypasses this check.
    IF auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'User scope mismatch' USING ERRCODE = '42501';
    END IF;
    -- Check for duplicate submission via idempotency key
    IF p_idempotency_key IS NOT NULL THEN
        SELECT r.*, at.review_count as sm2_repetitions, at.total_reviews
        INTO v_existing_review
        FROM reviews r
        JOIN academic_tasks at ON at.id = r.academic_task_id
        WHERE r.idempotency_key = p_idempotency_key
        AND r.academic_task_id = p_academic_task_id
        AND r.user_id = p_user_id
        LIMIT 1;

        IF FOUND THEN
            -- Return existing review without creating duplicate
            RETURN QUERY
            SELECT
                v_existing_review.id as review_id,
                v_existing_review.quality,
                v_existing_review.difficulty,
                v_existing_review.time_spent_seconds,
                v_existing_review.ease_factor,
                v_existing_review.interval,
                v_existing_review.repetitions,
                v_existing_review.next_review_at,
                v_existing_review.created_at,
                TRUE as is_duplicate,
                v_existing_review.sm2_repetitions,
                v_existing_review.total_reviews;
            RETURN;
        END IF;
    END IF;

    -- Lock the academic task row to prevent concurrent modifications
    SELECT at.review_count, at.total_reviews
    INTO v_last_review
    FROM academic_tasks at
    WHERE at.id = p_academic_task_id
    AND at.user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Academic task not found'
        USING ERRCODE = 'P0001';
    END IF;

    -- Get the last review for SM-2 calculation (only for streak, not total)
    SELECT ease_factor, interval, repetitions
    INTO v_ease_factor, v_interval, v_repetitions
    FROM reviews
    WHERE academic_task_id = p_academic_task_id
    ORDER BY created_at DESC
    LIMIT 1;

    -- If no previous reviews, use defaults
    IF NOT FOUND THEN
        v_ease_factor := 2.5;
        v_interval := 0;
        v_repetitions := 0;
    END IF;

    -- SM-2 Algorithm calculation
    IF p_quality >= 3 THEN
        -- Correct recall
        IF v_repetitions = 0 THEN
            v_new_interval := 1;
        ELSIF v_repetitions = 1 THEN
            v_new_interval := 6;
        ELSE
            v_new_interval := ROUND(v_interval * v_ease_factor);
        END IF;
        v_new_repetitions := v_repetitions + 1;
    ELSE
        -- Incorrect recall: reset streak
        v_new_interval := 1;
        v_new_repetitions := 0;
    END IF;

    -- Update ease factor
    v_new_ease_factor := v_ease_factor + (0.1 - (5 - p_quality) * (0.08 + (5 - p_quality) * 0.02));
    IF v_new_ease_factor < 1.3 THEN
        v_new_ease_factor := 1.3;
    END IF;
    v_new_ease_factor := ROUND(v_new_ease_factor * 100) / 100;

    -- Calculate next review date
    v_next_review_at := NOW() + (v_new_interval || ' days')::INTERVAL;

    -- Increment total_reviews (historical count, never resets)
    v_total_reviews := v_last_review.total_reviews + 1;

    -- Insert the new review
    INSERT INTO reviews (
        academic_task_id,
        user_id,
        quality,
        difficulty,
        time_spent_seconds,
        ease_factor,
        interval,
        repetitions,
        next_review_at,
        idempotency_key
    ) VALUES (
        p_academic_task_id,
        p_user_id,
        p_quality,
        p_difficulty,
        p_time_spent_seconds,
        v_new_ease_factor,
        v_new_interval,
        v_new_repetitions,
        v_next_review_at,
        p_idempotency_key
    ) RETURNING id, created_at INTO v_existing_review;

    -- Update academic_tasks with new SM-2 state and incremented total_reviews
    UPDATE academic_tasks
    SET
        next_review_at = v_next_review_at,
        review_count = v_new_repetitions,  -- SM-2 streak (resets on quality < 3)
        total_reviews = v_total_reviews    -- Historical total (never resets)
    WHERE id = p_academic_task_id;

    -- Return result
    RETURN QUERY
    SELECT
        v_existing_review.id as review_id,
        p_quality as quality,
        p_difficulty as difficulty,
        p_time_spent_seconds as time_spent_seconds,
        v_new_ease_factor as ease_factor,
        v_new_interval as interval,
        v_new_repetitions as repetitions,
        v_next_review_at as next_review_at,
        v_existing_review.created_at,
        FALSE as is_duplicate,
        v_new_repetitions as sm2_repetitions,
        v_total_reviews as total_reviews;
END;
$$;

-- ------------------------------------------------------------
-- 3. claim_due_reminders → cuerpo exacto de 007:35-76
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_due_reminders(
  p_locked_by TEXT,
  p_limit INT,
  p_claim_ttl INT
)
RETURNS TABLE(
  id UUID,
  user_id UUID,
  remind_at TIMESTAMPTZ,
  type TEXT,
  created_at TIMESTAMPTZ,
  task_id UUID,
  task_title TEXT,
  task_priority TEXT
)
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  UPDATE reminders r
  SET claimed_at = now(), locked_by = p_locked_by, retry_at = NULL
  FROM (
    SELECT id, task_id
    FROM reminders
    WHERE is_sent = false
      AND sent_at IS NULL
      AND (claimed_at IS NULL OR claimed_at < now() - interval '1 second' * p_claim_ttl)
      AND (retry_at IS NULL OR retry_at <= now())
    ORDER BY remind_at ASC, id ASC
    LIMIT p_limit
  ) c
  WHERE r.id = c.id
  RETURNING
    r.id,
    r.user_id,
    r.remind_at,
    r.type,
    r.created_at,
    r.task_id,
    (SELECT t.title FROM tasks t WHERE t.id = c.task_id) AS task_title,
    (SELECT t.priority FROM tasks t WHERE t.id = c.task_id) AS task_priority;
$$;

-- ------------------------------------------------------------
-- 4. ACL previas a 011
--    Antes de 011 nadie revocaba EXECUTE de PUBLIC: las funciones
--    tenían el privilegio por defecto y authenticated además un
--    GRANT explícito (006:93 y 006:281). 011 concedió EXECUTE a
--    service_role de forma explícita; se revierte ese GRANT porque
--    service_role lo recupera vía PUBLIC (verificado en el test).
-- ------------------------------------------------------------
GRANT EXECUTE ON FUNCTION create_academic_task_atomic(UUID, VARCHAR, VARCHAR, TEXT, JSONB, JSONB) TO PUBLIC;
GRANT EXECUTE ON FUNCTION record_review_atomic(UUID, UUID, INTEGER, REAL, INTEGER, UUID) TO PUBLIC;
GRANT EXECUTE ON FUNCTION record_review_atomic(UUID, UUID, INTEGER, REAL, INTEGER, UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION create_academic_task_atomic(UUID, VARCHAR, VARCHAR, TEXT, JSONB, JSONB) FROM service_role;
REVOKE EXECUTE ON FUNCTION record_review_atomic(UUID, UUID, INTEGER, REAL, INTEGER, UUID) FROM service_role;

COMMIT;
