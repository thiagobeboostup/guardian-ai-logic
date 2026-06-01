-- DELETE policies en conversations + messages.
-- El panel de admin las borra desde el cliente (anon key) y antes no tenía
-- política DELETE, así que RLS bloqueaba el delete con un error silencioso.
-- Misma permisividad que el resto de policies del proyecto (USING true).
-- conversations.id tiene ON DELETE CASCADE en messages y briefs, así que
-- al borrar la conversación caen sus mensajes y su brief automáticamente,
-- pero igual añadimos la policy en messages por consistencia.

DROP POLICY IF EXISTS "Anyone can delete conversations" ON public.conversations;
CREATE POLICY "Anyone can delete conversations"
  ON public.conversations FOR DELETE USING (true);

DROP POLICY IF EXISTS "Anyone can delete messages" ON public.messages;
CREATE POLICY "Anyone can delete messages"
  ON public.messages FOR DELETE USING (true);
