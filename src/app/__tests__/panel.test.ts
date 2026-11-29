import { describe, expect, it } from 'vitest';
import { healthTone, isInvertedStat, statTone } from '../components/Panel';

describe('UI. 六维配色方向', () => {
  it('普通维度：负值红、正值绿', () => {
    expect(statTone('iq', 10)).toBe('pos');
    expect(statTone('iq', -10)).toBe('neg');
    expect(statTone('stamina', -1)).toBe('neg');
  });

  it('焦虑反过来：正值红、负值绿', () => {
    expect(isInvertedStat('anxiety')).toBe(true);
    expect(statTone('anxiety', 10)).toBe('neg');
    expect(statTone('anxiety', -10)).toBe('pos');
  });

  it('0 不染色', () => {
    expect(statTone('iq', 0)).toBe('');
    expect(statTone('anxiety', 0)).toBe('');
  });

  it('只有焦虑是反向维度', () => {
    expect(['iq', 'eq', 'fq', 'stamina', 'charm'].map(isInvertedStat)).toEqual([false, false, false, false, false]);
  });
});

describe('UI. 生命条配色阈值', () => {
  it('低于 1/3 为红色', () => {
    expect(healthTone(0, 10)).toBe('bad');
    expect(healthTone(3, 10)).toBe('bad');
  });

  it('1/3 ~ 2/3 之间为橙色', () => {
    expect(healthTone(4, 10)).toBe('warn');
    expect(healthTone(5, 10)).toBe('warn');
    expect(healthTone(6, 10)).toBe('warn');
  });

  it('高于 2/3 为绿色', () => {
    expect(healthTone(7, 10)).toBe('good');
    expect(healthTone(10, 10)).toBe('good');
  });

  it('上限为 0 时按红色处理（避免除零）', () => {
    expect(healthTone(0, 0)).toBe('bad');
  });
});
