import assert from "node:assert/strict"
import { test } from "node:test"
import { createCanvas, createTestApp, drawCanvas, type Canvas } from "tui"
import { loadBuiltinCharacters, parseCharacter } from "../src/sprite/character.ts"
import { BUBBLE_WIDTH, bubbleAt, drawArt, drawBubble, drawCharacter, footprintOf } from "../src/sprite/draw.ts"
import { poseAt, type Pose } from "../src/sprite/motion.ts"

const OUTLINE = 0x102030
const WHITE = 0xffffff
const EYE = 0x000000

const blob = parseCharacter({
  id: "blob",
  name: { ja: "ぶろぶ", en: "Blob" },
  palette: { o: "#102030", w: "#ffffff", e: "#000000" },
  main: [".oo.", "oeeo", "oeeo", "owwo"],
  child: [".o.", "oeo"],
})

const still: Pose = { dx: 0, dy: 0, eyesClosed: false, bubble: null }

function canvasOf(columns = 40, rows = 20): Canvas {
  const canvas = createCanvas("blocks")
  canvas.resize(columns, rows)
  return canvas
}

/** Every pixel set on a canvas, as "x,y". */
function setPixels(canvas: Canvas): Set<string> {
  const set = new Set<string>()
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) if (canvas.get(x, y) >= 0) set.add(`${x},${y}`)
  }
  return set
}

test("pixels land at the drawn position, moved by the pose", () => {
  const canvas = canvasOf()
  drawCharacter(canvas, blob, "main", 5, 6, still)
  assert.equal(canvas.get(6, 6), OUTLINE)
  assert.equal(canvas.get(5, 7), OUTLINE)
  assert.equal(canvas.get(6, 9), WHITE)
  assert.equal(canvas.get(6, 8), EYE)
  assert.equal(setPixels(canvas).size, 14)

  const moved = canvasOf()
  drawCharacter(moved, blob, "main", 5, 6, { ...still, dx: 1, dy: -3 })
  assert.equal(moved.get(7, 3), OUTLINE)
  assert.equal(moved.get(6, 3), -1)

  const child = canvasOf()
  drawCharacter(child, blob, "child", 0, 0, still)
  assert.deepEqual([...setPixels(child)].sort(), ["0,1", "1,0", "1,1", "2,1"])
  assert.equal(child.get(1, 1), EYE)
})

test("transparent pixels leave the canvas as it was", () => {
  const canvas = canvasOf()
  drawCharacter(canvas, blob, "main", 0, 0, still)
  for (const [x, y] of [[0, 0], [3, 0]] as const) assert.equal(canvas.get(x, y), -1)

  const painted = canvasOf()
  painted.set(0, 0, 0x445566)
  painted.set(1, 0, 0x445566)
  drawCharacter(painted, blob, "main", 0, 0, still)
  assert.equal(painted.get(0, 0), 0x445566)
  assert.equal(painted.get(1, 0), OUTLINE)
})

test("a blink colors each upper eye pixel like the pixel to its left", () => {
  const canvas = canvasOf()
  drawCharacter(canvas, blob, "main", 0, 0, { ...still, eyesClosed: true })
  // Both upper eye pixels take the outline at their left, past the other eye pixel.
  assert.equal(canvas.get(1, 1), OUTLINE)
  assert.equal(canvas.get(2, 1), OUTLINE)
  assert.equal(canvas.get(1, 2), EYE)
  assert.equal(canvas.get(2, 2), EYE)
  // A one-pixel eye has nothing below it and stays open.
  const child = canvasOf()
  drawCharacter(child, blob, "child", 0, 0, { ...still, eyesClosed: true })
  assert.equal(child.get(1, 1), EYE)

  const mochi = loadBuiltinCharacters().find((character) => character.id === "mochi")
  assert.ok(mochi)
  const open = canvasOf()
  const closed = canvasOf()
  drawCharacter(open, mochi, "main", 0, 0, still)
  drawCharacter(closed, mochi, "main", 0, 0, { ...still, eyesClosed: true })
  // Its left eye is at column 5, rows 7 and 8, with white to its left.
  assert.equal(open.get(5, 7), 0x3b2f48)
  assert.equal(closed.get(5, 7), 0xfffaf6)
  assert.equal(closed.get(5, 8), 0x3b2f48)
})

test("a bubble sits beside the top right and stays put as the art bobs", () => {
  const at = bubbleAt(blob.main)
  assert.deepEqual(at, { x: 4, y: -3 })
  const level = canvasOf()
  const raised = canvasOf()
  drawCharacter(level, blob, "main", 10, 10, { ...still, bubble: "?" })
  drawCharacter(raised, blob, "main", 10, 10, { ...still, dy: -1, bubble: "?" })
  const bubble = canvasOf()
  drawBubble(bubble, "?", 14, 7)
  for (const pixel of setPixels(bubble)) {
    const [x = 0, y = 0] = pixel.split(",").map(Number)
    assert.equal(level.get(x, y), bubble.get(x, y))
    assert.equal(raised.get(x, y), bubble.get(x, y))
  }
  // The tail points left at the art; the glyph is a different color from the box.
  assert.notEqual(bubble.get(14, 12), -1)
  assert.equal(bubble.get(14, 7), -1)
  assert.notEqual(bubble.get(17, 8), bubble.get(16, 8))
  assert.ok([...setPixels(bubble)].every((pixel) => Number(pixel.split(",")[0]) < 14 + BUBBLE_WIDTH))
})

test("the footprint holds every pixel of every pose, for every built-in", () => {
  for (const character of loadBuiltinCharacters()) {
    for (const part of ["main", "child"] as const) {
      const art = character[part]
      const box = footprintOf(art)
      const seen = new Set<string>()
      for (const status of ["running", "thinking", "waiting", "done", "idle"] as const) {
        for (let time = 0; time < 4000; time += 20) {
          const canvas = canvasOf(60, 30)
          drawArt(canvas, art, 10, 10, poseAt(status, time, 3))
          for (const pixel of setPixels(canvas)) seen.add(pixel)
        }
      }
      let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
      for (const pixel of seen) {
        const [x = 0, y = 0] = pixel.split(",").map(Number)
        ;[left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)]
      }
      const label = `${character.id} ${part}`
      assert.ok(left >= 10 + box.x && top >= 10 + box.y, label)
      assert.ok(right <= 10 + box.x + box.width && bottom <= 10 + box.y + box.height, label)
      // And it's no bigger than it must be.
      assert.deepEqual({ x: left - 10, y: top - 10, width: right - left, height: bottom - top }, box, label)
    }
  }
})

test("on the screen, two pixels share a cell: the upper one as foreground", () => {
  const canvas = canvasOf(4, 2)
  drawCharacter(canvas, blob, "main", 0, 0, still)
  const app = createTestApp({ columns: 4, rows: 2, view: (frame) => drawCanvas(frame, frame.rect, canvas) })
  assert.deepEqual(app.screen(), ["▄▀▀▄", "█▀▀█"])
  assert.equal(app.cell(1, 0).fg, "#102030")
  assert.equal(app.cell(1, 0).bg, "#000000")
  assert.equal(app.cell(0, 1).fg, "#102030")
  assert.equal(app.cell(1, 1).fg, "#000000")
  assert.equal(app.cell(1, 1).bg, "#ffffff")
})
