/**
 * Daily stats from any watch (Samsung, Garmin, Whoop…) via the player's own
 * AI app: screenshot the watch app, send it with AI_STATS_PROMPT, paste the
 * reply. The reply is one line in the same format the iPhone Shortcut link
 * uses, so parseHealthLink does the checking. Pure.
 */
import { parseHealthLink, type StatKey } from './fitness';

export const AI_STATS_PROMPT = `I'm logging my daily fitness stats in an app. Read the numbers from the screenshot(s) I'm sending (from my watch or health app) for the day shown.

Reply with ONLY a code block holding ONE line in exactly this format, nothing else:

LOCKEDIN steps=8432&acal=512&rcal=1700&ex=45&dist=6.2&fl=10&rhr=58&hrv=42&spo2=97&resp=14.5&vo2=44&sleep=7h20m&deep=70&rem=95&light=230&awake=25

Keys:
steps = steps
acal = active calories burned (kcal). If only TOTAL calories burned is shown, put it as tcal instead.
rcal = resting/BMR calories (kcal)
ex = active or exercise minutes
dist = distance in km (if it's miles, write e.g. 3.9mi)
fl = floors climbed
rhr = resting heart rate (bpm)
hrv = heart rate variability (ms)
spo2 = blood oxygen (%)
resp = breathing rate (breaths/min)
vo2 = VO2 max
sleep = total sleep time, e.g. 7h20m
deep, rem, light, awake = sleep stages in minutes

Rules:
- Only include numbers you can actually see. Leave out every key you can't see. Never guess.
- No spaces in the line.`;

/** Total calories when a watch shows only that (Samsung often does). */
const TOTAL_ONLY = 'tcal';

export interface AiStats {
  stats: Partial<Record<StatKey, number>>;
}

export function parseAiStats(text: string, date: string): AiStats | null {
  const lines = String(text ?? '').replace(/`/g, '').split(/\r?\n/);
  const line =
    lines.find((l) => /LOCKEDIN/i.test(l) && l.includes('=')) ?? lines.find((l) => /\b(steps|acal|sleep|rhr|tcal)\s*=/.test(l));
  if (!line) return null;
  const query = line
    .replace(/^.*?LOCKEDIN[:\s]*/i, '')
    .trim()
    .replace(/\s*([=&])\s*/g, '$1')
    .replace(/\s+/g, '&');
  const q = new URLSearchParams(query);
  q.delete('d');
  const total = q.get(TOTAL_ONLY);
  q.delete(TOTAL_ONLY);
  q.set('d', date);
  const parsed = parseHealthLink(q.toString(), date);
  const stats = { ...(parsed?.stats ?? {}) };
  if (total !== null && stats.totalCal === undefined) {
    const n = Math.round(Number(total.replace(/[^\d.]/g, '')));
    if (Number.isFinite(n) && n > 0 && n <= 30000) stats.totalCal = n;
  }
  return Object.keys(stats).length ? { stats } : null;
}
