// compute-kpis: derives LTV / CAC max / CPL max / clientes necesarios /
// leads necesarios / gap de presupuesto a partir de los campos del onboarding
// de Negocio Local. Persiste el resultado en conversations.kpis (jsonb)
// y lo devuelve para que send-brief lo incluya en el webhook.
//
// Trigger:
//   POST { conversationId }
// Response:
//   { ok: true, kpis: { ... } }   o   { ok: false, error, missing: [...] }

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// ─── Helpers para extraer números de texto libre ─────────────────────────

function parseNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).replace(/\./g, "").replace(/,/g, ".");
  const match = s.match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function parseMonths(raw: unknown): number | null {
  // "8 meses de media" → 8
  return parseNumber(raw);
}

function parseFreqAndYears(raw: unknown): { veces_anio: number | null; anios: number | null } {
  // "8 veces al año durante 3 años" → { 8, 3 }
  const s = String(raw || "").toLowerCase();
  const veces = s.match(/(\d+(?:[.,]\d+)?)\s*(?:veces?|x|por)/);
  const anios = s.match(/(\d+(?:[.,]\d+)?)\s*a[ñn]os?/);
  return {
    veces_anio: veces ? Number(veces[1].replace(",", ".")) : null,
    anios: anios ? Number(anios[1].replace(",", ".")) : null,
  };
}

function parsePercent(raw: unknown): number | null {
  // "20%" / "0.2" / "20" → 0-1
  const n = parseNumber(raw);
  if (n === null) return null;
  return n > 1 ? n / 100 : n;
}

function parseFourRatios(raw: unknown): number[] | null {
  // "8, 5, 9, 6" → [0.8, 0.5, 0.9, 0.6]
  const nums = String(raw || "")
    .match(/\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length < 4) return null;
  return nums
    .slice(0, 4)
    .map((n) => Math.min(Math.max(Number(n.replace(",", ".")) / 10, 0), 1));
}

function parseModelo(raw: unknown): "A" | "B" | "C" | null {
  const s = String(raw || "").toUpperCase().trim();
  const first = s.match(/\b([ABC])\b/);
  if (first) return first[1] as "A" | "B" | "C";
  if (/membres[ií]a|cuota|suscripci[oó]n/i.test(s)) return "A";
  if (/pago\s*por\s*servicio|recurr|por\s*visita/i.test(s)) return "B";
  if (/pago\s*[uú]nico|servicio\s*completo|reforma|instalaci[oó]n/i.test(s)) return "C";
  return null;
}

// ─── Cálculos ────────────────────────────────────────────────────────────

interface KpiResult {
  modelo: "A" | "B" | "C" | null;
  ticket: number | null;
  ltv: number | null;
  cac_max: number | null;
  conversion_total: number | null;
  cpl_max: number | null;
  ticket_mensualizado: number | null;
  clientes_nuevos_necesarios: number | null;
  leads_necesarios: number | null;
  leads_comprables: number | null;
  gap_leads: number | null;
  cobertura_pct: number | null;
  capacidad_excedida: boolean;
  warnings: string[];
  missing: string[];
}

