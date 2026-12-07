-- Fix greatest usage in tag usage trigger for timestamptz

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
        last_used = greatest(public.transaction_tag_category_usage.last_used, EXCLUDED.last_used),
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
        SET last_used = greatest(last_used, new_last_used),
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
          last_used = greatest(public.transaction_tag_category_usage.last_used, EXCLUDED.last_used),
          updated_at = new_last_used;
      END IF;
    END IF;

    RETURN NEW;
  END IF;
END;
$$;
