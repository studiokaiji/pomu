import assert from "node:assert/strict"
import { test } from "node:test"
import { createMines } from "../src/game/mines-play.ts"
import { startMinesweeperForTest } from "../src/game/minesweeper.ts"
import { mulberry32 } from "../src/game/random.ts"

// Mines at the corners of a 4 by 4 board: the middle four are 1s, the edges between are 1s, and
// nothing is 0, so every open is one cell.
const CORNERS = ["*..*", "....", "....", "*..*"]

function board(rows: string[]) {
  return () => {
    const started = startMinesweeperForTest(rows)
    assert.ok(started.ok)
    return started.game
  }
}

function minesWith(rows: string[]) {
  let time = 0
  const mines = createMines({ now: () => time, start: board(rows) })
  return {
    mines,
    wait(ms: number) {
      time += ms
    },
  }
}

test("the cursor starts in the middle and stops at the edges", () => {
  const mines = createMines({ random: mulberry32(1) })
  assert.deepEqual(mines.view().cursor, { x: 4, y: 4 })
  assert.equal(mines.input({ kind: "move", dx: -1, dy: 0 }), true)
  for (let step = 0; step < 10; step++) mines.input({ kind: "move", dx: 0, dy: -1 })
  assert.deepEqual(mines.view().cursor, { x: 3, y: 0 })
  assert.equal(mines.input({ kind: "move", dx: 0, dy: -1 }), false, "already at the top")
})

test("space opens at the cursor, safely the first time, and f flags", () => {
  const mines = createMines({ random: mulberry32(7) })
  assert.equal(mines.input({ kind: "open" }), true)
  const { board, cursor } = mines.view()
  assert.equal(board.status === "playing" || board.status === "won", true)
  assert.equal(board.cells[cursor.y]![cursor.x]!.open, true)

  // Flag a cell that's still closed, then take the flag off.
  const closed = board.cells.flatMap((row, y) => row.map((cell, x) => ({ cell, x, y }))).find(({ cell }) => !cell.open)!
  mines.input({ kind: "click", x: closed.x, y: closed.y, button: "right" })
  assert.equal(mines.view().board.cells[closed.y]![closed.x]!.flag, true)
  assert.deepEqual(mines.view().cursor, { x: closed.x, y: closed.y }, "a click moves the cursor")
  assert.equal(mines.view().board.flagsLeft, 9)
  mines.input({ kind: "flag" })
  assert.equal(mines.view().board.cells[closed.y]![closed.x]!.flag, false)
})

test("space on a number opens the rest around it once its mines are flagged", () => {
  const { mines } = minesWith(CORNERS)
  mines.input({ kind: "click", x: 1, y: 1, button: "left" })
  assert.equal(mines.view().board.cells[1]![1]!.count, 1)
  // Nothing to do yet: the mine next to it has no flag.
  assert.equal(mines.input({ kind: "open" }), false)
  mines.input({ kind: "click", x: 0, y: 0, button: "right" })
  mines.input({ kind: "click", x: 1, y: 1, button: "left" })
  const { cells } = mines.view().board
  assert.deepEqual(
    [cells[0]![1]!.open, cells[1]![0]!.open, cells[2]![2]!.open, cells[2]![0]!.open],
    [true, true, true, true],
  )
})

test("the clock runs from the first open, only while the board is shown, and stops at the end", () => {
  const { mines, wait } = minesWith(CORNERS)
  mines.show(true)
  wait(5000)
  assert.equal(mines.view().elapsed, 0, "not before the first open")
  assert.equal(mines.running(), false)

  mines.input({ kind: "click", x: 1, y: 1, button: "left" })
  assert.equal(mines.running(), true)
  wait(3000)
  mines.show(false)
  wait(60_000)
  assert.equal(mines.view().elapsed, 3000, "hidden time doesn't count")
  mines.show(true)
  wait(2000)
  assert.equal(mines.view().elapsed, 5000)

  mines.input({ kind: "click", x: 0, y: 0, button: "left" })
  assert.equal(mines.view().board.status, "lost")
  assert.equal(mines.running(), false)
  wait(4000)
  assert.equal(mines.view().elapsed, 5000, "stopped when the game ended")
})

test("once the game is over only enter does anything, and it starts a new board", () => {
  const { mines } = minesWith(CORNERS)
  mines.show(true)
  mines.input({ kind: "click", x: 3, y: 3, button: "left" })
  assert.equal(mines.view().board.status, "lost")
  assert.equal(mines.input({ kind: "move", dx: -1, dy: 0 }), false)
  assert.equal(mines.input({ kind: "open" }), false)
  assert.equal(mines.input({ kind: "click", x: 1, y: 1, button: "left" }), false)

  assert.equal(mines.input({ kind: "enter" }), true)
  const { board, elapsed } = mines.view()
  assert.equal(board.status, "ready")
  assert.equal(board.opened, 0)
  assert.equal(elapsed, 0)
})

test("enter opens like space while the game is on", () => {
  const { mines } = minesWith(CORNERS)
  mines.input({ kind: "move", dx: 0, dy: -1 })
  mines.input({ kind: "enter" })
  const { board, cursor } = mines.view()
  assert.deepEqual(cursor, { x: 2, y: 1 })
  assert.equal(board.cells[1]![2]!.open, true)
})
