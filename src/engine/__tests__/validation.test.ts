import { describe, expect, it } from 'vitest';
import {
  lintAuthoredContent,
  validateTemplateVars,
  validateCondition,
  validateEffect,
  validateEndings,
  validateEventDef,
  validateRequirement,
} from '../../data/schema/validator';

const validEvent = {
  id: 'ok.event',
  title: '事件',
  text: 'TODO 正文',
  year: 5,
  options: [
    {
      id: 'A',
      text: '选项 A',
      requirements: [{ target: 'stat:iq', op: '>=', value: 10 }],
      successEffects: [{ type: 'addStat', key: 'iq', delta: 1 }],
      failureEffects: [{ type: 'addStat', key: 'anxiety', delta: 1 }],
    },
    { id: 'B', text: '选项 B', successEffects: [{ type: 'addCoins', delta: 10 }] },
    { id: 'C', text: '选项 C', successEffects: [{ type: 'addCard', card: 'rewind', delta: 1 }] },
    { id: 'D', text: '选项 D', successEffects: [{ type: 'setFlag', key: 'flag', value: true }] },
  ],
};

function errorCodes(issues: { level: string; code: string }[]): string[] {
  return issues.filter((i) => i.level === 'error').map((i) => i.code);
}

describe('8. 事件与内容校验', () => {
  it('合法事件没有错误', () => {
    const issues = validateEventDef(validEvent, 'event.json');
    expect(errorCodes(issues)).toEqual([]);
  });

  it('选项数量必须恰好 4 个', () => {
    const three = { ...validEvent, options: validEvent.options.slice(0, 3) };
    expect(errorCodes(validateEventDef(three, 'e.json'))).toContain('event.options.length');

    const five = { ...validEvent, options: [...validEvent.options, { id: 'E', text: 'E', successEffects: [] }] };
    expect(errorCodes(validateEventDef(five, 'e.json'))).toContain('event.options.length');
  });

  it('事件 id / 选项 id 必须唯一（选项内重复）', () => {
    const dup = {
      ...validEvent,
      options: [validEvent.options[0], validEvent.options[1], validEvent.options[2], { ...validEvent.options[3], id: 'A' }],
    };
    expect(errorCodes(validateEventDef(dup, 'e.json'))).toContain('event.optionIdDuplicate');
  });

  it('效果必须合法', () => {
    expect(errorCodes(validateEffect({ type: 'nope' }, 'e'))).toContain('effect.unknown');
    expect(errorCodes(validateEffect({ type: 'addStat', key: 'zzz', delta: 1 }, 'e'))).toContain('effect.statKey');
    expect(errorCodes(validateEffect({ type: 'addStat', delta: 1 }, 'e'))).toContain('effect.missingField');
    expect(errorCodes(validateEffect({ type: 'addCard', card: 'gold', delta: 1 }, 'e'))).toContain('effect.card');
    expect(errorCodes(validateEffect({ type: 'addLuck', delta: 'x' }, 'e'))).toContain('effect.fieldType');
  });

  it('条件必须合法', () => {
    expect(errorCodes(validateCondition({ target: 'flag:origin', op: '==', value: 'beggar' }, 'c'))).toEqual([]);
    expect(errorCodes(validateCondition({ target: 'stat:iq', op: '~', value: 1 }, 'c'))).toContain('condition.op');
    expect(errorCodes(validateCondition({ target: 'unknownTarget', op: '==', value: 1 }, 'c'))).toContain(
      'target.unknown',
    );
    expect(errorCodes(validateCondition({ target: 'stat:iq', op: '>=', value: 'x' }, 'c'))).toContain(
      'condition.value',
    );
  });

  it('requirement 不支持 flag，且 op 只能是数值比较', () => {
    expect(errorCodes(validateRequirement({ target: 'flag:a', op: '==', value: 1 }, 'r'))).toContain('target.flag');
    expect(errorCodes(validateRequirement({ target: 'stat:iq', op: '!=', value: 1 }, 'r'))).toContain(
      'requirement.op',
    );
  });

  it('结局配置的映射必须指向已定义结局', () => {
    const issues = validateEndings(
      {
        endings: [{ id: 'a', text: 'A' }],
        mapping: { statMax: 'a', statMin: 'missing_id' },
      },
      'endings.json',
    );
    expect(issues.some((i) => i.code === 'endings.mappingMissing')).toBe(true);
  });

  it('非 TODO 的剧情文案必须声明 authoredBy=user', () => {
    const authored = lintAuthoredContent({ ...validEvent, text: '一段看起来像剧情的文本' }, 'e.json');
    expect(errorCodes(authored)).toContain('content.unattributed');

    const declared = lintAuthoredContent(
      { ...validEvent, text: '一段看起来像剧情的文本', _meta: { authoredBy: 'user' } },
      'e.json',
    );
    expect(errorCodes(declared)).toEqual([]);

    const todo = lintAuthoredContent({ ...validEvent, text: 'TODO：待填写' }, 'e.json');
    expect(errorCodes(todo)).toEqual([]);
  });
});


describe('模板变量校验', () => {
  const base = {
    id: 'tpl.event',
    title: '标题',
    text: '你好 {{fullName}}，今年 {{age}} 岁',
    options: [{ id: 'A', text: '{{surname}} 家', successEffects: [], successText: '金币 {{coins}}' }],
  };

  it('认识的变量不报错', () => {
    expect(validateTemplateVars(base, 'e.json')).toEqual([]);
  });

  it('大小写写错会被拦下（{{fullname}}）', () => {
    const issues = validateTemplateVars({ ...base, text: '你好 {{fullname}}' }, 'e.json');
    expect(issues.map((i) => i.code)).toEqual(['content.templateVar']);
    expect(issues[0].message).toContain('fullname');
  });

  it('选项结果里的错拼也能查出来', () => {
    const issues = validateTemplateVars(
      { ...base, options: [{ id: 'A', text: 'A', successEffects: [], successText: '{{stat:iqq}}' }] },
      'e.json',
    );
    expect(issues.map((i) => i.code)).toEqual(['content.templateVar']);
  });

  it('stat: / asset: / flag: 前缀的变量合法', () => {
    const ok = {
      ...base,
      text: '{{stat:iq}} {{asset:coins}} {{flag:origin}}',
    };
    expect(validateTemplateVars(ok, 'e.json')).toEqual([]);
  });
});
