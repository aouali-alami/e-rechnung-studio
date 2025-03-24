-- The outbox relay in the worker needs to see pending events of all organizations.
-- Instead of a privileged connection it uses this narrow SECURITY DEFINER function,
-- which only returns pending events; marking them processed happens per tenant (RLS).
CREATE OR REPLACE FUNCTION outbox_pending(p_limit int)
RETURNS TABLE (id uuid, organization_id uuid, type text, payload jsonb, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT o.id, o.organization_id, o.type, o.payload, o.created_at
  FROM outbox_events o
  WHERE o.processed_at IS NULL
  ORDER BY o.created_at
  LIMIT LEAST(p_limit, 500)
$$;

REVOKE ALL ON FUNCTION outbox_pending(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION outbox_pending(int) TO erechnung_app;
