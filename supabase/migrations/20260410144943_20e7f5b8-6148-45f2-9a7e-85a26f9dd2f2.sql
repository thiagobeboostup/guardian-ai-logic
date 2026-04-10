
ALTER TABLE public.allowed_emails 
ADD COLUMN opportunity_id text,
ADD COLUMN opportunity_data jsonb;
