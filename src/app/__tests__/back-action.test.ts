import { describe, expect, it } from 'vitest';
import { resolveBackAction, type Screen } from '../backAction';

describe('UI. 系统返回落点', () => {
  it('主菜单是唯一的真正退出点', () => {
    expect(resolveBackAction('menu')).toBe('leave');
  });

  it('游戏内返回 = 保存并回主菜单', () => {
    expect(resolveBackAction('game')).toBe('saveAndExit');
  });

  it('规则页 / 取名页 / 退出提示页都只回主菜单', () => {
    const screens: Screen[] = ['rules', 'naming', 'exit'];
    for (const screen of screens) expect(resolveBackAction(screen)).toBe('toMenu');
  });

  it('除主菜单外，任何页面都不会直接退出', () => {
    const screens: Screen[] = ['rules', 'naming', 'game', 'exit'];
    for (const screen of screens) expect(resolveBackAction(screen)).not.toBe('leave');
  });
});
