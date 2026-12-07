

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "http" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";






CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."account_category" AS ENUM (
    'on_budget',
    'off_budget_main_currency',
    'stocks',
    'crypto',
    'commodities',
    'real_estate',
    'forex',
    'other'
);


ALTER TYPE "public"."account_category" OWNER TO "postgres";


CREATE TYPE "public"."transaction_type" AS ENUM (
    'inflow',
    'outflow',
    'transfer',
    'investment'
);


ALTER TYPE "public"."transaction_type" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."archive_budget_category"("p_category_id" "uuid", "p_month" "date") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_user UUID;
  v_month DATE;
  v_spent NUMERIC(14,2);
BEGIN
  -- Normalize the month input
  v_month := first_of_month(p_month);

  -- Ensure caller user_id
  SELECT auth.uid() INTO v_user;

  -- Update category (RLS enforced by policy on budget_categories)
  UPDATE public.budget_categories
  SET archived_at = v_month::timestamptz,
      is_active = FALSE
  WHERE id = p_category_id AND user_id = v_user;

  -- Compute spent for that month (may be NULL)
  SELECT COALESCE(spent_amount, 0)::numeric INTO v_spent
  FROM public.spent_by_month
  WHERE user_id = v_user AND category_id = p_category_id AND month = v_month;

  -- Upsert budget entry for that month so budgeted == spent
  INSERT INTO public.budget_entries (user_id, category_id, month, budgeted_amount)
  VALUES (v_user, p_category_id, v_month, v_spent)
  ON CONFLICT (user_id, category_id, month)
  DO UPDATE SET budgeted_amount = EXCLUDED.budgeted_amount,
                updated_at = NOW();
END;
$$;


ALTER FUNCTION "public"."archive_budget_category"("p_category_id" "uuid", "p_month" "date") OWNER TO "postgres";


CREATE PROCEDURE "public"."capture_net_worth_month_end"()
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  target_month date := (date_trunc('month', now()) - interval '1 month')::date;
begin
  insert into public.net_worth_history (user_id, month, assets, debts, net_worth)
  select u.id,
         target_month,
         coalesce(sum(greatest(a.current_balance_fiat, 0)), 0)::numeric(15,2),
         coalesce(sum(greatest(-a.current_balance_fiat, 0)), 0)::numeric(15,2),
         coalesce(sum(a.current_balance_fiat), 0)::numeric(15,2)
  from public.users u
  left join public.accounts a on a.user_id = u.id and a.is_active = true
  group by u.id
  on conflict (user_id, month)
  do update set assets = excluded.assets,
                debts = excluded.debts,
                net_worth = excluded.net_worth,
                created_at = now();
end;
$$;


ALTER PROCEDURE "public"."capture_net_worth_month_end"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."first_of_month"("d" "date") RETURNS "date"
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT date_trunc('month', d)::date;
$$;


