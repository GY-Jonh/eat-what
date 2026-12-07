import { describe, expect, it } from 'vitest';
import { MAX_GROUPS } from '../domain/types';
import { MAX_TRANSFER_CHARS, TRANSFER_PREFIX, countContents, parseTransfer, serializeState } from './transfer';

const sample = {
  version: 1,
  groups: [
    { id: 'g1', name: '早餐', foods: [{ id: 'f1', name: '包子' }, { id: 'f2', name: '豆浆' }] },
    { id: 'g2', name: '午餐', foods: [] },
  ],
  activeGroupId: 'g2',
  settings: { sound: false },
};

describe('serializeState / parseTransfer 往返', () => {
  it('复制出的迁移码能原样导入回来', () => {
    const code = serializeState(sample);
    expect(code.startsWith(TRANSFER_PREFIX)).toBe(true);

    const result = parseTransfer(code);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state).toEqual(sample);
  });

  it('前后多出的空白不影响导入', () => {
    const result = parseTransfer(`\n  ${serializeState(sample)}  \n`);
    expect(result.ok).toBe(true);
  });

  it('前缀被删掉但 JSON 完整时仍可导入', () => {
    const result = parseTransfer(JSON.stringify(sample));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.groups).toHaveLength(2);
  });

  it('缺字段的数据被 sanitize 补全', () => {
    const result = parseTransfer(`${TRANSFER_PREFIX}{"groups":[{"name":"夜宵"}]}`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.activeGroupId).toBe(result.state.groups[0]!.id);
    expect(result.state.settings.sound).toBe(true);
  });
});

describe('parseTransfer 脏输入', () => {
  it('空内容给出可读原因', () => {
    const result = parseTransfer('   ');
    expect(result).toEqual({ ok: false, message: '先粘贴另一台设备复制的内容' });
  });

  it('不是 JSON 时拒绝', () => {
    const result = parseTransfer(`${TRANSFER_PREFIX}hello`);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('迁移码');
  });

  it('JSON 合法但没有分组时拒绝', () => {
    const result = parseTransfer(`${TRANSFER_PREFIX}{"groups":[]}`);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain('没有可用的分组');
  });

  it('超长内容直接拒绝', () => {
    const result = parseTransfer('x'.repeat(MAX_TRANSFER_CHARS + 1));
    expect(result.ok).toBe(false);
  });

  it('超过上限的分组数被截断而不是失败', () => {
    const groups = Array.from({ length: MAX_GROUPS + 5 }, (_, i) => ({
      id: `g${i}`,
      name: `分组${i}`,
      foods: [],
    }));
    const result = parseTransfer(`${TRANSFER_PREFIX}${JSON.stringify({ groups })}`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.groups).toHaveLength(MAX_GROUPS);
  });
});

describe('countContents', () => {
  it('统计分组与食物数量', () => {
    expect(countContents({ ...sample, groups: sample.groups })).toEqual({ groups: 2, foods: 2 });
  });
});
