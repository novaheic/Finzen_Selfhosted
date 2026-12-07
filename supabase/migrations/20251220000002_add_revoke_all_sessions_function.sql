-- Migration: Add function to revoke sessions for a user
-- This function is used by the revoke-all-sessions Edge Function
-- Can revoke a specific session, all sessions, or all except a specific session

CREATE OR REPLACE FUNCTION revoke_sessions(p_user_id UUID, p_session_id UUID DEFAULT NULL, p_except_session_id UUID DEFAULT NULL)
RETURNS TABLE(deleted_count BIGINT) AS $$
DECLARE
  v_deleted_count BIGINT;
BEGIN
  -- If p_except_session_id is provided, delete all sessions EXCEPT that one
  IF p_except_session_id IS NOT NULL THEN
    DELETE FROM auth.sessions
    WHERE user_id = p_user_id AND id != p_except_session_id;
  -- If p_session_id is provided, delete only that session
  ELSIF p_session_id IS NOT NULL THEN
    DELETE FROM auth.sessions
    WHERE user_id = p_user_id AND id = p_session_id;
  -- Otherwise, delete all sessions
  ELSE
    DELETE FROM auth.sessions
    WHERE user_id = p_user_id;
  END IF;

  -- Get the count of deleted rows
  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  RETURN QUERY SELECT v_deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Grant execute permission to service role (used by Edge Functions) and authenticated users
GRANT EXECUTE ON FUNCTION revoke_sessions(UUID, UUID, UUID) TO service_role, authenticated, anon;
