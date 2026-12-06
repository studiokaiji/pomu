// A game of Minesweeper as the screen plays it: a cursor to move, a clock that runs only while the
// board is on screen (so checking on an agent costs no time), and a new board after each game.
// Plain data out; nothing here draws or reads the clock on its own.

import { startMinesweeper, type Minesweeper, type MinesweeperState } from "./minesweeper.ts"
import type { Random } from "./random.ts"

export type MinesInput =
  | { kind: "move"; dx: number; dy: number }
  /** At the cursor: opens a cell, or the rest of the cells around a number. */
  | { kind: "open" }
  | { kind: "flag" }
  /** Opens like `open` while playing; starts a new board once the game is over. */
  | { kind: "enter" }
  /** A click on a cell: the cursor goes there, then the left button opens and the right one flags. */
  | { kind: "click"; x: number; y: number; button: "left" | "right" }

export interface MinesView {
  board: MinesweeperState
  cursor: { x: number; y: number }
  /** How long this board has been played, in ms, counting only while it was on screen. */
  elapsed: number
}

export interface MinesOptions {
  random?: Random
  now?: () => number
  /** Makes each new board; the default 9 by 9 with 10 mines, placed with `random`. For tests. */
  start?: () => Minesweeper
}

const over = (state: MinesweeperState) => state.status === "won" || state.status === "lost"

export function createMines(options: MinesOptions = {}) {
  const now = options.now ?? Date.now
  const random = options.random ?? Math.random

  function newBoard(): Minesweeper {
    if (options.start) return options.start()
    const started = startMinesweeper({ random })
    // The default board is always a valid one.
    if (!started.ok) throw new Error(`can't start Minesweeper: ${started.error.field}`)
    return started.game
  }

  let game = newBoard()
  const { width, height } = game.state()
  let cursor = { x: Math.floor(width / 2), y: Math.floor(height / 2) }
  // The clock: time already counted, and when it last started while it runs.
  let spent = 0
  let since: number | null = null
  let shown = false

  /** Starts or stops the clock: it runs while the board is on screen and the game is on. */
  function sync() {
    const run = shown && game.state().status === "playing"
    if (run && since === null) since = now()
    if (!run && since !== null) {
      spent += now() - since
      since = null
    }
  }

  function act(x: number, y: number, kind: "open" | "flag"): boolean {
    const state = game.state()
    if (over(state)) return false
    const result = kind === "flag" ? game.toggleFlag(x, y) : state.cells[y]?.[x]?.open ? game.chord(x, y) : game.open(x, y)
    sync()
    return result.ok && result.changed
  }

  function restart() {
    game = newBoard()
    spent = 0
    since = null
    sync()
  }

  return {
    /** Takes a key or a click; true when anything changed. */
    input(key: MinesInput): boolean {
      const ended = over(game.state())
      switch (key.kind) {
        case "move": {
          if (ended) return false
          const x = Math.max(0, Math.min(width - 1, cursor.x + key.dx))
          const y = Math.max(0, Math.min(height - 1, cursor.y + key.dy))
          if (x === cursor.x && y === cursor.y) return false
          cursor = { x, y }
          return true
        }
        case "open":
          return act(cursor.x, cursor.y, "open")
        case "flag":
          return act(cursor.x, cursor.y, "flag")
        case "enter":
          if (!ended) return act(cursor.x, cursor.y, "open")
          restart()
          return true
        case "click": {
          if (ended || key.x < 0 || key.y < 0 || key.x >= width || key.y >= height) return false
          cursor = { x: key.x, y: key.y }
          act(key.x, key.y, key.button === "left" ? "open" : "flag")
          return true
        }
      }
    },

    /** Whether the board is on screen, which is when the clock may run. */
    show(visible: boolean) {
      shown = visible
      sync()
    },

    /** Whether the clock is running, so the screen keeps drawing it. */
    running: () => since !== null,

    view(): MinesView {
      return { board: game.state(), cursor, elapsed: spent + (since === null ? 0 : now() - since) }
    },
  }
}

export type Mines = ReturnType<typeof createMines>
