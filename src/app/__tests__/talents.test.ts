import { describe, expect, it } from 'vitest';
import { activateTalent, deactivateTalent, resetTalents, talentList, talentSlotsOf } from '../talents';
import { loadRealContentPack } from '../../engine/testing/realContent';

const pack = loadRealContentPack();

describe('57. 天赋激活 / 取消 / 重置', () => {
  it('激活扣点数，取消返还', () => {
    const start = { points: 100, active: [] as string[] };
    const on = activateTalent('talent.smart', start, pack);
    expect(on.ok).toBe(true);
    expect(on.points).toBe(80);
    expect(on.active).toEqual(['talent.smart']);

    const off = deactivateTalent('talent.smart', { points: 80, active: ['talent.smart'] }, pack);
    expect(off.points).toBe(100);
    expect(off.active).toEqual([]);
  });

  it('点数不够时激活不了', () => {
    const result = activateTalent('talent.smart', { points: 5, active: [] }, pack);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('天赋点不足');
  });

  it('格子满了激活不了（默认 3 格）', () => {
    const full = { points: 1000, active: ['talent.smart', 'talent.poor', 'talent.bones'] };
    const result = activateTalent('talent.charm', full, pack);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('激活位已满');
  });

  it('奇人异士把格子加到 6', () => {
    const withSlots = { points: 1000, active: ['talent.slots'] };
    expect(talentSlotsOf(withSlots.active, pack)).toBe(6);
    const result = activateTalent('talent.charm', withSlots, pack);
    expect(result.ok).toBe(true);
  });

  it('骨质疏松：激活给 10 点，取消要还回去', () => {
    const on = activateTalent('talent.bones', { points: 0, active: [] }, pack);
    expect(on.ok).toBe(true);
    expect(on.points).toBe(10);

    const off = deactivateTalent('talent.bones', { points: 10, active: ['talent.bones'] }, pack);
    expect(off.points).toBe(0);
  });

  it('点数不足 10 时无法取消骨质疏松', () => {
    const off = deactivateTalent('talent.bones', { points: 4, active: ['talent.bones'] }, pack);
    expect(off.ok).toBe(false);
    expect(off.active).toEqual(['talent.bones']);
    expect(off.message).toContain('无法取消');
  });

  it('一键重置：全部取消并返还', () => {
    const state = { points: 0, active: ['talent.smart', 'talent.charm'] };
    const reset = resetTalents({ points: 700, active: state.active }, pack);
    expect(reset.ok).toBe(true);
    expect(reset.active).toEqual([]);
    expect(reset.points).toBe(700 + 20 + 500); // 把当初付的 520 点还回来
  });

  it('重置后点数会变负时整体拒绝', () => {
    // 骨质疏松已经给过 10 点，只剩 4 点时重置会倒欠
    const reset = resetTalents({ points: 4, active: ['talent.bones'] }, pack);
    expect(reset.ok).toBe(false);
    expect(reset.active).toEqual(['talent.bones']);
  });

  it('列表里会带上可用性与原因', () => {
    const items = talentList({ points: 0, active: [] }, pack);
    const charm = items.find((item) => item.id === 'talent.charm');
    expect(charm?.usable).toBe(false);
    expect(charm?.reason).toContain('天赋点不足');
    const bones = items.find((item) => item.id === 'talent.bones');
    expect(bones?.usable).toBe(true);
  });
});
