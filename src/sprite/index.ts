// Characters, how they move, and how they're drawn: one part for the screens to put where they like.

export {
  BUILTIN_DIR,
  CharacterError,
  loadBuiltinCharacters,
  parseCharacter,
  PART_LIMITS,
  readCharacter,
  type Character,
  type CharacterName,
  type CharacterPart,
  type PixelArt,
} from "./character.ts"
export { MAX_RISE, MAX_SWAY, poseAt, seedOf, type Bubble, type Pose, type SpriteStatus } from "./motion.ts"
export { BUBBLE_HEIGHT, BUBBLE_WIDTH, bubbleAt, drawArt, drawBubble, drawCharacter, footprintOf, type Box } from "./draw.ts"
