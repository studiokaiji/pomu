// Every built-in character, a main with three children, each in its own status.
// `node examples/sprites.ts`: ←→ switch character, ↑↓ change the main's status, q quits.

import { createCanvas, drawCanvas, runApp, text, type AppOptions } from "tui"
import {
  drawCharacter,
  footprintOf,
  loadBuiltinCharacters,
  poseAt,
  seedOf,
  type Character,
  type SpriteStatus,
} from "../src/sprite/index.ts"

const MAIN_STATUSES: SpriteStatus[] = ["waiting", "running", "thinking", "done", "idle"]
const CHILD_STATUSES: SpriteStatus[] = ["running", "thinking", "done"]
const STAGE_TOP = 2
const GAP = 1

export function createDemo(characters: Character[], quit: () => void): AppOptions {
  let index = 0
  let mainStatus = 0
  const canvas = createCanvas("blocks")

  return {
    fps: 30,
    view(frame) {
      const character = characters[index]
      if (!character) return
      const { columns, rows } = frame.rect
      const status = MAIN_STATUSES[mainStatus] ?? "idle"
      text(frame, 1, 0, `pomu sprites  ${character.name.ja} / ${character.name.en}  (${index + 1}/${characters.length})`)

      // Feet on one line: each sprite's footprint starts at the top of the stage or below it.
      const main = footprintOf(character.main)
      const child = footprintOf(character.child)
      const ground = Math.max(character.main.height - main.y, character.child.height - child.y)
      const stageRows = Math.ceil(ground / 2)
      if (canvas.width !== columns || canvas.height !== stageRows * 2) canvas.resize(columns, stageRows)
      else canvas.clear()

      const labelRow = STAGE_TOP + stageRows + 1
      let left = 1
      const mainPose = poseAt(status, frame.time, seedOf(`${character.id}:main`))
      drawCharacter(canvas, character, "main", left - main.x, ground - character.main.height, mainPose)
      text(frame, left, labelRow, `main: ${status}`)
      left += main.width + GAP
      CHILD_STATUSES.forEach((childStatus, i) => {
        const pose = poseAt(childStatus, frame.time, seedOf(`${character.id}:child-${i}`))
        drawCharacter(canvas, character, "child", left - child.x, ground - character.child.height, pose)
        text(frame, left, labelRow, childStatus)
        left += child.width + GAP
      })
      drawCanvas(frame, { x: 0, y: STAGE_TOP, columns, rows: stageRows }, canvas)

      text(frame, 1, rows - 1, "←→ character  ↑↓ main status  q quit")
    },
    keys(key) {
      const count = characters.length
      if (key.name === "left") index = (index + count - 1) % count
      else if (key.name === "right") index = (index + 1) % count
      else if (key.name === "up") mainStatus = (mainStatus + MAIN_STATUSES.length - 1) % MAIN_STATUSES.length
      else if (key.name === "down") mainStatus = (mainStatus + 1) % MAIN_STATUSES.length
      else if (key.name === "char" && key.text === "q") quit()
      else return false
      return true
    },
  }
}

if (import.meta.main) {
  const app = runApp(createDemo(loadBuiltinCharacters(), () => app.exit(0)))
}
