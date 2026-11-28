// AIを呼ぶ部分の入口。wrangler.toml の AI_PROVIDER で、使うAIの会社を切り替える。
// agent.ts とのやり取りは、どの会社でも Claude の形（text / tool_use / tool_result）にそろえている。
// 各社の形との変換は src/providers/ の中のファイルで行う。

import { callAnthropic } from "./providers/anthropic";
import { callOpenAI } from "./providers/openai";
import { callGemini } from "./providers/gemini";

export interface AiRequest {
  system: string;
  messages: unknown[];
  tools: unknown[];
  toolChoice: "auto" | "none";
}

export async function callAi(req: AiRequest, provider: string, apiKey: string, model: string): Promise<any> {
  // 混雑（429・503）や通信の失敗は一時的なことが多いので、間を空けて2回まで呼び直す
  for (const wait of [0, 5000, 15000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      return await callProvider(req, provider, apiKey, model);
    } catch (e) {
      const msg = (e as Error).message;
      if (wait === 15000 || !/ (429|500|502|503|529)|fetch failed/.test(msg)) throw e;
      console.log(JSON.stringify({ retry: msg.slice(0, 120) }));
    }
  }
  throw new Error("unreachable");
}

function callProvider(req: AiRequest, provider: string, apiKey: string, model: string): Promise<any> {
  switch (provider) {
    case "anthropic":
      return callAnthropic(req, apiKey, model);
    case "openai":
      return callOpenAI(req, apiKey, model);
    case "gemini":
      return callGemini(req, apiKey, model);
    default:
      throw new Error(`AI_PROVIDER は anthropic / openai / gemini のどれかにしてください: ${provider}`);
  }
}