ALTER FUNCTION "public"."first_of_month"("d" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  INSERT INTO public.users (id, email)
  VALUES (new.id, new.email);
  RETURN new;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."latest_daily_buckets"("p_asset_type" "text", "p_symbols" "text"[]) RETURNS TABLE("symbol" "text", "bucket" timestamp with time zone, "avg" numeric, "currency" "text")
    LANGUAGE "sql" STABLE
    AS $$
  with latest as (
    select symbol, max(bucket) as bucket
    from price_history_daily
    where asset_type = p_asset_type and symbol = any(p_symbols)
    group by symbol
  )
  select d.symbol, d.bucket, d.avg, d.currency
  from price_history_daily d
  join latest l
    on d.symbol = l.symbol and d.bucket = l.bucket
  where d.asset_type = p_asset_type;
$$;


ALTER FUNCTION "public"."latest_daily_buckets"("p_asset_type" "text", "p_symbols" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."minute_first_last_since"("p_asset_type" "text", "p_symbols" "text"[], "p_since" timestamp with time zone) RETURNS TABLE("symbol" "text", "first_bucket" timestamp with time zone, "first_avg" numeric, "last_bucket" timestamp with time zone, "last_avg" numeric, "currency" "text")
    LANGUAGE "sql" STABLE
    AS $$
  with filtered as (
    select asset_type, symbol, bucket, avg, currency
    from price_history_minute
    where asset_type = p_asset_type
      and symbol = any(p_symbols)
      and bucket >= p_since
  ),
  firsts as (
    select distinct on (symbol) symbol, bucket as first_bucket, avg as first_avg
    from filtered
    order by symbol, bucket asc
  ),
  lasts as (
    select distinct on (symbol) symbol, bucket as last_bucket, avg as last_avg
    from filtered
    order by symbol, bucket desc
  ),
  curr as (
    select symbol, (array_agg(currency order by bucket desc))[1] as currency
    from filtered
    group by symbol
  )
  select coalesce(f.symbol, l.symbol) as symbol,
         f.first_bucket, f.first_avg,
         l.last_bucket, l.last_avg,
         c.currency
  from firsts f
  full outer join lasts l using(symbol)
  left join curr c on c.symbol = coalesce(f.symbol, l.symbol);
$$;


ALTER FUNCTION "public"."minute_first_last_since"("p_asset_type" "text", "p_symbols" "text"[], "p_since" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_old_minute_prices"() RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    AS $$
  delete from price_history_minute
  where bucket < now() - interval '62 minutes';
$$;


ALTER FUNCTION "public"."purge_old_minute_prices"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recalculate_achievement_percentage"("p_achievement_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  unlocked_count integer := 0;
  user_count integer := 0;
  pct numeric := 0;
BEGIN
  SELECT COUNT(*)::int
    INTO unlocked_count
  FROM public.user_achievements
  WHERE achievement_id = p_achievement_id
    AND is_unlocked = true;

  user_count := public.total_user_count();
  IF user_count <= 0 THEN
    pct := 0;
  ELSE
    pct := ROUND((unlocked_count::numeric * 100.0) / user_count, 2);
  END IF;

  UPDATE public.achievements
  SET percentage_unlocked = pct
  WHERE id = p_achievement_id;
END;
$$;


ALTER FUNCTION "public"."recalculate_achievement_percentage"("p_achievement_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recalculate_all_achievement_percentages"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN SELECT id FROM public.achievements LOOP
    PERFORM public.recalculate_achievement_percentage(rec.id);
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."recalculate_all_achievement_percentages"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rollup_10min_prices"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  insert into price_history_10min (asset_type, symbol, bucket, avg, samples, currency, source)
  select
    asset_type,
    symbol,
    date_trunc('hour', bucket) + floor(extract(minute from bucket) / 10)::int * interval '10 minutes' as bucket,
    sum(avg * samples) / nullif(sum(samples), 0) as avg,
    sum(samples) as samples,
    (array_agg(currency order by bucket desc))[1] as currency,
    (array_agg(source order by bucket desc))[1] as source
  from price_history_minute
  where bucket < date_trunc('minute', now()) - make_interval(mins => (extract(minute from now())::int % 10))
    and bucket >= now() - interval '3 hours'
  group by asset_type, symbol, date_trunc('hour', bucket) + floor(extract(minute from bucket) / 10)::int * interval '10 minutes'
  on conflict (asset_type, symbol, bucket) do update
    set avg = excluded.avg,
        samples = excluded.samples,
        currency = excluded.currency,
        source = excluded.source;

  delete from price_history_10min
  where bucket < now() - interval '3 days';
end;
$$;


ALTER FUNCTION "public"."rollup_10min_prices"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rollup_daily_prices"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  -- Step 1: Aggregate last 2 days of hourly data into daily table
  -- (We do 2 days to catch any stragglers from yesterday)
  INSERT INTO price_history_daily (asset_type, symbol, bucket, avg, samples, currency, source)
  SELECT
    asset_type,
    symbol,
    date_trunc('day', bucket) as bucket,
    sum(avg * samples) / NULLIF(sum(samples), 0) as avg,
    sum(samples) as samples,
    (array_agg(currency ORDER BY bucket DESC))[1] as currency,
    (array_agg(source ORDER BY bucket DESC))[1] as source
  FROM price_history_hourly
  WHERE bucket >= date_trunc('day', NOW() - INTERVAL '2 days')
    AND bucket < date_trunc('day', NOW())
  GROUP BY asset_type, symbol, date_trunc('day', bucket)
  ON CONFLICT (asset_type, symbol, bucket) DO UPDATE
    SET avg = EXCLUDED.avg,
        samples = EXCLUDED.samples,
        currency = EXCLUDED.currency,
        source = EXCLUDED.source;

  -- Step 2: Delete hourly data older than 100 days
  DELETE FROM price_history_hourly
  WHERE bucket < NOW() - INTERVAL '100 days';

  RAISE NOTICE 'Daily rollup completed at %', NOW();
END;
$$;


ALTER FUNCTION "public"."rollup_daily_prices"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rollup_hourly_prices"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  insert into price_history_hourly (asset_type, symbol, bucket, avg, samples, currency, source)
  select
    asset_type,
    symbol,
    date_trunc('hour', bucket) as bucket,
    sum(avg * samples) / nullif(sum(samples), 0) as avg,
    sum(samples) as samples,
    (array_agg(currency order by bucket desc))[1] as currency,
    (array_agg(source   order by bucket desc))[1] as source
  from price_history_10min
  where bucket >= date_trunc('hour', now() - interval '2 hours')
    and bucket <  date_trunc('hour', now())
  group by asset_type, symbol, date_trunc('hour', bucket)
  on conflict (asset_type, symbol, bucket) do update
    set avg      = excluded.avg,
        samples  = excluded.samples,
        currency = excluded.currency,
        source   = excluded.source;

  -- keep if you still want a cleanup here; otherwise remove this block
  delete from price_history_hourly
  where bucket < now() - interval '100 days';
end;
$$;


ALTER FUNCTION "public"."rollup_hourly_prices"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."total_user_count"() RETURNS integer
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COUNT(*)::int FROM auth.users;
$$;


ALTER FUNCTION "public"."total_user_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."user_achievements_after_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.recalculate_achievement_percentage(NEW.achievement_id);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF COALESCE(OLD.is_unlocked, false) IS DISTINCT FROM COALESCE(NEW.is_unlocked, false)
       OR OLD.achievement_id IS DISTINCT FROM NEW.achievement_id THEN
      PERFORM public.recalculate_achievement_percentage(COALESCE(NEW.achievement_id, OLD.achievement_id));
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public.recalculate_achievement_percentage(OLD.achievement_id);
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."user_achievements_after_change"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."account_types" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "category" "public"."account_category" NOT NULL
);


ALTER TABLE "public"."account_types" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "account_type_id" "text" NOT NULL,
    "currency_code" "text" NOT NULL,
    "asset_symbol" "text",
    "current_balance" numeric(20,8) DEFAULT 0,
    "current_balance_fiat" numeric(15,2) DEFAULT 0,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."achievements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text" NOT NULL,
    "icon" "text" NOT NULL,
    "category" "text" NOT NULL,
    "criteria" "jsonb" NOT NULL,
    "percentage_unlocked" numeric DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."achievements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."budget_categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "name" "text" NOT NULL,
    "parent_id" "uuid",
    "sort_order" integer DEFAULT 0,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "archived_at" timestamp with time zone
);


ALTER TABLE "public"."budget_categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."budget_entries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "category_id" "uuid" NOT NULL,
    "month" "date" NOT NULL,
    "budgeted_amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."budget_entries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "transaction_type" "public"."transaction_type" NOT NULL,
    "from_account_id" "uuid",
    "to_account_id" "uuid",
    "amount" numeric(20,8) NOT NULL,
    "currency_code" "text" NOT NULL,
    "fiat_amount" numeric(20,8),
    "asset_quantity" numeric(20,8),
    "asset_price" numeric(20,8),
    "asset_symbol" "text",
    "date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "payee" "text",
    "memo" "text",
    "budget_category_id" "uuid",
    "is_starred" boolean DEFAULT false,
    "is_cleared" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."transactions" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."spent_by_month" AS
 WITH "base" AS (
         SELECT "t"."user_id",
            "t"."budget_category_id" AS "category_id",
            "public"."first_of_month"("t"."date") AS "month",
            COALESCE("t"."amount", (0)::numeric) AS "amount",
            "t"."transaction_type",
            "at"."category" AS "from_category"
           FROM (("public"."transactions" "t"
             JOIN "public"."accounts" "a" ON (("a"."id" = "t"."from_account_id")))
             JOIN "public"."account_types" "at" ON (("at"."id" = "a"."account_type_id")))
          WHERE (("t"."budget_category_id" IS NOT NULL) AND ("at"."category" = 'on_budget'::"public"."account_category"))
        ), "unioned" AS (
         SELECT "base"."user_id",
            "base"."category_id",
            "base"."month",
            "base"."amount"
           FROM "base"
          WHERE ("base"."transaction_type" = 'outflow'::"public"."transaction_type")
        UNION ALL
         SELECT "base"."user_id",
            "base"."category_id",
            "base"."month",
            "base"."amount"
           FROM "base"
          WHERE ("base"."transaction_type" = 'transfer'::"public"."transaction_type")
        UNION ALL
         SELECT "base"."user_id",
            "base"."category_id",
            "base"."month",
            "base"."amount"
           FROM "base"
          WHERE ("base"."transaction_type" = 'investment'::"public"."transaction_type")
        )
 SELECT "user_id",
    "category_id",
    "month",
    "sum"("amount") AS "spent_amount"
   FROM "unioned"
  GROUP BY "user_id", "category_id", "month";


ALTER VIEW "public"."spent_by_month" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."budget_ledger" WITH ("security_invoker"='on') AS
 WITH "months" AS (
         SELECT "be"."user_id",
            "be"."category_id",
            "be"."month"
           FROM "public"."budget_entries" "be"
        UNION
         SELECT "sbm"."user_id",
            "sbm"."category_id",
            "sbm"."month"
           FROM "public"."spent_by_month" "sbm"
        ), "base" AS (
         SELECT "m"."user_id",
            "m"."category_id",
            "m"."month",
            COALESCE("be"."budgeted_amount", (0)::numeric) AS "budgeted",
            COALESCE("sbm"."spent_amount", (0)::numeric) AS "spent"
           FROM (("months" "m"
             LEFT JOIN "public"."budget_entries" "be" ON ((("be"."user_id" = "m"."user_id") AND ("be"."category_id" = "m"."category_id") AND ("be"."month" = "m"."month"))))
             LEFT JOIN "public"."spent_by_month" "sbm" ON ((("sbm"."user_id" = "m"."user_id") AND ("sbm"."category_id" = "m"."category_id") AND ("sbm"."month" = "m"."month"))))
        ), "running" AS (
         SELECT "b"."user_id",
            "b"."category_id",
            "b"."month",
            "b"."budgeted",
            "b"."spent",
            "sum"(("b"."budgeted" - "b"."spent")) OVER (PARTITION BY "b"."user_id", "b"."category_id" ORDER BY "b"."month" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS "prior_carry_raw"
           FROM "base" "b"
        ), "arch" AS (
         SELECT "r"."user_id",
            "r"."category_id",
            "r"."month",
            "r"."budgeted",
            "r"."spent",
            "r"."prior_carry_raw",
            "bc"."archived_at"
           FROM ("running" "r"
             JOIN "public"."budget_categories" "bc" ON (("bc"."id" = "r"."category_id")))
        )
 SELECT "user_id",
    "category_id",
    "month",
    "budgeted",
    "spent",
        CASE
            WHEN (("archived_at" IS NOT NULL) AND ("public"."first_of_month"(("archived_at")::"date") <= "month")) THEN (0)::numeric
            ELSE COALESCE("prior_carry_raw", (0)::numeric)
        END AS "prior_carry",
    (("budgeted" +
        CASE
            WHEN (("archived_at" IS NOT NULL) AND ("public"."first_of_month"(("archived_at")::"date") <= "month")) THEN (0)::numeric
            ELSE COALESCE("prior_carry_raw", (0)::numeric)
        END) - "spent") AS "balance"
   FROM "arch";


ALTER VIEW "public"."budget_ledger" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."currencies" (
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "decimal_places" integer DEFAULT 2 NOT NULL
);


ALTER TABLE "public"."currencies" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."net_worth_history" (
    "user_id" "uuid" NOT NULL,
    "month" "date" NOT NULL,
    "assets" numeric(15,2) NOT NULL,
    "debts" numeric(15,2) NOT NULL,
    "net_worth" numeric(15,2) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."net_worth_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."price_cache" (
    "key" "text" NOT NULL,
    "value" "jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."price_cache" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."price_history_10min" (
    "asset_type" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "bucket" timestamp with time zone NOT NULL,
    "avg" numeric NOT NULL,
    "samples" integer DEFAULT 1 NOT NULL,
    "currency" "text" NOT NULL,
    "source" "text"
);


ALTER TABLE "public"."price_history_10min" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."price_history_daily" (
    "asset_type" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "bucket" timestamp with time zone NOT NULL,
    "avg" numeric NOT NULL,
    "samples" integer DEFAULT 1 NOT NULL,
    "currency" "text" NOT NULL,
    "source" "text"
);


ALTER TABLE "public"."price_history_daily" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."price_history_hourly" (
    "asset_type" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "bucket" timestamp with time zone NOT NULL,
    "avg" numeric NOT NULL,
    "samples" integer DEFAULT 1 NOT NULL,
    "currency" "text" NOT NULL,
    "source" "text"
);


ALTER TABLE "public"."price_history_hourly" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."price_history_minute" (
    "asset_type" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "bucket" timestamp with time zone NOT NULL,
    "avg" numeric NOT NULL,
    "samples" integer DEFAULT 1 NOT NULL,
    "currency" "text" NOT NULL,
    "source" "text"
);


ALTER TABLE "public"."price_history_minute" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."transaction_tags" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "tag_name" "text" NOT NULL,
    "transaction_type" "text" NOT NULL,
    "usage_count" integer DEFAULT 1,
    "last_used" timestamp with time zone DEFAULT "now"(),
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "transaction_tags_transaction_type_check" CHECK (("transaction_type" = ANY (ARRAY['inflow'::"text", 'outflow'::"text"])))
);


ALTER TABLE "public"."transaction_tags" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_achievements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "achievement_id" "uuid" NOT NULL,
    "is_unlocked" boolean DEFAULT false,
    "unlocked_at" timestamp with time zone,
    "progress" "jsonb" DEFAULT '{}'::"jsonb",
    "is_starred" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."user_achievements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "primary_currency" "text" DEFAULT 'USD'::"text" NOT NULL,
    "timezone" "text" DEFAULT 'UTC'::"text",
    "settings" "jsonb" DEFAULT '{}'::"jsonb"
);


ALTER TABLE "public"."users" OWNER TO "postgres";


ALTER TABLE ONLY "public"."account_types"
    ADD CONSTRAINT "account_types_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."achievements"
    ADD CONSTRAINT "achievements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budget_categories"
    ADD CONSTRAINT "budget_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budget_entries"
    ADD CONSTRAINT "budget_entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."currencies"
    ADD CONSTRAINT "currencies_pkey" PRIMARY KEY ("code");



ALTER TABLE ONLY "public"."net_worth_history"
    ADD CONSTRAINT "net_worth_history_pkey" PRIMARY KEY ("user_id", "month");



ALTER TABLE ONLY "public"."price_cache"
    ADD CONSTRAINT "price_cache_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."price_history_10min"
    ADD CONSTRAINT "price_history_10min_pkey" PRIMARY KEY ("asset_type", "symbol", "bucket");



ALTER TABLE ONLY "public"."price_history_daily"
    ADD CONSTRAINT "price_history_daily_pkey" PRIMARY KEY ("asset_type", "symbol", "bucket");



ALTER TABLE ONLY "public"."price_history_hourly"
    ADD CONSTRAINT "price_history_hourly_pkey" PRIMARY KEY ("asset_type", "symbol", "bucket");



ALTER TABLE ONLY "public"."price_history_minute"
    ADD CONSTRAINT "price_history_minute_pkey" PRIMARY KEY ("asset_type", "symbol", "bucket");



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_user_id_tag_name_transaction_type_key" UNIQUE ("user_id", "tag_name", "transaction_type");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."budget_entries"
    ADD CONSTRAINT "unique_budget_per_month" UNIQUE ("user_id", "category_id", "month");



ALTER TABLE ONLY "public"."budget_categories"
    ADD CONSTRAINT "unique_user_category_name" UNIQUE ("user_id", "name", "parent_id");



ALTER TABLE ONLY "public"."user_achievements"
    ADD CONSTRAINT "user_achievements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_achievements"
    ADD CONSTRAINT "user_achievements_user_id_achievement_id_key" UNIQUE ("user_id", "achievement_id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



CREATE INDEX "idx_accounts_active" ON "public"."accounts" USING "btree" ("user_id", "is_active");



CREATE INDEX "idx_accounts_type" ON "public"."accounts" USING "btree" ("account_type_id");



CREATE INDEX "idx_accounts_user_id" ON "public"."accounts" USING "btree" ("user_id");



CREATE INDEX "idx_bc_user_parent" ON "public"."budget_categories" USING "btree" ("user_id", "parent_id");



CREATE INDEX "idx_budget_categories_parent" ON "public"."budget_categories" USING "btree" ("parent_id");



CREATE INDEX "idx_budget_categories_user" ON "public"."budget_categories" USING "btree" ("user_id");



CREATE INDEX "idx_budget_entries_user_month" ON "public"."budget_entries" USING "btree" ("user_id", "month");



CREATE INDEX "idx_nwh_user_month" ON "public"."net_worth_history" USING "btree" ("user_id", "month" DESC);



CREATE INDEX "idx_price_hist_10min_lookup" ON "public"."price_history_10min" USING "btree" ("asset_type", "symbol", "bucket" DESC);



CREATE INDEX "idx_price_hist_daily_lookup" ON "public"."price_history_daily" USING "btree" ("asset_type", "symbol", "bucket" DESC);



CREATE INDEX "idx_price_hist_hourly_lookup" ON "public"."price_history_hourly" USING "btree" ("asset_type", "symbol", "bucket" DESC);



CREATE INDEX "idx_price_hist_minute_lookup" ON "public"."price_history_minute" USING "btree" ("asset_type", "symbol", "bucket" DESC);



CREATE INDEX "idx_transaction_tags_usage" ON "public"."transaction_tags" USING "btree" ("user_id", "transaction_type", "usage_count" DESC, "last_used" DESC);



CREATE INDEX "idx_transaction_tags_user_type" ON "public"."transaction_tags" USING "btree" ("user_id", "transaction_type");



CREATE INDEX "idx_transactions_budget_cat" ON "public"."transactions" USING "btree" ("user_id", "budget_category_id", "date");



CREATE INDEX "idx_transactions_date" ON "public"."transactions" USING "btree" ("date");



CREATE INDEX "idx_transactions_type" ON "public"."transactions" USING "btree" ("transaction_type");



CREATE INDEX "idx_transactions_user" ON "public"."transactions" USING "btree" ("user_id");



CREATE INDEX "idx_user_achievements_achievement_id" ON "public"."user_achievements" USING "btree" ("achievement_id");



CREATE INDEX "idx_user_achievements_starred" ON "public"."user_achievements" USING "btree" ("user_id", "is_starred") WHERE ("is_starred" = true);



CREATE INDEX "idx_user_achievements_user_id" ON "public"."user_achievements" USING "btree" ("user_id");



CREATE UNIQUE INDEX "unique_user_account_with_asset" ON "public"."accounts" USING "btree" ("user_id", "name", "account_type_id", "currency_code", "asset_symbol") WHERE (("asset_symbol" IS NOT NULL) AND ("is_active" = true));



CREATE UNIQUE INDEX "unique_user_account_without_asset" ON "public"."accounts" USING "btree" ("user_id", "name", "account_type_id", "currency_code") WHERE (("asset_symbol" IS NULL) AND ("is_active" = true));



CREATE OR REPLACE TRIGGER "trg_user_achievements_after_change" AFTER INSERT OR DELETE OR UPDATE ON "public"."user_achievements" FOR EACH ROW EXECUTE FUNCTION "public"."user_achievements_after_change"();



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_account_type_id_fkey" FOREIGN KEY ("account_type_id") REFERENCES "public"."account_types"("id");



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."budget_categories"
    ADD CONSTRAINT "budget_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."budget_categories"("id");



ALTER TABLE ONLY "public"."budget_categories"
    ADD CONSTRAINT "budget_categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."budget_entries"
    ADD CONSTRAINT "budget_entries_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."budget_categories"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "fk_transactions_budget_category" FOREIGN KEY ("budget_category_id") REFERENCES "public"."budget_categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."net_worth_history"
    ADD CONSTRAINT "net_worth_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transaction_tags"
    ADD CONSTRAINT "transaction_tags_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_from_account_id_fkey" FOREIGN KEY ("from_account_id") REFERENCES "public"."accounts"("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_to_account_id_fkey" FOREIGN KEY ("to_account_id") REFERENCES "public"."accounts"("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_achievements"
    ADD CONSTRAINT "user_achievements_achievement_id_fkey" FOREIGN KEY ("achievement_id") REFERENCES "public"."achievements"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_achievements"
    ADD CONSTRAINT "user_achievements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Anyone can view achievements" ON "public"."achievements" FOR SELECT USING (true);



CREATE POLICY "Enable delete access for users on their own budget categories" ON "public"."budget_categories" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Enable insert access for users on their own budget categories" ON "public"."budget_categories" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Enable read access for authenticated users" ON "public"."price_history_10min" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Enable read access for authenticated users" ON "public"."price_history_daily" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Enable read access for authenticated users" ON "public"."price_history_hourly" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Enable read access for authenticated users" ON "public"."price_history_minute" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Enable read access for users on their own budget categories" ON "public"."budget_categories" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Enable update access for users on their own budget categories" ON "public"."budget_categories" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can create own achievement records" ON "public"."user_achievements" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can create their own transaction tags" ON "public"."transaction_tags" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can delete own budget entries" ON "public"."budget_entries" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can delete own transactions" ON "public"."transactions" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can delete their own transaction tags" ON "public"."transaction_tags" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can insert own budget entries" ON "public"."budget_entries" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can insert own transactions" ON "public"."transactions" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can only access their accounts" ON "public"."accounts" USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can only access their own data" ON "public"."users" USING (("auth"."uid"() = "id"));



CREATE POLICY "Users can read their own transaction tags" ON "public"."transaction_tags" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can select own budget entries" ON "public"."budget_entries" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can select own transactions" ON "public"."transactions" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can update own achievement progress" ON "public"."user_achievements" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can update own budget entries" ON "public"."budget_entries" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can update own transactions" ON "public"."transactions" FOR UPDATE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can update their own transaction tags" ON "public"."transaction_tags" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can view own achievement progress" ON "public"."user_achievements" FOR SELECT USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."accounts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."achievements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "bc_delete_own" ON "public"."budget_categories" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "bc_insert_own" ON "public"."budget_categories" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "bc_select_own" ON "public"."budget_categories" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "bc_update_own" ON "public"."budget_categories" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."budget_categories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."budget_entries" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "insert own net worth history" ON "public"."net_worth_history" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."net_worth_history" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."price_cache" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."price_history_10min" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."price_history_daily" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."price_history_hourly" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."price_history_minute" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "read own net worth history" ON "public"."net_worth_history" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "read price_cache for authenticated" ON "public"."price_cache" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."transaction_tags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_achievements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";








GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";







































































































































































































































GRANT ALL ON FUNCTION "public"."archive_budget_category"("p_category_id" "uuid", "p_month" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."archive_budget_category"("p_category_id" "uuid", "p_month" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."archive_budget_category"("p_category_id" "uuid", "p_month" "date") TO "service_role";



GRANT ALL ON PROCEDURE "public"."capture_net_worth_month_end"() TO "anon";
GRANT ALL ON PROCEDURE "public"."capture_net_worth_month_end"() TO "authenticated";
GRANT ALL ON PROCEDURE "public"."capture_net_worth_month_end"() TO "service_role";



GRANT ALL ON FUNCTION "public"."first_of_month"("d" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."first_of_month"("d" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."first_of_month"("d" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."latest_daily_buckets"("p_asset_type" "text", "p_symbols" "text"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."latest_daily_buckets"("p_asset_type" "text", "p_symbols" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."latest_daily_buckets"("p_asset_type" "text", "p_symbols" "text"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."minute_first_last_since"("p_asset_type" "text", "p_symbols" "text"[], "p_since" timestamp with time zone) TO "anon";
GRANT ALL ON FUNCTION "public"."minute_first_last_since"("p_asset_type" "text", "p_symbols" "text"[], "p_since" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."minute_first_last_since"("p_asset_type" "text", "p_symbols" "text"[], "p_since" timestamp with time zone) TO "service_role";



GRANT ALL ON FUNCTION "public"."purge_old_minute_prices"() TO "anon";
GRANT ALL ON FUNCTION "public"."purge_old_minute_prices"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."purge_old_minute_prices"() TO "service_role";



GRANT ALL ON FUNCTION "public"."recalculate_achievement_percentage"("p_achievement_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."recalculate_achievement_percentage"("p_achievement_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."recalculate_achievement_percentage"("p_achievement_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."recalculate_all_achievement_percentages"() TO "anon";
GRANT ALL ON FUNCTION "public"."recalculate_all_achievement_percentages"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."recalculate_all_achievement_percentages"() TO "service_role";



GRANT ALL ON FUNCTION "public"."rollup_10min_prices"() TO "anon";
GRANT ALL ON FUNCTION "public"."rollup_10min_prices"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rollup_10min_prices"() TO "service_role";



GRANT ALL ON FUNCTION "public"."rollup_daily_prices"() TO "anon";
GRANT ALL ON FUNCTION "public"."rollup_daily_prices"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rollup_daily_prices"() TO "service_role";



GRANT ALL ON FUNCTION "public"."rollup_hourly_prices"() TO "anon";
GRANT ALL ON FUNCTION "public"."rollup_hourly_prices"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rollup_hourly_prices"() TO "service_role";



GRANT ALL ON FUNCTION "public"."total_user_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."total_user_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."total_user_count"() TO "service_role";



GRANT ALL ON FUNCTION "public"."user_achievements_after_change"() TO "anon";
GRANT ALL ON FUNCTION "public"."user_achievements_after_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."user_achievements_after_change"() TO "service_role";
























GRANT ALL ON TABLE "public"."account_types" TO "anon";
GRANT ALL ON TABLE "public"."account_types" TO "authenticated";
GRANT ALL ON TABLE "public"."account_types" TO "service_role";



GRANT ALL ON TABLE "public"."accounts" TO "anon";
GRANT ALL ON TABLE "public"."accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."accounts" TO "service_role";



GRANT ALL ON TABLE "public"."achievements" TO "anon";
GRANT ALL ON TABLE "public"."achievements" TO "authenticated";
GRANT ALL ON TABLE "public"."achievements" TO "service_role";



GRANT ALL ON TABLE "public"."budget_categories" TO "anon";
GRANT ALL ON TABLE "public"."budget_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_categories" TO "service_role";



GRANT ALL ON TABLE "public"."budget_entries" TO "anon";
GRANT ALL ON TABLE "public"."budget_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_entries" TO "service_role";



GRANT ALL ON TABLE "public"."transactions" TO "anon";
GRANT ALL ON TABLE "public"."transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."transactions" TO "service_role";



GRANT ALL ON TABLE "public"."spent_by_month" TO "authenticated";
GRANT ALL ON TABLE "public"."spent_by_month" TO "service_role";



GRANT ALL ON TABLE "public"."budget_ledger" TO "authenticated";
GRANT ALL ON TABLE "public"."budget_ledger" TO "service_role";



GRANT ALL ON TABLE "public"."currencies" TO "anon";
GRANT ALL ON TABLE "public"."currencies" TO "authenticated";
GRANT ALL ON TABLE "public"."currencies" TO "service_role";



GRANT ALL ON TABLE "public"."net_worth_history" TO "anon";
GRANT ALL ON TABLE "public"."net_worth_history" TO "authenticated";
GRANT ALL ON TABLE "public"."net_worth_history" TO "service_role";



GRANT ALL ON TABLE "public"."price_cache" TO "anon";
GRANT ALL ON TABLE "public"."price_cache" TO "authenticated";
GRANT ALL ON TABLE "public"."price_cache" TO "service_role";



GRANT ALL ON TABLE "public"."price_history_10min" TO "anon";
GRANT ALL ON TABLE "public"."price_history_10min" TO "authenticated";
GRANT ALL ON TABLE "public"."price_history_10min" TO "service_role";



GRANT ALL ON TABLE "public"."price_history_daily" TO "anon";
GRANT ALL ON TABLE "public"."price_history_daily" TO "authenticated";
GRANT ALL ON TABLE "public"."price_history_daily" TO "service_role";



GRANT ALL ON TABLE "public"."price_history_hourly" TO "anon";
GRANT ALL ON TABLE "public"."price_history_hourly" TO "authenticated";
GRANT ALL ON TABLE "public"."price_history_hourly" TO "service_role";



GRANT ALL ON TABLE "public"."price_history_minute" TO "anon";
GRANT ALL ON TABLE "public"."price_history_minute" TO "authenticated";
GRANT ALL ON TABLE "public"."price_history_minute" TO "service_role";



GRANT ALL ON TABLE "public"."transaction_tags" TO "anon";
GRANT ALL ON TABLE "public"."transaction_tags" TO "authenticated";
GRANT ALL ON TABLE "public"."transaction_tags" TO "service_role";



GRANT ALL ON TABLE "public"."user_achievements" TO "anon";
GRANT ALL ON TABLE "public"."user_achievements" TO "authenticated";
GRANT ALL ON TABLE "public"."user_achievements" TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "anon";
GRANT ALL ON TABLE "public"."users" TO "authenticated";
GRANT ALL ON TABLE "public"."users" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";






























