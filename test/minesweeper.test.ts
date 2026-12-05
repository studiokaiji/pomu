import assert from "node:assert/strict"
import { test } from "node:test"
import {
  startMinesweeper,
  startMinesweeperForTest,
  type Cell,
  type Minesweeper,
  type MinesweeperOptions,
  type MinesweeperState,
} from "../src/game/minesweeper.ts"
import { mulberry32 } from "../src/game/random.ts"

// Two mines, at (3, 2) and (0, 4).
const LAYOUT = [
  ".....", //
  ".....",
  "...*.",
  ".....",
  "*....",
]

function fixed(rows: string[] = LAYOUT): Minesweeper {
  const started = startMinesweeperForTest(rows)
  assert.ok(started.ok)
  return started.game
}

function seeded(seed: number, options: MinesweeperOptions = {}): Minesweeper {
  const started = startMinesweeper({ ...options, random: mulberry32(seed) })
  assert.ok(started.ok)
  return started.game
}

/** The board as text: `#` closed, `.` or a digit open, `F` flag, `*` mine, `X` exploded, `x` wrong flag. */
function picture(state: MinesweeperState): string[] {
  return state.cells.map((row) =>
    row
      .map((cell) => {
        if (cell.exploded) return "X"
        if (cell.wrongFlag) return "x"
        if (cell.flag) return "F"
        if (cell.mine) return "*"
        if (cell.open) return cell.count === 0 ? "." : String(cell.count)
        return "#"
      })
      .join(""),
  )
}

/** Where the mines are, once the game is over. */
function mineMap(state: MinesweeperState): string {
  return state.cells.map((row) => row.map((cell) => (cell.mine ? "*" : ".")).join("")).join("/")
}

function cellAt(state: MinesweeperState, x: number, y: number): Cell {
  const cell = state.cells[y]?.[x]
  assert.ok(cell)
  return cell
}

function around(state: MinesweeperState, x: number, y: number): Cell[] {
  const cells: Cell[] = []
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = state.cells[y + dy]?.[x + dx]
      if (cell && (dx !== 0 || dy !== 0)) cells.push(cell)
    }
  }
  return cells
}

/** Opens every cell in order until the game ends, so the state shows where the mines are. */
function playOut(game: Minesweeper): MinesweeperState {
  const { width, height } = game.state()
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) game.open(x, y)
  const state = game.state()
  assert.ok(state.status === "won" || state.status === "lost")
  return state
}

function opened(game: Minesweeper, x: number, y: number): MinesweeperState {
  const moved = game.open(x, y)
  assert.ok(moved.ok)
  return moved.state
}

test("a new game is 9 × 9 with 10 mines, all closed and ready", () => {
  const state = seeded(1).state()
  assert.equal(state.width, 9)
  assert.equal(state.height, 9)
  assert.equal(state.mines, 10)
  assert.equal(state.status, "ready")
  assert.equal(state.flagsLeft, 10)
  assert.equal(state.opened, 0)
  assert.equal(state.cells.length, 9)
  for (const row of state.cells) {
    assert.equal(row.length, 9)
    for (const cell of row) {
      assert.deepEqual(cell, { open: false, flag: false, count: 0, mine: false, exploded: false, wrongFlag: false })
    }
  }
})

test("impossible boards are refused with the field and its range", () => {
  const side = { kind: "invalid-size", min: 2, max: 30 }
  assert.deepEqual(startMinesweeper({ width: 1 }), { ok: false, error: { ...side, field: "width" } })
  assert.deepEqual(startMinesweeper({ width: 31 }), { ok: false, error: { ...side, field: "width" } })
  assert.deepEqual(startMinesweeper({ width: 4.5 }), { ok: false, error: { ...side, field: "width" } })
  assert.deepEqual(startMinesweeper({ height: 0 }), { ok: false, error: { ...side, field: "height" } })
  assert.deepEqual(startMinesweeper({ height: Number.NaN }), { ok: false, error: { ...side, field: "height" } })
  const mines = { kind: "invalid-size", field: "mines", min: 1, max: 80 }
  assert.deepEqual(startMinesweeper({ mines: 0 }), { ok: false, error: mines })
  assert.deepEqual(startMinesweeper({ mines: 81 }), { ok: false, error: mines })
  assert.deepEqual(startMinesweeper({ mines: 2.5 }), { ok: false, error: mines })
  assert.deepEqual(startMinesweeper({ width: 2, height: 2, mines: 4 }), {
    ok: false,
    error: { kind: "invalid-size", field: "mines", min: 1, max: 3 },
  })

  assert.equal(startMinesweeper({ width: 2, height: 2, mines: 3 }).ok, true)
  assert.equal(startMinesweeper({ width: 30, height: 30, mines: 899 }).ok, true)
})

