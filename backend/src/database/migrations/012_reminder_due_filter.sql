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
      AND remind_at <= now()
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

-- Permiso mínimo para ejecutar el procedimiento de reserva atómica:
-- solo service_role (cliente interno del reminder-checker, vía
-- createReminderCheckerClient). Anon/authenticated no pueden ejecutar.
REVOKE ALL ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_reminders(TEXT, INT, INT) TO service_role;
