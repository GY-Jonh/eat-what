/**
 * 音效与震动。零资源文件：tick 音由 Web Audio 现场合成。
 *
 * 平台事实（不要靠 UA 猜）：
 * - iOS 上 AudioContext 初始为 suspended，必须在用户手势调用栈内 resume
 * - iOS Safari / 微信 iOS 全版本没有 navigator.vibrate，只能是 no-op
 * - 任何音频异常都不能影响抽签结果，全部 try/catch 吞掉
 */

type AudioContextCtor = new () => AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = true;
let lastTickAt = 0;

/** 高速旋转时扇区穿越可达每秒上百次，不节流会变成噪音墙 */
const TICK_MIN_GAP_MS = 38;

function getCtor(): AudioContextCtor | null {
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ensureContext(): AudioContext | null {
  if (ctx && master) return ctx;
  const Ctor = getCtor();
  if (!Ctor) return null;
  try {
    const created = new Ctor();
    const gain = created.createGain();
    gain.gain.value = 0.6;
    gain.connect(created.destination);
    ctx = created;
    master = gain;
    return ctx;
  } catch {
    ctx = null;
    master = null;
    return null;
  }
}

/** 必须在 pointerdown / click 的同步调用栈里调用 */
export function unlockAudio(): void {
  const audio = ensureContext();
  if (!audio || !master) return;
  try {
    if (audio.state !== 'running') void audio.resume();
    // iOS 需要一次真实的播放动作才算解锁，音量低到听不见
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.012);
  } catch {
    /* 静默降级 */
  }
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  if (master) master.gain.value = on ? 0.6 : 0;
}

/** 每跨过一个扇区边界调用一次 */
export function playTick(): void {
  if (!enabled) return;
  const audio = ctx;
  const out = master;
  if (!audio || !out || audio.state !== 'running') return;

  const now = performance.now();
  if (now - lastTickAt < TICK_MIN_GAP_MS) return;
  lastTickAt = now;

  try {
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1500, t);
    osc.frequency.exponentialRampToValueAtTime(1000, t + 0.03);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.055, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + 0.04);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  } catch {
    /* 静默降级 */
  }
}

/** 停稳时的低频「咚」 */
export function playStop(): void {
  if (!enabled) return;
  const audio = ctx;
  const out = master;
  if (!audio || !out || audio.state !== 'running') return;
  try {
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + 0.2);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  } catch {
    /* 静默降级 */
  }
}

export const vibrationSupported =
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export function vibrate(pattern: number | number[]): void {
  if (!vibrationSupported) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* 静默降级 */
  }
}
