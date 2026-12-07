-- Allow UPDATE on accounts table for demo user
-- The app needs to refresh current_balance_fiat with real market prices.
-- INSERT and DELETE are still blocked. Frontend guardWrite() prevents
-- user-initiated edits; this only enables background fiat value refresh.

DROP TRIGGER IF EXISTS prevent_demo_writes_accounts ON public.accounts;

CREATE TRIGGER prevent_demo_writes_accounts
  BEFORE INSERT OR DELETE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.prevent_demo_writes();
