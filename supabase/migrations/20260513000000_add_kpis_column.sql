-- Cálculos derivados (LTV, CAC, CPL, leads necesarios, gap presupuesto, ...).
-- compute-kpis los persiste acá tras completar el onboarding, send-brief los
-- reenvía al webhook n8n y el admin panel los muestra en la ficha del cliente.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS kpis jsonb;
