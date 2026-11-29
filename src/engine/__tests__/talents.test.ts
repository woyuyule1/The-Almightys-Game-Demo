import { describe, expect, it } from 'vitest';
import { achievementPanel, achievementReward } from '../achievements';
import { startGame } from '../game';
import { applyTalentStart, talentSlots } from '../talents';
import { TEST_PLAYER } from '../testing/fixtures';
import { loadRealContentPack } from '../testing/realContent';
import type { AchievementDef, ContentPack, GameState } from '../types';

const pack: ContentPack = loadRealContentPack();

function newGame(talents: string[] = []): GameState {
  return startGame(pack, { player: TEST_PLAYER, seed: 12, talents });
}

describe('53. 天赋：开局生效', () => {
  it('聪颖过人：开局智商 +5', () => {
    const plain = newGame();
    const smart = newGame(['talent.smart']);
    expect(smart.stats.iq).toBe(plain.stats.iq + 5);
    expect(smart.talents).toEqual(['talent.smart']);
  });

  it('骨质疏松：开局体能 -5', () => {
    const plain = newGame();
    const weak = newGame(['talent.bones']);
    expect(weak.stats.stamina).toBe(plain.stats.stamina - 5);
  });

  it('天生媚体：开局带《如何让富婆爱上我》', () => {
    const state = newGame(['talent.charm']);
    expect(state.items.some((item) => item.itemId === 'rich_love')).toBe(true);
  });

  it('没激活就不生效', () => {
    const state = newGame();
    expect(state.talents).toBeUndefined();
    expect(state.items.some((item) => item.itemId === 'rich_love')).toBe(false);
  });
});

describe('54. 天赋：槽位', () => {
  it('初始 3 格，「奇人异士」+3（自己也占一格）', () => {
    expect(talentSlots([], pack)).toBe(3);
    expect(talentSlots(['talent.slots'], pack)).toBe(6);
    expect(talentSlots(['talent.slots', 'talent.smart'], pack)).toBe(6);
  });
});

describe('55. 成就奖励点数', () => {
  it('默认基础分按品质（没写 baseScore 的按 10 / 20 / 25 / 50）', () => {
    const defaults: Record<string, number> = { rare: 10, epic: 20, crazy: 25, legendary: 50 };
    for (const def of pack.achievements ?? []) {
      if (def.baseScore !== undefined) continue;
      const expected = defaults[def.quality] * (def.difficultyMultiplier ?? 1);
      expect(achievementReward(def), def.id).toBe(expected);
    }
  });

  it('baseScore / difficultyMultiplier 可在 json 里覆盖', () => {
    const def: AchievementDef = {
      id: 'x',
      name: 'x',
      quality: 'rare',
      description: '',
      condition: [],
      baseScore: 7,
      difficultyMultiplier: 3,
    };
    expect(achievementReward(def)).toBe(21);
  });

  it('面板里带 reward 和 claimed', () => {
    const panel = achievementPanel(['ach.reverse'], pack, ['ach.reverse']);
    const item = panel.items.find((entry) => entry.id === 'ach.reverse');
    expect(item?.reward).toBe(10);
    expect(item?.claimed).toBe(true);
    const other = panel.items.find((entry) => entry.id === 'ach.meeting');
    expect(other?.claimed).toBe(false);
  });
});

describe('56. 天赋：数值与激活规则', () => {
  it('开局应用只处理 init 类效果', () => {
    const state = newGame();
    const lines = applyTalentStart(state, pack, ['talent.poor']);
    expect(lines).toHaveLength(0); // 莫欺少年穷是 18 岁才给，开局无事发生
  });
});

describe('59. 新天赋：作弊卡 / 幸运 / 灵视', () => {
  it('封弊者：开局作弊卡 +1', () => {
    const plain = newGame();
    const hacker = newGame(['talent.hacker']);
    expect(hacker.godCards.cheat).toBe(plain.godCards.cheat + 1);
  });

  it('四叶草：开局幸运 +5', () => {
    const plain = newGame();
    const clover = newGame(['talent.clover']);
    expect(clover.luck).toBe(plain.luck + 5);
  });

  it('转世灵童：开局灵视 +10', () => {
    const plain = newGame();
    const reborn = newGame(['talent.reborn']);
    expect(reborn.spiritSight).toBe(plain.spiritSight + 10);
    expect(reborn.spiritSightBase).toBe(plain.spiritSightBase + 10);
  });
});
