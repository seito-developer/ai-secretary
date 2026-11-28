// 届いたリクエストが本当にSlackから来たものかを、Signing Secretで確かめる
export async function verifySlackRequest(request: Request, body: string, signingSecret: string): Promise<boolean> {
  const timestamp = request.headers.get("x-slack-request-timestamp");
  const signature = request.headers.get("x-slack-signature");
  if (!timestamp || !signature) return false;

  // 5分より古いリクエストは、使い回しを防ぐために受け付けない
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 60 * 5) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(signingSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v0:${timestamp}:${body}`));
  const expected = "v0=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return expected === signature;
}

// 元のメッセージのスレッドに返信する
export async function postToThread(token: string, channel: string, threadTs: string, markdown: string): Promise<void> {
  const res = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel, thread_ts: threadTs, text: toSlackText(markdown) }),
  });
  const data = (await res.json()) as { ok: boolean; error?: string };
  if (!data.ok) console.log(JSON.stringify({ slackError: data.error }));
}

// AIが返すMarkdownを、Slackの書き方に直す
export function toSlackText(markdown: string): string {
  return markdown
    .replace(/^#{1,6}\s+(.+)$/gm, "*$1*")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "<$2|$1>");
}
