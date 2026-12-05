// How a character moves: a pose for a status at a moment. Pure, so a frame's time and a seed
// always give the same pose.

import type { AgentStatus } from "../log/agent.ts"

/** An agent's status, or `idle` for a character with no agent behind it. */
export type SpriteStatus = AgentStatus | "idle"

export type Bubble = "?" | "z"

export interface Pose {
  /** Pixels to the right. */
  dx: number
  /** Pixels down: negative while it hops or bobs. */
  dy: number
  eyesClosed: boolean
  bubble: Bubble | null
}

/** The farthest a pose moves up, and to either side, in pixels. */
export const MAX_RISE = 3
export const MAX_SWAY = 1

const HOP_MS = 520
const SWAY_MS = 2400
const BOB_MS = 1200
const IDLE_STEP_MS = 500
const BLINK_EVERY_MS = 3200
const BLINK_MS = 140

/** A number from 0 to 1 for a seed, a different one for each salt. */
function unit(seed: number, salt: number): number {
  let h = Math.imul((seed | 0) ^ salt, 0x9e3779b1)
  h ^= h >>> 15
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 0x1_0000_0000
}

/** Where `time` falls in a cycle of `period`, shifted by `offset`, from 0 up to 1. */
function cycle(time: number, period: number, offset: number): number {
  const at = (time / period + offset) % 1
  return at < 0 ? at + 1 : at
}

/** Turns -0 into 0. */
function whole(value: number): number {
  return Math.round(value) | 0
}

/** A seed for an agent from its id, so it keeps its own rhythm from frame to frame. */
export function seedOf(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** The pose for `status` at `time` ms. `seed` shifts the hops, sways and blinks of each character. */
export function poseAt(status: SpriteStatus, time: number, seed: number): Pose {
  const phase = unit(seed, 0x5bd1e995)
  const blinking = cycle(time, BLINK_EVERY_MS, unit(seed, 0x27d4eb2f)) < BLINK_MS / BLINK_EVERY_MS
  switch (status) {
    case "running": {
      const hop = Math.abs(Math.sin(Math.PI * cycle(time, HOP_MS, phase)))
      return { dx: 0, dy: whole(-MAX_RISE * hop), eyesClosed: blinking, bubble: null }
    }
    case "thinking": {
      const sway = Math.sin(2 * Math.PI * cycle(time, SWAY_MS, phase))
      return { dx: whole(MAX_SWAY * sway), dy: 0, eyesClosed: blinking, bubble: null }
    }
    case "waiting": {
      const up = cycle(time, BOB_MS, phase) < 0.5
      return { dx: 0, dy: up ? -1 : 0, eyesClosed: blinking, bubble: "?" }
    }
    case "done":
      return { dx: 0, dy: 0, eyesClosed: true, bubble: "z" }
    case "idle": {
      const up = cycle(time, IDLE_STEP_MS * 2, phase) >= 0.5
      return { dx: 0, dy: up ? -1 : 0, eyesClosed: blinking, bubble: null }
    }
  }
}
