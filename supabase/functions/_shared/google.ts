// Google OAuth helper for Drive + Gmail.
//
// Uses a long-lived user refresh_token (single Google account, scopes:
// https://www.googleapis.com/auth/drive + https://www.googleapis.com/auth/gmail.send)
// to mint short-lived access tokens on demand. Cache access tokens in-memory
// for the life of the edge function invocation — they last 1h.
//
// Env vars required:
//   GOOGLE_CLIENT_ID
//   GOOGLE_CLIENT_SECRET
//   GOOGLE_REFRESH_TOKEN
//   GOOGLE_DRIVE_PARENT_FOLDER_ID   — id of the parent "PROYECTOS" folder
//   GOOGLE_DRIVE_SHARE_DOMAIN       — domain to share the uploaded PDF with (e.g. beboostup.com)
//   GMAIL_FROM_ADDRESS              — address the authenticated Google account sends from
//
// No external dependencies — raw fetch to Google REST APIs.

let cachedAccessToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value;
  }
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  const refreshToken = Deno.env.get("GOOGLE_REFRESH_TOKEN");
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN env vars");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google OAuth refresh failed (${res.status}): ${body}`);
  }
  const json = await res.json() as { access_token: string; expires_in: number };
  cachedAccessToken = {
    value: json.access_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
  return json.access_token;
}

// ─── Drive ────────────────────────────────────────────────────────────────

export interface DriveFolder { id: string; name: string; }

export async function driveCreateFolder(name: string): Promise<DriveFolder> {
  const parent = Deno.env.get("GOOGLE_DRIVE_PARENT_FOLDER_ID");
  if (!parent) throw new Error("Missing GOOGLE_DRIVE_PARENT_FOLDER_ID env var");
  const token = await getAccessToken();
  const res = await fetch("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parent],
    }),
  });
  if (!res.ok) {
    throw new Error(`Drive createFolder failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json() as { id: string; name: string };
  return { id: data.id, name: data.name };
}

export interface DriveUpload {
  id: string;
  name: string;
  webViewLink: string;
}

export async function driveUploadFile(
  folderId: string,
  filename: string,
  bytes: Uint8Array,
  mimeType = "application/pdf",
): Promise<DriveUpload> {
  const token = await getAccessToken();
  const metadata = { name: filename, parents: [folderId] };
  const boundary = "----bebufpart" + crypto.randomUUID();
  const encoder = new TextEncoder();
  const pre = encoder.encode(
    `--${boundary}\r\n` +
      "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
      JSON.stringify(metadata) +
      `\r\n--${boundary}\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
  );
  const post = encoder.encode(`\r\n--${boundary}--`);
  const body = new Uint8Array(pre.length + bytes.length + post.length);
  body.set(pre, 0);
  body.set(bytes, pre.length);
  body.set(post, pre.length + bytes.length);

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!res.ok) {
    throw new Error(`Drive upload failed (${res.status}): ${await res.text()}`);
  }
  return await res.json() as DriveUpload;
}

export async function driveShareWithDomain(fileId: string): Promise<void> {
  const domain = Deno.env.get("GOOGLE_DRIVE_SHARE_DOMAIN");
  if (!domain) throw new Error("Missing GOOGLE_DRIVE_SHARE_DOMAIN env var");
  const token = await getAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}/permissions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ role: "reader", type: "domain", domain }),
    },
  );
  if (!res.ok) {
    throw new Error(`Drive share failed (${res.status}): ${await res.text()}`);
  }
}

// ─── Gmail ────────────────────────────────────────────────────────────────

export async function gmailSend(
  to: string[],
  subject: string,
  bodyPlain: string,
): Promise<void> {
  const from = Deno.env.get("GMAIL_FROM_ADDRESS");
  if (!from) throw new Error("Missing GMAIL_FROM_ADDRESS env var");
  const token = await getAccessToken();
  // RFC 2822 mail
  const mail =
    `From: ${from}\r\n` +
    `To: ${to.join(", ")}\r\n` +
    `Subject: ${subject}\r\n` +
    `MIME-Version: 1.0\r\n` +
    `Content-Type: text/plain; charset=utf-8\r\n\r\n` +
    bodyPlain;
  // base64url
  const raw = btoa(unescape(encodeURIComponent(mail)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const res = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    },
  );
  if (!res.ok) {
    throw new Error(`Gmail send failed (${res.status}): ${await res.text()}`);
  }
}
