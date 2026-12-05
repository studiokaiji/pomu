import assert from "node:assert/strict"
import { test } from "node:test"
import { createPlay, digitsIn, type PlayView } from "../src/game/play.ts"
import { mulberry32 } from "../src/game/random.ts"

function playAt(seed = 1) {
  let time = 0
  const play = createPlay({ random: mulberry32(seed), now: () => time, thinkMs: 1000 })
  return {
    play,
    wait(ms: number) {
      time += ms
      return play.tick()
    },
    type(text: string) {
      play.input({ kind: "digits", text })
    },
    enter() {
      play.input({ kind: "enter" })
    },
  }
}

function inPlay(view: PlayView) {
  assert.equal(view.phase, "play")
  return view as Extract<PlayView, { phase: "play" }>
}

/** A seed where the player moves first, and one where the CPU does. */
function seedWhere(first: "player" | "cpu"): number {
  for (let seed = 1; seed < 100; seed++) {
    const { play, type, enter } = playAt(seed)
    enter()
    type("1234")
    enter()
    if (inPlay(play.view()).game.first === first) return seed
  }
  throw new Error("no seed")
}

test("digits come typed, pasted, or full width, and nothing else", () => {
  assert.equal(digitsIn("12"), "12")
  assert.equal(digitsIn("４８２１"), "4821")
  assert.equal(digitsIn("a1-2 "), "12")
})

test("pick a mode with ←→, then set a secret that has to be valid", () => {
  const { play, type, enter } = playAt()
  assert.deepEqual(play.view(), { phase: "mode", mode: "normal" })
  play.input({ kind: "right" })
  assert.deepEqual(play.view(), { phase: "mode", mode: "easy" })
  play.input({ kind: "left" })
  enter()
  assert.deepEqual(play.view(), { phase: "secret", mode: "normal", digits: 4, input: "", error: null })

  type("12")
  enter()
  assert.deepEqual(play.view(), { phase: "secret", mode: "normal", digits: 4, input: "12", error: "length" })
  type("23")
  enter()
  assert.equal((play.view() as { error: unknown }).error, "repeat")
  play.input({ kind: "backspace" })
  play.input({ kind: "backspace" })
  type("３45")
  assert.equal((play.view() as { input: string }).input, "1234")
  enter()
  assert.equal(inPlay(play.view()).game.playerSecret, "1234")
})

test("easy mode is three digits against the easy CPU", () => {
  const { play, type, enter } = playAt()
  play.input({ kind: "right" })
  enter()
  type("98765")
  assert.equal((play.view() as { input: string }).input, "987")
  enter()
  const view = inPlay(play.view())
  assert.equal(view.digits, 3)
  assert.equal(view.game.level, "easy")
})

test("the CPU thinks for a moment, then guesses, and you can't type meanwhile", () => {
  const { play, wait, type, enter } = playAt(seedWhere("cpu"))
  enter()
  type("1234")
  enter()
  assert.equal(inPlay(play.view()).thinking, true)
  assert.equal(play.thinking(), true)
  type("5")
  assert.equal(inPlay(play.view()).input, "")
  assert.equal(wait(999), false)
  assert.equal(inPlay(play.view()).game.cpuAttempts.length, 0)
  assert.equal(wait(1), true)
  const view = inPlay(play.view())
  assert.equal(view.game.cpuAttempts.length, 1)
  assert.equal(view.thinking, false)
  assert.equal(view.game.turn, "player")
})

test("your guess, then the CPU's turn; a bad guess keeps your turn", () => {
  const { play, wait, type, enter } = playAt(seedWhere("player"))
  enter()
  type("1234")
  enter()
  assert.equal(inPlay(play.view()).thinking, false)
  type("11")
  enter()
  assert.equal(inPlay(play.view()).error, "length")
  type("23")
  enter()
  assert.equal(inPlay(play.view()).error, "repeat")
  play.input({ kind: "backspace" })
  play.input({ kind: "backspace" })
  play.input({ kind: "backspace" })
  type("567")
  enter()
  const view = inPlay(play.view())
  assert.equal(view.game.playerAttempts[0]?.guess, "1567")
  assert.equal(view.thinking, true)
  assert.equal(wait(1000), true)
  assert.equal(inPlay(play.view()).game.turn, "player")
})

test("a whole game ends with a winner, and enter starts over from the mode", () => {
  const { play, wait, type, enter } = playAt(5)
  play.input({ kind: "right" })
  enter()
  type("012")
  enter()
  // The player keeps guessing the same wrong code; the CPU gets there.
  for (let turn = 0; turn < 200 && !inPlay(play.view()).game.winner; turn++) {
    const view = inPlay(play.view())
    if (view.thinking) wait(1000)
    else {
      type(view.game.cpuSecret === "987" ? "986" : "987")
      enter()
    }
  }
  const over = inPlay(play.view())
  assert.equal(over.game.winner, "cpu")
  assert.equal(over.thinking, false)
  type("1")
  assert.equal(inPlay(play.view()).input, "")
  enter()
  assert.deepEqual(play.view(), { phase: "mode", mode: "easy" })
})
