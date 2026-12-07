import {
  MAX_FOODS_PER_GROUP,
  MAX_FOOD_NAME,
  MAX_GROUPS,
  MAX_GROUP_NAME,
  type AppState,
  type Food,
  type Group,
} from './types';
import { createId } from './defaults';

export type Action =
  | { type: 'group/add' }
  | { type: 'group/rename'; id: string; name: string }
  | { type: 'group/remove'; id: string }
  | { type: 'group/select'; id: string }
  | { type: 'food/add'; groupId: string; name: string }
  | { type: 'food/addMany'; groupId: string; names: string[] }
  | { type: 'food/rename'; groupId: string; foodId: string; name: string }
  | { type: 'food/remove'; groupId: string; foodId: string }
  | { type: 'settings/sound'; on: boolean }
  // 数据迁移导入：整份替换，调用方必须先用 sanitize 校验过
  | { type: 'state/replace'; state: AppState };

/** 按字符（码点）计数，避免 emoji 被截断成半个 */
const charLength = (text: string): number => [...text].length;

const sliceChars = (text: string, max: number): string => [...text].slice(0, max).join('');

export function validateGroupName(groups: Group[], raw: string, exceptId?: string): string | null {
  const name = raw.trim();
  if (!name) return '分组名不能为空';
  if (charLength(name) > MAX_GROUP_NAME) return `分组名最多 ${MAX_GROUP_NAME} 个字`;
  const lower = name.toLowerCase();
  const duplicated = groups.some(
    (g) => g.id !== exceptId && g.name.trim().toLowerCase() === lower,
  );
  return duplicated ? '已有同名分组' : null;
}

export function validateFoodName(group: Group, raw: string, exceptId?: string): string | null {
  const name = raw.trim();
  if (!name) return '食物名不能为空';
  if (charLength(name) > MAX_FOOD_NAME) return `食物名最多 ${MAX_FOOD_NAME} 个字`;
  const lower = name.toLowerCase();
  const duplicated = group.foods.some(
    (f) => f.id !== exceptId && f.name.trim().toLowerCase() === lower,
  );
  return duplicated ? '已经有这一项了' : null;
}

export function getActiveGroup(state: AppState): Group {
  return state.groups.find((g) => g.id === state.activeGroupId) ?? state.groups[0]!;
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'state/replace': {
      return action.state;
    }

    case 'group/add': {
      if (state.groups.length >= MAX_GROUPS) return state;
      const used = new Set(state.groups.map((g) => g.name));
      let seq = state.groups.length + 1;
      while (used.has(`分组 ${seq}`)) seq += 1;
      const group: Group = { id: createId(), name: `分组 ${seq}`, foods: [] };
      return { ...state, groups: [...state.groups, group], activeGroupId: group.id };
    }

    case 'group/rename': {
      const name = sliceChars(action.name.trim(), MAX_GROUP_NAME);
      if (!state.groups.some((g) => g.id === action.id)) return state;
      if (validateGroupName(state.groups, name, action.id)) return state;
      return {
        ...state,
        groups: state.groups.map((g) => (g.id === action.id ? { ...g, name } : g)),
      };
    }

    case 'group/remove': {
      if (state.groups.length <= 1) return state;
      const index = state.groups.findIndex((g) => g.id === action.id);
      if (index < 0) return state;
      const groups = state.groups.filter((g) => g.id !== action.id);
      let activeGroupId = state.activeGroupId;
      if (activeGroupId === action.id) {
        const nextIndex = Math.min(Math.max(index - 1, 0), groups.length - 1);
        activeGroupId = groups[nextIndex]!.id;
      }
      return { ...state, groups, activeGroupId };
    }

    case 'group/select': {
      if (state.activeGroupId === action.id) return state;
      if (!state.groups.some((g) => g.id === action.id)) return state;
      return { ...state, activeGroupId: action.id };
    }

    case 'food/add': {
      const group = state.groups.find((g) => g.id === action.groupId);
      if (!group || group.foods.length >= MAX_FOODS_PER_GROUP) return state;
      const name = sliceChars(action.name.trim(), MAX_FOOD_NAME);
      if (validateFoodName(group, name)) return state;
      const food = { id: createId(), name };
      return {
        ...state,
        groups: state.groups.map((g) =>
          g.id === group.id ? { ...g, foods: [...g.foods, food] } : g,
        ),
      };
    }

    case 'food/addMany': {
      const group = state.groups.find((g) => g.id === action.groupId);
      if (!group) return state;
      const taken = new Set(group.foods.map((f) => f.name.trim().toLowerCase()));
      const added: Food[] = [];
      for (const rawName of action.names) {
        if (group.foods.length + added.length >= MAX_FOODS_PER_GROUP) break;
        const name = sliceChars(rawName.trim(), MAX_FOOD_NAME);
        if (!name) continue;
        const key = name.toLowerCase();
        if (taken.has(key)) continue;
        taken.add(key);
        added.push({ id: createId(), name });
      }
      if (added.length === 0) return state;
      return {
        ...state,
        groups: state.groups.map((g) =>
          g.id === group.id ? { ...g, foods: [...g.foods, ...added] } : g,
        ),
      };
    }

    case 'food/rename': {
      const group = state.groups.find((g) => g.id === action.groupId);
      if (!group || !group.foods.some((f) => f.id === action.foodId)) return state;
      const name = sliceChars(action.name.trim(), MAX_FOOD_NAME);
      if (validateFoodName(group, name, action.foodId)) return state;
      return {
        ...state,
        groups: state.groups.map((g) =>
          g.id !== group.id
            ? g
            : {
                ...g,
                foods: g.foods.map((f) => (f.id === action.foodId ? { ...f, name } : f)),
              },
        ),
      };
    }

    case 'food/remove': {
      const group = state.groups.find((g) => g.id === action.groupId);
      if (!group || !group.foods.some((f) => f.id === action.foodId)) return state;
      return {
        ...state,
        groups: state.groups.map((g) =>
          g.id !== group.id ? g : { ...g, foods: g.foods.filter((f) => f.id !== action.foodId) },
        ),
      };
    }

    case 'settings/sound': {
      if (state.settings.sound === action.on) return state;
      return { ...state, settings: { ...state.settings, sound: action.on } };
    }

    default:
      return state;
  }
}
