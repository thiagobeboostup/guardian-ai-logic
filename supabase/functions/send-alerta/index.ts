// send-alerta: dispara la notificación al lead que dejó el onboarding a
// medias. Reenvía al webhook n8n /alertaonboarding con email + nombre.
//
// Triggered manualmente desde el botón "Enviar alerta" del admin panel.
// Payload mínimo (n8n se encarga del routing email/SMS/etc).

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const ALERTA_WEBHOOK_URL =
  "https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/alertaonboarding";

const MAX_RETRIES = 3;
const INITIAL_DELAY_MS = 1500;

function extractedString(extracted: unknown, path: string[]): string {
  let cur: unknown = extracted;
  for (const k of path) {
    if (!cur || typeof cur !== "object") return "";
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === "string" ? cur : "";
}

function deriveCliente(
  extracted: unknown,
  email: string,
): string {
  const raw =
    extractedString(extracted, ["campos_extraidos", "nombre_antiguedad"]) ||
    extractedString(extracted, ["nombre_antiguedad"]);
  if (raw) {
    const clean = raw
      .split(/[,;]|(?:\s+(?:opera|desde|operando|fundad)\b)/i)[0]
      .trim();
    if (clean) return clean;
  }
  const local = (email.split("@")[0] || "").replace(/[._+\-]+/g, " ").trim();
  return local
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

async function postWithRetry(payload: Record<string, unknown>): Promise<{
  success: boolean;
  attempts: number;
  status?: number;
  error?: string;
}> {
  let lastError = "";
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(ALERTA_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) return { success: true, attempts: attempt, status: res.status };
      lastError = `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    if (attempt < MAX_RETRIES) {
      await new Promise((r) =>
        setTimeout(r, INITIAL_DELAY_MS * Math.pow(2, attempt - 1)),
      );
    }
  }
  return { success: false, attempts: MAX_RETRIES, error: lastError };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "POST only" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let conversationId: string | undefined;
  let email: string | undefined;
  try {
    const body = await req.json();
    conversationId = body.conversationId;
    email = body.email;
    if (!conversationId || !email) throw new Error("conversationId + email requeridos");
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data: conv } = await supabase
    .from("conversations")
    .select("email, categoria, nombre_cliente, nombre_empresa, extracted_data, updated_at, created_at")
    .eq("id", conversationId)
    .maybeSingle();

  const targetEmail = (conv?.email || email).toLowerCase();
  const nombrecliente =
    (conv?.nombre_cliente as string | null) ||
    deriveCliente(conv?.extracted_data, targetEmail);
  const nombreempresa =
    (conv?.nombre_empresa as string | null) || "";

  const payload = {
    email: targetEmail,
    nombrecliente,
    nombreempresa,
    conversationId,
    categoria: conv?.categoria || null,
    updatedAt: conv?.updated_at || null,
    createdAt: conv?.created_at || null,
    sentAt: new Date().toISOString(),
  };

  const result = await postWithRetry(payload);
  console.log(
    `Alerta onboarding: email=${targetEmail}, ok=${result.success}, attempts=${result.attempts}`,
  );

  return new Response(
    JSON.stringify({
      success: result.success,
      attempts: result.attempts,
      error: result.error,
      payload,
    }),
    {
      status: result.success ? 200 : 502,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
