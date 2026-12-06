// The Minesweeper board in the game panel: the cells, the cursor while the panel has the keys, the
// mines left and the time, and how the game ended.

import { text, type Frame, type Rect, type StyleInput } from "tui"
import { clock } from "../format.ts"
import type { MinesView } from "../game/mines-play.ts"
import type { Cell } from "../game/minesweeper.ts"
import type { Messages } from "../i18n.ts"
import type { SpriteStatus } from "../sprite/index.ts"
import { MUTED, put } from "./draw.ts"
import { drawHeading, LOSE, WIN, type Mascot } from "./game-panel.ts"

/** Columns from one cell to the next: its mark, then a space the cursor's brackets can use. */
const PITCH = 2

/** Columns the info beside the board needs, on a screen too short to put it above. */
const BESIDE = 18

const CURSOR: StyleInput = { fg: 3, bold: true }

// The usual colors: 1 blue, 2 green, 3 red, then magenta, yellow, cyan.
const NUMBER: StyleInput[] = [{}, { fg: 4 }, { fg: 2 }, { fg: 1 }, { fg: 5 }, { fg: 3 }, { fg: 6 }, {}, {}]

function look(cell: Cell): [string, StyleInput] {
  if (cell.exploded) return ["*", { bg: 1, bold: true }]
  if (cell.wrongFlag) return ["×", { fg: 1, bold: true }]
  if (cell.flag) return ["⚑", { fg: 1, bold: true }]
  if (cell.mine) return ["*", { bold: true }]
  if (!cell.open) return ["■", {}]
  if (cell.count === 0) return ["·", MUTED]
  return [String(cell.count), { ...NUMBER[cell.count], bold: true }]
}

/** The character hops when you clear the board, and closes its eyes when you hit a mine. */
function moodOf(view: MinesView): SpriteStatus {
  if (view.board.status === "won") return "running"
  if (view.board.status === "lost") return "done"
  return "idle"
}

function outcome(view: MinesView, m: Messages): [string, StyleInput] {
  switch (view.board.status) {
    case "ready":
      return [m.mines.hint, MUTED]
    case "playing":
      return ["", {}]
    case "won":
      return [m.mines.won(clock(view.elapsed)), WIN]
    case "lost":
      return [m.mines.lost, LOSE]
  }
}

/** Where the board was drawn: the top left cell's mark is at `x`, `y`. */
export interface BoardSpot {
  x: number
  y: number
  width: number
  height: number
}

/** The cell under a column and row of the screen, if any. */
export function cellAt(spot: BoardSpot, x: number, y: number): { x: number; y: number } | null {
  const column = Math.floor((x - spot.x) / PITCH)
  const row = y - spot.y
  if (x < spot.x || column >= spot.width || row < 0 || row >= spot.height) return null
  return { x: column, y: row }
}

function drawBoard(frame: Frame, area: Rect, spot: BoardSpot, view: MinesView, focused: boolean) {
  const bottom = area.y + area.rows
  view.board.cells.forEach((row, y) => {
    if (spot.y + y >= bottom) return
    row.forEach((cell, x) => {
      const [mark, style] = look(cell)
      text(frame, spot.x + x * PITCH, spot.y + y, mark, style)
    })
  })
  const { status } = view.board
  const { x, y } = view.cursor
  if (focused && (status === "ready" || status === "playing") && spot.y + y < bottom) {
    text(frame, spot.x + x * PITCH - 1, spot.y + y, "[", CURSOR)
    text(frame, spot.x + x * PITCH + 1, spot.y + y, "]", CURSOR)
  }
}

/**
 * Draws the game: the heading, the board, and how it went under the board; or, on a screen too short
 * for that but wide, the board with the rest beside it. Returns where the board is, for clicks.
 */
export function drawMines(frame: Frame, area: Rect, view: MinesView, m: Messages, focused: boolean, mascot?: Mascot): BoardSpot {
  const { width, height } = view.board
  const boardColumns = width * PITCH + 1
  const status = `${m.mines.left(view.board.flagsLeft)}  ${clock(view.elapsed)}`
  const [message, messageStyle] = outcome(view, m)
  const bottom = area.y + area.rows

  if (area.rows >= height + 3 || area.columns < boardColumns + 2 + BESIDE) {
    const body = drawHeading(frame, area, m.mines.name, status, moodOf(view), mascot)
    const spot = { x: body.x + 1, y: body.y + 2, width, height }
    drawBoard(frame, area, spot, view, focused)
    // A blank line between the board and the message when there's room for one.
    const y = spot.y + height + (spot.y + height + 1 < bottom ? 1 : 0)
    if (y < bottom) put(frame, area.x, y, area.columns, message, messageStyle)
    return spot
  }

  const spot = { x: area.x + 1, y: area.y, width, height }
  drawBoard(frame, area, spot, view, focused)
  const x = area.x + boardColumns + 2
  const room = area.x + area.columns - x
  put(frame, x, area.y, room, m.mines.name, { bold: true })
  put(frame, x, area.y + 1, room, m.mines.left(view.board.flagsLeft), MUTED)
  put(frame, x, area.y + 2, room, clock(view.elapsed), MUTED)
  // How it went, under the info.
  if (area.rows > 4) put(frame, x, area.y + 4, room, message, messageStyle)
  return spot
}
