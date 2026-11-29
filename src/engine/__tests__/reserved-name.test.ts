import { describe, expect, it } from 'vitest';
import { isReservedName, sanitizeNameField } from '../names';

describe('32. 取名彩蛋：同时含「上」「帝」视为被占用', () => {
  it('上帝 / 帝上 / 上帝老儿 都被占', () => {
    expect(isReservedName('上帝')).toBe(true);
    expect(isReservedName('帝上')).toBe(true);
    expect(isReservedName('上帝老儿')).toBe(true);
    expect(isReservedName('上帝老儿你别走')).toBe(true);
  });

  it('只有其中一个字的名字合法', () => {
    expect(isReservedName('上官婉儿')).toBe(false); // 只有「上」
    expect(isReservedName('玉皇帝帝')).toBe(false); // 只有「帝」
    expect(isReservedName('帝释天')).toBe(false);
    expect(isReservedName('王上')).toBe(false);
  });

  it('普通名字不受影响', () => {
    for (const name of ['张三', '李四', '实习生', '欧阳修']) {
      expect(isReservedName(name)).toBe(false);
    }
  });
});

describe('33. 取名输入清洗', () => {
  it('只留汉字，最多两个字', () => {
    expect(sanitizeNameField('张')).toBe('张');
    expect(sanitizeNameField('张三')).toBe('张三');
    expect(sanitizeNameField('张三丰')).toBe('张三');
    expect(sanitizeNameField('zhang')).toBe('');
    expect(sanitizeNameField('张3')).toBe('张');
    expect(sanitizeNameField('上 帝')).toBe('上帝');
  });

  it('输入法合成中的拼音不会被当成非法字符吞掉再回写（清洗只负责最终值）', () => {
    // 合成中 React 收到的是原始串，这里只验证清洗函数本身不越权
    expect(sanitizeNameField('shang')).toBe('');
    expect(sanitizeNameField('上xia')).toBe('上');
  });
});
