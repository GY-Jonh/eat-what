import type { RefObject } from 'react';
import type { Food } from '../domain/types';
import {
  PALETTE,
  colorFor,
  labelMetrics,
  midAngle,
  readableTextColor,
  sectorPath,
  truncate,
} from '../domain/wheel';

interface WheelProps {
  foods: Food[];
  /** 旋转层由 useWheelSpin 直接写 transform，组件本身不持有角度 */
  rotorRef: RefObject<HTMLDivElement | null>;
  resultIndex: number | null;
  spinning: boolean;
}

export function Wheel({ foods, rotorRef, resultIndex, spinning }: WheelProps) {
  const count = foods.length;
  const metrics = labelMetrics(Math.max(count, 2));
  const single = count === 1 ? foods[0]! : null;
  const highlight =
    resultIndex !== null && resultIndex >= 0 && resultIndex < count && !spinning
      ? resultIndex
      : null;

  return (
    <div className="wheel">
      <span className="wheel__pointer" aria-hidden="true" />
      <div className="wheel__rotor" ref={rotorRef} data-testid="wheel-rotor">
        <svg
          className="wheel__svg"
          viewBox="-100 -100 200 200"
          role="img"
          aria-label={count === 0 ? '空转盘' : `转盘，共 ${count} 项`}
        >
          {count === 0 ? (
            <>
              <circle r={96} fill="#fff7ed" />
              <circle r={90} fill="none" stroke="#fdba74" strokeWidth={2} strokeDasharray="5 7" />
              <text
                y={4}
                textAnchor="middle"
                fontSize={11}
                fill="#c2410c"
                dominantBaseline="middle"
              >
                先添加你想吃的
              </text>
            </>
          ) : null}

          {single ? (
            <>
              <circle r={96} fill={PALETTE[0]} />
              <text
                y={4}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={11}
                fill={readableTextColor(PALETTE[0])}
              >
                {truncate(single.name, 8)}
              </text>
            </>
          ) : null}

          {count > 1 ? (
            <g>
              {foods.map((food, index) => (
                <path
                  key={food.id}
                  d={sectorPath(count, index)}
                  fill={colorFor(index, count)}
                  stroke="#ffffff"
                  strokeWidth={0.6}
                />
              ))}
            </g>
          ) : null}

          {highlight !== null && count > 1 ? (
            <path
              d={sectorPath(count, highlight)}
              fill="rgba(255, 255, 255, 0.34)"
              stroke="#ffffff"
              strokeWidth={1.4}
            />
          ) : null}

          {count > 1 ? (
            <g>
              {foods.map((food, index) => {
                const mid = midAngle(count, index);
                // 左半圈（mid >= 180）文字反向书写，否则看起来是倒着的；
                // 用 end 对齐保证所有标签都从同一半径开始，视觉一致
                const flipped = mid >= 180;
                const transform = `rotate(${mid}) translate(0 ${-metrics.bandStart}) rotate(${
                  flipped ? 90 : -90
                })`;
                return (
                  <text
                    key={`label-${food.id}`}
                    transform={transform}
                    fontSize={metrics.fontSize}
                    fill={readableTextColor(colorFor(index, count))}
                    textAnchor={flipped ? 'end' : 'start'}
                    dominantBaseline="middle"
                    className="wheel__label"
                  >
                    {truncate(food.name, metrics.maxChars)}
                  </text>
                );
              })}
            </g>
          ) : null}

          {/* 中心装饰圆：空态/单扇区时不能挡住居中的文字 */}
          {count > 1 ? <circle r={13} fill="#ffffff" stroke="#fed7aa" strokeWidth={1.6} /> : null}
        </svg>
      </div>
    </div>
  );
}
