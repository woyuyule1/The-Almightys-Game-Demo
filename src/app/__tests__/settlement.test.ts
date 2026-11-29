import { describe, expect, it } from 'vitest';
import { endingTalentPoints } from '../settlement';

describe('58. 结局结算换天赋点', () => {
  it('失败 ×1 / 常规 ×5 / 成功 ×20', () => {
    expect(endingTalentPoints(30, 'failure')).toBe(30);
    expect(endingTalentPoints(30, 'neutral')).toBe(150);
    expect(endingTalentPoints(30, 'success')).toBe(600);
  });

  it('年龄越大给得越多', () => {
    expect(endingTalentPoints(7, 'failure')).toBe(7);
    expect(endingTalentPoints(60, 'success')).toBe(1200);
  });

  it('负数或异常年龄兜底为 0', () => {
    expect(endingTalentPoints(-5, 'failure')).toBe(0);
  });
});

describe('62. 难度倍率', () => {
  it('结算点还要再乘一次难度倍率', async () => {
    const { endingTalentPoints } = await import('../settlement');
    expect(endingTalentPoints(30, 'neutral', 1)).toBe(150);
    expect(endingTalentPoints(30, 'neutral', 2)).toBe(300);
    expect(endingTalentPoints(30, 'success', 4)).toBe(2400);
  });

  it('轻松档倍率 0：一分不给', async () => {
    const { endingTalentPoints } = await import('../settlement');
    expect(endingTalentPoints(80, 'success', 0)).toBe(0);
  });
});