function compute(extracted: Record<string, unknown>): KpiResult {
  const fields = (extracted?.campos_extraidos ?? {}) as Record<string, unknown>;
  const warnings: string[] = [];
  const missing: string[] = [];

  const modelo = parseModelo(fields.modelo_cobro);
  if (!modelo) missing.push("modelo_cobro");

  const ticket = parseNumber(fields.precio_servicio);
  if (ticket === null) missing.push("precio_servicio");

  // LTV según modelo
  let ltv: number | null = null;
  let ticket_mensualizado: number | null = null;
  if (modelo === "A") {
    const meses = parseMonths(fields.permanencia_recurrencia);
    if (meses === null) missing.push("permanencia_recurrencia");
    if (ticket !== null && meses !== null) {
      ltv = ticket * meses;
      ticket_mensualizado = ticket;
    }
  } else if (modelo === "B") {
    const { veces_anio, anios } = parseFreqAndYears(fields.permanencia_recurrencia);
    if (veces_anio === null || anios === null) missing.push("permanencia_recurrencia");
    if (ticket !== null && veces_anio !== null && anios !== null) {
      ltv = ticket * veces_anio * anios;
      ticket_mensualizado = (ticket * veces_anio) / 12;
    }
  } else if (modelo === "C") {
    const pct = parsePercent(fields.permanencia_recurrencia);
    if (pct === null) missing.push("permanencia_recurrencia");
    if (ticket !== null && pct !== null) {
      ltv = ticket * (1 + pct);
      ticket_mensualizado = ltv / 12; // distribuido a 12 meses para comparar
    }
  }

  const cac_max = ltv !== null ? ltv * 0.3 : null;

  // Conversion ratios
  const ratios = parseFourRatios(fields.embudo_de_cada_10);
  if (!ratios) missing.push("embudo_de_cada_10");
  const conversion_total = ratios ? ratios[0] * ratios[1] * ratios[2] * ratios[3] : null;
  const cpl_max = cac_max !== null && conversion_total !== null ? cac_max * conversion_total : null;

  // Volumen necesario
  const fact_actual = parseNumber(fields.facturacion_actual);
  const fact_objetivo = parseNumber(fields.facturacion_objetivo);
  if (fact_actual === null) missing.push("facturacion_actual");
  if (fact_objetivo === null) missing.push("facturacion_objetivo");

  let clientes_nuevos_necesarios: number | null = null;
  if (
    fact_actual !== null &&
    fact_objetivo !== null &&
    ticket_mensualizado !== null &&
    ticket_mensualizado > 0
  ) {
    const gap = Math.max(fact_objetivo - fact_actual, 0);
    clientes_nuevos_necesarios = Math.ceil(gap / ticket_mensualizado);
  }

  // Leads necesarios = clientes_nuevos / cierre / show / cita / contacto
  let leads_necesarios: number | null = null;
  if (clientes_nuevos_necesarios !== null && ratios) {
    let n = clientes_nuevos_necesarios;
    // reverse order: cierre → show → cita → contacto
    for (let i = 3; i >= 0; i--) {
      if (ratios[i] <= 0) {
        leads_necesarios = null;
        warnings.push(`Tasa ${i + 1}/4 es 0; no se puede calcular leads necesarios`);
        break;
      }
      n = n / ratios[i];
    }
    if (leads_necesarios !== null || ratios.every((r) => r > 0)) {
      leads_necesarios = Math.ceil(n);
    }
  }

  // Viabilidad presupuesto
  const presupuesto = parseNumber(fields.inversion_publicitaria);
  let leads_comprables: number | null = null;
  let gap_leads: number | null = null;
  let cobertura_pct: number | null = null;
  if (presupuesto !== null && cpl_max !== null && cpl_max > 0) {
    leads_comprables = Math.floor(presupuesto / cpl_max);
    if (leads_necesarios !== null) {
      gap_leads = leads_necesarios - leads_comprables;
      cobertura_pct = Math.min(
        (leads_comprables / Math.max(leads_necesarios, 1)) * 100,
        100,
      );
    }
  }

  // Capacidad
  const capacidad = parseNumber(fields.capacidad_maxima);
  const capacidad_excedida =
    capacidad !== null &&
    clientes_nuevos_necesarios !== null &&
    clientes_nuevos_necesarios > capacidad;
  if (capacidad_excedida) {
    warnings.push(
      `Capacidad máxima (${capacidad}) menor que clientes necesarios (${clientes_nuevos_necesarios})`,
    );
  }

  return {
    modelo,
    ticket,
    ltv: ltv !== null ? Math.round(ltv * 100) / 100 : null,
    cac_max: cac_max !== null ? Math.round(cac_max * 100) / 100 : null,
    conversion_total:
      conversion_total !== null ? Math.round(conversion_total * 10000) / 10000 : null,
    cpl_max: cpl_max !== null ? Math.round(cpl_max * 100) / 100 : null,
    ticket_mensualizado:
      ticket_mensualizado !== null ? Math.round(ticket_mensualizado * 100) / 100 : null,
    clientes_nuevos_necesarios,
    leads_necesarios,
    leads_comprables,
    gap_leads,
    cobertura_pct: cobertura_pct !== null ? Math.round(cobertura_pct * 10) / 10 : null,
    capacidad_excedida,
    warnings,
    missing,
  };
}

// ─── Handler ─────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let conversationId: string;
  try {
    const body = await req.json();
    conversationId = body.conversationId;
    if (!conversationId) throw new Error("conversationId required");
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Supabase env missing" }, 500);
  const supabase = createClient(supabaseUrl, serviceKey);

  const { data: conv, error } = await supabase
    .from("conversations")
    .select("extracted_data, categoria")
    .eq("id", conversationId)
    .maybeSingle();
  if (error || !conv) return json({ error: "Conversation not found" }, 404);

  const extracted = (conv.extracted_data as Record<string, unknown>) ?? {};
  const kpis = compute(extracted);

  const payload = {
    ...kpis,
    computed_at: new Date().toISOString(),
    categoria: conv.categoria,
  };

  await supabase
    .from("conversations")
    .update({ kpis: payload, updated_at: new Date().toISOString() })
    .eq("id", conversationId);

  return json({ ok: true, kpis: payload });
});
