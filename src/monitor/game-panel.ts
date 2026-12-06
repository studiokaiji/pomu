// The Hit & Blow panel beside (or below) the agent list: the mode choice, your secret, both sides'
// guesses, and who won. Also the heading every game in the panel shares: the character and a title.

import type { Frame, Rect, StyleInput } from "tui"
import type { InvalidReason } from "../game/code.ts"
import type { Attempt } from "../game/game.ts"
import { MODES, type Mode, type PlayView } from "../game/play.ts"
import type { Messages } from "../i18n.ts"
import type { SpriteStatus } from "../sprite/index.ts"
import { MUTED, put } from "./draw.ts"

const ERROR: StyleInput = { fg: 1 }
export const WIN: StyleInput = { fg: 2, bold: true }
export const LOSE: StyleInput = { fg: 5, bold: true }

function slots(input: string, digits: number): string {
  return input + "_".repeat(Math.max(0, digits - input.length))
}

function attemptText(attempt: Attempt): string {
  return `${attempt.guess}  ${attempt.hit}H ${attempt.blow}B`
}

function invalidText(error: InvalidReason | null, digits: number, m: Messages): string {
  if (!error) return ""
  return error === "length" ? m.game.invalid.length(digits) : m.game.invalid[error]
}

/** Where each mode was drawn, for clicks. */
export type ModeSpots = { mode: Mode; rect: Rect }[]

function drawModes(frame: Frame, area: Rect, mode: Mode, m: Messages): ModeSpots {
  put(frame, area.x, area.y + 2, area.columns, m.game.chooseMode)
  const spots: ModeSpots = []
  let x = area.x
  for (const option of ["normal", "easy"] as const) {
    const label = ` ${m.game.modes[option]} ${m.game.modeDigits(MODES[option].digits)} `
    const style: StyleInput = option === mode ? { inverse: true, bold: true } : MUTED
    const end = put(frame, x, area.y + 4, area.x + area.columns - x, label, style)
    spots.push({ mode: option, rect: { x, y: area.y + 4, columns: end - x, rows: 1 } })
    x = end + 2
  }
  return spots
}

function drawSecret(frame: Frame, area: Rect, view: Extract<PlayView, { phase: "secret" }>, m: Messages, opponent: string) {
  put(frame, area.x, area.y + 2, area.columns, m.game.secretPrompt, { bold: true })
  put(frame, area.x, area.y + 3, area.columns, m.game.secretHint(opponent), MUTED)
  put(frame, area.x, area.y + 5, area.columns, `${m.game.number} › ${slots(view.input, view.digits)}`, { bold: true })
  put(frame, area.x, area.y + 6, area.columns, invalidText(view.error, view.digits, m), ERROR)
}

function drawPlay(frame: Frame, area: Rect, view: Extract<PlayView, { phase: "play" }>, m: Messages, opponent: string, spinner: string) {
  const { game } = view
  const half = Math.floor(area.columns / 2)
  const right = area.x + half
  put(frame, area.x, area.y + 2, half - 1, m.game.you, { bold: true })
  put(frame, right, area.y + 2, area.columns - half, opponent, { bold: true })

  // The newest guesses that fit, above the three lines at the bottom.
  const bottom = area.y + area.rows - 3
  const first = area.y + 3
  // A blank line above the bottom three when there's room for it.
  const room = Math.max(1, bottom - first - (area.rows >= 12 ? 1 : 0))
  const total = Math.max(game.playerAttempts.length, game.cpuAttempts.length)
  const start = Math.max(0, total - room)
  for (let index = start; index < total; index++) {
    const y = first + index - start
    const mine = game.playerAttempts[index]
    const theirs = game.cpuAttempts[index]
    if (mine) put(frame, area.x, y, half - 1, attemptText(mine), mine.hit === game.digits ? WIN : {})
    if (theirs) put(frame, right, y, area.columns - half, attemptText(theirs), theirs.hit === game.digits ? LOSE : {})
  }

  if (game.winner) {
    const message =
      game.winner === "player"
        ? m.game.won(game.playerAttempts.length)
        : m.game.lost(opponent, game.cpuAttempts.length)
    put(frame, area.x, bottom, area.columns, message, game.winner === "player" ? WIN : LOSE)
    put(frame, area.x, bottom + 1, area.columns, `${m.game.theirNumber(opponent)}  ${game.cpuSecret}`)
  } else if (view.thinking) {
    const at = put(frame, area.x, bottom, area.columns, `${spinner} ${m.game.thinking(opponent)}`, { fg: 3 })
    put(frame, at + 2, bottom, area.x + area.columns - at - 2, m.game.remaining(game.cpuRemaining), MUTED)
  } else {
    put(frame, area.x, bottom, area.columns, `${m.game.guess} › ${slots(view.input, view.digits)}`, { bold: true })
    put(frame, area.x, bottom + 1, area.columns, invalidText(view.error, view.digits, m), ERROR)
  }
  put(frame, area.x, bottom + 2, area.columns, `${m.game.yourNumber}  ${game.playerSecret}`, MUTED)
}

/** Your opponent, drawn by the screen: how big it is, and how to draw it in a pose. */
export interface Mascot {
  columns: number
  rows: number
  draw: (x: number, y: number, status: SpriteStatus) => void
}

/** Whether there's room for the character above a game: it takes this many rows. */
export const MASCOT_ROOM = 16

/**
 * The title, and a line under it, with the character to their left when there's room; on one line
 * when there isn't. Returns where the game goes: its first line is `y + 2` either way.
 */
export function drawHeading(frame: Frame, area: Rect, title: string, subtitle: string, mood: SpriteStatus, mascot?: Mascot): Rect {
  if (mascot && area.rows >= MASCOT_ROOM) {
    mascot.draw(area.x, area.y, mood)
    const x = area.x + mascot.columns + 1
    put(frame, x, area.y + 2, area.x + area.columns - x, title, { bold: true })
    put(frame, x, area.y + 3, area.x + area.columns - x, subtitle, MUTED)
    const shift = mascot.rows - 1
    return { ...area, y: area.y + shift, rows: area.rows - shift }
  }
  const at = put(frame, area.x, area.y, area.columns, title, { bold: true })
  put(frame, at + 2, area.y, area.x + area.columns - at - 2, subtitle, MUTED)
  return area
}

/** How the opponent looks: thinking while it thinks, hopping when it wins. */
function moodOf(view: PlayView): SpriteStatus {
  if (view.phase !== "play") return "idle"
  if (view.game.winner === "cpu") return "running"
  if (view.game.winner === "player") return "done"
  return view.thinking ? "thinking" : "idle"
}

/** Draws a game of Hit & Blow; returns where the modes are while you choose one. */
export function drawHitAndBlow(
  frame: Frame,
  area: Rect,
  view: PlayView,
  m: Messages,
  opponent: string,
  spinner: string,
  mascot?: Mascot,
): ModeSpots {
  const body = drawHeading(frame, area, "Hit & Blow", m.game.vs(opponent), moodOf(view), mascot)
  if (view.phase === "mode") return drawModes(frame, body, view.mode, m)
  if (view.phase === "secret") drawSecret(frame, body, view, m, opponent)
  else drawPlay(frame, body, view, m, opponent, spinner)
  return []
}
