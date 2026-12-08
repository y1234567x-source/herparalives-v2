"use client";

import { useId, useState } from "react";
import { DIMENSIONS, DIMENSION_INFO, type Dimension } from "@/lib/dimensions";
import type { ReflectionFacts } from "@/lib/personal-reflection";

function axisLabel(label: string) {
  if (label.length < 4) return label;
  const head = label.length % 2 === 1 ? Math.ceil(label.length / 2) : label.length / 2;
  return <>{label.slice(0, head)}<br />{label.slice(head)}</>;
}

export default function JourneyChart({ points }: { points: ReflectionFacts["points"] }) {
  const heading = useId();
  const [dimension, setDimension] = useState<Dimension>();
  const [active, setActive] = useState(0);
  const shown = dimension ? [dimension] : DIMENSIONS;
  const current = points[active] ?? points[0];
  const range = points.flatMap(({ values }) => DIMENSIONS.map((dim) => values[dim]));
  const min = Math.min(-1, ...range);
  const max = Math.max(1, ...range);
  const x = (index: number) => (index + .5) * 100 / points.length;
  const y = (value: number) => 8 + (max - value) * 84 / (max - min);
  return (
    <figure className="pl-chart" aria-labelledby={heading}>
      <figcaption id={heading}>人生的五维变化</figcaption>
      <div className="pl-legend" aria-label="筛选五维">
        {DIMENSIONS.map((key) => (
          <button key={key} type="button" onClick={() => setDimension(key)}
            aria-pressed={dimension === key} style={{ "--pl-dim": DIMENSION_INFO[key].color } as React.CSSProperties}>
            {DIMENSION_INFO[key].label}
          </button>
        ))}
        <button type="button" aria-pressed={!dimension} onClick={() => setDimension(undefined)}>全部</button>
      </div>
      <div className="pl-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="按实际选择累计的角色处境折线图">
          {[8, 29, 50, 71, 92].map((row) => <line key={row} x1={x(0)} x2={x(points.length - 1)} y1={row} y2={row} className="pl-gridline" />)}
          <line x1={x(0)} x2={x(points.length - 1)} y1={y(0)} y2={y(0)} className="pl-baseline" />
          <line x1={x(active)} x2={x(active)} y1="8" y2="92" className="pl-active-line" />
          {shown.map((dim) => (
            <polyline key={dim} points={points.map((p, i) => x(i) + "," + y(p.values[dim])).join(" ")}
              fill="none" stroke={DIMENSION_INFO[dim].color} vectorEffect="non-scaling-stroke" strokeWidth="2.25" />
          ))}
        </svg>
        {shown.map((dim) => points.map((p, i) =>
          <span key={dim + ":" + p.id} className="pl-point" aria-hidden="true"
            onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}
            style={{ left: x(i) + "%", top: y(p.values[dim]) + "%", background: DIMENSION_INFO[dim].color }} />
        ))}
      </div>
      <div className="pl-axis" style={{ gridTemplateColumns: "repeat(" + points.length + ", minmax(0, 1fr))" }}>
        {points.map((p, i) => (
          <button key={p.id} aria-pressed={active === i} onClick={() => setActive(i)}
            onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)}>{axisLabel(p.label)}</button>
        ))}
      </div>
      <div className="pl-chart-detail">
        <strong>{current.label}</strong>
        <p>{current.choices.length ? current.choices.join("；") : "开始之前，各维度以故事起点为参照。"}</p>
        {active > 0 && <p>{shown.map((dim) => {
          const value = current.values[dim];
          const previous = points[active - 1]?.values[dim] ?? value;
          return DIMENSION_INFO[dim].label + (value > previous ? "有所增长" : value < previous ? "有所回落" : "保持平稳");
        }).join(" · ")}</p>}
      </div>
      <p className="pl-muted">横轴为实际经历的章节。曲线呈现虚构角色处境相对起点的变化。</p>
    </figure>
  );
}
