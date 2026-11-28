// AIに渡す6つの関数（ツール）。どれもGitHubのリポジトリを読むだけで、書き込みはしない。

export const tools = [
  {
    name: "list_pull_requests",
    description: "PRの一覧を取る。state は open / closed / all",
    input_schema: { type: "object", properties: { state: { type: "string" } } },
  },
  {
    name: "get_pull_request",
    description: "PRの詳細（タイトル・本文・マージ日時・変更ファイル）を見る",
    input_schema: { type: "object", properties: { number: { type: "integer" } }, required: ["number"] },
  },
  {
    name: "list_recent_commits",
    description: "既定ブランチの最近のコミットを見る",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "list_directory",
    description: "フォルダの中身を見る。pr を指定すると、そのPRのブランチを見る",
    input_schema: { type: "object", properties: { path: { type: "string" }, pr: { type: "integer" } } },
  },
  {
    name: "search_repo",
    description: "リポジトリ内のテキストファイルから、キーワードを含む行を探す",
    input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
  {
    name: "read_file",
    description: "ファイルの中身を読む。pr を指定すると、そのPRのブランチのファイルを読む",
    input_schema: {
      type: "object",
      properties: { path: { type: "string" }, pr: { type: "integer" } },
      required: ["path"],
    },
  },
];

export async function runTool(name: string, input: any, token: string, repo: string): Promise<string> {
  const gh = (path: string, accept = "application/vnd.github+json"): Promise<any> =>
    fetch(`https://api.github.com/repos/${repo}${path}`, {
      headers: { authorization: `Bearer ${token}`, accept, "user-agent": "ai-secretary" },
    }).then(async (res) => {
      if (!res.ok) throw new Error(`GitHub ${res.status}: ${path}`);
      return accept.includes("raw") ? res.text() : res.json();
    });

  // pr が指定されたら、そのPRのブランチ名を調べる
  const refOf = async (pr?: number) => (pr ? `?ref=${encodeURIComponent((await gh(`/pulls/${pr}`)).head.ref)}` : "");

  switch (name) {
    case "list_pull_requests": {
      const pulls = await gh(`/pulls?state=${input.state ?? "open"}&per_page=20`);
      return JSON.stringify(
        pulls.map((p: any) => ({ number: p.number, title: p.title, user: p.user.login, merged_at: p.merged_at, url: p.html_url })),
      );
    }
    case "get_pull_request": {
      const pr = await gh(`/pulls/${input.number}`);
      const files = await gh(`/pulls/${input.number}/files`);
      return JSON.stringify({
        number: pr.number, title: pr.title, body: pr.body, state: pr.state, merged_at: pr.merged_at,
        branch: pr.head.ref, files: files.map((f: any) => f.filename), url: pr.html_url,
      });
    }
    case "list_recent_commits": {
      const commits = await gh(`/commits?per_page=20`);
      return JSON.stringify(commits.map((c: any) => ({ sha: c.sha.slice(0, 7), message: c.commit.message, date: c.commit.author.date })));
    }
    case "list_directory": {
      const items = await gh(`/contents/${input.path ?? ""}${await refOf(input.pr)}`);
      return JSON.stringify(items.map((i: any) => ({ name: i.name, path: i.path, type: i.type })));
    }
    case "search_repo": {
      const repoInfo = await gh("");
      const tree = await gh(`/git/trees/${repoInfo.default_branch}?recursive=1`);
      const files = tree.tree.filter((t: any) => t.type === "blob" && /\.(md|txt|json)$/.test(t.path)).slice(0, 30);
      const hits: string[] = [];
      for (const f of files) {
        const text: string = await gh(`/contents/${f.path}`, "application/vnd.github.raw+json");
        text.split("\n").forEach((line, i) => {
          if (line.includes(input.query)) hits.push(`${f.path} L${i + 1}: ${line}`);
        });
      }
      return hits.length ? hits.join("\n") : "見つかりませんでした";
    }
    case "read_file": {
      const text: string = await gh(`/contents/${input.path}${await refOf(input.pr)}`, "application/vnd.github.raw+json");
      return text.split("\n").map((line, i) => `${i + 1}: ${line}`).join("\n");
    }
    default:
      return `不明なツールです: ${name}`;
  }
}
