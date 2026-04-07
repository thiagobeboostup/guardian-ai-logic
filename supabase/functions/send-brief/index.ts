import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const WEBHOOK_URL = 'https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/briefonboarding';
const MAX_RETRIES = 5;
const INITIAL_DELAY_MS = 2000;

async function sendWithRetry(payload: Record<string, unknown>): Promise<{ success: boolean; status?: number; error?: string; attempts: number }> {
  let lastError = '';
  
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(`Intento ${attempt}/${MAX_RETRIES} enviando brief al webhook...`);
      
      const response = await fetch(WEBHOOK_URL, {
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

    // Fetch ALL messages from the database to ensure completeness
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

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

    console.log(`Enviando brief: email=${email}, categoria=${categoria}, messages=${messages?.length || 0}`);

    const payload = {
      email,
      conversationId,
      categoria,
      messages: (messages || []).map(m => ({
        role: m.role,
        content: m.content,
        timestamp: m.created_at,
      })),
      completedAt: new Date().toISOString(),
    };

    const result = await sendWithRetry(payload);

    if (result.success) {
      console.log(`Brief enviado exitosamente en ${result.attempts} intento(s)`);
      return new Response(JSON.stringify({ success: true, attempts: result.attempts }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } else {
      console.error(`Fallo tras ${result.attempts} intentos: ${result.error}`);
      return new Response(JSON.stringify({ success: false, error: result.error, attempts: result.attempts }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  } catch (error) {
    console.error('Error in send-brief:', error);
    return new Response(JSON.stringify({ error: 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
