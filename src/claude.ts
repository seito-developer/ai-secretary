// AIを呼ぶ部分は、このファイルにまとめておく。
// OpenAIやGeminiに変えるときは、このファイルだけを差し替える。

export interface AiRequest {
  system: string;
  messages: unknown[];
  tools: unknown[];
  toolChoice: "auto" | "none";
}

export async function callAi(req: AiRequest, apiKey: string, model: string): Promise<any> {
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
      messages: req.messages,
      tools: req.tools,
      tool_choice: { type: req.toolChoice },
    }),
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}: ${await res.text()}`);
  return res.json();
}
