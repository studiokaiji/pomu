// The words on screen, in Japanese and English.

export type Lang = "ja" | "en"

export interface Messages {
  sessions: (sessions: number, agents: number) => string
  noSessions: string
  noSessionsHint: string
  status: { running: string; thinking: string; waiting: string; waitingSub: string; done: string }
  details: string
  noTools: string
  keys: {
    select: string
    details: string
    close: string
    quit: string
    characters: string
    game: string
    list: string
    choose: string
    decide: string
    back: string
    guess: string
    again: string
    move: string
    open: string
    flag: string
  }
  /** The game panel's choice of games. */
  games: { title: string; choose: string; hitAndBlow: string; mines: string }
  game: {
    vs: (name: string) => string
    chooseMode: string
    modes: { normal: string; easy: string }
    modeDigits: (digits: number) => string
    secretPrompt: string
    secretHint: (name: string) => string
    number: string
    you: string
    guess: string
    yourNumber: string
    theirNumber: (name: string) => string
    thinking: (name: string) => string
    remaining: (count: number) => string
    invalid: { length: (digits: number) => string; repeat: string; "not-digit": string }
    won: (guesses: number) => string
    lost: (name: string, guesses: number) => string
  }
  mines: {
    name: string
    /** Mines minus flags. */
    left: (count: number) => string
    /** Before the first open. */
    hint: string
    won: (time: string) => string
    lost: string
  }
}

const ja: Messages = {
  sessions: (sessions, agents) => `${sessions} セッション · ${agents} エージェント`,
  noSessions: "動いているセッションはありません",
  noSessionsHint: "Claude Code で作業を始めると、ここに出ます",
  status: { running: "実行中", thinking: "考え中…", waiting: "入力待ち", waitingSub: "入力待ち", done: "完了" },
  details: "ツールの履歴",
  noTools: "まだツールを使っていません",
  keys: {
    select: "選択",
    details: "詳細",
    close: "閉じる",
    quit: "終了",
    characters: "キャラ",
    game: "ゲーム",
    list: "一覧",
    choose: "選ぶ",
    decide: "決定",
    back: "戻る",
    guess: "予想",
    again: "もう一回",
    move: "移動",
    open: "開く",
    flag: "旗",
  },
  games: { title: "ゲーム", choose: "遊ぶゲームを選んでください", hitAndBlow: "数字を当て合う", mines: "地雷をよけて開く" },
  game: {
    vs: (name) => `vs ${name}`,
    chooseMode: "モードを選んでください",
    modes: { normal: "ふつう", easy: "かんたん" },
    modeDigits: (digits) => `${digits}桁`,
    secretPrompt: "あなたの数字を決めてください",
    secretHint: (name) => `${name}が当てにきます`,
    number: "数字",
    you: "あなた",
    guess: "予想",
    yourNumber: "あなたの数字",
    theirNumber: (name) => `${name}の数字`,
    thinking: (name) => `${name}が考え中…`,
    remaining: (count) => `のこり ${count} 通り`,
    invalid: { length: (digits) => `${digits}桁にしてください`, repeat: "同じ数字は使えません", "not-digit": "数字だけ使えます" },
    won: (guesses) => `あなたの勝ち！ ${guesses} 回で当てました`,
    lost: (name, guesses) => `${name}の勝ち… ${guesses} 回で当てられました`,
  },
  mines: {
    name: "マインスイーパー",
    left: (count) => `地雷 ${count}`,
    hint: "最初に開くマスは必ず安全です",
    won: (time) => `クリア！ ${time}`,
    lost: "地雷を踏みました…",
  },
}

const en: Messages = {
  sessions: (sessions, agents) =>
    `${sessions} session${sessions === 1 ? "" : "s"} · ${agents} agent${agents === 1 ? "" : "s"}`,
  noSessions: "No active sessions",
  noSessionsHint: "Start working in Claude Code and it shows up here",
  status: { running: "running", thinking: "thinking…", waiting: "waiting for you", waitingSub: "waiting", done: "done" },
  details: "Tool history",
  noTools: "No tools used yet",
  keys: {
    select: "select",
    details: "details",
    close: "close",
    quit: "quit",
    characters: "characters",
    game: "game",
    list: "list",
    choose: "choose",
    decide: "ok",
    back: "back",
    guess: "guess",
    again: "again",
    move: "move",
    open: "open",
    flag: "flag",
  },
  games: { title: "Games", choose: "Pick a game", hitAndBlow: "Guess each other's number", mines: "Open every safe cell" },
  game: {
    vs: (name) => `vs ${name}`,
    chooseMode: "Pick a mode",
    modes: { normal: "Normal", easy: "Easy" },
    modeDigits: (digits) => `${digits} digits`,
    secretPrompt: "Pick your secret number",
    secretHint: (name) => `${name} will try to guess it`,
    number: "Number",
    you: "You",
    guess: "Guess",
    yourNumber: "Your number",
    theirNumber: (name) => `${name}'s number`,
    thinking: (name) => `${name} is thinking…`,
    remaining: (count) => `${count} left`,
    invalid: { length: (digits) => `Use ${digits} digits`, repeat: "No repeated digits", "not-digit": "Digits only" },
    won: (guesses) => `You win! ${guesses} guesses`,
    lost: (name, guesses) => `${name} wins… in ${guesses} guesses`,
  },
  mines: {
    name: "Minesweeper",
    left: (count) => `Mines ${count}`,
    hint: "Your first cell is always safe",
    won: (time) => `Cleared in ${time}!`,
    lost: "You hit a mine…",
  },
}

export const messages: Record<Lang, Messages> = { ja, en }

/** Japanese when the locale says so, English otherwise. */
export function langFromEnv(env: NodeJS.ProcessEnv = process.env): Lang {
  const locale = env.LC_ALL || env.LC_MESSAGES || env.LANG || ""
  return locale.toLowerCase().startsWith("ja") ? "ja" : "en"
}
