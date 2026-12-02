import type { AnswerResolution, Challenge } from "@/lib/content/types";

/**
 * The Challenge_Catalog: five original, fictional Challenges in their fixed
 * order (Req 4.11). Every string is copied from design.md "Challenge_Catalog".
 * Each scenario states its own RULE, so the single correct answer can be
 * deduced from the text.
 */
export const CHALLENGES = [
  {
    id: "forbidden-door",
    title: "The Forbidden Door",
    scenario:
      "A door stands at the end of the corridor, and a brass plate is screwed above the handle. RULE I, it reads: If you count seven candles in this hall, keep walking. If you count eight, walk backward until seven remain. You turn. Candles line the wall behind you, and you count them twice to be sure. Eight. Seven of the flames lean and gutter in the draft. The eighth stands perfectly still, as if the air refuses to touch it.",
    question:
      "The plate gave you a rule, and you have counted eight candles. What do you do?",
    options: [
      { id: "a", label: "Open the door and keep walking forward." },
      {
        id: "b",
        label: "Walk backward down the hall until only seven flames remain.",
      },
      { id: "c", label: "Pinch out the eighth, unflickering flame yourself." },
      {
        id: "d",
        label: "Wait for the eighth flame to flicker like the others.",
      },
    ],
    correctOptionId: "b",
    personality: {
      paletteShift: "bg-door",
      typographyDistortion: "low-slow-warp",
      ambientLayer: "drone-low",
      transitionStyle: "doors-part-wipe",
    },
  },
  {
    id: "whispering-room",
    title: "The Whispering Room",
    scenario:
      "The small room is papered floor to ceiling with the same printed line. RULE II: This room always demands a reply, and the reply must be a question. Answer with a statement, or fail to answer within one breath, and it stops whispering and begins to listen. The paper settles. Against your ear, close enough to feel, a voice breathes a single question: 'Did you hear that?'",
    question:
      "The room is waiting for your reply, and you have one breath. What do you say?",
    options: [
      { id: "a", label: "'No. That was nothing at all.'" },
      { id: "b", label: "'What is it you think I should have heard?'" },
      { id: "c", label: "Say nothing and hold your breath." },
      { id: "d", label: "'Yes. I heard you perfectly.'" },
    ],
    correctOptionId: "b",
    personality: {
      paletteShift: "bg-whisper",
      typographyDistortion: "horizontal-shear-jitter",
      ambientLayer: "whisper-bed",
      transitionStyle: "lateral-parallax-drift",
    },
  },
  {
    id: "unknown-visitor",
    title: "The Unknown Visitor",
    scenario:
      "Someone is on the other side of the front door. Carved into the frame is RULE III: A friend always answers your knock with one more knock than you gave. Anything else standing here is not a friend. Open the door only for a friend. You rap the wood three times and hold still. After a pause, the answer comes back through the door, slow and deliberate: knock — knock — knock. Three. Then nothing.",
    question:
      "You knocked three times and three knocks answered. Do you open the door?",
    options: [
      { id: "a", label: "Open it — three knocks means a friend has come." },
      {
        id: "b",
        label: "Leave the door shut; three in return is not a friend.",
      },
      {
        id: "c",
        label: "Knock a fourth time yourself to finish the friendly count.",
      },
      { id: "d", label: "Open it only if a fifth knock follows." },
    ],
    correctOptionId: "b",
    personality: {
      paletteShift: "bg-visitor",
      typographyDistortion: "vertical-stretch",
      ambientLayer: "heartbeat-pulse",
      transitionStyle: "slow-push-in-zoom",
    },
  },
  {
    id: "last-warning",
    title: "The Last Warning",
    scenario:
      "Two tall mirrors face you across a narrow hall, and a placard hangs between them. RULE IV: One mirror reflects this hall truly and copies your every movement. The other lies and reflects everything reversed, and it moves on its own. In the lying mirror, the unlocked door appears on your left. You stand dead still. The left mirror holds its reflection motionless with you. In the right mirror, your reflection slowly turns its head while you do not.",
    question: "You must reach the unlocked door. Which way do you go?",
    options: [
      { id: "a", label: "Left — follow the door the moving mirror shows." },
      {
        id: "b",
        label: "Right — reverse the liar, since it moves on its own.",
      },
      { id: "c", label: "Stand still until both mirrors finally agree." },
      { id: "d", label: "Shatter the moving mirror and climb through." },
    ],
    correctOptionId: "b",
    personality: {
      paletteShift: "bg-warning",
      typographyDistortion: "heavy-displacement",
      ambientLayer: "alarm-drone",
      transitionStyle: "hard-cut-grain-surge",
    },
  },
  {
    id: "final-choice",
    title: "The Final Choice",
    scenario:
      "Three doors end the house. A sign is nailed to each, and burned beneath them all is RULE V: At most one of these three signs tells the truth. DOOR ONE: 'The way out is behind this door.' DOOR TWO: 'The way out is not behind this door.' DOOR THREE: 'The way out is not behind Door One.' The corridor behind you is already gone.",
    question: "At most one sign is true. Behind which door is the way out?",
    options: [
      { id: "a", label: "Door One." },
      { id: "b", label: "Door Two." },
      { id: "c", label: "Door Three." },
    ],
    correctOptionId: "b",
    personality: {
      paletteShift: "bg-final",
      typographyDistortion: "max-displacement",
      ambientLayer: "choir-void",
      transitionStyle: "iris-reveal",
    },
  },
] as const satisfies readonly Challenge[];

/**
 * Classifies a selected option. Returns `'invalid'` when `optionId` names no
 * option of `challenge`, so the caller dispatches no event (Req 5.11).
 */
export function resolveAnswer(
  challenge: Challenge,
  optionId: string,
): AnswerResolution {
  if (!challenge.options.some((option) => option.id === optionId)) {
    return "invalid";
  }
  return optionId === challenge.correctOptionId ? "correct" : "incorrect";
}
