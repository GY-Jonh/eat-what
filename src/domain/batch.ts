import { splitFoodInput } from './parse';
import { MAX_FOODS_PER_GROUP, MAX_FOOD_NAME, type Group } from './types';

export interface BatchAddPlan {
  /** 真正要新增的，按输入顺序 */
  accepted: string[];
  /** 已存在或本批内重复的 */
  duplicates: string[];
  /** 超过 MAX_FOOD_NAME 字、未加入的 */
  tooLong: string[];
  /** 撞到每组上限、被丢弃的条数 */
  overflow: number;
  /** 整体失败文案；部分成功时为 null */
  error: string | null;
}

const parts = (text: string): number => [...text].length;

/**
 * 把一段「逗号分隔的字符串」规划成一次批量新增。
 *
 * 这里是纯函数：只算出「哪些能加、哪些跳过、为什么」，不动状态。
 * 这样单测能覆盖去重 / 超长 / 撞上限 / 批内重复等全部组合，
 * 也避免 UI 校验漏一遍就写脏数据。
 */
export function planBatchAdd(group: Group, raw: string): BatchAddPlan {
  const tokens = splitFoodInput(raw);
  const plan: BatchAddPlan = {
    accepted: [],
    duplicates: [],
    tooLong: [],
    overflow: 0,
    error: null,
  };

  if (tokens.length === 0) {
    plan.error = '没识别到食物名，用逗号隔开试试';
    return plan;
  }

  const taken = new Set(group.foods.map((food) => food.name.trim().toLowerCase()));

  for (const token of tokens) {
    // 超长直接跳过而不是截断：截出来的半截名字比不添加更让人困惑
    if (parts(token) > MAX_FOOD_NAME) {
      plan.tooLong.push(token);
      continue;
    }
    const key = token.toLowerCase();
    if (taken.has(key)) {
      plan.duplicates.push(token);
      continue;
    }
    if (group.foods.length + plan.accepted.length >= MAX_FOODS_PER_GROUP) {
      plan.overflow += 1;
      continue;
    }
    taken.add(key);
    plan.accepted.push(token);
  }

  if (plan.accepted.length === 0 && plan.error === null) {
    if (plan.duplicates.length > 0) plan.error = '这些都已经在列表里了';
    else if (plan.tooLong.length > 0) plan.error = `食物名最多 ${MAX_FOOD_NAME} 个字`;
    else if (plan.overflow > 0) plan.error = `每组最多 ${MAX_FOODS_PER_GROUP} 项，先删掉一些再加`;
  }

  return plan;
}
