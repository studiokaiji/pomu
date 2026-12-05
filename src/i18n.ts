// The words on screen, in Japanese and English.

export type Lang = "ja" | "en"

export interface Messages {
  sessions: (sessions: number, agents: number) => string
  noSessions: string
  noSessionsHint: string
  status: { running: string; thinking: string; waiting: string; waitingSub: string; done: string }
  details: string
  noTools: string
  keys: { select: string; details: string; close: string; quit: string }
}

const ja: Messages = {
  sessions: (sessions, agents) => `${sessions} セッション · ${agents} エージェント`,
  noSessions: "動いているセッションはありません",
  noSessionsHint: "Claude Code で作業を始めると、ここに出ます",
  status: { running: "実行中", thinking: "考え中…", waiting: "入力待ち", waitingSub: "入力待ち", done: "完了" },
  details: "ツールの履歴",
  noTools: "まだツールを使っていません",
  keys: { select: "選択", details: "詳細", close: "閉じる", quit: "終了" },
}

const en: Messages = {
  sessions: (sessions, agents) =>
    `${sessions} session${sessions === 1 ? "" : "s"} · ${agents} agent${agents === 1 ? "" : "s"}`,
  noSessions: "No active sessions",
  noSessionsHint: "Start working in Claude Code and it shows up here",
  status: { running: "running", thinking: "thinking…", waiting: "waiting for you", waitingSub: "waiting", done: "done" },
  details: "Tool history",
  noTools: "No tools used yet",
  keys: { select: "select", details: "details", close: "close", quit: "quit" },
}

export const messages: Record<Lang, Messages> = { ja, en }

/** Japanese when the locale says so, English otherwise. */
export function langFromEnv(env: NodeJS.ProcessEnv = process.env): Lang {
  const locale = env.LC_ALL || env.LC_MESSAGES || env.LANG || ""
  return locale.toLowerCase().startsWith("ja") ? "ja" : "en"
}
