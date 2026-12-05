// Minesweeper rules, with no screen and no clock. The mines are placed at the first open, away
// from that cell, so the first open is always safe. Nothing here throws: a move that can't be made
// returns an error and changes nothing, and a move that has no effect says so with `changed: false`.

import { randomInt, type Random } from "./random.ts"

export const DEFAULT_WIDTH = 9
export const DEFAULT_HEIGHT = 9
export const DEFAULT_MINES = 10

/** The smallest and largest width or height. */
export const MIN_SIDE = 2
export const MAX_SIDE = 30

export interface MinesweeperOptions {
  /** 9 by default. */
  width?: number
  /** 9 by default. */
  height?: number
  /** 10 by default. */
  mines?: number
  /** Used to place the mines. `Math.random` by default. */
  random?: Random
}

/** `ready` until the first open, `playing` after it, then `won` or `lost`. */
export type Status = "ready" | "playing" | "won" | "lost"

/** One cell as the screen sees it. */
export interface Cell {
  /** A safe cell that has been opened. A mine is never open; see `mine` and `exploded`. */
  open: boolean
  flag: boolean
  /** How many of the 8 neighbors are mines; 0 unless the cell is open. */
  count: number
  /** Shown only once the game is over; always false before that. */
  mine: boolean
  /** A mine that was opened, which lost the game. */
  exploded: boolean
  /** A flag on a cell with no mine, after a loss. */
  wrongFlag: boolean
}

/** A snapshot of the game as plain data. Changing it doesn't change the game. */
export interface MinesweeperState {
  width: number
  height: number
  mines: number
  status: Status
  /** Mines minus flags; below zero when there are more flags than mines. */
  flagsLeft: number
  /** How many cells are open. */
  opened: number
  /** Row by row: `cells[y][x]`. */
  cells: Cell[][]
}

/**
 * A board that can't be made: `field` is not a whole number from `min` to `max`.
 * - `width`, `height`: 2 to 30
 * - `mines`: 1 to one less than the number of cells
 */
export interface StartError {
  kind: "invalid-size"
  field: "width" | "height" | "mines"
  min: number
  max: number
}

export type StartResult = { ok: true; game: Minesweeper } | { ok: false; error: StartError }

/**
 * - `out-of-bounds`: there is no cell at x, y
 * - `game-over`: the game is already won or lost
 */
export type MoveError = { kind: "out-of-bounds" } | { kind: "game-over" }

export type MoveResult = { ok: true; changed: boolean; state: MinesweeperState } | { ok: false; error: MoveError }

export interface Minesweeper {
  state(): MinesweeperState
  /** Opens a cell. One with no mines around it opens its neighbors too. The first open places the mines. */
  open(x: number, y: number): MoveResult
  /** Puts a flag on a cell that isn't open, or takes it off. */
  toggleFlag(x: number, y: number): MoveResult
  /** On an open number with as many flags around it, opens the rest of its neighbors. */
  chord(x: number, y: number): MoveResult
}

/** A cell as the game keeps it. */
interface Square {
  mine: boolean
  open: boolean
  flag: boolean
  exploded: boolean
  count: number
  around: Square[]
}

export function startMinesweeper(options: MinesweeperOptions = {}): StartResult {
  const width = options.width ?? DEFAULT_WIDTH
  const height = options.height ?? DEFAULT_HEIGHT
  const mines = options.mines ?? DEFAULT_MINES
  const error = checkSize(width, height, mines)
  if (error) return { ok: false, error }
  return { ok: true, game: createGame(width, height, mines, options.random ?? Math.random, null) }
}

/** The rows aren't all the same length, or have something other than `*` and `.`. */
export type LayoutError = StartError | { kind: "invalid-layout" }

/**
 * For tests only: a board with a mine on each `*` and none on each `.`, one string per row. The
 * mines are there from the start, so the first open is not kept safe.
 */
export function startMinesweeperForTest(
  rows: string[],
): { ok: true; game: Minesweeper } | { ok: false; error: LayoutError } {
  const width = rows[0]?.length ?? 0
  if (rows.some((row) => row.length !== width || !/^[*.]*$/.test(row))) {
    return { ok: false, error: { kind: "invalid-layout" } }
  }
  const layout = [...rows.join("")].map((char) => char === "*")
  const mines = layout.filter(Boolean).length
  const error = checkSize(width, rows.length, mines)
  if (error) return { ok: false, error }
  return { ok: true, game: createGame(width, rows.length, mines, Math.random, layout) }
}

const isWhole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max

