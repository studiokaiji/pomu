import assert from "node:assert/strict"
import { test } from "node:test"
import { allCodes, score, validateCode } from "../src/game/code.ts"
import { startGame, type Game, type GameOptions } from "../src/game/game.ts"
import { mulberry32 } from "../src/game/random.ts"

function start(options: Partial<GameOptions> = {}): Game {
  const started = startGame({ playerSecret: "1234", cpuSecret: "5678", random: mulberry32(1), ...options })
  assert.ok(started.ok)
  return started.game
}

/** A valid guess that is not the CPU's secret. */
function miss(game: Game, n = 0): string {
  const { digits, cpuSecret } = game.state()
  return allCodes(digits).filter((code) => code !== cpuSecret)[n] ?? ""
}

test("a new game holds both secrets and no history", () => {
  const state = start({ first: "player" }).state()
  assert.deepEqual(state, {
    digits: 4,
    level: "normal",
    first: "player",
    turn: "player",
    winner: null,
    playerSecret: "1234",
    cpuSecret: "5678",
    playerAttempts: [],
    cpuAttempts: [],
    cpuRemaining: 5040,
  })
})

test("the CPU's secret is random when not given", () => {
  const secrets = new Set<string>()
  for (let seed = 0; seed < 20; seed++) {
    const started = startGame({ playerSecret: "012", digits: 3, random: mulberry32(seed) })
    assert.ok(started.ok)
    const { cpuSecret } = started.game.state()
    assert.equal(validateCode(cpuSecret, 3).ok, true)
    secrets.add(cpuSecret)
  }
  assert.ok(secrets.size > 10)
})

test("an invalid secret is refused, with whose and why", () => {
  assert.deepEqual(startGame({ playerSecret: "1123" }), {
    ok: false,
    error: { kind: "invalid-secret", side: "player", reason: "repeat" },
  })
  assert.deepEqual(startGame({ playerSecret: "1234", digits: 3 }), {
    ok: false,
    error: { kind: "invalid-secret", side: "player", reason: "length" },
  })
  assert.deepEqual(startGame({ playerSecret: "1234", cpuSecret: "56x8" }), {
    ok: false,
    error: { kind: "invalid-secret", side: "cpu", reason: "not-digit" },
  })
})

test("the first mover is respected", () => {
  assert.equal(start({ first: "player" }).state().turn, "player")
  assert.equal(start({ first: "cpu" }).state().turn, "cpu")
})

test("the first mover is random when not given", () => {
  const firsts = new Set<string>()
  for (let seed = 0; seed < 20; seed++) {
    const state = start({ first: undefined, random: mulberry32(seed) }).state()
    assert.equal(state.turn, state.first)
    firsts.add(state.first)
  }
  assert.deepEqual([...firsts].sort(), ["cpu", "player"])
})

test("turns alternate, and a move out of turn is refused without changing anything", () => {
  const game = start({ first: "cpu" })
  assert.deepEqual(game.playerGuess("9012"), { ok: false, error: { kind: "out-of-turn", turn: "cpu" } })
  assert.deepEqual(game.state().playerAttempts, [])

  const cpuMove = game.cpuTurn()
  assert.ok(cpuMove.ok)
  assert.equal(cpuMove.state.turn, "player")
  assert.deepEqual(game.cpuTurn(), { ok: false, error: { kind: "out-of-turn", turn: "player" } })
  assert.equal(game.state().cpuAttempts.length, 1)

  const playerMove = game.playerGuess("9012")
  assert.ok(playerMove.ok)
  assert.deepEqual(playerMove.attempt, { guess: "9012", hit: 0, blow: 0 })
  assert.equal(playerMove.state.turn, "cpu")
})

test("an invalid guess is refused with the reason and the turn stays", () => {
  const game = start({ first: "player" })
  assert.deepEqual(game.playerGuess("12"), { ok: false, error: { kind: "invalid-code", reason: "length" } })
  assert.deepEqual(game.playerGuess("12a4"), { ok: false, error: { kind: "invalid-code", reason: "not-digit" } })
  assert.deepEqual(game.playerGuess("1224"), { ok: false, error: { kind: "invalid-code", reason: "repeat" } })
  const state = game.state()
  assert.equal(state.turn, "player")
  assert.deepEqual(state.playerAttempts, [])
})

