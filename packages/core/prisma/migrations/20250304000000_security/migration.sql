-- Security layer: application role, Row-Level Security, immutability and append-only tables.
--
-- The application connects as `erechnung_app`. That role is not the table owner and has no
-- BYPASSRLS, so every query is filtered by the policies below. The login password is set
-- outside the migrations (scripts/db-setup.mjs / infra/postgres/init), never stored here.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erechnung_app') THEN
    CREATE ROLE erechnung_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO erechnung_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO erechnung_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO erechnung_app;
REVOKE ALL ON TABLE "_prisma_migrations" FROM erechnung_app;

-- The tenant id of the current transaction, or NULL when none is set.
CREATE OR REPLACE FUNCTION app_current_org() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '')::uuid
$$;

-- ---------------------------------------------------------------------------
-- Row-Level Security on every tenant table.
-- Without app.current_org_id the policies match no row at all.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'members', 'invitations', 'number_counters', 'customers', 'products', 'invoices',
    'invoice_lines', 'documents', 'validation_reports', 'received_invoices', 'archive_entries',
    'audit_events', 'api_keys', 'webhooks', 'webhook_deliveries', 'idempotency_keys',
    'outbox_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (organization_id = app_current_org()) '
      'WITH CHECK (organization_id = app_current_org())',
      t
    );
  END LOOP;
END
$$;

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organizations
  USING (id = app_current_org()) WITH CHECK (id = app_current_org());

-- ---------------------------------------------------------------------------
-- Lookups that must happen before a tenant is known. SECURITY DEFINER functions
-- run as the owner and return only the narrow data needed for authentication.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION auth_memberships(p_user_id uuid)
RETURNS TABLE (organization_id uuid, organization_name text, role "MemberRole")
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.organization_id, o.name, m.role
  FROM members m JOIN organizations o ON o.id = m.organization_id
  WHERE m.user_id = p_user_id
  ORDER BY m.created_at
$$;

CREATE OR REPLACE FUNCTION auth_api_key(p_prefix text)
RETURNS TABLE (id uuid, organization_id uuid, secret_hash text, revoked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT k.id, k.organization_id, k.secret_hash, k.revoked_at IS NOT NULL
  FROM api_keys k WHERE k.prefix = p_prefix
$$;

CREATE OR REPLACE FUNCTION auth_invitation(p_token_hash text)
RETURNS TABLE (id uuid, organization_id uuid, organization_name text, email text,
               role "MemberRole", expires_at timestamptz, accepted_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.id, i.organization_id, o.name, i.email, i.role, i.expires_at, i.accepted_at
  FROM invitations i JOIN organizations o ON o.id = i.organization_id
  WHERE i.token_hash = p_token_hash
$$;

REVOKE ALL ON FUNCTION auth_memberships(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_api_key(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_memberships(uuid) TO erechnung_app;
GRANT EXECUTE ON FUNCTION auth_api_key(text) TO erechnung_app;
GRANT EXECUTE ON FUNCTION auth_invitation(text) TO erechnung_app;

-- ---------------------------------------------------------------------------
-- Append-only tables (GoBD-oriented archive and audit log).
-- ---------------------------------------------------------------------------
REVOKE UPDATE, DELETE, TRUNCATE ON archive_entries FROM erechnung_app;
REVOKE UPDATE, DELETE, TRUNCATE ON audit_events FROM erechnung_app;

CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: the table is append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END
$$;

-- Also protects against roles that still hold the privilege (e.g. the owner by mistake).
CREATE TRIGGER archive_entries_append_only BEFORE UPDATE OR DELETE ON archive_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- ---------------------------------------------------------------------------
-- Finalized invoices are immutable. Only lifecycle columns may change, and only
-- along the allowed transitions. Drafts are free to change and to delete.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION protect_invoice() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  allowed boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Invoice % is finalized and cannot be deleted', OLD.id
        USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'DRAFT' THEN
    RETURN NEW;
  END IF;

  allowed :=
    (OLD.status = NEW.status
      OR (OLD.status = 'FINALIZED' AND NEW.status IN ('SENT', 'PAID', 'CANCELLED'))
      OR (OLD.status = 'SENT' AND NEW.status IN ('PAID', 'CANCELLED'))
      OR (OLD.status = 'PAID' AND NEW.status = 'CANCELLED'))
    AND NEW.id = OLD.id
    AND NEW.organization_id = OLD.organization_id
    AND NEW.type = OLD.type
    AND NEW.number IS NOT DISTINCT FROM OLD.number
    AND NEW.customer_id = OLD.customer_id
    AND NEW.issue_date = OLD.issue_date
    AND NEW.due_date IS NOT DISTINCT FROM OLD.due_date
    AND NEW.delivery_date IS NOT DISTINCT FROM OLD.delivery_date
    AND NEW.service_period_start IS NOT DISTINCT FROM OLD.service_period_start
    AND NEW.service_period_end IS NOT DISTINCT FROM OLD.service_period_end
    AND NEW.currency = OLD.currency
    AND NEW.buyer_reference IS NOT DISTINCT FROM OLD.buyer_reference
    AND NEW.purchase_order_reference IS NOT DISTINCT FROM OLD.purchase_order_reference
    AND NEW.note IS NOT DISTINCT FROM OLD.note
    AND NEW.payment_terms IS NOT DISTINCT FROM OLD.payment_terms
    AND NEW.original_invoice_id IS NOT DISTINCT FROM OLD.original_invoice_id
    AND NEW.net_cents = OLD.net_cents
    AND NEW.vat_cents = OLD.vat_cents
    AND NEW.gross_cents = OLD.gross_cents
    AND NEW.due_cents = OLD.due_cents
    AND NEW.snapshot IS NOT DISTINCT FROM OLD.snapshot
    AND NEW.finalized_at IS NOT DISTINCT FROM OLD.finalized_at
    AND NEW.created_by_id IS NOT DISTINCT FROM OLD.created_by_id
    AND NEW.created_at = OLD.created_at
    AND (OLD.sent_at IS NULL OR NEW.sent_at IS NOT DISTINCT FROM OLD.sent_at)
    AND (OLD.paid_at IS NULL OR NEW.paid_at IS NOT DISTINCT FROM OLD.paid_at)
    AND (OLD.cancelled_at IS NULL OR NEW.cancelled_at IS NOT DISTINCT FROM OLD.cancelled_at);

  IF NOT allowed THEN
    RAISE EXCEPTION 'Invoice % is finalized and immutable', OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER invoices_immutable BEFORE UPDATE OR DELETE ON invoices
  FOR EACH ROW EXECUTE FUNCTION protect_invoice();

CREATE OR REPLACE FUNCTION protect_invoice_line() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  invoice_status "InvoiceStatus";
BEGIN
  SELECT status INTO invoice_status FROM invoices
    WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF invoice_status IS NOT NULL AND invoice_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Lines of a finalized invoice cannot be changed'
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END
$$;

CREATE TRIGGER invoice_lines_immutable BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines
  FOR EACH ROW EXECUTE FUNCTION protect_invoice_line();
