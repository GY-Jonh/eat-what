import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { startSpin, type SpinHandle } from '../domain/spin';
import { normalizeDeg, randomInt, segmentOf, targetRotation } from '../domain/wheel';

export type StopReason = 'natural' | 'hidden' | 'interrupted';

interface Options {
  count: number;
  rotorRef: RefObject<HTMLDivElement | null>;
  onTick(): void;
  onStop(index: number, reason: StopReason): void;
  reducedMotion: boolean;
}

interface PendingRun {
  to: number;
  index: number;
  count: number;
  lastIdx: number;
}

/**
 * 旋转动画 hook。
 *
 * - 每帧只写 rotor 的 transform（合成层动画），React 全程 0 次重渲染
 * - 结果来自「先抽索引」，角度只负责把它摆到指针下
 * - tick 由每帧的 segmentOf 变化驱动，天然与分割线对齐
 */
export function useWheelSpin({ count, rotorRef, onTick, onStop, reducedMotion }: Options) {
  const [spinning, setSpinning] = useState(false);
  const rotationRef = useRef(0);
  const handleRef = useRef<SpinHandle | null>(null);
  const runRef = useRef<PendingRun | null>(null);
  const latest = useRef({ count, reducedMotion, onTick, onStop });

  useEffect(() => {
    latest.current = { count, reducedMotion, onTick, onStop };
  }, [count, reducedMotion, onTick, onStop]);

  const apply = useCallback(
    (rotation: number) => {
      const el = rotorRef.current;
      if (el) el.style.transform = `rotate(${rotation}deg)`;
    },
    [rotorRef],
  );

  const finish = useCallback(
    (reason: StopReason) => {
      const run = runRef.current;
      if (!run) return;
      runRef.current = null;
      handleRef.current?.cancel();
      handleRef.current = null;

      // 归一化到 [0,360) 与 rotate(to) 视觉完全等价，避免角度无限增长
      const settled = normalizeDeg(run.to);
      rotationRef.current = settled;
      apply(settled);
      if (rotorRef.current) rotorRef.current.style.willChange = 'auto';
      setSpinning(false);
      latest.current.onStop(run.index, reason);
    },
    [apply, rotorRef],
  );

  const spin = useCallback((): number | null => {
    const total = latest.current.count;
    if (runRef.current || total <= 0) return null;

    const index = randomInt(total);
    const from = rotationRef.current;
    const to = targetRotation(from, index, total);
    const durationMs = latest.current.reducedMotion ? 500 : 3600 + Math.random() * 1000;
    const run: PendingRun = { to, index, count: total, lastIdx: segmentOf(from, total) };
    runRef.current = run;

    if (rotorRef.current) rotorRef.current.style.willChange = 'transform';
    setSpinning(true);

    handleRef.current = startSpin({
      from,
      to,
      durationMs,
      apply,
      onFrame: (rotation) => {
        const idx = segmentOf(rotation, total);
        if (idx !== run.lastIdx) {
          run.lastIdx = idx;
          if (!latest.current.reducedMotion) latest.current.onTick();
        }
      },
      onDone: () => finish('natural'),
    });

    return index;
  }, [apply, finish, rotorRef]);

  // 转到一半改了食物列表：直接结算，避免视觉与结果错位
  useEffect(() => {
    const run = runRef.current;
    if (run && run.count !== count) finish('interrupted');
  }, [count, finish]);

  // 切后台：立刻停到终值（rAF 本来也会暂停，主动结算避免回来看到半截）
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') finish('hidden');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      handleRef.current?.cancel();
      handleRef.current = null;
      runRef.current = null;
      if (rotorRef.current) rotorRef.current.style.willChange = 'auto';
    };
  }, [finish, rotorRef]);

  return { spinning, spin };
}
