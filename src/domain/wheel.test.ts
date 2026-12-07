import { describe, expect, it } from 'vitest';
import {
  colorFor,
  labelMetrics,
  normalizeDeg,
  randomInt,
  sectorPath,
  segmentOf,
  targetRotation,
  truncate,
} from './wheel';

describe('wheel geometry', () => {
  it('抽中的索引转完后一定落在指针下（任意项数 / 任意起始角）', () => {
    for (let count = 2; count <= 30; count += 1) {
      for (let index = 0; index < count; index += 1) {
        for (const from of [0, 1234.5, -87.25]) {
          const to = targetRotation(from, index, count);
          expect(segmentOf(to, count)).toBe(index);
        }
      }
    }
  });

  it('segmentOf 对整圈旋转稳定，方向为正（顺时针）', () => {
    expect(segmentOf(0, 8)).toBe(0);
    expect(segmentOf(-45, 8)).toBe(1);
    expect(segmentOf(360 * 7, 8)).toBe(0);
    expect(segmentOf(normalizeDeg(-360 * 3 - 45), 8)).toBe(1);
  });

  it('targetRotation 至少转 4 圈且只增不减', () => {
    const from = 500;
    const to = targetRotation(from, 3, 10);
    expect(to).toBeGreaterThanOrEqual(from + 360 * 4);
  });

  it('sectorPath 生成闭合路径，2 项时是半圆', () => {
    expect(sectorPath(6, 5)).toMatch(/^M0,0 L.* A96,96 0 0 1 .* Z$/);
    // 两项：每个扇区 180°，不能置 large-arc 位
    expect(sectorPath(2, 0)).toContain('A96,96 0 0 1');
    expect(sectorPath(3, 2)).toContain('M0,0');
  });

  it('randomInt 落在 [0, n) 内', () => {
    for (let i = 0; i < 200; i += 1) {
      const value = randomInt(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
    }
    expect(randomInt(0)).toBe(0);
    expect(randomInt(1)).toBe(0);
  });

  it('扇区越多字号越小，且不越界', () => {
    const few = labelMetrics(4);
    const many = labelMetrics(30);
    expect(few.fontSize).toBeGreaterThan(many.fontSize);
    expect(few.fontSize).toBeLessThanOrEqual(10.5);
    expect(many.fontSize).toBeGreaterThanOrEqual(5.2);
    expect(many.maxChars).toBeGreaterThanOrEqual(2);
    expect(few.maxChars).toBeLessThanOrEqual(6);
  });

  it('任意项数下文字都不越出扇区（十几个数据的关键兼容点）', () => {
    for (let count = 2; count <= 30; count += 1) {
      const metrics = labelMetrics(count);
      const chord = 2 * metrics.bandStart * Math.sin(Math.PI / count);
      const bandLen = metrics.bandEnd - metrics.bandStart;
      // 字形不能宽于起始半径处的扇区弦长，否则内圈会压到邻居
      expect(metrics.fontSize).toBeLessThanOrEqual(chord);
      // 显示的字不能顶到盘沿
      expect(metrics.fontSize * metrics.maxChars * 1.05).toBeLessThanOrEqual(bandLen + 0.01);
    }
  });

  it('字号随项数单调不增，取值在合理区间', () => {
    let previous = Infinity;
    for (let count = 2; count <= 30; count += 1) {
      const { fontSize, maxChars } = labelMetrics(count);
      expect(fontSize).toBeLessThanOrEqual(previous + 1e-9);
      expect(fontSize).toBeGreaterThanOrEqual(5.2);
      expect(fontSize).toBeLessThanOrEqual(10.5);
      expect(Number.isInteger(maxChars)).toBe(true);
      expect(maxChars).toBeGreaterThanOrEqual(3);
      expect(maxChars).toBeLessThanOrEqual(6);
      previous = fontSize;
    }
  });

  it('十几项时起始半径外移，但仍能显示 5 个字', () => {
    const base = labelMetrics(4).bandStart;
    for (const count of [12, 15, 18, 20, 23]) {
      const metrics = labelMetrics(count);
      expect(metrics.bandStart).toBeGreaterThan(base);
      expect(metrics.maxChars).toBeGreaterThanOrEqual(5);
    }
  });

  it('truncate 只截显示、保留全名长度信息', () => {
    expect(truncate('红烧牛肉面', 5)).toBe('红烧牛肉面');
    expect(truncate('红烧牛肉面加卤蛋', 5)).toBe('红烧牛肉…');
    expect([...truncate('红烧牛肉面加卤蛋', 5)]).toHaveLength(5);
  });

  it('首尾同色的情况会被替换掉', () => {
    // 10 项时最后一个扇区的调色板下标回到 0，会与第一个撞色
    expect(colorFor(9, 10)).toBe('#64748B');
    expect(colorFor(9, 10)).not.toBe(colorFor(0, 10));
  });
});
