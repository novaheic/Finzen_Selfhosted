-- Migration: Add function to get currently active users count
-- This function uses SECURITY DEFINER to bypass RLS for admin analytics

CREATE OR REPLACE FUNCTION get_currently_active_count()
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  active_count BIGINT;
BEGIN
  -- Count users active in the last 5 minutes
  SELECT COUNT(*)
  INTO active_count
  FROM users
  WHERE last_active_at >= NOW() - INTERVAL '5 minutes';

  RETURN active_count;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_currently_active_count() TO authenticated;

-- Note: Access control is handled in the application layer
-- Only admins should call this function
