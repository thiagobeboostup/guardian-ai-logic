// generate-brief: Replaces the n8n workflow end-to-end.
//
// Trigger: POST { conversationId } (from OnboardingWidget on completion, or from
// the admin panel "Regenerar brief" button).
//
// Pipeline:
//   1. Load conversation + messages from Supabase.
//   2. Call Anthropic (claude-opus-4-6) with BRIEF_SYSTEM_PROMPT → HTML.
//   3. POST HTML to api2pdf → PDF bytes.
//   4. Google Drive: create per-client folder under PROYECTOS, upload PDF,
//      share with the company domain.
//   5. Slack: create private channel, invite fixed user list, post PDF link.
//   6. Gmail: send notification email.
//   7. Upsert the whole result into public.briefs.
//
// Each step is isolated: a failure in Slack or Gmail does NOT roll back Drive
// or the Claude HTML. Final row's `status` is 'success' if everything passed,
// 'partial' if at least Drive succeeded, 'failed' otherwise.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { BRIEF_SYSTEM_PROMPT } from "../_shared/brief_prompt.ts";
import {
  driveCreateFolder,
  driveUploadFile,
  driveShareWithDomain,
  gmailSend,
} from "../_shared/google.ts";
import {
  slackCreateChannel,
  slackInviteUsers,
  slackPostBriefLink,
} from "../_shared/slack.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ─── External calls ───────────────────────────────────────────────────────

