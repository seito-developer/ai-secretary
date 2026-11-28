// OpenAI の Responses API を呼ぶ。Claude の形との変換もここで行う。
import type { AiRequest } from "../ai";

export async function callOpenAI(req: AiRequest, apiKey: string, model: string): Promise<any> {
  // Claude の形の履歴を、OpenAI の input の形に直す
  const input: any[] = [];
  for (const m of req.messages as any[]) {
    if (typeof m.content === "string") {
      input.push({ role: m.role, content: m.content });
      continue;
    }
    for (const c of m.content) {
      // 推論モデルは、関数を呼んだときの推論（reasoning）も一緒に返す決まりなので、保存しておいたものを戻す
      if (c.openai_reasoning) input.push(...c.openai_reasoning);
      if (c.type === "text") input.push({ role: m.role, content: c.text });
      if (c.type === "tool_use") input.push({ type: "function_call", call_id: c.id, name: c.name, arguments: JSON.stringify(c.input) });
      if (c.type === "tool_result") input.push({ type: "function_call_output", call_id: c.tool_use_id, output: String(c.content) });
    }
  }
  const tools = (req.tools as any[]).map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.input_schema }));

  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      instructions: req.system,
      input,
      tools,
      tool_choice: req.toolChoice,
      max_output_tokens: 8000,
      store: false,
      include: ["reasoning.encrypted_content"],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI API error ${res.status}: ${await res.text()}`);
  const data: any = await res.json();

  // OpenAI の output を、Claude の content の形に戻す
  const content: any[] = [];
  const reasoning = data.output.filter((o: any) => o.type === "reasoning");
  for (const o of data.output) {
    if (o.type === "message") {
      for (const p of o.content) if (p.type === "output_text") content.push({ type: "text", text: p.text });
    }
    if (o.type === "function_call") {
      content.push({ type: "tool_use", id: o.call_id, name: o.name, input: JSON.parse(o.arguments || "{}") });
    }
  }
  if (content.length && reasoning.length) content[0].openai_reasoning = reasoning;
  return { content };
}
