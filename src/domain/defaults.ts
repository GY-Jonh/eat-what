import { SCHEMA_VERSION, type AppState, type Group } from './types';

/** crypto.randomUUID 只在安全上下文可用，局域网 http 真机调试时会缺失 */
export function createId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const SAMPLE: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['早餐', ['豆浆油条', '小笼包', '煎饼果子', '皮蛋瘦肉粥']],
  ['午餐', ['红烧牛肉面', '黄焖鸡米饭', '麻辣烫', '轻食沙拉']],
  ['晚餐', ['火锅', '烤鱼', '麻辣香锅', '家常小炒']],
  ['夜宵', ['烧烤', '小龙虾', '关东煮', '泡面加蛋']],
];

export function createDefaultState(): AppState {
  const groups: Group[] = SAMPLE.map(([name, foods]) => ({
    id: createId(),
    name,
    foods: foods.map((foodName) => ({ id: createId(), name: foodName })),
  }));
  return {
    version: SCHEMA_VERSION,
    groups,
    activeGroupId: groups[0]!.id,
    settings: { sound: true },
  };
}
