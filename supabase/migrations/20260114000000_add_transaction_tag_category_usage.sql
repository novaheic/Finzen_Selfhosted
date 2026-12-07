-- Add deterministic payee hash and tag usage by category
-- Enables encrypted, scalable tag suggestions

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS payee_hash TEXT;

COMMENT ON COLUMN public.transactions.payee_hash IS 'HMAC-SHA256 hash of payee for encrypted tag linkage';

CREATE TABLE IF NOT EXISTS public.transaction_tag_category_usage (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  category_id uuid NOT NULL,
  tag_name_hash text NOT NULL,
  usage_count integer DEFAULT 0 NOT NULL,
  last_used timestamp with time zone DEFAULT now() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE public.transaction_tag_category_usage OWNER TO postgres;

ALTER TABLE ONLY public.transaction_tag_category_usage
  ADD CONSTRAINT transaction_tag_category_usage_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.transaction_tag_category_usage
  ADD CONSTRAINT transaction_tag_category_usage_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.transaction_tag_category_usage
  ADD CONSTRAINT transaction_tag_category_usage_category_id_fkey
  FOREIGN KEY (category_id) REFERENCES public.budget_categories(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS transaction_tag_category_usage_unique
  ON public.transaction_tag_category_usage (user_id, category_id, tag_name_hash);

CREATE INDEX IF NOT EXISTS idx_tag_category_usage_order
  ON public.transaction_tag_category_usage (user_id, category_id, usage_count DESC, last_used DESC);

CREATE OR REPLACE FUNCTION public.update_transaction_tag_category_usage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_relevant boolean;
  new_relevant boolean;
  same_key boolean;
  new_last_used timestamptz;
BEGIN
  old_relevant := (TG_OP <> 'INSERT')
    AND OLD.transaction_type = 'outflow'
    AND OLD.budget_category_id IS NOT NULL
    AND OLD.payee_hash IS NOT NULL;

  new_relevant := (TG_OP <> 'DELETE')
    AND NEW.transaction_type = 'outflow'
    AND NEW.budget_category_id IS NOT NULL
    AND NEW.payee_hash IS NOT NULL;

  same_key := old_relevant AND new_relevant
    AND OLD.user_id = NEW.user_id
    AND OLD.budget_category_id = NEW.budget_category_id
    AND OLD.payee_hash = NEW.payee_hash;

  new_last_used := pg_catalog.now();

  IF TG_OP = 'INSERT' THEN
    IF new_relevant THEN
      INSERT INTO public.transaction_tag_category_usage (
        user_id,
        category_id,
        tag_name_hash,
        usage_count,
        last_used,
        created_at,
        updated_at
      )
      VALUES (
        NEW.user_id,
        NEW.budget_category_id,
        NEW.payee_hash,
        1,
        new_last_used,
        new_last_used,
        new_last_used
      )
      ON CONFLICT (user_id, category_id, tag_name_hash)
      DO UPDATE SET
        usage_count = public.transaction_tag_category_usage.usage_count + 1,
        last_used = pg_catalog.greatest(public.transaction_tag_category_usage.last_used, EXCLUDED.last_used),
        updated_at = new_last_used;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF old_relevant THEN
      UPDATE public.transaction_tag_category_usage
      SET usage_count = usage_count - 1,
          updated_at = new_last_used
      WHERE user_id = OLD.user_id
        AND category_id = OLD.budget_category_id
        AND tag_name_hash = OLD.payee_hash;

      DELETE FROM public.transaction_tag_category_usage
      WHERE user_id = OLD.user_id
        AND category_id = OLD.budget_category_id
        AND tag_name_hash = OLD.payee_hash
        AND usage_count <= 0;
    END IF;
    RETURN OLD;
  ELSE
    IF old_relevant AND NOT same_key THEN
      UPDATE public.transaction_tag_category_usage
      SET usage_count = usage_count - 1,
          updated_at = new_last_used
      WHERE user_id = OLD.user_id
        AND category_id = OLD.budget_category_id
        AND tag_name_hash = OLD.payee_hash;

      DELETE FROM public.transaction_tag_category_usage
      WHERE user_id = OLD.user_id
        AND category_id = OLD.budget_category_id
        AND tag_name_hash = OLD.payee_hash
        AND usage_count <= 0;
    END IF;

    IF new_relevant THEN
      IF same_key THEN
        UPDATE public.transaction_tag_category_usage
        SET last_used = pg_catalog.greatest(last_used, new_last_used),
            updated_at = new_last_used
        WHERE user_id = NEW.user_id
          AND category_id = NEW.budget_category_id
          AND tag_name_hash = NEW.payee_hash;
      ELSE
        INSERT INTO public.transaction_tag_category_usage (
          user_id,
          category_id,
          tag_name_hash,
          usage_count,
          last_used,
          created_at,
          updated_at
        )
        VALUES (
          NEW.user_id,
          NEW.budget_category_id,
          NEW.payee_hash,
          1,
          new_last_used,
          new_last_used,
          new_last_used
        )
        ON CONFLICT (user_id, category_id, tag_name_hash)
        DO UPDATE SET
          usage_count = public.transaction_tag_category_usage.usage_count + 1,
          last_used = pg_catalog.greatest(public.transaction_tag_category_usage.last_used, EXCLUDED.last_used),
          updated_at = new_last_used;
      END IF;
    END IF;

    RETURN NEW;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_transaction_tag_category_usage ON public.transactions;
CREATE TRIGGER trg_transaction_tag_category_usage
AFTER INSERT OR UPDATE OR DELETE ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.update_transaction_tag_category_usage();

ALTER TABLE public.transaction_tag_category_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read their own tag usage" ON public.transaction_tag_category_usage
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own tag usage" ON public.transaction_tag_category_usage
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own tag usage" ON public.transaction_tag_category_usage
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own tag usage" ON public.transaction_tag_category_usage
  FOR DELETE USING (auth.uid() = user_id);

GRANT ALL ON TABLE public.transaction_tag_category_usage TO anon;
GRANT ALL ON TABLE public.transaction_tag_category_usage TO authenticated;
GRANT ALL ON TABLE public.transaction_tag_category_usage TO service_role;
