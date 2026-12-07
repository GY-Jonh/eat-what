import { createDefaultState, createId } from '../domain/defaults';
import {
  MAX_FOODS_PER_GROUP,
  MAX_FOOD_NAME,
  MAX_GROUPS,
  MAX_GROUP_NAME,
  SCHEMA_VERSION,
  type AppState,
  type Food,
  type Group,
} from '../domain/types';

export const STORAGE_KEY = 'eat-what:state:v1';
/** 解析失败的原始串留一份，方便事后取证/人工恢复 */
export const CORRUPT_KEY = 'eat-what:state:v1.corrupt';

const sliceChars = (text: string, max: number): string => [...text].slice(0, max).join('');

function readRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function pickId(value: unknown, seen: Set<string>): string {
  const id = typeof value === 'string' && value ? value : '';
  if (!id || seen.has(id)) return createId();
  return id;
}

/**
 * 把任意来源的数据规范化成可安全渲染的 AppState。
 * 返回 null 表示「这份数据不可用」，上层会回落到默认数据。
 */
export function sanitize(input: unknown): AppState | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  if (!Array.isArray(raw.groups)) return null;

  const groups: Group[] = [];
  const groupIds = new Set<string>();

  for (const group of raw.groups.slice(0, MAX_GROUPS)) {
    if (!group || typeof group !== 'object') continue;
    const g = group as Record<string, unknown>;
    const name = typeof g.name === 'string' ? sliceChars(g.name.trim(), MAX_GROUP_NAME) : '';
    if (!name) continue;
    const id = pickId(g.id, groupIds);
    groupIds.add(id);

    const foods: Food[] = [];
    const foodIds = new Set<string>();
    const rawFoods = Array.isArray(g.foods) ? g.foods.slice(0, MAX_FOODS_PER_GROUP) : [];
    for (const food of rawFoods) {
      if (!food || typeof food !== 'object') continue;
      const f = food as Record<string, unknown>;
      const foodName = typeof f.name === 'string' ? sliceChars(f.name.trim(), MAX_FOOD_NAME) : '';
      if (!foodName) continue;
      const foodId = pickId(f.id, foodIds);
      foodIds.add(foodId);
      foods.push({ id: foodId, name: foodName });
    }

    groups.push({ id, name, foods });
  }

  if (groups.length === 0) return null;

  const activeGroupId =
    typeof raw.activeGroupId === 'string' && groups.some((g) => g.id === raw.activeGroupId)
      ? raw.activeGroupId
      : groups[0]!.id;

  const settings = raw.settings;
  const sound =
    settings && typeof settings === 'object' && typeof (settings as Record<string, unknown>).sound === 'boolean'
      ? ((settings as Record<string, unknown>).sound as boolean)
      : true;

  return { version: SCHEMA_VERSION, groups, activeGroupId, settings: { sound } };
}

/** 永不抛异常：读不到/读坏了都回落到默认数据 */
export function loadState(): AppState {
  const raw = readRaw();
  if (!raw) return createDefaultState();

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  const state = sanitize(parsed);
  if (state) return state;

  writeRaw(CORRUPT_KEY, raw);
  return createDefaultState();
}

/** 永不抛异常，写失败（隐私模式 / 配额满）返回 false，由 UI 提示 */
export function saveState(state: AppState): boolean {
  try {
    return writeRaw(STORAGE_KEY, JSON.stringify(state));
  } catch {
    return false;
  }
}
