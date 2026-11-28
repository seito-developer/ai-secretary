// Claude（Anthropic）の Messages API を呼ぶ。agent.ts とのやり取りの形は Claude の形なので、変換はいらない。
import type { AiRequest } from "../ai";

export async function callAnthropic(req: AiRequest, apiKey: string, model: string): Promise<any> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 8000,
      system: req.system,
      // 別の会社のAIで作った履歴が混ざっても動くように、各社用に足した項目は外して送る
      messages: (req.messages as any[]).map((m) =>
        Array.isArray(m.content)
          ? { ...m, content: m.content.map(({ openai_reasoning, gemini_signature, ...c }: any) => c) }
          : m,
      ),
      tools: req.tools,
      tool_choice: { type: req.toolChoice },
    }),
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}: ${await res.text()}`);
  return res.json();
}
