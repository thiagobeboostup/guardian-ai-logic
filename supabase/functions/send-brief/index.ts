import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BRIEF_WEBHOOK_URL = 'https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/briefonboarding';
const COMPLETO_WEBHOOK_URL = 'https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/completoonboarding';
const MAX_RETRIES = 5;
const INITIAL_DELAY_MS = 2000;

// Extract a clean person name + company name from the onboarding so the
// webhook payload exposes them as top-level fields (n8n consumes them
// directly for Drive folder names, Slack channel names, email subjects, etc.).
//
// Sources we look at, in order:
//   1. extracted_data.campos_extraidos.nombre_antiguedad — typical answer
//      shape is "CoachImpact, opera desde 2022" (Rama A) or
//      "Hache Creative, estamos operando desde hace 3 años" (B2B). We split
//      on the first comma / "desde" / "operando" to keep just the name.
//   2. The first user message after the categoria selection — usually the
//      lead introduces themselves there.
//   3. Email local-part — last-resort fallback so we never send an empty
//      cliente_nombre.
function extractNames(
  extracted: unknown,
  messages: { role: string; content: string }[],
  email: string,
): { nombre_cliente: string; nombre_empresa: string } {
  const get = (path: string[]): string => {
    let cur: unknown = extracted;
    for (const k of path) {
      if (!cur || typeof cur !== 'object') return '';
      cur = (cur as Record<string, unknown>)[k];
    }
    return typeof cur === 'string' ? cur : '';
  };

  const stripNoise = (raw: string): string =>
    raw
      .split(/[,;]|(?:\s+(?:opera|desde|operando|fundad|inicia|creada|operativ)\b)/i)[0]
      .trim();

  const nombreAntiguedad =
    get(['campos_extraidos', 'nombre_antiguedad']) ||
    get(['nombre_antiguedad']);

  let nombre_empresa = nombreAntiguedad ? stripNoise(nombreAntiguedad) : '';

  // Person name: see if it looks like the answer captured both. Otherwise
  // fall back to the email local part properly cased.
  const local = (email.split('@')[0] || '').replace(/[._+\-]+/g, ' ').trim();
  const nombre_cliente = local
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');

  // If empresa parsing left us empty, fall back to the first user reply.
  if (!nombre_empresa) {
    const firstUser = messages.find(
      (m) => m.role === 'user' && !/^selecciono?:|^seleccion[ée]/i.test(m.content || ''),
    );
    if (firstUser) {
      nombre_empresa = stripNoise(firstUser.content).slice(0, 80);
    }
  }

  return { nombre_cliente, nombre_empresa };
}

// Slack channel names: lowercase, alphanumeric + hyphen + underscore, no
// accents, max 80 chars. We also use this to derive a Drive-friendly
// folder slug if the consumer wants one.
function slackSlug(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 80);
}

