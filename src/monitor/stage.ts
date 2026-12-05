// The character stage above the list: each session's main agent is the character, and its
// sub-agents are little ones beside it, each moving as its agent's status says. Under them, a line
// with each session's title, so you can tell the groups apart.

import { createCanvas, drawCanvas, type Frame, type Rect } from "tui"
import type { SessionView } from "../log/sessions.ts"
import {
  BUBBLE_HEIGHT,
  BUBBLE_WIDTH,
  drawArt,
  drawBubble,
  MAX_RISE,
  MAX_SWAY,
  poseAt,
  seedOf,
  type Character,
  type CharacterPart,
  type SpriteStatus,
} from "../sprite/index.ts"
import { MUTED, put } from "./draw.ts"
import { agentKey } from "./model.ts"

const GROUP_GAP = 2

export interface Placement {
  key: string
  part: CharacterPart
  /** The art's left edge, in pixels (= columns). */
  x: number
  status: SpriteStatus
}

export interface StageLabel {
  session: string
  x: number
  width: number
  text: string
}

export interface StageLayout {
  placements: Placement[]
  labels: StageLabel[]
  /** Sessions that didn't fit. */
  hidden: number
}

/** Columns a main takes, with room to sway and for its bubble beside it. */
function mainSpan(character: Character): number {
  return MAX_SWAY + character.main.width + BUBBLE_WIDTH
}

/** Columns a little one takes: its bubble goes above it, so only room to sway and a gap. */
function childSpan(character: Character): number {
  return Math.max(MAX_SWAY + character.child.width + 1, 3 + BUBBLE_WIDTH - 1)
}

/** Pixels from the top of the stage to the ground the characters stand on. */
function groundOf(character: Character): number {
  const ground = Math.max(
    character.main.height + MAX_RISE,
    character.child.height + MAX_RISE + BUBBLE_HEIGHT,
  )
  return ground + (ground % 2)
}

/** Rows the stage takes: the characters and the line of titles. */
export function stageRows(character: Character): number {
  return groundOf(character) / 2 + 1
}

/** Where each character goes in `columns`, left to right, as many whole sessions as fit. */
export function layoutStage(sessions: SessionView[], character: Character, columns: number): StageLayout {
  const placements: Placement[] = []
  const labels: StageLabel[] = []
  let x = 0
  for (let index = 0; index < sessions.length; index++) {
    const session = sessions[index]!
    if (x + mainSpan(character) > columns) return { placements, labels, hidden: sessions.length - index }
    const start = x
    placements.push({ key: agentKey(session, session.main), part: "main", x: x + MAX_SWAY, status: session.main.status })
    x += mainSpan(character)
    let shown = 0
    for (const agent of session.subagents) {
      if (x + childSpan(character) > columns) break
      placements.push({ key: agentKey(session, agent), part: "child", x: x + MAX_SWAY, status: agent.status })
      x += childSpan(character)
      shown++
    }
    const more = session.subagents.length - shown
    labels.push({ session: session.id, x: start, width: x - start - 1, text: more ? `${session.title} +${more}` : session.title })
    x += GROUP_GAP
  }
  return { placements, labels, hidden: 0 }
}

export function createStage(character: Character) {
  const canvas = createCanvas("blocks")
  const ground = groundOf(character)
  const rows = stageRows(character)

  return {
    rows,
    /** Draws the stage at the top of `rect`; `selected` is the session whose title stands out. */
    draw(frame: Frame, rect: Rect, sessions: SessionView[], time: number, selected: string | null) {
      const canvasRows = rows - 1
      if (canvas.width !== rect.columns || canvas.height !== canvasRows * 2) canvas.resize(rect.columns, canvasRows)
      else canvas.clear()

      const layout = layoutStage(sessions, character, rect.columns)
      if (sessions.length === 0) {
        // Nobody to watch: the character naps.
        drawArt(canvas, character.main, MAX_SWAY, ground - character.main.height, poseAt("done", time, 0))
      }
      for (const placement of layout.placements) {
        const art = character[placement.part]
        const pose = poseAt(placement.status, time, seedOf(placement.key))
        const top = ground - art.height
        if (placement.part === "main") {
          drawArt(canvas, art, placement.x, top, pose)
        } else {
          drawArt(canvas, art, placement.x, top, { ...pose, bubble: null })
          // Just above its head, a little to the right, where there's room.
          if (pose.bubble) drawBubble(canvas, pose.bubble, placement.x + 3, top - BUBBLE_HEIGHT - 1)
        }
      }
      drawCanvas(frame, { x: rect.x, y: rect.y, columns: rect.columns, rows: canvasRows }, canvas)

      const y = rect.y + canvasRows
      for (const label of layout.labels) {
        put(frame, rect.x + label.x, y, label.width, label.text, label.session === selected ? { bold: true } : MUTED)
      }
      if (layout.hidden) {
        const more = `+${layout.hidden}`
        put(frame, rect.x + rect.columns - more.length, y, more.length, more, MUTED)
      }
    },
  }
}

/** A little one drawn by itself, for the game panel: your opponent. */
export function createMascot(character: Character) {
  const canvas = createCanvas("blocks")
  const art = character.child
  const columns = art.width + 2 * MAX_SWAY
  const rows = Math.ceil((art.height + MAX_RISE) / 2)

  return {
    columns,
    rows,
    draw(frame: Frame, x: number, y: number, status: SpriteStatus, time: number) {
      if (canvas.width !== columns || canvas.height !== rows * 2) canvas.resize(columns, rows)
      else canvas.clear()
      const pose = poseAt(status, time, seedOf("mascot"))
      drawArt(canvas, art, MAX_SWAY, rows * 2 - art.height, { ...pose, bubble: null })
      drawCanvas(frame, { x, y, columns, rows }, canvas)
    },
  }
}
