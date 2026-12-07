import { describe, expect, it } from 'vitest';
import { planBatchAdd } from './batch';
import { MAX_FOODS_PER_GROUP, MAX_FOOD_NAME, type Group } from './types';

function groupWith(names: string[]): Group {
  return {
    id: 'g1',
    name: '午餐',
    foods: names.map((name, index) => ({ id: `f${index}`, name })),
  };
}

describe('planBatchAdd', () => {
  it('一次输入多个名字全部接受', () => {
    const plan = planBatchAdd(groupWith(['面条']), '肠粉，鸡蛋，牛奶');
    expect(plan.accepted).toEqual(['肠粉', '鸡蛋', '牛奶']);
    expect(plan.duplicates).toEqual([]);
    expect(plan.tooLong).toEqual([]);
    expect(plan.overflow).toBe(0);
    expect(plan.error).toBeNull();
  });

  it('已存在的名字被跳过，其余照常加入', () => {
    const plan = planBatchAdd(groupWith(['面条']), '面条，盖饭');
    expect(plan.accepted).toEqual(['盖饭']);
    expect(plan.duplicates).toEqual(['面条']);
    expect(plan.error).toBeNull();
  });

  it('同一批里的重复只算一次', () => {
    const plan = planBatchAdd(groupWith([]), '肠粉，肠粉,鸡蛋');
    expect(plan.accepted).toEqual(['肠粉', '鸡蛋']);
    expect(plan.duplicates).toEqual(['肠粉']);
  });

  it('大小写不同的同名视为重复', () => {
    const plan = planBatchAdd(groupWith(['Pizza']), 'pizza，汉堡');
    expect(plan.accepted).toEqual(['汉堡']);
    expect(plan.duplicates).toEqual(['pizza']);
  });

  it('超过名字长度上限的项被跳过，不截断', () => {
    const long = '龙'.repeat(MAX_FOOD_NAME + 1);
    const plan = planBatchAdd(groupWith([]), `肠粉，${long}`);
    expect(plan.accepted).toEqual(['肠粉']);
    expect(plan.tooLong).toEqual([long]);
    expect(plan.error).toBeNull();
  });

  it('撞到每组上限时只收到装满为止，其余计入 overflow', () => {
    const full = Array.from({ length: MAX_FOODS_PER_GROUP - 2 }, (_, i) => `旧${i}`);
    const plan = planBatchAdd(groupWith(full), '新1，新2，新3，新4');
    expect(plan.accepted).toEqual(['新1', '新2']);
    expect(plan.overflow).toBe(2);
    expect(plan.error).toBeNull();
  });

  it('全部重复时给出整体失败文案', () => {
    const plan = planBatchAdd(groupWith(['面条', '盖饭']), '面条，盖饭');
    expect(plan.accepted).toEqual([]);
    expect(plan.duplicates).toHaveLength(2);
    expect(plan.error).toBe('这些都已经在列表里了');
  });

  it('全部超长时给出长度提示', () => {
    const long = '龙'.repeat(MAX_FOOD_NAME + 1);
    const plan = planBatchAdd(groupWith([]), long);
    expect(plan.accepted).toEqual([]);
    expect(plan.error).toContain('最多');
  });

  it('组已满时给出上限提示', () => {
    const full = Array.from({ length: MAX_FOODS_PER_GROUP }, (_, i) => `旧${i}`);
    const plan = planBatchAdd(groupWith(full), '新1');
    expect(plan.accepted).toEqual([]);
    expect(plan.overflow).toBe(1);
    expect(plan.error).toContain(`${MAX_FOODS_PER_GROUP}`);
  });

  it('没输入内容时提示用逗号隔开', () => {
    expect(planBatchAdd(groupWith([]), '   ').error).toBe('没识别到食物名，用逗号隔开试试');
    expect(planBatchAdd(groupWith([]), '，,、').error).toBe('没识别到食物名，用逗号隔开试试');
  });
});
