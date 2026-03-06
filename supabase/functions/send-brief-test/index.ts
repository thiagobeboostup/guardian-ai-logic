import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async () => {
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const conversationId = "1e1f811f-a4aa-475a-9834-b48cec88aa2a";
  const email = "angel.luna@kidsandnits.com";

  const { data: conv } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", conversationId)
    .single();

  const { data: messages } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  const payload = {
    email,
    conversationId,
    categoria: conv?.categoria || "D) Negocio Local",
    messages: (messages || []).map((m: any) => ({
      role: m.role,
      content: m.content,
      timestamp: m.created_at,
    })),
    completedAt: new Date().toISOString(),
  };

  const res = await fetch("https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/briefonboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  return new Response(JSON.stringify({ status: res.status, response: text, messagesCount: messages?.length }), {
    headers: { "Content-Type": "application/json" },
  });
});
