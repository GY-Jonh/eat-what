import { describe, expect, it } from 'vitest';
import { sanitize } from './persistence';

describe('sanitize 脏数据兜底', () => {
  it('不可用的数据返回 null', () => {
    expect(sanitize(null)).toBeNull();
    expect(sanitize('hello')).toBeNull();
    expect(sanitize(42)).toBeNull();
    expect(sanitize({})).toBeNull();
    expect(sanitize({ groups: 'oops' })).toBeNull();
    expect(sanitize({ groups: [] })).toBeNull();
    expect(sanitize({ groups: [{}] })).toBeNull();
    expect(sanitize({ groups: [{ name: '   ' }] })).toBeNull();
  });

  it('最小可用数据被补全', () => {
    const state = sanitize({ groups: [{ id: 'a', name: '早餐', foods: [] }] });
    expect(state).not.toBeNull();
    expect(state!.activeGroupId).toBe('a');
    expect(state!.settings.sound).toBe(true);
    expect(state!.version).toBe(1);
  });

  it('activeGroupId 失效时回落到第一个分组', () => {
    const state = sanitize({
      groups: [{ id: 'a', name: '早餐', foods: [] }],
      activeGroupId: 'not-exist',
    });
    expect(state!.activeGroupId).toBe('a');
  });

  it('重复 id 会被重新生成', () => {
    const state = sanitize({
      groups: [
        { id: 'same', name: 'A', foods: [{ id: 'f', name: '包子' }, { id: 'f', name: '饺子' }] },
        { id: 'same', name: 'B', foods: [] },
      ],
    });
    expect(state!.groups[0]!.id).not.toBe(state!.groups[1]!.id);
    expect(state!.groups[0]!.foods[0]!.id).not.toBe(state!.groups[0]!.foods[1]!.id);
  });

  it('超长名字被截断，空名被丢弃', () => {
    const state = sanitize({
      groups: [
        {
          id: 'a',
          name: '一二三四五六七八九十一二三四',
          foods: [{ id: 'f1', name: '   ' }, { id: 'f2', name: '一二三四五六七八九十一二三四五六七八九十' }],
        },
      ],
    });
    expect(state!.groups[0]!.name).toHaveLength(12);
    expect(state!.groups[0]!.foods).toHaveLength(1);
    expect(state!.groups[0]!.foods[0]!.name).toHaveLength(20);
  });

  it('foods 不是数组时按空处理，settings 非法时回到默认值', () => {
    const state = sanitize({
      groups: [{ id: 'a', name: 'A', foods: 'nope' }],
      settings: { sound: 'yes' },
    });
    expect(state!.groups[0]!.foods).toHaveLength(0);
    expect(state!.settings.sound).toBe(true);
  });

  it('关闭音效的状态会被保留', () => {
    const state = sanitize({
      groups: [{ id: 'a', name: 'A', foods: [] }],
      settings: { sound: false },
    });
    expect(state!.settings.sound).toBe(false);
  });
});
