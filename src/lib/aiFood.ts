/**
 * Log food from a photo with any AI chat app (Claude, ChatGPT, Gemini…).
 * The player copies AI_FOOD_PROMPT, sends it with a photo, and pastes the
 * reply back. parseAiFood reads that reply. Pure, so it's easy to test.
 * No photo ever reaches Locked In: it only goes to the player's own AI app.
 */

export const AI_FOOD_PROMPT = `I'm logging food in a fitness app. Look at the photo I'm sending (and any note I add) and estimate every food and drink in it, including oils, sauces and dressings.

Reply with ONLY a code block in exactly this format, one food per line, nothing else:

LOCKEDIN
Food name and portion | calories | protein g | carbs g | fat g | fiber g

Rules:
- Whole numbers only, no units in the number columns.
- Name includes the portion, e.g. "Grilled chicken breast 6 oz".
- If you're unsure of a portion, pick a realistic middle estimate.
- No totals line.

Example:
LOCKEDIN
Grilled chicken breast 6 oz | 280 | 52 | 0 | 6 | 0
White rice 1 cup | 205 | 4 | 45 | 0 | 1`;

export interface AiFood {
  name: string;
  cal: number;
  protein: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
}

/** Same limits the security rules use. */
const LIMITS = { cal: 20000, protein: 1000, macro: 2000 };

function num(raw: string | undefined, max: number): number | undefined {
  if (raw === undefined) return undefined;
  const m = /-?\d+(?:[.,]\d+)?/.exec(raw.replace(/(\d),(\d{3})\b/g, '$1$2'));
  if (!m) return undefined;
  const n = Number(m[0].replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.min(max, Math.round(n));
}

/**
 * Reads the AI's reply. Tolerates code fences, bullets, a missing LOCKEDIN
 * header, units ("280 cal", "52g"), a header row and a totals row.
 */
export function parseAiFood(text: string): AiFood[] {
  const out: AiFood[] = [];
  for (const rawLine of String(text ?? '').split(/\r?\n|;/)) {
    const line = rawLine.replace(/`/g, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    if (!line.includes('|')) continue;
    const cells = line
      .split('|')
      .map((c) => c.trim())
      .filter((c, i, all) => !(c === '' && (i === 0 || i === all.length - 1))); // markdown table edges
    if (cells.length < 3) continue;
    const name = cells[0].replace(/\*\*/g, '').trim();
    if (!name || /^(food|item|name)\b/i.test(name) || /^total/i.test(name) || /^-+$/.test(name.replace(/[:\s]/g, ''))) continue;
    const cal = num(cells[1], LIMITS.cal);
    const protein = num(cells[2], LIMITS.protein);
    if (cal === undefined && protein === undefined) continue;
    const food: AiFood = { name: name.slice(0, 80), cal: cal ?? 0, protein: protein ?? 0 };
    const carbs = num(cells[3], LIMITS.macro);
    const fat = num(cells[4], LIMITS.macro);
    const fiber = num(cells[5], LIMITS.macro);
    if (carbs !== undefined) food.carbs = carbs;
    if (fat !== undefined) food.fat = fat;
    if (fiber !== undefined) food.fiber = fiber;
    if (food.cal > 0 || food.protein > 0) out.push(food);
  }
  return out.slice(0, 30);
}
