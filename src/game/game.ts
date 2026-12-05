// One game of Hit & Blow, the player against the CPU. Each holds a secret and they take turns
// guessing the other's. The first to hit every digit wins at once; the other side gets no last
// turn. Nothing here throws: a move that can't be made returns an error, and the game is unchanged.

import {
  DEFAULT_DIGITS,
  isSolved,
  randomCode,
  score,
  validateCode,
  type Code,
  type Digits,
  type InvalidReason,
  type Score,
} from "./code.ts"
import { createCpu, type CpuLevel } from "./cpu.ts"
import type { Random } from "./random.ts"

export type Side = "player" | "cpu"

/** One guess and how it scored. */
export interface Attempt extends Score {
  guess: Code
}

export interface GameOptions {
  /** The player's secret, as typed. It is checked like a guess. */
  playerSecret: string
  /** The CPU's secret: a random one when left out. */
  cpuSecret?: string
  /** 4 by default. */
  digits?: Digits
  /** `normal` by default. */
  level?: CpuLevel
  /** Who moves first: random when left out. */
  first?: Side
  /** Used for the CPU's secret, who moves first, and the CPU's guesses. `Math.random` by default. */
  random?: Random
}

/** A snapshot of the game as plain data. Changing it doesn't change the game. */
export interface GameState {
  digits: Digits
  level: CpuLevel
  first: Side
  /** Whose move it is; null once the game is over. */
  turn: Side | null
  /** Who won; null while the game goes on. */
  winner: Side | null
  playerSecret: Code
  /** Always here; the UI should keep it hidden until there is a winner. */
  cpuSecret: Code
  /** The player's guesses at the CPU's secret, oldest first. */
  playerAttempts: Attempt[]
  /** The CPU's guesses at the player's secret, oldest first. */
  cpuAttempts: Attempt[]
  /** How many codes still fit what the CPU has learned, to show while it thinks. */
  cpuRemaining: number
}

/**
 * - `game-over`: someone has already won
 * - `out-of-turn`: it's the other side's move (`turn`)
 * - `invalid-code`: the player's guess isn't a valid code (`reason`)
 */
export type MoveError =
  | { kind: "game-over" }
  | { kind: "out-of-turn"; turn: Side }
  | { kind: "invalid-code"; reason: InvalidReason }

export type MoveResult = { ok: true; attempt: Attempt; state: GameState } | { ok: false; error: MoveError }

/** A secret that isn't a valid code, and whose it is. */
export interface StartError {
  kind: "invalid-secret"
  side: Side
  reason: InvalidReason
}

export interface Game {
  state(): GameState
  /** The player guesses the CPU's secret. */
  playerGuess(input: string): MoveResult
  /** The CPU guesses the player's secret. */
  cpuTurn(): MoveResult
}

export type StartResult = { ok: true; game: Game } | { ok: false; error: StartError }

const other = (side: Side): Side => (side === "player" ? "cpu" : "player")

export function startGame(options: GameOptions): StartResult {
  const digits = options.digits ?? DEFAULT_DIGITS
  const level = options.level ?? "normal"
  const random = options.random ?? Math.random

  const player = validateCode(options.playerSecret, digits)
  if (!player.ok) return { ok: false, error: { kind: "invalid-secret", side: "player", reason: player.reason } }
  const cpuCode = validateCode(options.cpuSecret ?? randomCode(digits, random), digits)
  if (!cpuCode.ok) return { ok: false, error: { kind: "invalid-secret", side: "cpu", reason: cpuCode.reason } }

  const playerSecret = player.code
  const cpuSecret = cpuCode.code
  const first: Side = options.first ?? (random() < 0.5 ? "player" : "cpu")
  const cpu = createCpu({ digits, level, random })
  const attempts: Record<Side, Attempt[]> = { player: [], cpu: [] }
  let turn: Side | null = first
  let winner: Side | null = null

  function state(): GameState {
    return {
      digits,
      level,
      first,
      turn,
      winner,
      playerSecret,
      cpuSecret,
      playerAttempts: attempts.player.map((attempt) => ({ ...attempt })),
      cpuAttempts: attempts.cpu.map((attempt) => ({ ...attempt })),
      cpuRemaining: cpu.remaining(),
    }
  }

  function refuse(side: Side): MoveError | null {
    if (winner || !turn) return { kind: "game-over" }
    if (turn !== side) return { kind: "out-of-turn", turn }
    return null
  }

  function play(side: Side, guess: Code): MoveResult {
    const attempt: Attempt = { guess, ...score(side === "player" ? cpuSecret : playerSecret, guess) }
    attempts[side].push(attempt)
    if (side === "cpu") cpu.learn(guess, attempt)
    if (isSolved(attempt, digits)) {
      winner = side
      turn = null
    } else {
      turn = other(side)
    }
    return { ok: true, attempt: { ...attempt }, state: state() }
  }

  const game: Game = {
    state,
    playerGuess(input) {
      const error = refuse("player")
      if (error) return { ok: false, error }
      const valid = validateCode(input, digits)
      if (!valid.ok) return { ok: false, error: { kind: "invalid-code", reason: valid.reason } }
      return play("player", valid.code)
    },
    cpuTurn() {
      const error = refuse("cpu")
      if (error) return { ok: false, error }
      return play("cpu", cpu.next())
    },
  }
  return { ok: true, game }
}
