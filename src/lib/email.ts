import { BRAND, CONTACT_EMAIL, LEGAL_ENTITY } from "./brand";
import { env } from "./env";

export type Mail = { to: string; subject: string; text: string; html?: string; replyTo?: string; headers?: Record<string, string> };

/**
 * Sends an email through Resend. Never throws: a failed email must not break signup or registration.
 * Without RESEND_API_KEY (local development) the message is printed to the server console instead.
 */
export async function sendEmail(m: Mail): Promise<boolean> {
  if (!env.resendApiKey) {
    if (process.env.NODE_ENV === "production") console.error(`[email] RESEND_API_KEY is not set; dropped "${m.subject}"`);
    else console.log(`\n[email:dev] To: ${m.to}\nSubject: ${m.subject}\n${m.text}\n`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload(m)),
    });
    if (!res.ok) console.error(`[email] Resend rejected "${m.subject}" (${res.status}): ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (e) {
    console.error("[email] send failed", e);
    return false;
  }
}

function payload(m: Mail) {
  return { from: env.emailFrom, to: [m.to], subject: m.subject, text: m.text, html: m.html ?? layout(m.subject, m.text), reply_to: m.replyTo ?? CONTACT_EMAIL, ...(m.headers ? { headers: m.headers } : {}) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends many emails through Resend's batch endpoint (up to 100 per request; we use 50), one batch at a time so we stay
 * under Resend's request-rate limit. Stops early if the daily/monthly quota is hit. Never throws.
 */
export async function sendBatch(mails: Mail[], size = 50): Promise<{ sent: number; failed: number }> {
  if (mails.length === 0) return { sent: 0, failed: 0 };
  if (!env.resendApiKey) {
    if (process.env.NODE_ENV === "production") console.error(`[email] RESEND_API_KEY is not set; dropped ${mails.length} emails "${mails[0].subject}"`);
    else console.log(`\n[email:dev] batch of ${mails.length} to: ${mails.map((m) => m.to).slice(0, 5).join(", ")}${mails.length > 5 ? ", ..." : ""}\nSubject: ${mails[0].subject}\n${mails[0].text}\n`);
    return { sent: 0, failed: mails.length };
  }
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < mails.length; i += size) {
    const chunk = mails.slice(i, i + size);
    let ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try {
        const res = await fetch("https://api.resend.com/emails/batch", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify(chunk.map(payload)),
        });
        if (res.ok) { ok = true; break; }
        const text = (await res.text()).slice(0, 200);
        console.error(`[email] Resend rejected a batch of ${chunk.length} (${res.status}): ${text}`);
        if (res.status === 429 && /quota/i.test(text)) { failed += mails.length - sent; return { sent, failed }; }
        if (res.status !== 429) break; // a bad request will not succeed on retry
        await sleep(1500);
      } catch (e) {
        console.error("[email] batch send failed", e);
        await sleep(1000);
      }
    }
    if (ok) sent += chunk.length; else failed += chunk.length;
    if (i + size < mails.length) await sleep(600);
  }
  return { sent, failed };
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Minimal, widely compatible HTML wrapper. `body` is plain text; paragraphs split on blank lines, links are made clickable. */
export function layout(title: string, body: string, cta?: { label: string; url: string }, footer?: string): string {
  const paras = body.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;line-height:1.6">${esc(p).replace(/\n/g, "<br>").replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#f2541b">$1</a>')}</p>`).join("");
  const button = cta ? `<p style="margin:22px 0"><a href="${esc(cta.url)}" style="background:#f2541b;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;display:inline-block">${esc(cta.label)}</a></p>` : "";
  return `<!doctype html><html><body style="margin:0;background:#f7f6f2;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#12161c">
<div style="max-width:560px;margin:0 auto;padding:28px 16px">
<div style="font-size:20px;font-weight:800;margin-bottom:18px">${esc(BRAND.replace(/Club$/, ""))}<span style="color:#f2541b">Club</span></div>
<div style="background:#fff;border:1px solid #e6e3da;border-radius:14px;padding:26px">
<h1 style="font-size:20px;margin:0 0 14px">${esc(title)}</h1>${paras}${button}</div>
<p style="color:#5d6877;font-size:12px;margin:16px 4px">${footer ? `${esc(footer).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#5d6877">$1</a>')}<br><br>` : ""}${esc(BRAND)} &middot; ${esc(LEGAL_ENTITY)} &middot; <a href="mailto:${CONTACT_EMAIL}" style="color:#5d6877">${CONTACT_EMAIL}</a></p>
</div></body></html>`;
}

export function mail(to: string, subject: string, body: string, cta?: { label: string; url: string }, replyTo?: string): Mail {
  return { to, subject, text: cta ? `${body}\n\n${cta.label}: ${cta.url}` : body, html: layout(subject, body, cta), replyTo };
}
