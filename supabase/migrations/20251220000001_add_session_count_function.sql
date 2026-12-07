-- Migration: Add function to count active sessions for a user
-- This function is used by the get-session-count Edge Function

CREATE OR REPLACE FUNCTION get_user_session_count(p_user_id UUID)
RETURNS TABLE(count BIGINT) AS $$
BEGIN
  RETURN QUERY
  SELECT COUNT(*)::BIGINT
  FROM auth.sessions
  WHERE user_id = p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Grant execute permission to service role (used by Edge Functions) and authenticated users
GRANT EXECUTE ON FUNCTION get_user_session_count(UUID) TO service_role, authenticated, anon;
