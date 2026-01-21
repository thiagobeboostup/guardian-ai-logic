import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const WEBHOOK_URL = 'https://n8n-cloud-n8n.qfos9e.easypanel.host/webhook/onboarding-webhook';

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    console.log('Received message:', body);

    // Forward the request to the external webhook
    const response = await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    console.log('Webhook response status:', response.status);

    const responseText = await response.text();
    console.log('Webhook raw response:', responseText);

    // Parse the response to extract the output message
    let cleanedResponse = responseText;
    try {
      const parsed = JSON.parse(responseText);
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].output) {
        cleanedResponse = parsed[0].output;
      }
    } catch (e) {
      // If parsing fails, use the original response
      console.log('Could not parse response as JSON, using raw text');
    }

    console.log('Webhook cleaned response:', cleanedResponse);

    return new Response(cleanedResponse, {
      status: response.status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/plain',
      },
    });
  } catch (error) {
    console.error('Error forwarding to webhook:', error);
    return new Response(
      JSON.stringify({ error: 'Error connecting to webhook' }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
        },
      }
    );
  }
});
