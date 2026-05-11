// send-alerta: dispara la alerta de onboarding abandonado al webhook n8n.
//
// El flujo en n8n se encarga de enviarle al lead la notificación real
// (email/WhatsApp/etc); esta function sólo arma el payload mínimo.
//
// Trigger: POST { conversationId } — botón "Enviar alerta" del admin.
// Webhook destino: /alertaonboarding (n8n cloud).

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALERT_WEBHOOK_URL =
  "https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/alertaonboarding";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function slackSlug(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 80);
}

function deriveClient(email: string): string {
  const local = (email.split("@")[0] || "").replace(/[._+\-]+/g, " ").trim();
  return local
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { conversationId } = await req.json();
    if (!conversationId) {
      return new Response(
        JSON.stringify({ error: "Missing conversationId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: conv, error } = await supabase
      .from("conversations")
      .select("email, categoria, nombre_cliente, nombre_empresa")
      .eq("id", conversationId)
      .maybeSingle();
    if (error || !conv) {
      return new Response(
        JSON.stringify({ error: "Conversation not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const email: string = conv.email;
    const nombre_cliente =
      (conv.nombre_cliente as string | null) || deriveClient(email);
    const nombre_empresa_raw = (conv.nombre_empresa as string | null) || "";
    const nombre_empresa = slackSlug(nombre_empresa_raw);

    const payload = {
      email,
      nombrecliente: nombre_cliente,
      nombreempresa: nombre_empresa,
      nombreempresa_display: nombre_empresa_raw,
      nombre_cliente,
      nombre_empresa,
      nombre_empresa_display: nombre_empresa_raw,
      conversationId,
      categoria: conv.categoria || null,
      sentAt: new Date().toISOString(),
      tipo: "alerta_onboarding_abandonado",
    };

    console.log(
      `send-alerta → ${ALERT_WEBHOOK_URL} email=${email} cliente=${nombre_cliente} empresa=${nombre_empresa}`,
    );

    const res = await fetch(ALERT_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    if (!res.ok) {
      return new Response(
        JSON.stringify({ success: false, error: `Webhook ${res.status}: ${text.slice(0, 200)}` }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ success: true, status: res.status, payload }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("send-alerta error:", err);
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
