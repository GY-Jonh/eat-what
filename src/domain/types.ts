/** 持久化数据结构版本号，改动结构时递增并在 sanitize 中做迁移 */
export const SCHEMA_VERSION = 1;

export const MAX_GROUPS = 20;
/** 分组不超过这个数时用平铺 chips，超过则收进下拉浮层（避免横滑找组） */
export const MAX_INLINE_GROUPS = 4;
/** 超过 30 个扇区文字就读不清了 */
export const MAX_FOODS_PER_GROUP = 30;
export const MAX_GROUP_NAME = 12;
export const MAX_FOOD_NAME = 20;

export interface Food {
  id: string;
  name: string;
}

export interface Group {
  id: string;
  name: string;
  foods: Food[];
}

export interface Settings {
  /** 音效与震动共用一个开关 */
  sound: boolean;
}

export interface AppState {
  version: number;
  /** 不变量：length >= 1 */
  groups: Group[];
  /** 不变量：始终存在于 groups 中 */
  activeGroupId: string;
  settings: Settings;
}
