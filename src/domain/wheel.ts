/**
 * 轮盘几何约定（改动前先读完，任何一条不成立都会导致「指针指的和结果显示的不是同一个」）：
 *
 * - viewBox 为 -100 -100 200 200，圆心 (0,0)，半径 R = 96
 * - 角度 0° 指向 12 点方向，顺时针为正
 * - 半径 d、角度 θ 的点：x = d·sinθ，y = -d·cosθ
 * - 扇区 i 覆盖 [i·seg, (i+1)·seg)，seg = 360 / count
 * - 指针固定在 0°（12 点），轮盘顺时针旋转 rotation 后，压在指针下的扇区是
 *   floor(normalizeDeg(-rotation) / seg)
 *
 * 结果永远来自「先抽索引」，角度只是把抽中的扇区摆到指针下的变换，绝不反向解码。
 */

export const R = 96;

export const normalizeDeg = (deg: number): number => ((deg % 360) + 360) % 360;

export const clamp = (min: number, max: number, value: number): number =>
  Math.min(max, Math.max(min, value));

const polar = (deg: number, radius: number): readonly [number, number] => {
  const rad = (deg * Math.PI) / 180;
  return [radius * Math.sin(rad), -radius * Math.cos(rad)];
};

/** 扇区路径。count 为 1 时 A 弧首尾重合会退化，调用方需特判整圆。 */
export function sectorPath(count: number, index: number, radius = R): string {
  const seg = 360 / count;
  const start = index * seg;
  const [x0, y0] = polar(start, radius);
  const [x1, y1] = polar(start + seg, radius);
  const largeArc = seg > 180 ? 1 : 0;
  return `M0,0 L${x0},${y0} A${radius},${radius} 0 ${largeArc} 1 ${x1},${y1} Z`;
}

/** 当前旋转角度下，指针压着的扇区索引 */
export function segmentOf(rotation: number, count: number): number {
  if (count <= 0) return 0;
  return Math.floor(normalizeDeg(-rotation) / (360 / count)) % count;
}

/** 扇区中心角度（用于摆放标签） */
export function midAngle(count: number, index: number): number {
  return (index + 0.5) * (360 / count);
}

/**
 * [0, n) 均匀随机整数。
 * 用 crypto.getRandomValues + 拒绝采样消除取模偏差；
 * crypto 在非安全上下文（局域网 http）也可用，Math.random 仅作兜底。
 */
export function randomInt(n: number): number {
  if (n <= 1) return 0;
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const range = 0x1_0000_0000;
    const limit = Math.floor(range / n) * n;
    const buf = new Uint32Array(1);
    for (let i = 0; i < 16; i += 1) {
      c.getRandomValues(buf);
      const v = buf[0]!;
      if (v < limit) return v % n;
    }
  }
  return Math.floor(Math.random() * n);
}

/**
 * 先有了抽中的 index，再反算旋转角：
 * 让该扇区中心（带一点点扇区内随机偏移，避免永远压在正中/分割线）转到 12 点。
 */
export function targetRotation(current: number, index: number, count: number): number {
  const seg = 360 / count;
  const jitter = (Math.random() * 2 - 1) * seg * 0.35;
  const want = normalizeDeg(-((index + 0.5) * seg + jitter));
  const delta = normalizeDeg(want - normalizeDeg(current));
  const turns = 4 + Math.floor(Math.random() * 3);
  return current + turns * 360 + delta;
}

export interface LabelMetrics {
  /** viewBox 单位 */
  fontSize: number;
  /** 可见字数上限 */
  maxChars: number;
  /** 文字起始半径 */
  bandStart: number;
  /** 文字最外半径 */
  bandEnd: number;
}

/**
 * 字号与文字长度都由「扇区实际宽度」反算：
 * - 扇区靠近圆心处最窄，所以项数越多，文字起点越往外挪（0.30R → 0.38R → 0.46R）
 * - 字号同时受两个约束：起始半径处的弦长（字形不能宽于扇区，否则压到邻居）、
 *   以及径向上塞得下 5 个字（否则文字被截得太短，认不出是哪道菜）
 * 参考：≤10 项 10.5/5 字，13–20 项 9.0/5 字，30 项 6.7/6 字。
 */
export function labelMetrics(count: number): LabelMetrics {
  const bandStart = count <= 10 ? 0.3 * R : count <= 14 ? 0.38 * R : 0.46 * R;
  const bandEnd = 0.95 * R;
  const bandLen = bandEnd - bandStart;
  if (count <= 1) {
    return { fontSize: 11, maxChars: 8, bandStart, bandEnd };
  }
  const chord = 2 * bandStart * Math.sin(Math.PI / count);
  const fontSize = clamp(5.2, 10.5, Math.min(chord * 0.72, bandLen / (5 * 1.05)));
  const maxChars = clamp(3, 6, Math.floor(bandLen / (fontSize * 1.05)));
  return { fontSize, maxChars, bandStart, bandEnd };
}

/** 只截断显示，原始名字完整保留在数据里 */
export function truncate(text: string, maxChars: number): string {
  const chars = [...text];
  if (chars.length <= maxChars) return text;
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join('')}…`;
}

/** 相邻色差足够大，首尾也不撞色 */
const PALETTE = [
  '#F97316',
  '#FBBF24',
  '#4ADE80',
  '#60A5FA',
  '#F472B6',
  '#34D399',
  '#A78BFA',
  '#FCD34D',
  '#22D3EE',
] as const;

const FALLBACK_COLOR = '#64748B';

export function colorFor(index: number, count: number): string {
  const color = PALETTE[index % PALETTE.length]!;
  if (count > 1 && index === count - 1 && color === PALETTE[0]) return FALLBACK_COLOR;
  return color;
}

/** 扇区底色偏亮时用深色字，保证文字对比度 */
export function readableTextColor(hex: string): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.66 ? '#4a2c0b' : '#ffffff';
}

export { PALETTE };
