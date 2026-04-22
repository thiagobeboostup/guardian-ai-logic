import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { buildSystemPrompt, RAMA_CONTEXTS } from "../_shared/prompt.ts";
import { persistExtractedData } from "../_shared/persist.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const SYSTEM_PROMPT = buildSystemPrompt(RAMA_CONTEXTS.ecommerce);

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// Helper function to clean AI response of metadata JSON blocks
function cleanAIResponse(response: string): string {
  // Remove the extracted_data JSON block that the AI includes for internal tracking
  // This regex matches ```extracted_data followed by any JSON content until closing ```
  const extractedDataRegex = /```extracted_data[\s\S]*?```/g;
  let cleaned = response.replace(extractedDataRegex, '');
  
  // Also remove any standalone JSON blocks that look like our metadata
  const jsonMetadataRegex = /\{[\s\S]*?"campos_extraidos"[\s\S]*?"onboarding_completado"[\s\S]*?\}/g;
  cleaned = cleaned.replace(jsonMetadataRegex, '');
  
  // Clean up any extra whitespace left behind
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();
  
  return cleaned;
}

// Helper function to call OpenAI with retry logic for rate limits
async function callOpenAIWithRetry(
  apiKey: string,
  messages: { role: string; content: string }[],
  maxRetries: number = 3
): Promise<Response> {
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: messages,
          max_tokens: 1000,
          temperature: 0.7,
        }),
      });

      // If we get a 429 (rate limit), wait and retry
      if (response.status === 429) {
        const retryAfter = response.headers.get('retry-after');
        const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : Math.pow(2, attempt) * 1000;
        console.log(`Rate limited, waiting ${waitTime}ms before retry ${attempt + 1}/${maxRetries}`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        continue;
      }

      return response;
    } catch (error) {
      lastError = error as Error;
      console.error(`Attempt ${attempt + 1} failed:`, error);
      
      // Wait before retrying on network errors
      if (attempt < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
      }
    }
  }

  throw lastError || new Error('Max retries exceeded');
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { messages, conversationId, email } = await req.json();

    console.log('Ecommerce Chat - Received request:', { 
      messagesCount: messages?.length,
      conversationId,
      email 
    });

    // Get OpenAI API key from environment
    const openaiApiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openaiApiKey) {
      console.error('OPENAI_API_KEY not configured');
      return new Response(
        JSON.stringify({ error: 'OpenAI API key not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Build OpenAI messages array with system prompt
    const openaiMessages = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...messages.map((msg: ChatMessage) => ({
        role: msg.role,
        content: msg.content
      }))
    ];

    console.log('Calling OpenAI with', openaiMessages.length, 'messages');

    // Call OpenAI API with retry logic
    const response = await callOpenAIWithRetry(openaiApiKey, openaiMessages);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('OpenAI API error:', response.status, errorText);
      return new Response(
        JSON.stringify({ error: `OpenAI API error: ${response.status}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const data = await response.json();
    let assistantMessage = data.choices?.[0]?.message?.content || '';

    console.log('OpenAI raw response length:', assistantMessage.length);

    await persistExtractedData(assistantMessage, conversationId);

    // Clean the response to remove metadata JSON blocks
    assistantMessage = cleanAIResponse(assistantMessage);

    console.log('Cleaned response length:', assistantMessage.length);

    return new Response(
      JSON.stringify(assistantMessage),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Ecommerce Chat error:', error);
    
    // Check if it's a rate limit error
    if (error instanceof Error && error.message.includes('429')) {
      return new Response(
        JSON.stringify({ 
          error: 'El servicio está temporalmente ocupado. Por favor, espera unos segundos e intenta de nuevo.' 
        }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
