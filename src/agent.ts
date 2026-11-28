import { callAi } from "./ai";
import { tools, runTool } from "./github";
import type { Env } from "./index";

const MAX_ROUNDS = 30;

const SYSTEM_PROMPT = `あなたはGitHubのリポジトリを調べて、チームの質問に答える秘書です。
- 必ずツールでリポジトリを確認してから答える。見つからなければ「リポジトリ内には見当たりません」と答える
- 回答には出典（ファイルパスと行番号、またはPR番号）を必ず付ける
- 過去の自分の回答を撤回してよいのは、今回ツールで確認した事実と食い違ったときだけ
- 複数の質問には番号を付けて全部に答える
- PRの記事の確認を頼まれたら、そのPRのファイルを読み、リポジトリ内のルールや会社情報と照らして、食い違う箇所を引用して指摘する
- 日本語で簡潔に答える`;

export async function answer(question: string, threadKey: string, env: Env): Promise<string> {
  // 同じスレッドの会話履歴（ツールの実行結果も含む）を読み込む
  const history: any[] = JSON.parse((await env.REQUESTS.get(threadKey)) ?? "[]");
  const messages: any[] = [...history, { role: "user", content: question }];

  let reply = "";
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    // 上限の回では、ツールを使わずに、そこまでの調査で答えてもらう
    const res = await callAi(
      { system: SYSTEM_PROMPT, messages, tools, toolChoice: round === MAX_ROUNDS ? "none" : "auto" },
      env.AI_PROVIDER,
      env.AI_API_KEY,
      env.AI_MODEL,
    );
    // AIの思考（thinking）の部分は、次の質問で使い回せないので残さない
    const content = res.content.filter((c: any) => c.type === "text" || c.type === "tool_use");
    messages.push({ role: "assistant", content });

    const toolUses = content.filter((c: any) => c.type === "tool_use");
    if (toolUses.length === 0) {
      reply = content.filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
      break;
    }

    // AIが選んだ関数を実行して、結果を返す
    const results = [];
    for (const use of toolUses) {
      console.log(JSON.stringify({ tool: use.name, input: use.input }));
      let output: string;
      try {
        output = await runTool(use.name, use.input, env.GITHUB_TOKEN, env.GITHUB_REPO);
      } catch (e) {
        output = `エラー: ${(e as Error).message}`;
      }
      results.push({ type: "tool_result", tool_use_id: use.id, content: output });
    }
    messages.push({ role: "user", content: results });
  }

  await env.REQUESTS.put(threadKey, JSON.stringify(trimHistory(messages)), { expirationTtl: 60 * 60 * 24 * 7 });
  return reply || "回答を作れませんでした。質問を言い換えて、もう一度試してください。";
}

// 履歴は、ツールの結果を3,000字で切り、直近40メッセージだけ残す
function trimHistory(messages: any[]): any[] {
  const cut = messages.map((m) =>
    Array.isArray(m.content)
      ? {
          ...m,
          content: m.content.map((c: any) =>
            c.type === "tool_result" ? { ...c, content: String(c.content).slice(0, 3000) } : c,
          ),
        }
      : m,
  );
  let recent = cut.slice(-40);
  // 先頭が質問になるように、途中から始まるメッセージは捨てる
  while (recent.length && typeof recent[0].content !== "string") recent = recent.slice(1);
  return recent;
}
