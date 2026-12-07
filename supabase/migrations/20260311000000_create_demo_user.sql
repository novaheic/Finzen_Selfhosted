-- ============================================
-- Demo User Setup Migration
-- ============================================
-- Creates a read-only demo account that auto-populates with
-- realistic transactions via the generate-demo-data Edge Function.
-- Write-prevention triggers block frontend mutations while
-- allowing the Edge Function (service_role) to insert data.

-- 1. Add is_demo column to users table
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS is_demo BOOLEAN DEFAULT false NOT NULL;

COMMENT ON COLUMN public.users.is_demo IS
  'True for demo/preview accounts. Demo accounts are read-only from the frontend.';

-- 2. Create write-prevention trigger function
-- Blocks INSERT/UPDATE/DELETE on demo user data unless called by service_role
CREATE OR REPLACE FUNCTION public.prevent_demo_writes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  demo_user_id uuid;
  target_user_id uuid;
BEGIN
  -- Look up the demo user id
  SELECT id INTO demo_user_id
  FROM public.users
  WHERE is_demo = true
  LIMIT 1;

  -- If no demo user exists, allow all operations
  IF demo_user_id IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  -- Determine which user_id to check
  IF TG_OP = 'DELETE' THEN
    target_user_id := OLD.user_id;
  ELSE
    target_user_id := NEW.user_id;
  END IF;

  -- Block writes to demo user data unless service_role
  IF target_user_id = demo_user_id THEN
    IF current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Demo account is read-only';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Apply write-prevention triggers to all user-owned tables
CREATE TRIGGER prevent_demo_writes_transactions
  BEFORE INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_writes();

CREATE TRIGGER prevent_demo_writes_accounts
  BEFORE INSERT OR UPDATE OR DELETE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_writes();

CREATE TRIGGER prevent_demo_writes_budget_categories
  BEFORE INSERT OR UPDATE OR DELETE ON public.budget_categories
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_writes();

CREATE TRIGGER prevent_demo_writes_budget_entries
  BEFORE INSERT OR UPDATE OR DELETE ON public.budget_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_writes();

CREATE TRIGGER prevent_demo_writes_net_worth_history
  BEFORE INSERT OR UPDATE OR DELETE ON public.net_worth_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_writes();

CREATE TRIGGER prevent_demo_writes_transaction_tags
  BEFORE INSERT OR UPDATE OR DELETE ON public.transaction_tags
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_writes();

-- 4. Prevent modifications to the demo user record itself
CREATE OR REPLACE FUNCTION public.prevent_demo_user_modification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_demo = true AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Cannot delete demo user';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.is_demo = true AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
      -- Allow reading settings but block actual changes
      IF NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION 'Demo account is read-only';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER prevent_demo_user_modification
  BEFORE UPDATE OR DELETE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_user_modification();

-- NOTE: The demo user itself (auth.users + public.users) must be created
-- manually in Supabase Dashboard or via the generate-demo-data Edge Function
-- in seed mode, because auth.users requires the Supabase Auth Admin API.
--
-- Demo user details:
--   Email: demo@example.invalid
--   Primary currency: EUR
--   is_demo: true
--   setup_completed: true
