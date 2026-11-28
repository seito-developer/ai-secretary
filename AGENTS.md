# AGENTS.md

Slackでメンションされると、GitHubの1つのリポジトリを読み取り専用で調べて答えるボット（Cloudflare Workers・TypeScript）。AIのコーディングツールがこのリポジトリを直すときの説明です。

## 構成

| ファイル | 役割 |
|---|---|
| `src/index.ts` | `fetch`：`POST /slack/events` を受け、署名確認 → `url_verification` の応答 → 許可チャネルの `app_mention` だけを `event_id` で重複排除して Queue に入れ、すぐ200を返す。`queue`：Queue から取り出して回答を作り、スレッドに返信する |
| `src/slack.ts` | Signing Secret による署名の検証（v0 / HMAC-SHA256、5分超は拒否）、`chat.postMessage`、Markdown → Slack記法の変換 |
| `src/github.ts` | AIに渡すツールの定義（`tools`）と実行（`runTool`）。GitHub REST API の GET だけを使う |
| `src/agent.ts` | 秘書のルール（`SYSTEM_PROMPT`）と、tool use のループ（最大30往復）。会話履歴はスレッド単位で KV に7日保存する |
| `src/ai.ts` | AIを呼ぶ入口。`AI_PROVIDER`（anthropic / openai / gemini）で `src/providers/` のどれを使うか切り替え、一時的なエラー（429・5xx）は2回まで呼び直す |
| `src/providers/*.ts` | 各社のAPIの呼び方。agent.ts とのやり取りは Claude の形（text / tool_use / tool_result）にそろえ、各社の形との変換はこの中で行う |
| `wrangler.toml` | Worker名・変数（`GITHUB_REPO` / `ALLOWED_CHANNEL_IDS` / `AI_PROVIDER` / `AI_MODEL`）・KV（`REQUESTS`）・Queue（`QUEUE`）の設定 |

シークレット：`SLACK_BOT_TOKEN` / `SLACK_SIGNING_SECRET` / `GITHUB_TOKEN` / `AI_API_KEY`（`npx wrangler secret put` で登録。ファイルに書かない）。

## 直すときの決まり

1. **GitHub に書き込む処理を足さない。** ボットは読み取り専用。GitHub API は GET だけを呼ぶ。トークンも Read-only で発行している前提。
2. **ツールを足すときは `src/github.ts` の `tools`（定義）と `runTool`（実行）の両方に足す。** `description` はAIが関数を選ぶ手がかりなので、何をする関数かを日本語で具体的に書く。
3. **Slack には3秒以内に返事をする。** `fetch` の中で重い処理（AIやGitHubの呼び出し）をしない。重い処理は Queue のコンシューマ（`queue`）で行う。返事が遅いと Slack が同じイベントを送り直してくる。
4. **会話履歴にはツールの実行結果も残す。** 文章だけ残すと、2回目の質問で前の正しい回答を撤回する誤りが起きる。AIの thinking のブロックは履歴に残さない（次の呼び出しでエラーになる）。
5. **署名の検証を外さない。** Worker のURLは公開されるので、検証が無いと第三者が偽のリクエストでリポジトリの中身を答えさせられる。
6. **AIの会社を足すときは `src/providers/` にファイルを足し、`src/ai.ts` の切り替えに1行足す。** agent.ts は変えない（Claude の形で受け取って、Claude の形で返す）。
7. **秘書のルールを変えるときは `SYSTEM_PROMPT` を直す。** コードを変えずに済むことはプロンプトで済ませる。
8. 直したら `npm run typecheck` を通してから `npm run deploy` する。

## 動作の確かめ方

- `npx wrangler tail ai-secretary --format json` でログを見る。ツールの呼び出しは `{"tool": ..., "input": ...}` の形で出る
- 署名なしで `POST /slack/events` に送ると401が返るのが正常
