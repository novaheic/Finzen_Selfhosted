-- Migration: Fix overly permissive RLS policies on hourly_activity_stats
-- This fixes security warnings about policies that use `WITH CHECK (true)` or `USING (true)`

-- Drop the existing permissive policies
DROP POLICY IF EXISTS "Authenticated users can insert hourly stats" ON hourly_activity_stats;
DROP POLICY IF EXISTS "Authenticated users can update hourly stats" ON hourly_activity_stats;

-- Create more restrictive INSERT policy
-- Only allow inserting records for the current hour (prevents inserting arbitrary historical data)
CREATE POLICY "Authenticated users can insert hourly stats"
  ON hourly_activity_stats
  FOR INSERT
  TO authenticated
  WITH CHECK (
    hour_start >= date_trunc('hour', NOW()) - INTERVAL '1 hour'
    AND hour_start <= date_trunc('hour', NOW()) + INTERVAL '1 hour'
  );

-- Create more restrictive UPDATE policy
-- Only allow updating records for the current hour (prevents modifying historical data)
CREATE POLICY "Authenticated users can update hourly stats"
  ON hourly_activity_stats
  FOR UPDATE
  TO authenticated
  USING (
    hour_start >= date_trunc('hour', NOW()) - INTERVAL '1 hour'
    AND hour_start <= date_trunc('hour', NOW()) + INTERVAL '1 hour'
  )
  WITH CHECK (
    hour_start >= date_trunc('hour', NOW()) - INTERVAL '1 hour'
    AND hour_start <= date_trunc('hour', NOW()) + INTERVAL '1 hour'
  );

