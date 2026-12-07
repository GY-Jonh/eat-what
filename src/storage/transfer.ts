import type { AppState } from '../domain/types';
import { sanitize } from './persistence';

/** 迁移码前缀：方便肉眼区分，导入时也能给出「不是本应用数据」的明确提示 */
export const TRANSFER_PREFIX = 'EATWHAT1:';

/** 正常配置远小于这个体量，超了基本是粘错了东西，先拦下来 */
export const MAX_TRANSFER_CHARS = 200_000;

export type TransferResult =
  | { ok: true; state: AppState }
  | { ok: false; message: string };

/** 导出成一段可以走剪贴板 / 微信的纯文本 */
export function serializeState(state: AppState): string {
  return TRANSFER_PREFIX + JSON.stringify(state);
}

/**
 * 永不抛异常：剪贴板里可能是任何东西，只返回可用状态或一句能看懂的原因。
 * 复用 sanitize，所以旧版本、缺字段、超限的数据都能被规范化成可安全渲染的 AppState。
 */
export function parseTransfer(raw: string): TransferResult {
  const text = raw.trim();
  if (!text) return { ok: false, message: '先粘贴另一台设备复制的内容' };
  if (text.length > MAX_TRANSFER_CHARS) return { ok: false, message: '内容太长，不像是迁移码' };

  // 容忍前缀被手动删掉的情况，真正的把关交给 sanitize
  const body = text.startsWith(TRANSFER_PREFIX) ? text.slice(TRANSFER_PREFIX.length) : text;

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = null;
  }
  if (parsed === null) return { ok: false, message: '迁移码不完整或已被改动，请重新复制' };

  const state = sanitize(parsed);
  if (!state) return { ok: false, message: '迁移码里没有可用的分组数据' };
  return { ok: true, state };
}

/** 给确认框和结果提示用的规模统计，让用户知道会覆盖掉什么 */
export function countContents(state: AppState): { groups: number; foods: number } {
  return {
    groups: state.groups.length,
    foods: state.groups.reduce((total, group) => total + group.foods.length, 0),
  };
}
