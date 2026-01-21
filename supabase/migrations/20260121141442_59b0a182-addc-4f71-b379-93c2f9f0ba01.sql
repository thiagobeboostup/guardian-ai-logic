-- Create function to auto-create conversation when email is added
CREATE OR REPLACE FUNCTION public.create_conversation_for_email()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.conversations (email)
    VALUES (NEW.email);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create trigger on allowed_emails
CREATE TRIGGER auto_create_conversation
AFTER INSERT ON public.allowed_emails
FOR EACH ROW
EXECUTE FUNCTION public.create_conversation_for_email();