test("the test layout is refused when it isn't a clean grid", () => {
  assert.deepEqual(startMinesweeperForTest(["...", ".."]), { ok: false, error: { kind: "invalid-layout" } })
  assert.deepEqual(startMinesweeperForTest(["..", ".o"]), { ok: false, error: { kind: "invalid-layout" } })
  assert.deepEqual(startMinesweeperForTest(["..", ".."]), {
    ok: false,
    error: { kind: "invalid-size", field: "mines", min: 1, max: 3 },
  })
  assert.deepEqual(startMinesweeperForTest([]), {
    ok: false,
    error: { kind: "invalid-size", field: "width", min: 2, max: 30 },
  })
})

test("the first open is always safe and clears an area", () => {
  for (let seed = 0; seed < 300; seed++) {
    const x = seed % 9
    const y = Math.floor(seed / 9) % 9
    const moved = seeded(seed).open(x, y)
    assert.ok(moved.ok)
    assert.equal(moved.changed, true)
    const state = moved.state
    assert.equal(state.status, "playing", `seed ${seed}`)
    assert.equal(cellAt(state, x, y).open, true)
    assert.equal(cellAt(state, x, y).count, 0)
    const neighbors = around(state, x, y)
    for (const cell of neighbors) assert.equal(cell.open, true, `seed ${seed}`)
    assert.ok(state.opened > neighbors.length)
  }
})

test("the first open is safe on a large board too", () => {
  for (let seed = 0; seed < 100; seed++) {
    const x = (seed * 7) % 30
    const y = (seed * 3) % 16
    const state = opened(seeded(seed, { width: 30, height: 16, mines: 99 }), x, y)
    assert.notEqual(state.status, "lost")
    assert.equal(cellAt(state, x, y).count, 0)
    for (const cell of around(state, x, y)) assert.equal(cell.open, true)
  }
})

test("on a crowded board the first cell stays clear, with mines next to it only when there's no room elsewhere", () => {
  for (let seed = 0; seed < 100; seed++) {
    // 3 × 3 with 8 mines: the first cell is the only safe one, so opening it wins.
    const x = seed % 3
    const y = Math.floor(seed / 3) % 3
    const tight = opened(seeded(seed, { width: 3, height: 3, mines: 8 }), x, y)
    assert.equal(tight.status, "won")
    assert.equal(cellAt(tight, x, y).open, true)
    assert.equal(cellAt(tight, x, y).count, around(tight, x, y).length)

    // 4 × 4 with 14 mines, opened in a corner: 12 cells are away from it, so 2 of its 3 neighbors get one.
    const corner = opened(seeded(seed, { width: 4, height: 4, mines: 14 }), 0, 0)
    assert.equal(corner.status, "playing")
    assert.equal(cellAt(corner, 0, 0).count, 2)
  }
})

test("the board has exactly the number of mines asked for", () => {
  const sizes = [
    { width: 9, height: 9, mines: 10 },
    { width: 30, height: 16, mines: 99 },
    { width: 2, height: 2, mines: 1 },
    { width: 5, height: 5, mines: 20 },
    { width: 30, height: 30, mines: 899 },
  ]
  for (const size of sizes) {
    for (let seed = 0; seed < 20; seed++) {
      const state = playOut(seeded(seed, size))
      assert.equal(state.cells.flat().filter((cell) => cell.mine).length, size.mines)
    }
  }
})

test("the same seed always gives the same board", () => {
  assert.deepEqual(playOut(seeded(7)), playOut(seeded(7)))
  const boards = new Set<string>()
  for (let seed = 0; seed < 20; seed++) boards.add(mineMap(playOut(seeded(seed))))
  assert.ok(boards.size > 15)
})

test("opening a cell with no mines around it opens outward, and stops at numbers", () => {
  const game = fixed()
  const moved = game.open(0, 0)
  assert.ok(moved.ok)
  assert.equal(moved.changed, true)
  assert.equal(moved.state.status, "playing")
  assert.deepEqual(picture(moved.state), [
    ".....", //
    "..111",
    "..1##",
    "111##",
    "#####",
  ])
  assert.equal(moved.state.opened, 16)

  assert.deepEqual(picture(opened(game, 4, 4)), [
    ".....", //
    "..111",
    "..1##",
    "11111",
    "#1...",
  ])
})

test("opening a number opens only that cell", () => {
  const state = opened(fixed(), 2, 2)
  assert.deepEqual(picture(state), [
    "#####", //
    "#####",
    "##1##",
    "#####",
    "#####",
  ])
  assert.equal(state.opened, 1)
})

test("the flood goes around flags, not through them", () => {
  const game = fixed()
  assert.ok(game.toggleFlag(2, 0).ok)
  assert.deepEqual(picture(opened(game, 0, 0)), [
    "..F##", //
    "..1##",
    "..1##",
    "111##",
    "#####",
  ])
})

