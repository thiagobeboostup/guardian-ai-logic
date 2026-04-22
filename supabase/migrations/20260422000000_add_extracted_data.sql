-- Store the structured onboarding data extracted from the agent's responses.
-- Written on every assistant turn by the rama-*-chat edge functions and read
-- by send-brief to ship to n8n and by the downstream ad-creatives calc step.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS extracted_data jsonb;
