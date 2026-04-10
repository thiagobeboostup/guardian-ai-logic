import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { email, opportunity_id, opportunity_data } = body;

    if (!email) {
      return new Response(
        JSON.stringify({ error: 'Email is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return new Response(
        JSON.stringify({ error: 'Invalid email format' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Check if email already exists
    const { data: existing } = await supabase
      .from('allowed_emails')
      .select('id')
      .eq('email', email.toLowerCase())
      .maybeSingle();

    if (existing) {
      // Update opportunity data if provided
      if (opportunity_id || opportunity_data) {
        const updateFields: Record<string, unknown> = {};
        if (opportunity_id) updateFields.opportunity_id = opportunity_id;
        if (opportunity_data) updateFields.opportunity_data = opportunity_data;

        await supabase
          .from('allowed_emails')
          .update(updateFields)
          .eq('id', existing.id);
      }

      return new Response(
        JSON.stringify({ message: 'Email already authorized (opportunity updated)', email: email.toLowerCase() }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Insert new email with opportunity data
    const insertData: Record<string, unknown> = { email: email.toLowerCase() };
    if (opportunity_id) insertData.opportunity_id = opportunity_id;
    if (opportunity_data) insertData.opportunity_data = opportunity_data;

    const { data, error } = await supabase
      .from('allowed_emails')
      .insert(insertData)
      .select()
      .single();

    if (error) {
      console.error('Error inserting email:', error);
      return new Response(
        JSON.stringify({ error: 'Failed to add email' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Email added successfully:', email.toLowerCase(), 'opportunity_id:', opportunity_id);

    return new Response(
      JSON.stringify({ success: true, message: 'Email added successfully', data }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