test("guesses are scored against the other side's secret", () => {
  const game = start({ first: "player" })
  const move = game.playerGuess("8765")
  assert.ok(move.ok)
  assert.deepEqual(move.attempt, { guess: "8765", hit: 0, blow: 4 })
  const cpuMove = game.cpuTurn()
  assert.ok(cpuMove.ok)
  assert.deepEqual(cpuMove.attempt, { guess: cpuMove.attempt.guess, ...score("1234", cpuMove.attempt.guess) })
  assert.ok(cpuMove.state.cpuRemaining < 5040)
})

test("the player wins at once, and the CPU gets no last turn", () => {
  const game = start({ first: "player" })
  const move = game.playerGuess("5678")
  assert.ok(move.ok)
  assert.deepEqual(move.attempt, { guess: "5678", hit: 4, blow: 0 })
  assert.equal(move.state.winner, "player")
  assert.equal(move.state.turn, null)
  assert.deepEqual(game.cpuTurn(), { ok: false, error: { kind: "game-over" } })
  assert.deepEqual(game.playerGuess("1234"), { ok: false, error: { kind: "game-over" } })
  assert.deepEqual(game.playerGuess("bad"), { ok: false, error: { kind: "game-over" } })
  assert.deepEqual(game.state().cpuAttempts, [])
})

test("the CPU wins at once, and the player gets no last turn", () => {
  for (const first of ["player", "cpu"] as const) {
    const game = start({ first, random: mulberry32(4) })
    let n = 0
    while (!game.state().winner) {
      const move = game.state().turn === "player" ? game.playerGuess(miss(game, n++)) : game.cpuTurn()
      assert.ok(move.ok)
    }
    const state = game.state()
    assert.equal(state.winner, "cpu")
    assert.equal(state.turn, null)
    assert.deepEqual(state.cpuAttempts[state.cpuAttempts.length - 1], { guess: "1234", hit: 4, blow: 0 })
    assert.equal(state.playerAttempts.length, first === "player" ? state.cpuAttempts.length : state.cpuAttempts.length - 1)
    assert.equal(state.cpuRemaining, 1)
    assert.deepEqual(game.playerGuess(miss(game)), { ok: false, error: { kind: "game-over" } })
    assert.deepEqual(game.cpuTurn(), { ok: false, error: { kind: "game-over" } })
  }
})

test("3-digit games and the easy CPU play through", () => {
  const game = start({ playerSecret: "012", cpuSecret: "345", digits: 3, level: "easy", first: "cpu" })
  let n = 0
  while (!game.state().winner) {
    const move = game.state().turn === "player" ? game.playerGuess(miss(game, n++)) : game.cpuTurn()
    assert.ok(move.ok)
  }
  const state = game.state()
  assert.equal(state.level, "easy")
  assert.equal(state.winner, "cpu")
  assert.equal(new Set(state.cpuAttempts.map((attempt) => attempt.guess)).size, state.cpuAttempts.length)
})

test("the state is plain data, and changing it doesn't change the game", () => {
  const game = start({ first: "player" })
  assert.ok(game.playerGuess("9012").ok)
  assert.ok(game.cpuTurn().ok)
  const state = game.state()
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state)

  state.playerAttempts.push({ guess: "0000", hit: 4, blow: 0 })
  state.cpuAttempts[0]!.hit = 4
  state.winner = "player"
  const fresh = game.state()
  assert.equal(fresh.playerAttempts.length, 1)
  assert.notEqual(fresh.cpuAttempts[0]!.hit, 4)
  assert.equal(fresh.winner, null)
})

test("the same seed plays the same game", () => {
  const play = () => {
    const game = start({ cpuSecret: undefined, first: undefined, random: mulberry32(77) })
    let n = 0
    while (!game.state().winner) {
      if (game.state().turn === "player") game.playerGuess(miss(game, n++))
      else game.cpuTurn()
    }
    return game.state()
  }
  assert.deepEqual(play(), play())
})
