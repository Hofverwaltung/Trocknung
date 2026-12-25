"use client";

import { useEffect, useRef, useState } from "react";

type Point = { label: string; value: number };

function niceMax(values: number[]): number {
  const raw = Math.max(0, ...values);
  if (raw <= 0) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const scaled = raw / base;
  const nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
  return nice * base;
}

function labelIndexes(count: number, width: number): Set<number> {
  const shown = new Set<number>();
  if (count === 0) return shown;
  const maxLabels = width < 420 ? 3 : 5;
  const step = Math.max(1, Math.ceil(count / maxLabels));
  for (let index = 0; index < count; index += step) shown.add(index);
  shown.add(count - 1);
  return shown;
}

function useChartWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setWidth(Math.max(260, Math.round(node.clientWidth)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function anchor(index: number, count: number): "start" | "middle" | "end" {
  if (index === 0) return "start";
  if (index === count - 1) return "end";
  return "middle";
}

export function LineChart({ points }: { points: Point[] }) {
  const { ref, width } = useChartWidth();
  const height = 230;
  const pad = { l: 36, r: 8, t: 12, b: 28 };
  const max = niceMax(points.map((point) => point.value));
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const coords = points.map((point, index) => {
    const x = pad.l + (points.length <= 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
    const y = pad.t + innerH - (point.value / max) * innerH;
    return { x, y, ...point };
  });
  const path = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const shown = labelIndexes(coords.length, width);
  return (
    <div ref={ref}>
      <svg className="chart" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="Verlauf der Wirkleistung">
        {[0, 0.5, 1].map((part) => {
          const y = pad.t + innerH - part * innerH;
          return (
            <g key={part}>
              <line x1={pad.l} x2={width - pad.r} y1={y} y2={y} stroke="#eadfce" />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" fontSize="12" fill="#6b6256">
                {(max * part).toLocaleString("de-DE", { maximumFractionDigits: 1 })}
              </text>
            </g>
          );
        })}
        {coords.length > 1 ? <path d={path} fill="none" stroke="#b86a1c" strokeWidth="2.2" /> : null}
        {coords.map((point) => (
          <circle key={`${point.label}-${point.x}`} cx={point.x} cy={point.y} r="3" fill="#8a4b10" />
        ))}
        {coords.map((point, index) =>
          shown.has(index) ? (
            <text key={`l-${index}`} x={point.x} y={height - 8} textAnchor={anchor(index, coords.length)} fontSize="12" fill="#6b6256">
              {point.label}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

export function BarChart({ points }: { points: Point[] }) {
  const { ref, width } = useChartWidth();
  const height = 230;
  const pad = { l: 36, r: 8, t: 12, b: 28 };
  const max = niceMax(points.map((point) => point.value));
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const slot = points.length ? innerW / points.length : innerW;
  const barW = Math.max(2, Math.min(28, slot * 0.68));
  const shown = labelIndexes(points.length, width);
  return (
    <div ref={ref}>
      <svg className="chart" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="Verbrauch">
        {[0, 0.5, 1].map((part) => {
          const y = pad.t + innerH - part * innerH;
          return (
            <g key={part}>
              <line x1={pad.l} x2={width - pad.r} y1={y} y2={y} stroke="#eadfce" />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" fontSize="12" fill="#6b6256">
                {(max * part).toLocaleString("de-DE", { maximumFractionDigits: 1 })}
              </text>
            </g>
          );
        })}
        {points.map((point, index) => {
          const h = (point.value / max) * innerH;
          const x = pad.l + index * slot + (slot - barW) / 2;
          const y = pad.t + innerH - h;
          return (
            <g key={point.label + index}>
              <rect x={x} y={y} width={barW} height={Math.max(h, point.value > 0 ? 1.5 : 0)} rx="2" fill="#c9843a" />
              {shown.has(index) ? (
                <text
                  x={index === 0 ? pad.l : index === points.length - 1 ? width - pad.r : x + barW / 2}
                  y={height - 8}
                  textAnchor={anchor(index, points.length)}
                  fontSize="12"
                  fill="#6b6256"
                >
                  {point.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
