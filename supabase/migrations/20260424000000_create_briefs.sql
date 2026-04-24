-- Briefs table: one row per generated onboarding brief.
-- Stores the HTML report, generated PDF URL, Drive/Slack/email status and
-- per-step error info so the admin panel can display state and retry.
CREATE TABLE IF NOT EXISTS public.briefs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  email text NOT NULL,
  categoria text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'generating', 'success', 'partial', 'failed')),
  html text,
  pdf_url text,
  drive_folder_id text,
  drive_file_id text,
  drive_file_url text,
  slack_channel_id text,
  slack_channel_name text,
  steps jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS briefs_conversation_id_idx ON public.briefs(conversation_id);
CREATE INDEX IF NOT EXISTS briefs_status_idx ON public.briefs(status);

ALTER TABLE public.briefs ENABLE ROW LEVEL SECURITY;

-- Admins (rows in user_roles with role='admin') can read everything;
-- service_role (edge functions) can insert/update unconditionally.
DROP POLICY IF EXISTS briefs_admin_select ON public.briefs;
CREATE POLICY briefs_admin_select ON public.briefs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.email = lower(coalesce(auth.jwt() ->> 'email', ''))
        AND ur.role = 'admin'
    )
  );
