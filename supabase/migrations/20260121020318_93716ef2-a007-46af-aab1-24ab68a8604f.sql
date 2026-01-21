-- Create table for allowed emails
CREATE TABLE public.allowed_emails (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.allowed_emails ENABLE ROW LEVEL SECURITY;

-- Allow anyone to check if email exists (for login validation)
CREATE POLICY "Anyone can check if email exists" 
ON public.allowed_emails 
FOR SELECT 
USING (true);