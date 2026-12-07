/**
 * 与 React 无关的旋转引擎：绝对时间映射 + easeOutQuart。
 *
 * 用绝对时间（而非逐帧累加）意味着掉帧、切后台回来都只会「跳一下」，
 * 不会把总时长拖长，也不需要 transitionend 之类的看门狗。
 */

export interface SpinOptions {
  from: number;
  to: number;
  durationMs: number;
  /** 每帧把角度写到 DOM（只动 transform，不触发 layout） */
  apply(rotation: number): void;
  onFrame?(rotation: number): void;
  onDone(): void;
}

export interface SpinHandle {
  cancel(): void;
}

export const easeOutQuart = (t: number): number => 1 - Math.pow(1 - t, 4);

export function startSpin(options: SpinOptions): SpinHandle {
  const { from, to, durationMs, apply, onFrame, onDone } = options;
  const startedAt = performance.now();
  let frame = 0;
  let done = false;

  const step = (now: number) => {
    if (done) return;
    const t = Math.min(1, (now - startedAt) / durationMs);
    const rotation = from + (to - from) * easeOutQuart(t);
    apply(rotation);
    onFrame?.(rotation);
    if (t < 1) {
      frame = requestAnimationFrame(step);
    } else {
      done = true;
      onDone();
    }
  };

  frame = requestAnimationFrame(step);

  return {
    cancel() {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
    },
  };
}
