-- Add setup_completed flag to users table
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS setup_completed BOOLEAN DEFAULT false NOT NULL;

-- Mark all existing users as completed (they skip onboarding)
UPDATE public.users
SET setup_completed = true
WHERE setup_completed = false;

-- Add index for performance when querying for users needing onboarding
CREATE INDEX IF NOT EXISTS idx_users_setup_completed
ON public.users(setup_completed)
WHERE setup_completed = false;

-- Add comment for documentation
COMMENT ON COLUMN public.users.setup_completed IS
'Tracks whether user has completed the onboarding flow. New users default to false, existing users auto-marked as true on migration.';
