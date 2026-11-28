// Google の Gemini API（generateContent）を呼ぶ。Claude の形との変換もここで行う。
import type { AiRequest } from "../ai";

export async function callGemini(req: AiRequest, apiKey: string, model: string): Promise<any> {
  // Gemini の関数の結果には関数名が要るので、tool_use の id から名前を引けるようにしておく
  const names = new Map<string, string>();
  const contents: any[] = [];
  for (const m of req.messages as any[]) {
    const role = m.role === "assistant" ? "model" : "user";
    if (typeof m.content === "string") {
      contents.push({ role, parts: [{ text: m.content }] });
      continue;
    }
    const parts: any[] = [];
    for (const c of m.content) {
      if (c.type === "text") parts.push({ text: c.text });
      if (c.type === "tool_use") {
        names.set(c.id, c.name);
        // 関数を呼んだときの思考の署名（thoughtSignature）は、次の呼び出しでそのまま返す決まり
        parts.push({ functionCall: { id: c.id, name: c.name, args: c.input }, ...(c.gemini_signature && { thoughtSignature: c.gemini_signature }) });
      }
      if (c.type === "tool_result") {
        parts.push({ functionResponse: { id: c.tool_use_id, name: names.get(c.tool_use_id), response: { result: String(c.content) } } });
      }
    }
    if (parts.length) contents.push({ role, parts });
  }
  const functionDeclarations = (req.tools as any[]).map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: t.input_schema,
  }));

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents,
      tools: [{ functionDeclarations }],
      toolConfig: { functionCallingConfig: { mode: req.toolChoice === "none" ? "NONE" : "AUTO" } },
      generationConfig: { maxOutputTokens: 8000 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini API error ${res.status}: ${await res.text()}`);
  const data: any = await res.json();

  // Gemini の parts を、Claude の content の形に戻す
  const content: any[] = [];
  for (const p of data.candidates?.[0]?.content?.parts ?? []) {
    if (p.thought) continue;
    if (p.functionCall) {
      content.push({
        type: "tool_use",
        id: p.functionCall.id ?? crypto.randomUUID(),
        name: p.functionCall.name,
        input: p.functionCall.args ?? {},
        ...(p.thoughtSignature && { gemini_signature: p.thoughtSignature }),
      });
    } else if (p.text) {
      content.push({ type: "text", text: p.text });
    }
  }
  return { content };
}
