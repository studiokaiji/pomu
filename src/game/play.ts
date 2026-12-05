// A round of Hit & Blow as the screen plays it: pick a mode, set your secret, then take turns with
// the CPU, which waits a moment before each guess so you can watch it think. Plain data out, and
// nothing here draws or reads the clock on its own.

import type { Digits, InvalidReason } from "./code.ts"
import { validateCode } from "./code.ts"
import type { CpuLevel } from "./cpu.ts"
import { startGame, type Game, type GameState } from "./game.ts"
import type { Random } from "./random.ts"

/** `normal` is 4 digits against the normal CPU; `easy` is 3 digits against the easy one. */
export type Mode = "normal" | "easy"

export const MODES: Record<Mode, { digits: Digits; level: CpuLevel }> = {
  normal: { digits: 4, level: "normal" },
  easy: { digits: 3, level: "easy" },
}

/** How long the CPU thinks before each guess. */
export const THINK_MS = 1000

export type PlayView =
  | { phase: "mode"; mode: Mode }
  | { phase: "secret"; mode: Mode; digits: Digits; input: string; error: InvalidReason | null }
  | {
      phase: "play"
      mode: Mode
      digits: Digits
      input: string
      error: InvalidReason | null
      /** The CPU is about to guess. */
      thinking: boolean
      game: GameState
    }

export type PlayInput =
  | { kind: "digits"; text: string }
  | { kind: "backspace" }
  | { kind: "enter" }
  | { kind: "left" }
  | { kind: "right" }

/** Digits typed or pasted, full-width ones too (from a Japanese input method); the rest is dropped. */
export function digitsIn(text: string): string {
  return text.replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, "")
}

export interface PlayOptions {
  random?: Random
  now?: () => number
  thinkMs?: number
}

export function createPlay(options: PlayOptions = {}) {
  const random = options.random ?? Math.random
  const now = options.now ?? Date.now
  const thinkMs = options.thinkMs ?? THINK_MS
  let mode: Mode = "normal"
  let phase: "mode" | "secret" | "play" = "mode"
  let input = ""
  let error: InvalidReason | null = null
  let game: Game | null = null
  let thinkingSince: number | null = null

  const digits = () => MODES[mode].digits

  function afterMove() {
    thinkingSince = game?.state().turn === "cpu" ? now() : null
  }

  function enter() {
    if (phase === "mode") {
      phase = "secret"
      input = ""
      error = null
      return
    }
    if (phase === "secret") {
      const valid = validateCode(input, digits())
      if (!valid.ok) {
        error = valid.reason
        return
      }
      const started = startGame({ playerSecret: valid.code, digits: digits(), level: MODES[mode].level, random })
      if (!started.ok) {
        error = started.error.reason
        return
      }
      game = started.game
      phase = "play"
      input = ""
      error = null
      afterMove()
      return
    }
    if (!game) return
    const state = game.state()
    if (state.winner) {
      // Play again, from the mode choice.
      phase = "mode"
      game = null
      input = ""
      error = null
      thinkingSince = null
      return
    }
    if (state.turn !== "player") return
    const moved = game.playerGuess(input)
    if (!moved.ok) {
      if (moved.error.kind === "invalid-code") error = moved.error.reason
      return
    }
    input = ""
    error = null
    afterMove()
  }

  return {
    /** Takes a key; true when anything changed. */
    input(key: PlayInput): boolean {
      // While the CPU thinks or once someone has won, only enter does anything.
      const waiting = phase === "play" && (thinkingSince !== null || game?.state().winner != null)
      if (waiting && key.kind !== "enter") return false
      switch (key.kind) {
        case "left":
        case "right":
          if (phase !== "mode") return false
          mode = mode === "normal" ? "easy" : "normal"
          return true
        case "digits": {
          if (phase === "mode") return false
          const room = digits() - input.length
          const typed = digitsIn(key.text).slice(0, Math.max(0, room))
          if (!typed) return false
          input += typed
          error = null
          return true
        }
        case "backspace":
          if (phase === "mode" || !input) return false
          input = input.slice(0, -1)
          error = null
          return true
        case "enter":
          enter()
          return true
      }
    },

    /** Lets the CPU guess once it has thought long enough; true when it did. */
    tick(): boolean {
      if (!game || thinkingSince === null || now() - thinkingSince < thinkMs) return false
      game.cpuTurn()
      afterMove()
      return true
    },

    /** Whether the CPU is thinking, so the screen keeps drawing. */
    thinking: () => thinkingSince !== null,

    view(): PlayView {
      if (phase === "mode") return { phase, mode }
      if (phase === "secret" || !game) return { phase: "secret", mode, digits: digits(), input, error }
      return { phase, mode, digits: digits(), input, error, thinking: thinkingSince !== null, game: game.state() }
    },
  }
}

export type Play = ReturnType<typeof createPlay>
