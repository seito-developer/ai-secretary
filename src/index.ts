import { verifySlackRequest, postToThread } from "./slack";
import { answer } from "./agent";

export interface Env {
  SLACK_BOT_TOKEN: string;
  SLACK_SIGNING_SECRET: string;
  GITHUB_TOKEN: string;
  AI_API_KEY: string;
  GITHUB_REPO: string;
  ALLOWED_CHANNEL_IDS: string;
  AI_PROVIDER: string;
  AI_MODEL: string;
  REQUESTS: KVNamespace;
  QUEUE: Queue<Job>;
}

export interface Job {
  channel: string;
  threadTs: string;
  question: string;
}

export default {
  // Slackからのメンションを受け取り、すぐに返事をしてQueueに入れる
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/slack/events") {
      return new Response("Not Found", { status: 404 });
    }

    const body = await request.text();
    if (!(await verifySlackRequest(request, body, env.SLACK_SIGNING_SECRET))) {
      return new Response("Unauthorized", { status: 401 });
    }

    const payload = JSON.parse(body);
    if (payload.type === "url_verification") {
      return Response.json({ challenge: payload.challenge });
    }

    const event = payload.event;
    const allowed = env.ALLOWED_CHANNEL_IDS.split(",");
    if (payload.type === "event_callback" && event?.type === "app_mention" && allowed.includes(event.channel)) {
      // Slackは同じイベントを送り直してくることがあるので、event_id で一度だけ処理する
      const key = `event:${payload.event_id}`;
      if (!(await env.REQUESTS.get(key))) {
        await env.REQUESTS.put(key, "1", { expirationTtl: 3600 });
        await env.QUEUE.send({
          channel: event.channel,
          threadTs: event.thread_ts ?? event.ts,
          question: event.text.replace(/<@[A-Z0-9]+>/g, "").trim(),
        });
      }
    }
    return new Response("ok");
  },

  // Queueから質問を取り出して回答を作り、スレッドに返信する
  async queue(batch: MessageBatch<Job>, env: Env): Promise<void> {
    for (const message of batch.messages) {
      const job = message.body;
      const text = await answer(job.question, `thread:${job.channel}:${job.threadTs}`, env);
      await postToThread(env.SLACK_BOT_TOKEN, job.channel, job.threadTs, text);
    }
  },
};