async function callClaude(
  messages: { role: string; content: string }[],
  categoria: string | null,
  email: string,
): Promise<string> {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("Missing ANTHROPIC_API_KEY env var");
  const userContent =
    `Genera el informe de onboarding en HTML a partir de esta conversación:\n\n` +
    `Categoría: ${categoria || "N/A"}\n` +
    `Email: ${email}\n` +
    `Fecha completado: ${new Date().toISOString()}\n\n` +
    `CONVERSACIÓN:\n${JSON.stringify(messages)}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-opus-4-6",
      max_tokens: 16000,
      system: [{ type: "text", text: BRIEF_SYSTEM_PROMPT }],
      messages: [{ role: "user", content: userContent }],
    }),
  });
  if (!res.ok) {
    throw new Error(`Anthropic failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json() as { content: { text: string }[] };
  const raw = data.content?.[0]?.text ?? "";
  // Strip fences that the model sometimes wraps around the HTML.
  return raw
    .replace(/^```html\s*\n?/i, "")
    .replace(/^```markdown\s*\n?/i, "")
    .replace(/```\s*$/, "")
    .trim();
}

async function htmlToPdf(html: string): Promise<Uint8Array> {
  const key = Deno.env.get("API2PDF_KEY");
  if (!key) throw new Error("Missing API2PDF_KEY env var");
  const res = await fetch("https://v2.api2pdf.com/chrome/pdf/html", {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify({
      html,
      inline: true,
      options: {
        format: "A4",
        margin: { top: "20mm", right: "15mm", bottom: "20mm", left: "15mm" },
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`api2pdf failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json() as { FileUrl: string; Success: boolean; Error?: string };
  if (!data.Success || !data.FileUrl) {
    throw new Error(`api2pdf returned error: ${data.Error || "no FileUrl"}`);
  }
  const pdfRes = await fetch(data.FileUrl);
  if (!pdfRes.ok) {
    throw new Error(`Could not download PDF from ${data.FileUrl}`);
  }
  return new Uint8Array(await pdfRes.arrayBuffer());
}

function deriveClientName(email: string, categoria: string | null): string {
  // Use the local-part of the email, capitalize first letter of each chunk.
  const local = (email.split("@")[0] || email)
    .replace(/[._-]+/g, " ")
    .trim();
  const title = local
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  return title || email;
}

// ─── Handler ──────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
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
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Supabase env vars missing" }, 500);
  }
  const supabase = createClient(supabaseUrl, serviceKey);

  // Load conversation
  const { data: conv, error: convErr } = await supabase
    .from("conversations")
    .select("id, email, categoria")
    .eq("id", conversationId)
    .maybeSingle();
  if (convErr || !conv) {
    return json({ error: "Conversation not found" }, 404);
  }

  const { data: msgs, error: msgErr } = await supabase
    .from("messages")
    .select("role, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (msgErr) {
    return json({ error: `Could not load messages: ${msgErr.message}` }, 500);
  }

  const clientName = deriveClientName(conv.email, conv.categoria);
  const steps: Record<string, { ok: boolean; error?: string; [k: string]: unknown }> = {};

  // Insert a pending brief row right away so the admin sees progress.
  const { data: briefRow, error: insertErr } = await supabase
    .from("briefs")
    .insert({
      conversation_id: conversationId,
      email: conv.email,
      categoria: conv.categoria,
      status: "generating",
      steps: {},
    })
    .select("id")
    .single();
  if (insertErr || !briefRow) {
    return json({ error: `Could not insert brief row: ${insertErr?.message}` }, 500);
  }
  const briefId = briefRow.id;

  const update = async (patch: Record<string, unknown>) => {
    await supabase
      .from("briefs")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", briefId);
  };

  // 1. Claude → HTML
  let html: string;
  try {
    html = await callClaude(
      (msgs || []).map((m) => ({ role: m.role, content: m.content })),
      conv.categoria,
      conv.email,
    );
    steps.claude = { ok: true, length: html.length };
    await update({ html, steps });
  } catch (e) {
    steps.claude = { ok: false, error: (e as Error).message };
    await update({ status: "failed", steps, error: (e as Error).message });
    return json({ error: "Claude failed", detail: (e as Error).message }, 500);
  }

  // 2. api2pdf
  let pdfBytes: Uint8Array;
  try {
    pdfBytes = await htmlToPdf(html);
    steps.pdf = { ok: true, bytes: pdfBytes.byteLength };
    await update({ steps });
  } catch (e) {
    steps.pdf = { ok: false, error: (e as Error).message };
    await update({ status: "failed", steps, error: (e as Error).message });
    return json({ error: "PDF failed", detail: (e as Error).message }, 500);
  }

  // 3. Drive: folder + upload + share
  let driveUrl: string | null = null;
  let driveFolderId: string | null = null;
  let driveFileId: string | null = null;
  try {
    const folder = await driveCreateFolder(clientName);
    driveFolderId = folder.id;
    const upload = await driveUploadFile(
      folder.id,
      `Onboarding - ${clientName}.pdf`,
      pdfBytes,
    );
    driveFileId = upload.id;
    driveUrl = upload.webViewLink;
    await driveShareWithDomain(upload.id);
    steps.drive = { ok: true, folderId: folder.id, fileId: upload.id, url: driveUrl };
    await update({
      drive_folder_id: driveFolderId,
      drive_file_id: driveFileId,
      drive_file_url: driveUrl,
      pdf_url: driveUrl,
      steps,
    });
  } catch (e) {
    steps.drive = { ok: false, error: (e as Error).message };
    await update({ status: "failed", steps, error: (e as Error).message });
    return json({ error: "Drive failed", detail: (e as Error).message }, 500);
  }

  // 4. Slack: best-effort
  let slackOk = true;
  try {
    const channel = await slackCreateChannel(clientName);
    await slackInviteUsers(channel.id);
    if (driveUrl) await slackPostBriefLink(channel.id, driveUrl, clientName);
    steps.slack = { ok: true, channelId: channel.id, channelName: channel.name };
    await update({
      slack_channel_id: channel.id,
      slack_channel_name: channel.name,
      steps,
    });
  } catch (e) {
    slackOk = false;
    steps.slack = { ok: false, error: (e as Error).message };
    await update({ steps });
  }

  // 5. Gmail: best-effort
  let gmailOk = true;
  try {
    const recipients = (Deno.env.get("BRIEF_EMAIL_RECIPIENTS") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (recipients.length === 0) {
      steps.gmail = { ok: true, skipped: "no BRIEF_EMAIL_RECIPIENTS configured" };
    } else {
      await gmailSend(
        recipients,
        `Nuevo onboarding — ${clientName}`,
        `Onboarding completo disponible:\n\n${driveUrl}`,
      );
      steps.gmail = { ok: true, to: recipients };
    }
    await update({ steps });
  } catch (e) {
    gmailOk = false;
    steps.gmail = { ok: false, error: (e as Error).message };
    await update({ steps });
  }

  const finalStatus = slackOk && gmailOk ? "success" : "partial";
  await update({ status: finalStatus });
  return json({ ok: true, briefId, status: finalStatus, pdfUrl: driveUrl, steps });
});
