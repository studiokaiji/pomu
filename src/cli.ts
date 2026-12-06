#!/usr/bin/env node
import { parseArgs } from "node:util"
import { formatSessions } from "./dump.ts"
import { langFromEnv, type Lang } from "./i18n.ts"
import { createSessionWatcher } from "./log/sessions.ts"
import { runMonitor } from "./monitor/screen.ts"
import { loadBuiltinCharacters, type Character } from "./sprite/index.ts"

const HELP = `pomu — a pixel buddy that watches your Claude Code agents

Usage
  pomu [--plain] [--active <minutes>] [--root <dir>] [--lang ja|en]
  pomu dump [--follow] [--active <minutes>] [--root <dir>]

  (no command)  Watch the active sessions on a full screen: ↑↓ select, enter details,
                g play Hit & Blow, c show or hide the characters, q quit
  dump          Print the active sessions and their agents as text
  --follow      Keep printing every second (Ctrl+C to stop)
  --active      How recently a session must have changed to count as active (default 5)
  --root        Where Claude Code keeps its projects (default ~/.claude/projects)
  --plain       Start without the characters
  --lang        The screen's language (default: from LANG)`

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    follow: { type: "boolean", short: "f" },
    plain: { type: "boolean" },
    active: { type: "string" },
    root: { type: "string" },
    lang: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
})

const command = positionals[0]
if (values.help || (command !== undefined && command !== "dump")) {
  console.log(HELP)
  process.exit(values.help ? 0 : 1)
}

if (values.lang !== undefined && values.lang !== "ja" && values.lang !== "en") {
  console.error("--lang takes ja or en")
  process.exit(1)
}
const lang: Lang = values.lang ?? langFromEnv()

const minutes = values.active === undefined ? 5 : Number(values.active)
if (!Number.isFinite(minutes) || minutes <= 0) {
  console.error("--active takes a number of minutes, such as 5")
  process.exit(1)
}

const watcher = createSessionWatcher({ root: values.root, activeMs: minutes * 60_000 })

if (command === undefined) {
  if (!process.stdout.isTTY) {
    console.error("pomu needs a terminal. Try `pomu dump` to print the sessions as text.")
    process.exit(1)
  }
  const character = defaultCharacter()
  runMonitor({
    poll: () => watcher.poll(),
    lang,
    character,
    opponent: character?.name[lang] ?? "pomu",
    stage: values.plain !== true,
  })
} else {
  dump()
}

/** Mochi, until you can pick a character. Without one, pomu runs with no characters. */
function defaultCharacter(): Character | undefined {
  try {
    return loadBuiltinCharacters().find((character) => character.id === "mochi")
  } catch {
    return undefined
  }
}

function dump() {
  const color = process.stdout.isTTY === true
  const follow = values.follow === true

  const print = () => {
    const text = formatSessions(watcher.poll(), Date.now(), color)
    process.stdout.write(follow ? `\x1b[H\x1b[2J${text}\n` : `${text}\n`)
  }
  print()
  if (follow) {
    const timer = setInterval(print, 1000)
    process.on("SIGINT", () => {
      clearInterval(timer)
      process.stdout.write("\n")
      process.exit(0)
    })
  }
}
