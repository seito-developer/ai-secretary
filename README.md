# AI秘書（Slack × GitHub × AI）

Slackでメンションすると、GitHubのリポジトリを読んで質問に答えるAI秘書のボットです。
YouTube「AIで秘書作ってみた」（セイト先生）で使っているコードです。

- 「ロゴのデータはどこ？」→ リポジトリの一覧を読んで、Driveのリンクを返す
- 「この記事を確認して」→ まだマージしていないPRの記事を読み、会社の情報やルールと食い違う箇所を指摘する
- 「直近でマージされたPRは？」→ PRの一覧を読んで答える

回答には必ず出典（ファイルの場所・PRのURL）が付きます。GitHubは読むだけで、書き込みはしません。

## しくみ

```
Slack（メンション）
  → Cloudflare Worker（署名を確かめ、すぐに返事をして Queue に入れる）
  → Queue のコンシューマ（AI に GitHub を読む関数を使わせて回答を作る）
  → 元のメッセージのスレッドに返信
```

| ファイル | 役割 |
|---|---|
| `src/index.ts` | Slackからの受付と、Queueの処理 |
| `src/slack.ts` | 署名の確認と、スレッドへの返信 |
| `src/github.ts` | リポジトリを読む6つの関数 |
| `src/agent.ts` | AIに関数を使わせて、答えを作る（秘書のルール `SYSTEM_PROMPT` もここ） |
| `src/ai.ts` | AIのAPIを呼ぶ入口。`AI_PROVIDER` で会社を切り替える |
| `src/providers/` | 各社のAPIの呼び方（`anthropic.ts`／`openai.ts`／`gemini.ts`） |

## 必要なもの

- Node.js 20 以上
- Cloudflare のアカウント（Workers Paid プラン推奨。Freeプランは1回の処理で外部APIを呼べる回数が50回までのため）
- Slack アプリ（Bot Token と Signing Secret。Bot Token Scopes は `app_mentions:read`・`chat:write`）
- GitHub の Fine-grained token（秘書に読ませるリポジトリだけ、Contents と Pull requests を Read-only）
- AI の API キー（Anthropic・OpenAI・Google Gemini のどれか1つ）
- ボットを置く Slack のチャネルID

作り方の詳しい手順は動画で解説しています。

## セットアップ

```bash
git clone https://github.com/seito-developer/ai-secretary.git
cd ai-secretary
npm install
npx wrangler login

# トークンとAPIキーを登録（実行後の入力待ちで値を貼り付ける）
npx wrangler secret put SLACK_BOT_TOKEN
npx wrangler secret put SLACK_SIGNING_SECRET
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put AI_API_KEY

# 会話の履歴を保存する KV と、回答を作る処理を渡す Queue を作る
npx wrangler kv namespace create ai-secretary-requests
npx wrangler queues create ai-secretary-qa
```

`wrangler.toml` を開いて、次の3か所を自分の値に書き換えます。

| 項目 | 入れる値 |
|---|---|
| `GITHUB_REPO` | 秘書に読ませるリポジトリ（`<持ち主>/<リポジトリ名>`） |
| `ALLOWED_CHANNEL_IDS` | ボットが反応してよいチャネルID（カンマ区切りで複数可） |
| `kv_namespaces` の `id` | KV を作ったときに表示された `id` |
| `AI_PROVIDER`・`AI_MODEL` | 使うAIの会社とモデル（下の表） |

```bash
npm run typecheck
npm run deploy
```

表示された `https://ai-secretary.<アカウント名>.workers.dev/slack/events` を、Slack アプリの「Event Subscriptions」の Request URL に登録し、Bot event に `app_mention` を追加します。Slack アプリの「Socket Mode」は必ずオフにしてください（オンだと Request URL にイベントが届きません）。

## 秘書に読ませるリポジトリ

**このコードのリポジトリとは別に**、秘書に読ませる情報だけを置いたリポジトリを用意してください。同じリポジトリにコードを置くと、回答にコードのファイルやPRが混ざります。契約書・報酬・個人情報のような見せたくない資料は置かないでください。

見本として、架空の会社で作った秘書用リポジトリを公開しています：https://github.com/seito-developer/ai-secretary-demo （会社・金額・人物・リンクはすべて架空です）。ライターさんが記事をPRで出し、秘書に確認させる使い方の例も、PRとして残してあります。

## 使うAIを選ぶ

`wrangler.toml` の `AI_PROVIDER` と `AI_MODEL` を書き換え、`AI_API_KEY` にその会社のAPIキーを登録します（`npx wrangler secret put AI_API_KEY`）。

| 会社 | `AI_PROVIDER` | `AI_MODEL` の例 | APIキーの発行 |
|---|---|---|---|
| Anthropic（Claude） | `anthropic` | `claude-opus-5-5` | https://platform.claude.com |
| OpenAI | `openai` | `gpt-6.2-astra` | https://platform.openai.com/api-keys |
| Google（Gemini） | `gemini` | `gemini-4-hydrogen` | https://aistudio.google.com/api-keys |

モデル名は各社で更新されるので、最新の名前は各社のドキュメントで確かめてください。Gemini の無料枠では使えないモデルや、混雑で一時的に断られることがあります（一時的なエラーは自動で2回まで呼び直します）。

## カスタマイズ

- **答え方を変える**：`src/agent.ts` の `SYSTEM_PROMPT` に、ルールを日本語で1行足す
- **できることを増やす**：Claude Code・Codex・Cursor などで直す。構成と直すときの決まりは `AGENTS.md` に書いてあります

## ライセンス

MIT