function checkSize(width: number, height: number, mines: number): StartError | null {
  if (!isWhole(width, MIN_SIDE, MAX_SIDE)) return { kind: "invalid-size", field: "width", min: MIN_SIDE, max: MAX_SIDE }
  if (!isWhole(height, MIN_SIDE, MAX_SIDE)) return { kind: "invalid-size", field: "height", min: MIN_SIDE, max: MAX_SIDE }
  const most = width * height - 1
  if (!isWhole(mines, 1, most)) return { kind: "invalid-size", field: "mines", min: 1, max: most }
  return null
}

/** `n` items from `pool` at random. */
function pick<T>(pool: readonly T[], n: number, random: Random): T[] {
  const left = [...pool]
  const picked: T[] = []
  for (let i = 0; i < n && left.length > 0; i++) picked.push(...left.splice(randomInt(random, left.length), 1))
  return picked
}

function createGame(width: number, height: number, mines: number, random: Random, layout: boolean[] | null): Minesweeper {
  const board: Square[] = []
  for (let i = 0; i < width * height; i++) {
    board.push({ mine: layout?.[i] ?? false, open: false, flag: false, exploded: false, count: 0, around: [] })
  }

  function at(x: number, y: number): Square | undefined {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height) return undefined
    return board[y * width + x]
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const square = at(x, y)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const next = at(x + dx, y + dy)
          if (square && next && next !== square) square.around.push(next)
        }
      }
    }
  }

  let status: Status = "ready"
  let placed = false

  function countMines() {
    for (const square of board) square.count = square.around.filter((next) => next.mine).length
    placed = true
  }

  // Away from the first cell while there is room, next to it only when there isn't, never on it.
  function placeMines(first: Square) {
    const far = board.filter((square) => square !== first && !first.around.includes(square))
    const fromFar = Math.min(mines, far.length)
    for (const square of [...pick(far, fromFar, random), ...pick(first.around, mines - fromFar, random)]) {
      square.mine = true
    }
    countMines()
  }

  if (layout) countMines()

  /** Opens a safe cell, and the neighbors of each one with no mines around it. */
  function flood(start: Square) {
    const stack = [start]
    for (let square = stack.pop(); square; square = stack.pop()) {
      if (square.open || square.flag || square.mine) continue
      square.open = true
      if (square.count === 0) stack.push(...square.around)
    }
  }

  /** Opens cells that aren't open or flagged; any mine among them loses the game. */
  function reveal(targets: Square[]) {
    const hits = targets.filter((square) => square.mine)
    for (const square of targets) flood(square)
    if (hits.length > 0) {
      for (const square of hits) square.exploded = true
      status = "lost"
    } else if (board.every((square) => square.mine || square.open)) {
      for (const square of board) if (square.mine) square.flag = true
      status = "won"
    }
  }

  function state(): MinesweeperState {
    const over = status === "won" || status === "lost"
    const cell = (square: Square): Cell => ({
      open: square.open,
      flag: square.flag,
      count: square.open ? square.count : 0,
      mine: over && square.mine,
      exploded: square.exploded,
      wrongFlag: status === "lost" && square.flag && !square.mine,
    })
    const cells: Cell[][] = []
    for (let y = 0; y < height; y++) cells.push(board.slice(y * width, (y + 1) * width).map(cell))
    return {
      width,
      height,
      mines,
      status,
      flagsLeft: mines - board.filter((square) => square.flag).length,
      opened: board.filter((square) => square.open).length,
      cells,
    }
  }

  type Found = { ok: true; square: Square } | { ok: false; error: MoveError }

  function find(x: number, y: number): Found {
    if (status === "won" || status === "lost") return { ok: false, error: { kind: "game-over" } }
    const square = at(x, y)
    if (!square) return { ok: false, error: { kind: "out-of-bounds" } }
    return { ok: true, square }
  }

  const done = (changed: boolean): MoveResult => ({ ok: true, changed, state: state() })

  return {
    state,
    open(x, y) {
      const found = find(x, y)
      if (!found.ok) return found
      const { square } = found
      if (square.open || square.flag) return done(false)
      if (!placed) placeMines(square)
      status = "playing"
      reveal([square])
      return done(true)
    },
    toggleFlag(x, y) {
      const found = find(x, y)
      if (!found.ok) return found
      const { square } = found
      if (square.open) return done(false)
      square.flag = !square.flag
      return done(true)
    },
    chord(x, y) {
      const found = find(x, y)
      if (!found.ok) return found
      const { square } = found
      if (!square.open) return done(false)
      const flags = square.around.filter((next) => next.flag).length
      const targets = square.around.filter((next) => !next.open && !next.flag)
      if (flags !== square.count || targets.length === 0) return done(false)
      reveal(targets)
      return done(true)
    },
  }
}