test("opening an open or flagged cell changes nothing", () => {
  const game = fixed()
  game.open(0, 0)
  game.toggleFlag(3, 2)
  const before = game.state()
  assert.deepEqual(game.open(1, 1), { ok: true, changed: false, state: before })
  assert.deepEqual(game.open(3, 2), { ok: true, changed: false, state: before })
  assert.deepEqual(game.state(), before)
})

test("a flagged first open does nothing and the game stays ready", () => {
  const game = seeded(3)
  assert.ok(game.toggleFlag(4, 4).ok)
  const moved = game.open(4, 4)
  assert.ok(moved.ok)
  assert.equal(moved.changed, false)
  assert.equal(moved.state.status, "ready")
  assert.equal(moved.state.opened, 0)
})

test("flags go on and off closed cells, and flagsLeft counts them, even below zero", () => {
  const game = fixed()
  const on = game.toggleFlag(4, 4)
  assert.ok(on.ok)
  assert.equal(on.changed, true)
  assert.equal(on.state.status, "ready")
  assert.equal(cellAt(on.state, 4, 4).flag, true)
  assert.equal(on.state.flagsLeft, 1)

  const off = game.toggleFlag(4, 4)
  assert.ok(off.ok)
  assert.equal(off.changed, true)
  assert.equal(cellAt(off.state, 4, 4).flag, false)
  assert.equal(off.state.flagsLeft, 2)

  game.toggleFlag(4, 4)
  game.toggleFlag(3, 4)
  const third = game.toggleFlag(2, 4)
  assert.ok(third.ok)
  assert.equal(third.state.flagsLeft, -1)

  // An open cell can't take a flag.
  game.open(0, 0)
  const before = game.state()
  assert.deepEqual(game.toggleFlag(0, 0), { ok: true, changed: false, state: before })
})

test("a chord opens the rest of a number's neighbors once its flags match", () => {
  const game = fixed()
  game.open(0, 0)
  game.toggleFlag(3, 2)

  const moved = game.chord(2, 2)
  assert.ok(moved.ok)
  assert.equal(moved.changed, true)
  assert.deepEqual(picture(moved.state), [
    ".....", //
    "..111",
    "..1F#",
    "1111#",
    "#####",
  ])

  // Its neighbors that open with no mines around them flood out.
  assert.deepEqual(picture(chorded(game, 2, 3)), [
    ".....", //
    "..111",
    "..1F#",
    "11111",
    "#1...",
  ])

  // A chord can win the game.
  const won = chorded(game, 4, 3)
  assert.equal(won.status, "won")
  assert.deepEqual(picture(won), [
    ".....", //
    "..111",
    "..1F1",
    "11111",
    "F1...",
  ])
})

function chorded(game: Minesweeper, x: number, y: number): MinesweeperState {
  const moved = game.chord(x, y)
  assert.ok(moved.ok)
  assert.equal(moved.changed, true)
  return moved.state
}

test("a chord changes nothing without matching flags, on a closed cell, or with nothing left to open", () => {
  const game = fixed()
  game.open(0, 0)
  const before = game.state()
  // (2, 2) shows 1 but has no flag around it.
  assert.deepEqual(game.chord(2, 2), { ok: true, changed: false, state: before })
  assert.deepEqual(game.chord(4, 4), { ok: true, changed: false, state: before })
  // (0, 0) shows nothing and has nothing closed around it.
  assert.deepEqual(game.chord(0, 0), { ok: true, changed: false, state: before })

  // Two flags around a 1 is not a match either.
  game.toggleFlag(3, 2)
  game.toggleFlag(3, 3)
  const flagged = game.state()
  assert.deepEqual(game.chord(2, 2), { ok: true, changed: false, state: flagged })

  // A chord before the first open does nothing.
  const fresh = seeded(1)
  assert.deepEqual(fresh.chord(4, 4), { ok: true, changed: false, state: fresh.state() })
  assert.equal(fresh.state().status, "ready")
})

test("a chord with a wrong flag loses the game", () => {
  const game = fixed()
  game.open(0, 0)
  game.toggleFlag(3, 3)
  const moved = game.chord(2, 2)
  assert.ok(moved.ok)
  assert.equal(moved.changed, true)
  assert.equal(moved.state.status, "lost")
  assert.deepEqual(picture(moved.state), [
    ".....", //
    "..111",
    "..1X#",
    "111x#",
    "*####",
  ])
})

