// Slack helper: create a private channel, invite users, post a message.
//
// Env vars:
//   SLACK_BOT_TOKEN         — xoxb-...
//   SLACK_INVITE_USERS      — comma-separated Slack user IDs to invite
//
// All calls are best-effort: on partial failure we don't throw, we return
// a structured result the caller persists in the briefs.steps jsonb.

const API = "https://slack.com/api";

function token(): string {
  const t = Deno.env.get("SLACK_BOT_TOKEN");
  if (!t) throw new Error("Missing SLACK_BOT_TOKEN env var");
  return t;
}

async function call(method: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) {
    throw new Error(`Slack ${method} failed: ${JSON.stringify(json)}`);
  }
  return json as Record<string, unknown>;
}

export interface SlackChannel { id: string; name: string; }

export async function slackCreateChannel(name: string): Promise<SlackChannel> {
  // Slack requires channel names lowercase, no spaces, <=80 chars.
  const safe = name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const res = await call("conversations.create", {
    name: safe,
    is_private: true,
  });
  const ch = res.channel as { id: string; name: string };
  return { id: ch.id, name: ch.name };
}

export async function slackInviteUsers(channelId: string): Promise<void> {
  const users = Deno.env.get("SLACK_INVITE_USERS");
  if (!users) return;
  await call("conversations.invite", {
    channel: channelId,
    users,
  });
}

export async function slackPostBriefLink(
  channelId: string,
  pdfUrl: string,
  clientName: string,
): Promise<void> {
  await call("chat.postMessage", {
    channel: channelId,
    text: "Onboarding del cliente",
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text:
            `📄 *Onboarding del cliente — ${clientName}*\n\n` +
            `<${pdfUrl}|Haz clic aquí para ver el PDF>`,
        },
      },
    ],
  });
}
