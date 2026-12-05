# pomu

ターミナルに住むドット絵の相棒。Claude Code のエージェント（メインと子エージェント）を見守り、待ち時間に Hit & Blow で遊べる。

- 仕様：[SPEC.md](SPEC.md)
- タスク：[TASKS.md](TASKS.md)

## やりとり

- 必ず日本語で答える。途中経過の報告、質問、最後のまとめも日本語にする（コミットメッセージとコード内のコメントは英語のまま）
- 新しい機能や画面は、実装の前に「何を作るか」を短く伝えて合意を取る。方向性を勝手に決めて作り込まない。アイデアは一緒に練る
- わからないことは推測で進めずに聞く

## 作業の進め方

### タスクとブランチ

- タスクは [TASKS.md](TASKS.md) で管理する。着手したら状態を「作業中」にしてブランチ名を書き、終わったら「レビュー待ち」にする
- 1 タスク＝1 ブランチ。`main` で直接作業しない
- ブランチ名は `feat/…`、`fix/…`、`docs/…`、`chore/…`、`test/…`（英小文字とハイフン）
- 作業ブランチへのコミットは区切りごとにしてよい
- `main` へのマージはユーザーの OK をもらってから。`git merge --no-ff` でマージし、マージ後はブランチを消して TASKS.md を「完了」にする
- リモートは GitHub の `origin`。作業ブランチは push してよい。`main` へのマージと `main` の push はユーザーの OK をもらってから。force push はしない

### コミット

- メッセージは英語で、Conventional Commits 形式（`feat: …`、`fix: …`、`docs: …`、`chore: …`、`test: …`）
- コミットの前に `npm run typecheck` と `npm test` を通す

### 並列作業とサブエージェント

- 互いに依存しない作業は、積極的にサブエージェントに任せて並列で進める。TASKS.md の「並列」欄が候補
  - 例：ゲームのロジックとキャラ描画、調査と実装、テストの追加
- コードを書くサブエージェントは `isolation: "worktree"` で専用のワークツリーとブランチで作業させる。同じファイルを 2 つのエージェントが同時に触らないように、触ってよいファイルを分けて渡す
- 読むだけの調査は、同じチェックアウトのままでよい
- サブエージェントには、目的、触ってよいファイル、完了条件（型チェックとテストが通る など）、この CLAUDE.md の規約を守ることをはっきり渡す
- TASKS.md の更新はまとめ役（メインのエージェント）がする。サブエージェントは TASKS.md を触らない
- 返ってきた結果は鵜呑みにせず、差分とテスト結果を自分で確かめてから統合する

## 技術

- Node.js 24 以上で TypeScript をそのまま実行する（ビルドなし）
  - 消せる型構文だけを使う。`enum`、`namespace`、コンストラクタのパラメータプロパティは使わない
  - ローカルの import には `.ts` 拡張子を付ける
- 画面は Vercel Labs の [`tui`](https://github.com/vercel-labs/tui)（0.2.0、実験段階）。バージョンは固定する
- コマンド
  - `npm test`：テスト（`node:test`）
  - `npm run typecheck`：型チェック（TypeScript 7）
  - `npm run dump`：動いているセッションを文字で出す。`node src/cli.ts` で 1 秒ごとに更新

## 構成

- `src/log/record.ts`：Claude Code のログ形式を知っている唯一の場所。ログの形式は公開仕様ではないので、知らない行や壊れた行は無視し、例外を投げない
- `src/log/agent.ts`：エージェント 1 体の状態（実行中／考え中／入力待ち／完了）
- `src/log/sessions.ts`：動いているセッションと子エージェントを探して追う
- `src/log/tail.ts`：ファイルの追記を行単位で読む
- `src/log/tools.ts`：ツール名と短い引数の出し方
- `src/dump.ts`、`src/cli.ts`：文字での出力とコマンド
- `design/characters/*.json`：キャラのドット絵データ（ユーザー定義キャラと同じ形式）
- `test/`：`fixtures.ts` にログ行の作り方がある

## 守ること

- `~/.claude` は読むだけ。書き込まない
- 画面にプロンプト本文やツールの出力を出さない。出すのはツール名と短い引数だけ
- テストに実際のログをそのまま入れない。`test/fixtures.ts` で作る
- キャラは Clawd に似せない。オレンジ色、カニやハサミ、四角い体に脚、は使わない
- 画面の文言は日本語と英語。日本語は普通の漢字かな混じりにする（無理にひらがなにしない）
- 画面はシンプルに。演出を盛りすぎない

## Claude Code のログについてわかっていること（2.1 系）

- メイン：`~/.claude/projects/<project>/<session>.jsonl`（`CLAUDE_CONFIG_DIR` があればその下）
- 子エージェント：`<session>/subagents/agent-<id>.jsonl` と `agent-<id>.meta.json`（`agentType`、`description`、`finished`）
- ターンの終わりは、`stop_reason: "end_turn"` の assistant 行か、`subtype: "stop_hook_summary"` の system 行
- ツール呼び出しは、始まってから 1〜2 秒遅れてログに書かれる
