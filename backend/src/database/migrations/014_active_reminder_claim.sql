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
  WITH candidates AS (
    SELECT r.id, t.title, t.priority
    FROM public.reminders r
    JOIN public.tasks t ON t.id = r.task_id AND t.user_id = r.user_id
    WHERE t.deleted_at IS NULL
      AND r.is_sent = false
      AND r.sent_at IS NULL
      AND r.remind_at <= now()
      AND (r.claimed_at IS NULL OR r.claimed_at < now() - interval '1 second' * p_claim_ttl)
      AND (r.retry_at IS NULL OR r.retry_at <= now())
    ORDER BY r.remind_at, r.id
    LIMIT p_limit
    FOR UPDATE OF r SKIP LOCKED
  )
  UPDATE public.reminders r
  SET claimed_at = now(), locked_by = p_locked_by, retry_at = NULL
  FROM candidates c
  WHERE r.id = c.id
  RETURNING r.id, r.user_id, r.remind_at, r.type, r.created_at, r.task_id, c.title, c.priority;
$$;

-- Permiso mínimo para ejecutar el procedimiento de reserva atómica:
-- solo service_role (cliente interno del reminder-checker, vía
-- createReminderCheckerClient). Anon/authenticated no pueden ejecutar.
REVOKE ALL ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) TO service_role;
