-- Function to send email when duplicate signup is detected
-- This function will be called by a trigger when a signup attempt is made
-- with an email that already exists

CREATE OR REPLACE FUNCTION public.handle_duplicate_signup_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_user_count INTEGER;
  app_url TEXT := current_setting('app.settings.app_url', true) || '/login';
BEGIN
  -- Check if there's already a confirmed user with this email
  SELECT COUNT(*) INTO existing_user_count
  FROM auth.users
  WHERE email = NEW.email
    AND email_confirmed_at IS NOT NULL
    AND id != NEW.id;
  
  -- If a confirmed user exists, send them a "you already have an account" email
  IF existing_user_count > 0 THEN
    -- Use Supabase's built-in email function or call an edge function
    -- Note: This requires Supabase's email service to be configured
    -- For now, we'll log it and you can set up email sending via edge function
    
    -- Option 1: Call an edge function to send the email
    PERFORM net.http_post(
      url := current_setting('app.settings.supabase_url', true) || '/functions/v1/send-duplicate-signup-email',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
      ),
      body := jsonb_build_object(
        'email', NEW.email,
        'app_url', app_url
      )
    );
    
    -- Option 2: If email service is directly available, use it here
    -- (This would require Supabase's email extension)
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger on auth.users to detect duplicate signups
-- Note: This trigger runs AFTER INSERT, so it can check for existing users
CREATE TRIGGER check_duplicate_signup_email
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_duplicate_signup_email();

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.handle_duplicate_signup_email() TO service_role;

