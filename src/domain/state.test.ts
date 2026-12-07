import { describe, expect, it } from 'vitest';
import { createDefaultState } from './defaults';
import { getActiveGroup, reducer, validateFoodName, validateGroupName } from './state';
import { MAX_FOODS_PER_GROUP, SCHEMA_VERSION, type AppState } from './types';

function singleGroupState(): AppState {
  return {
    version: SCHEMA_VERSION,
    groups: [{ id: 'g1', name: '午餐', foods: [{ id: 'f1', name: '面条' }] }],
    activeGroupId: 'g1',
    settings: { sound: true },
  };
}

describe('state reducer', () => {
  it('新建分组会立即切换过去', () => {
    const state = createDefaultState();
    const next = reducer(state, { type: 'group/add' });
    expect(next.groups).toHaveLength(state.groups.length + 1);
    expect(next.activeGroupId).toBe(next.groups[next.groups.length - 1]!.id);
    expect(getActiveGroup(next).foods).toHaveLength(0);
  });

  it('数据迁移导入整份替换当前配置', () => {
    const current = singleGroupState();
    const incoming: AppState = {
      version: SCHEMA_VERSION,
      groups: [{ id: 'g9', name: '夜宵', foods: [{ id: 'f9', name: '烤串' }] }],
      activeGroupId: 'g9',
      settings: { sound: false },
    };
    expect(reducer(current, { type: 'state/replace', state: incoming })).toBe(incoming);
  });

  it('分组重名 / 空名被拒绝', () => {
    const state = createDefaultState();
    expect(validateGroupName(state.groups, state.groups[0]!.name)).toBe('已有同名分组');
    expect(validateGroupName(state.groups, '  ')).toBe('分组名不能为空');
    expect(validateGroupName(state.groups, state.groups[0]!.name, state.groups[0]!.id)).toBeNull();
  });

  it('分组名超过 12 字被拒绝', () => {
    const state = createDefaultState();
    expect(validateGroupName(state.groups, '一二三四五六七八九十一二三')).toContain('最多');
  });

  it('重命名分组成功后名字更新，非法则原样返回', () => {
    const state = singleGroupState();
    const renamed = reducer(state, { type: 'group/rename', id: 'g1', name: '晚饭' });
    expect(renamed.groups[0]!.name).toBe('晚饭');
    expect(reducer(state, { type: 'group/rename', id: 'g1', name: '' })).toBe(state);
  });

  it('删除当前分组后切到前一个分组', () => {
    const state = createDefaultState();
    const activeId = state.activeGroupId;
    const next = reducer(state, { type: 'group/remove', id: activeId });
    expect(next.groups).toHaveLength(state.groups.length - 1);
    expect(next.activeGroupId).toBe(next.groups[0]!.id);
  });

  it('只剩一个分组时不允许删除', () => {
    const state = singleGroupState();
    expect(reducer(state, { type: 'group/remove', id: 'g1' })).toBe(state);
  });

  it('食物重名 / 空名被拒绝', () => {
    const state = singleGroupState();
    const group = state.groups[0]!;
    expect(validateFoodName(group, '面条')).toBe('已经有这一项了');
    expect(validateFoodName(group, '')).toBe('食物名不能为空');
    expect(reducer(state, { type: 'food/add', groupId: 'g1', name: '面条' })).toBe(state);
    expect(validateFoodName(group, '面条', 'f1')).toBeNull();
  });

  it('每组最多 30 项', () => {
    let state = singleGroupState();
    // 初始已有 1 项，再补 29 项刚好满 30
    for (let i = 0; i < MAX_FOODS_PER_GROUP; i += 1) {
      state = reducer(state, { type: 'food/add', groupId: 'g1', name: `食物${i}` });
    }
    expect(state.groups[0]!.foods).toHaveLength(MAX_FOODS_PER_GROUP);
    const full = reducer(state, { type: 'food/add', groupId: 'g1', name: '再来一个' });
    expect(full).toBe(state);
  });

  it('批量新增一次写入，去重并修剪空白', () => {
    let state = singleGroupState();
    state = reducer(state, {
      type: 'food/addMany',
      groupId: 'g1',
      names: ['盖饭', '盖饭', '  蛋炒饭  ', '面条'],
    });
    expect(state.groups[0]!.foods.map((food) => food.name)).toEqual(['面条', '盖饭', '蛋炒饭']);
  });

  it('批量新增撞到 30 项上限后停止，已满时不再产生新状态', () => {
    let state = singleGroupState();
    const names = Array.from({ length: MAX_FOODS_PER_GROUP + 5 }, (_, i) => `食物${i}`);
    state = reducer(state, { type: 'food/addMany', groupId: 'g1', names });
    expect(state.groups[0]!.foods).toHaveLength(MAX_FOODS_PER_GROUP);
    const noop = reducer(state, { type: 'food/addMany', groupId: 'g1', names: ['新的'] });
    expect(noop).toBe(state);
  });

  it('新增 / 重命名 / 删除食物', () => {
    let state = singleGroupState();
    state = reducer(state, { type: 'food/add', groupId: 'g1', name: '  盖饭  ' });
    expect(state.groups[0]!.foods[1]!.name).toBe('盖饭');
    const foodId = state.groups[0]!.foods[1]!.id;
    state = reducer(state, { type: 'food/rename', groupId: 'g1', foodId, name: '蛋炒饭' });
    expect(state.groups[0]!.foods[1]!.name).toBe('蛋炒饭');
    state = reducer(state, { type: 'food/remove', groupId: 'g1', foodId });
    expect(state.groups[0]!.foods).toHaveLength(1);
  });

  it('音效开关持久化在 settings 中', () => {
    const state = singleGroupState();
    const off = reducer(state, { type: 'settings/sound', on: false });
    expect(off.settings.sound).toBe(false);
    expect(reducer(off, { type: 'settings/sound', on: false })).toBe(off);
  });
});
