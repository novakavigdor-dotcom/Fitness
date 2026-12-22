import { describe, expect, it } from 'vitest';
import { AI_STATS_PROMPT, parseAiStats } from './aiStats';

const D = '2026-12-22';

describe('AI watch stats reply', () => {
  it('reads the prompt example', () => {
    const line = AI_STATS_PROMPT.split('\n').find((l) => l.startsWith('LOCKEDIN'))!;
    const r = parseAiStats(line, D)!;
    expect(r.stats).toMatchObject({ steps: 8432, activeCal: 512, restingCal: 1700, totalCal: 2212, exerciseMin: 45, distanceKm: 6.2, sleepMin: 440, deepMin: 70, remMin: 95, spo2: 97 });
  });

  it('survives chat, code fences, spaces and miles', () => {
    const r = parseAiStats('Here you go!\n```\nLOCKEDIN steps = 10,250 & dist=3.1mi & sleep=6h45m\n```\nHope that helps', D)!;
    expect(r.stats.steps).toBe(10250);
    expect(r.stats.distanceKm).toBeCloseTo(4.99, 1);
    expect(r.stats.sleepMin).toBe(405);
  });

  it('takes total calories when that is all the watch shows', () => {
    expect(parseAiStats('LOCKEDIN steps=5000&tcal=2,850', D)!.stats).toEqual({ steps: 5000, totalCal: 2850 });
  });

  it('ignores junk and impossible numbers', () => {
    expect(parseAiStats('', D)).toBeNull();
    expect(parseAiStats('I could not read the screenshot.', D)).toBeNull();
    expect(parseAiStats('LOCKEDIN steps=99999999', D)).toBeNull();
    expect(parseAiStats('LOCKEDIN weight=80&lat=43', D)).toBeNull();
  });
});
