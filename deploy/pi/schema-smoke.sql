BEGIN;
SELECT gen_random_uuid() AS owner_id, gen_random_uuid() AS other_id \gset
INSERT INTO auth.users (id, email) VALUES
    (:'owner_id', :'owner_id' || '@example.invalid'),
    (:'other_id', :'other_id' || '@example.invalid');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = :'owner_id';
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.users) THEN
        RAISE EXCEPTION 'Finzen did not create a profile for the test user';
    END IF;
END
$$;

INSERT INTO public.accounts (user_id, account_type_id, currency_code, name_encrypted, name_hash)
VALUES (:'owner_id', 'on_budget', 'USD', 'fixture-ciphertext', 'fixture-hash') RETURNING id AS account_id \gset
INSERT INTO public.transactions (user_id, transaction_type, currency_code, amount_encrypted)
VALUES (:'owner_id', 'inflow', 'USD', 'fixture-ciphertext') RETURNING id AS transaction_id \gset

SET LOCAL request.jwt.claim.sub = :'other_id';
SELECT NOT EXISTS (SELECT 1 FROM public.accounts WHERE id = :'account_id')
   AND NOT EXISTS (SELECT 1 FROM public.transactions WHERE id = :'transaction_id') AS isolated \gset
\if :isolated
    \echo 'Finzen profiles, account and transaction writes, and row isolation passed.'
\else
    DO $$ BEGIN RAISE EXCEPTION 'Another user can see the test account or transaction'; END $$;
\endif
ROLLBACK;
