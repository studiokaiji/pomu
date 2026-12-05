import assert from "node:assert/strict"
import { test } from "node:test"
import { createTestApp } from "tui"
import { createDemo } from "../examples/sprites.ts"
import { loadBuiltinCharacters } from "../src/sprite/character.ts"

const BLOCKS = /[▀▄█]/

test("the demo draws each character and its children, and switches with the arrows", () => {
  let quit = false
  const app = createTestApp({ ...createDemo(loadBuiltinCharacters(), () => (quit = true)), columns: 80, rows: 24 })
  assert.match(app.screen()[0] ?? "", /ねこ \/ Cat {2}\(1\/7\)/)
  assert.ok(app.screen().some((row) => BLOCKS.test(row)))
  assert.ok(app.find("main: waiting"))
  assert.ok(app.find("running") && app.find("thinking") && app.find("done"))

  for (let frame = 0; frame < 120; frame++) app.advance(1000 / 30)

  app.press("right")
  assert.match(app.screen()[0] ?? "", /ひよこ \/ Chick {2}\(2\/7\)/)
  app.press("left")
  app.press("left")
  assert.match(app.screen()[0] ?? "", /ペンギン \/ Penguin {2}\(7\/7\)/)
  app.press("down")
  assert.ok(app.find("main: running"))

  for (let i = 0; i < 7; i++) {
    app.press("right")
    app.advance(200)
    assert.ok(app.screen().some((row) => BLOCKS.test(row)))
  }

  assert.equal(quit, false)
  app.press("q")
  assert.equal(quit, true)
})

test("the demo survives a screen too small for it", () => {
  const app = createTestApp({ ...createDemo(loadBuiltinCharacters(), () => {}), columns: 20, rows: 5 })
  app.advance(500)
  app.resize(100, 30)
  app.advance(500)
  assert.ok(app.screen().some((row) => BLOCKS.test(row)))
})
