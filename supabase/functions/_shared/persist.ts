// Parses the ```extracted_data JSON block from the assistant message and
// upserts it into conversations.extracted_data (jsonb). Idempotent and
// fails quietly so chat flow is never broken by a persistence error.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const EXTRACTED_BLOCK = /```(?:extracted_data|json)?\s*(\{[\s\S]*?(?:campos_extraidos|avatares_candidatos|avatares_elegidos|onboarding_completado)[\s\S]*?\})\s*(?:```|$)/;

export async function persistExtractedData(
  assistantMessage: string,
  conversationId: string | undefined | null,
): Promise<void> {
  if (!conversationId) return;

  const match = assistantMessage.match(EXTRACTED_BLOCK);
  if (!match) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1].trim());
  } catch (err) {
    console.warn("[persistExtractedData] Invalid JSON block, skipping:", err);
    return;
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseKey) {
    console.warn("[persistExtractedData] Missing Supabase env vars, skipping");
    return;
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const { error } = await supabase
      .from("conversations")
      .update({
        extracted_data: parsed,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversationId);

    if (error) {
      console.warn("[persistExtractedData] Update failed:", error.message);
    }
  } catch (err) {
    console.warn("[persistExtractedData] Unexpected error:", err);
  }
}
