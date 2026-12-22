import { describe, expect, it } from 'vitest';
import { AI_FOOD_PROMPT, parseAiFood } from './aiFood';

describe('AI food reply', () => {
  it('reads the exact format the prompt asks for', () => {
    const reply = '```\nLOCKEDIN\nGrilled chicken breast 6 oz | 280 | 52 | 0 | 6 | 0\nWhite rice 1 cup | 205 | 4 | 45 | 0 | 1\n```';
    expect(parseAiFood(reply)).toEqual([
      { name: 'Grilled chicken breast 6 oz', cal: 280, protein: 52, carbs: 0, fat: 6, fiber: 0 },
      { name: 'White rice 1 cup', cal: 205, protein: 4, carbs: 45, fat: 0, fiber: 1 },
    ]);
  });

  it('survives chatty replies, units, bullets, tables and totals', () => {
    const reply = `Sure! Here's my estimate:

| Food | Calories | Protein | Carbs | Fat | Fiber |
|---|---|---|---|---|---|
| **Big Mac** | 590 cal | 25g | 46g | 34g | 3g |
- Fries, medium | 1,020 kcal | 5 g | 44 | 17 | 4
Total | 1610 | 30 | 90 | 51 | 7

Enjoy!`;
    expect(parseAiFood(reply)).toEqual([
      { name: 'Big Mac', cal: 590, protein: 25, carbs: 46, fat: 34, fiber: 3 },
      { name: 'Fries, medium', cal: 1020, protein: 5, carbs: 44, fat: 17, fiber: 4 },
    ]);
  });

  it('accepts just name, calories and protein; semicolons as line breaks', () => {
    expect(parseAiFood('Apple | 95 | 0; Greek yogurt 1 cup | 130 | 23.6')).toEqual([
      { name: 'Apple', cal: 95, protein: 0 },
      { name: 'Greek yogurt 1 cup', cal: 130, protein: 24 },
    ]);
  });

  it('ignores junk and caps silly numbers', () => {
    expect(parseAiFood('')).toEqual([]);
    expect(parseAiFood('no pipes here at all')).toEqual([]);
    expect(parseAiFood('Water | 0 | 0')).toEqual([]);
    expect(parseAiFood('Mystery | -50 | abc')).toEqual([]);
    expect(parseAiFood(`${'x'.repeat(120)} | 99999 | 5000`)[0]).toEqual({ name: 'x'.repeat(80), cal: 20000, protein: 1000 });
  });

  it('the prompt asks for the format the reader understands', () => {
    const example = AI_FOOD_PROMPT.slice(AI_FOOD_PROMPT.indexOf('Example:'));
    expect(parseAiFood(example)).toHaveLength(2);
    expect(AI_FOOD_PROMPT).toContain('LOCKEDIN');
  });
});
