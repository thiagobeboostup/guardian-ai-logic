-- Manual override fields for the lead's display data. The admin panel can
-- edit these from the OnboardingDetailDialog and send-brief uses them in
-- the webhook payload before falling back to values derived from
-- extracted_data / email.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS nombre_cliente text,
  ADD COLUMN IF NOT EXISTS nombre_empresa text;
