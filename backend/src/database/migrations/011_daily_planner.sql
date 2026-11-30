BEGIN;
ALTER TABLE academic_tasks ALTER COLUMN next_review_at SET DEFAULT now();
UPDATE academic_tasks SET next_review_at = now() WHERE next_review_at IS NULL AND deleted_at IS NULL;
REVOKE EXECUTE ON FUNCTION create_academic_task_atomic(UUID,VARCHAR,VARCHAR,TEXT,JSONB,JSONB), record_review_atomic(UUID,UUID,INTEGER,REAL,INTEGER,UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION create_academic_task_atomic(UUID,VARCHAR,VARCHAR,TEXT,JSONB,JSONB), record_review_atomic(UUID,UUID,INTEGER,REAL,INTEGER,UUID) TO service_role;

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
    -- Lock the academic task row to prevent concurrent modifications
    SELECT at.review_count, at.total_reviews
    INTO v_last_review
    FROM academic_tasks at
    WHERE at.id = p_academic_task_id
    AND at.user_id = p_user_id AND at.deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Academic task not found'
        USING ERRCODE = 'P0001';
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

    -- Get the last review for SM-2 calculation (only for streak, not total)
    SELECT r.ease_factor, r.interval, r.repetitions
    INTO v_ease_factor, v_interval, v_repetitions
    FROM reviews r
    WHERE r.academic_task_id = p_academic_task_id
    ORDER BY r.created_at DESC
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
    ) RETURNING reviews.id, reviews.created_at INTO v_existing_review;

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

GRANT EXECUTE ON FUNCTION record_review_atomic(UUID, UUID, INTEGER, REAL, INTEGER, UUID) TO authenticated;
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
      AND remind_at <= now()
      AND retry_count < 20
      AND EXISTS (
        SELECT 1 FROM tasks t WHERE t.id = reminders.task_id
          AND t.deleted_at IS NULL AND t.status NOT IN ('completed', 'cancelled')
      )
      AND sent_at IS NULL
      AND (claimed_at IS NULL OR claimed_at < now() - interval '1 second' * p_claim_ttl)
      AND (retry_at IS NULL OR retry_at <= now())
    ORDER BY remind_at ASC, id ASC
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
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

-- Permiso mínimo para ejecutar el procedimiento de reserva atómica:
-- solo service_role (cliente interno del reminder-checker, vía
-- createReminderCheckerClient). Anon/authenticated no pueden ejecutar.
REVOKE ALL ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) TO service_role;

COMMIT;
