// The game panel: pick a game, then play it. Each game keeps its place when you go back to the
// choice or close the panel, and Minesweeper's clock runs only while its board is on screen.

import { widthOf, type Frame, type Key, type MouseButton, type Rect, type StyleInput } from "tui"
import { createMines, type MinesOptions } from "../game/mines-play.ts"
import { createPlay, digitsIn, type PlayInput, type PlayOptions } from "../game/play.ts"
import type { Messages } from "../i18n.ts"
import { MUTED, put } from "./draw.ts"
import { drawHeading, drawHitAndBlow, type Mascot, type ModeSpots } from "./game-panel.ts"
import { cellAt, drawMines, type BoardSpot } from "./mines-panel.ts"

export type GameName = "hit-and-blow" | "mines"

const GAMES: GameName[] = ["hit-and-blow", "mines"]

const MOVES: Partial<Record<Key["name"], [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

export interface GamesOptions {
  m: Messages
  /** Who you play Hit & Blow against: the character's name. */
  opponent: string
  now?: () => number
  /** Hit & Blow's random source and thinking time, for tests. */
  hitAndBlow?: PlayOptions
  /** Minesweeper's boards, for tests. */
  mines?: MinesOptions
}

const inside = (rect: Rect, x: number, y: number) =>
  x >= rect.x && x < rect.x + rect.columns && y >= rect.y && y < rect.y + rect.rows

const isChar = (key: Key, char: string) => key.name === "char" && key.text === char && !key.ctrl && !key.alt

function hitAndBlowInput(key: Key): PlayInput | null {
  if (key.name === "enter") return { kind: "enter" }
  if (key.name === "backspace") return { kind: "backspace" }
  if (key.name === "left") return { kind: "left" }
  if (key.name === "right") return { kind: "right" }
  if ((key.name === "char" || key.name === "paste") && digitsIn(key.text)) return { kind: "digits", text: key.text }
  return null
}

export function createGames(options: GamesOptions) {
  const { m, opponent } = options
  const now = options.now ?? Date.now
  const play = createPlay({ now, ...options.hitAndBlow })
  const mines = createMines({ now, ...options.mines })
  /** The game on screen, or null while you choose one. */
  let current: GameName | null = null
  let choice: GameName = "hit-and-blow"
  let shown = false
  // Where the last frame put what a click acts on.
  let choiceSpots: { game: GameName; rect: Rect }[] = []
  let modeSpots: ModeSpots = []
  let board: BoardSpot | null = null

  function sync() {
    mines.show(shown && current === "mines")
  }

  function start(game: GameName) {
    choice = game
    current = game
    sync()
  }

  function minesKeys(key: Key): boolean {
    const move = MOVES[key.name]
    if (move) mines.input({ kind: "move", dx: move[0], dy: move[1] })
    // A terminal sends the space bar as a " "; a test's `press("space")` names it.
    else if (key.base === "space" && !key.ctrl && !key.alt) mines.input({ kind: "open" })
    else if (isChar(key, "f") || isChar(key, "F")) mines.input({ kind: "flag" })
    else if (key.name === "enter") mines.input({ kind: "enter" })
    else return false
    return true
  }

  function drawChoice(frame: Frame, area: Rect, mascot?: Mascot) {
    const body = drawHeading(frame, area, m.games.title, "", "idle", mascot)
    put(frame, body.x, body.y + 2, body.columns, m.games.choose)
    const names: Record<GameName, string> = { "hit-and-blow": "Hit & Blow", mines: m.mines.name }
    const about: Record<GameName, string> = { "hit-and-blow": m.games.hitAndBlow, mines: m.games.mines }
    const label = Math.max(...GAMES.map((game) => widthOf(names[game]))) + 2
    choiceSpots = GAMES.map((game, index) => {
      const y = body.y + 4 + index * 3
      const name = ` ${names[game]}${" ".repeat(label - 1 - widthOf(names[game]))}`
      const style: StyleInput = game === choice ? { inverse: true, bold: true } : { bold: true }
      put(frame, body.x, y, body.columns, name, style)
      put(frame, body.x + 2, y + 1, body.columns - 2, about[game], MUTED)
      return { game, rect: { x: body.x, y, columns: body.columns, rows: 2 } }
    })
  }

  return {
    /** Takes a key while the panel has the keys; false when it's not the game's. */
    keys(key: Key): boolean {
      if (current === null) {
        const move = MOVES[key.name]
        if (move) {
          const index = GAMES.indexOf(choice) + move[0] + move[1]
          choice = GAMES[Math.max(0, Math.min(GAMES.length - 1, index))]!
          return true
        }
        if (key.name === "enter") {
          start(choice)
          return true
        }
        return false
      }
      if (key.name === "escape") {
        // Back to the choice; the game waits where it was.
        current = null
        sync()
        return true
      }
      if (current === "mines") return minesKeys(key)
      const input = hitAndBlowInput(key)
      if (!input) return false
      play.input(input)
      return true
    },

    /** A click at a cell of the screen; true when it was on something of the game's. */
    click(x: number, y: number, button: MouseButton): boolean {
      if (button !== "left" && button !== "right") return false
      if (current === null) {
        const spot = choiceSpots.find((spot) => inside(spot.rect, x, y))
        if (!spot || button !== "left") return false
        start(spot.game)
        return true
      }
      if (current === "hit-and-blow") {
        const spot = modeSpots.find((spot) => inside(spot.rect, x, y))
        const view = play.view()
        if (!spot || button !== "left" || view.phase !== "mode") return false
        if (view.mode !== spot.mode) play.input({ kind: "right" })
        play.input({ kind: "enter" })
        return true
      }
      const cell = board && cellAt(board, x, y)
      if (!cell) return false
      mines.input({ kind: "click", x: cell.x, y: cell.y, button })
      return true
    },

    /** The keys the game takes now, for the footer. */
    footer(): [string, string][] {
      if (current === null) return [["↑↓", m.keys.choose], ["enter", m.keys.decide]]
      const back: [string, string] = ["esc", m.keys.back]
      if (current === "mines") {
        const { status } = mines.view().board
        if (status === "won" || status === "lost") return [["enter", m.keys.again], back]
        return [["↑↓←→", m.keys.move], ["space", m.keys.open], ["f", m.keys.flag], back]
      }
      const game = play.view()
      if (game.phase === "mode") return [["←→", m.keys.choose], ["enter", m.keys.decide], back]
      if (game.phase === "play" && game.game.winner) return [["enter", m.keys.again], back]
      if (game.phase === "play" && game.thinking) return [back]
      return [["0-9", game.phase === "secret" ? m.game.number : m.keys.guess], ["enter", m.keys.decide], back]
    },

    /** Draws the panel; `focused` when it has the keys, which shows Minesweeper's cursor. */
    draw(frame: Frame, area: Rect, spinner: string, focused: boolean, mascot?: Mascot) {
      choiceSpots = []
      modeSpots = []
      board = null
      if (current === null) drawChoice(frame, area, mascot)
      else if (current === "hit-and-blow") modeSpots = drawHitAndBlow(frame, area, play.view(), m, opponent, spinner, mascot)
      else board = drawMines(frame, area, mines.view(), m, focused, mascot)
    },

    /** Whether the panel is open, which is when Minesweeper's clock may run. */
    show(visible: boolean) {
      shown = visible
      sync()
    },

    /** Lets the Hit & Blow CPU guess once it has thought long enough; true when it did. */
    tick: () => play.tick(),

    /** Whether something in the panel moves: the CPU thinking, or the clock. */
    busy: () => shown && ((current === "hit-and-blow" && play.thinking()) || mines.running()),
  }
}

export type Games = ReturnType<typeof createGames>