async function sendWithRetry(url: string, payload: Record<string, unknown>): Promise<{ success: boolean; status?: number; error?: string; attempts: number }> {
  let lastError = '';
  
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(`Intento ${attempt}/${MAX_RETRIES} enviando a ${url}...`);
      
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      console.log(`Intento ${attempt} - Status: ${response.status}`);
      const responseText = await response.text();
      console.log(`Intento ${attempt} - Response: ${responseText.substring(0, 200)}`);

      if (response.ok) {
        return { success: true, status: response.status, attempts: attempt };
      }

      lastError = `HTTP ${response.status}: ${responseText.substring(0, 200)}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.error(`Intento ${attempt} falló:`, lastError);
    }

    if (attempt < MAX_RETRIES) {
      const delay = INITIAL_DELAY_MS * Math.pow(2, attempt - 1);
      console.log(`Esperando ${delay}ms antes del siguiente intento...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }

  return { success: false, error: lastError, attempts: MAX_RETRIES };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email, conversationId, categoria } = await req.json();

    if (!conversationId || !email) {
      return new Response(JSON.stringify({ error: 'Missing conversationId or email' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Fetch messages
    const { data: messages, error: msgError } = await supabase
      .from('messages')
      .select('role, content, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (msgError) {
      console.error('Error fetching messages:', msgError);
      return new Response(JSON.stringify({ error: 'Failed to fetch messages' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Fetch opportunity data from allowed_emails
    const { data: emailData } = await supabase
      .from('allowed_emails')
      .select('opportunity_id, opportunity_data')
      .eq('email', email.toLowerCase())
      .maybeSingle();

    // Fetch the structured onboarding data extracted by the rama chat agent
    // plus any admin overrides for the lead's display name / company.
    const { data: convData } = await supabase
      .from('conversations')
      .select('extracted_data, nombre_cliente, nombre_empresa, kpis')
      .eq('id', conversationId)
      .maybeSingle();

    // Dispara compute-kpis (Negocio Local) — refresca los cálculos antes de
    // mandar al webhook. Fail-silent: si rompe seguimos con los KPIs
    // cacheados (o sin ellos) en vez de bloquear el brief.
    let kpis = convData?.kpis ?? null;
    if (categoria && /negocio\s*local|^d\)|servicios\s*b2c|^b\)|marca\s*personal|infoproductor|^a\)/i.test(categoria)) {
      try {
        const { data: kpiRes } = await supabase.functions.invoke('compute-kpis', {
          body: { conversationId },
        });
        if (kpiRes?.ok && kpiRes?.kpis) {
          kpis = kpiRes.kpis;
        }
      } catch (e) {
        console.warn('compute-kpis fallback:', e);
      }
    }

    // Derive client + company names from the conversation so n8n can use
    // them as top-level fields without parsing the full extracted_data.
    // Admin overrides (set via OnboardingDetailDialog) win over the derived
    // values so we never fight the human if they've cleaned up the names.
    const derived = extractNames(
      convData?.extracted_data,
      messages || [],
      email,
    );
    const nombre_cliente = (convData?.nombre_cliente as string | null) || derived.nombre_cliente;
    const nombre_empresa_raw = (convData?.nombre_empresa as string | null) || derived.nombre_empresa;
    // El nombre de la empresa se envía SIEMPRE normalizado (minúsculas, sin
    // acentos, sin caracteres raros) para que sea válido como nombre de canal
    // en Slack. La versión legible se conserva en nombreempresa_display.
    const nombre_empresa = slackSlug(nombre_empresa_raw);

    console.log(`Enviando brief: email=${email}, empresa=${nombre_empresa || '-'}, cliente=${nombre_cliente || '-'}, categoria=${categoria}, messages=${messages?.length || 0}, opportunity_id=${emailData?.opportunity_id || 'none'}, extracted_data=${convData?.extracted_data ? 'yes' : 'no'}`);

    const briefPayload = {
      email,
      nombrecliente: nombre_cliente,
      nombreempresa: nombre_empresa,
      nombreempresa_display: nombre_empresa_raw,
      // Aliases con guion bajo por compatibilidad con consumidores previos.
      nombre_cliente,
      nombre_empresa,
      nombre_empresa_display: nombre_empresa_raw,
      conversationId,
      categoria,
      messages: (messages || []).map(m => ({
        role: m.role,
        content: m.content,
        timestamp: m.created_at,
      })),
      extracted_data: convData?.extracted_data || null,
      kpis: kpis || null,
      completedAt: new Date().toISOString(),
    };

    // 1. Send brief to briefonboarding webhook
    const briefResult = await sendWithRetry(BRIEF_WEBHOOK_URL, briefPayload);

    // 2. Send completion to completoonboarding webhook with opportunity data
    const completoPayload = {
      email,
      nombrecliente: nombre_cliente,
      nombreempresa: nombre_empresa,
      nombreempresa_display: nombre_empresa_raw,
      // Aliases con guion bajo por compatibilidad.
      nombre_cliente,
      nombre_empresa,
      nombre_empresa_display: nombre_empresa_raw,
      conversationId,
      categoria,
      opportunity_id: emailData?.opportunity_id || null,
      opportunity_data: emailData?.opportunity_data || null,
      extracted_data: convData?.extracted_data || null,
      kpis: kpis || null,
      completedAt: new Date().toISOString(),
    };

    const completoResult = await sendWithRetry(COMPLETO_WEBHOOK_URL, completoPayload);

    console.log(`Brief: ${briefResult.success ? 'OK' : 'FAIL'} (${briefResult.attempts} intentos)`);
    console.log(`Completo: ${completoResult.success ? 'OK' : 'FAIL'} (${completoResult.attempts} intentos)`);

    return new Response(JSON.stringify({
      brief: { success: briefResult.success, attempts: briefResult.attempts, error: briefResult.error },
      completo: { success: completoResult.success, attempts: completoResult.attempts, error: completoResult.error },
    }), {
      status: briefResult.success && completoResult.success ? 200 : 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('Error in send-brief:', error);
    return new Response(JSON.stringify({ error: 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
