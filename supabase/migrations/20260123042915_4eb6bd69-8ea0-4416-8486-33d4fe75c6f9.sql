-- Add categoria column to conversations table
ALTER TABLE public.conversations 
ADD COLUMN categoria text DEFAULT NULL;