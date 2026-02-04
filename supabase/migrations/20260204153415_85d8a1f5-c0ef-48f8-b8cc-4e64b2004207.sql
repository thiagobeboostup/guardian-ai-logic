-- Drop the trigger that auto-creates conversations when an email is added
DROP TRIGGER IF EXISTS auto_create_conversation ON public.allowed_emails;

-- Drop the function as well since it won't be needed
DROP FUNCTION IF EXISTS public.create_conversation_for_email();