test("you win once every safe cell is open, without flags, and the mines get flagged", () => {
  const game = fixed()
  game.open(0, 0)
  game.open(4, 4)

  // A flag on the last safe cell keeps it closed until it comes off.
  game.toggleFlag(4, 2)
  const blocked = game.open(4, 2)
  assert.ok(blocked.ok)
  assert.equal(blocked.changed, false)
  assert.equal(blocked.state.status, "playing")
  game.toggleFlag(4, 2)

  const won = opened(game, 4, 2)
  assert.equal(won.status, "won")
  assert.equal(won.opened, 23)
  assert.equal(won.flagsLeft, 0)
  assert.deepEqual(picture(won), [
    ".....", //
    "..111",
    "..1F1",
    "11111",
    "F1...",
  ])
  for (const cell of [cellAt(won, 3, 2), cellAt(won, 0, 4)]) {
    assert.deepEqual(cell, { open: false, flag: true, count: 0, mine: true, exploded: false, wrongFlag: false })
  }
})

test("losing shows every mine, the one that was hit, and the wrong flags", () => {
  const game = fixed()
  game.open(0, 0)
  game.toggleFlag(3, 2)
  game.toggleFlag(4, 2)
  const lost = opened(game, 0, 4)
  assert.equal(lost.status, "lost")
  assert.equal(lost.flagsLeft, 0)
  assert.deepEqual(picture(lost), [
    ".....", //
    "..111",
    "..1Fx",
    "111##",
    "X####",
  ])
  assert.deepEqual(cellAt(lost, 0, 4), {
    open: false,
    flag: false,
    count: 0,
    mine: true,
    exploded: true,
    wrongFlag: false,
  })
  assert.deepEqual(cellAt(lost, 3, 2), { open: false, flag: true, count: 0, mine: true, exploded: false, wrongFlag: false })
  assert.deepEqual(cellAt(lost, 4, 2), { open: false, flag: true, count: 0, mine: false, exploded: false, wrongFlag: true })
})

test("a move out of bounds is refused and changes nothing", () => {
  const game = seeded(5)
  const ready = game.state()
  for (const [x, y] of [
    [-1, 0],
    [0, -1],
    [9, 0],
    [0, 9],
    [1.5, 0],
    [Number.NaN, 0],
  ] as const) {
    assert.deepEqual(game.open(x, y), { ok: false, error: { kind: "out-of-bounds" } })
    assert.deepEqual(game.toggleFlag(x, y), { ok: false, error: { kind: "out-of-bounds" } })
    assert.deepEqual(game.chord(x, y), { ok: false, error: { kind: "out-of-bounds" } })
  }
  assert.deepEqual(game.state(), ready)

  game.open(4, 4)
  const playing = game.state()
  assert.deepEqual(game.open(9, 9), { ok: false, error: { kind: "out-of-bounds" } })
  assert.deepEqual(game.state(), playing)
})

test("no move is taken once the game is over", () => {
  for (const finish of [
    (game: Minesweeper) => game.open(0, 4),
    (game: Minesweeper) => {
      game.open(4, 4)
      game.open(4, 2)
    },
  ]) {
    const game = fixed()
    game.open(0, 0)
    finish(game)
    const over = game.state()
    assert.ok(over.status === "won" || over.status === "lost")
    for (const [x, y] of [
      [3, 2],
      [1, 4],
      [2, 2],
      [-1, 0],
    ] as const) {
      assert.deepEqual(game.open(x, y), { ok: false, error: { kind: "game-over" } })
      assert.deepEqual(game.toggleFlag(x, y), { ok: false, error: { kind: "game-over" } })
      assert.deepEqual(game.chord(x, y), { ok: false, error: { kind: "game-over" } })
    }
    assert.deepEqual(game.state(), over)
  }
})

test("the state doesn't show where the mines are while playing", () => {
  for (let seed = 0; seed < 50; seed++) {
    const game = seeded(seed)
    game.open(4, 4)
    game.toggleFlag(0, 0)
    game.toggleFlag(8, 8)
    const state = game.state()
    assert.equal(state.status, "playing")
    for (const cell of state.cells.flat()) {
      assert.equal(cell.mine, false)
      assert.equal(cell.exploded, false)
      assert.equal(cell.wrongFlag, false)
      if (!cell.open) assert.equal(cell.count, 0)
    }
  }
})

test("the state is a fresh copy every time", () => {
  const game = fixed()
  const moved = game.open(0, 0)
  assert.ok(moved.ok)
  const first = game.state()
  const snapshot = structuredClone(first)
  assert.notEqual(game.state(), first)
  assert.notEqual(game.state().cells, first.cells)

  first.status = "won"
  first.flagsLeft = 99
  cellAt(first, 4, 4).open = true
  cellAt(first, 3, 2).flag = true
  first.cells.pop()
  cellAt(moved.state, 4, 4).open = true
  assert.deepEqual(game.state(), snapshot)
})
