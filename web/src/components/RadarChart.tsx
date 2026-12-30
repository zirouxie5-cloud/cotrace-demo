"use client";

import React from "react";
import type { OptionScoreResult, ReviewSessionOptionSnapshot, RuleVersion } from "@/lib/types";

interface RadarChartProps {
  rule: RuleVersion;
  results: OptionScoreResult[];
  snapshots: ReviewSessionOptionSnapshot[];
  selectedOptionIds: string[];
  onToggleOption?: (optionId: string) => void;
  onSelectCriterion?: (criterionId: string) => void;
  activeCriterionId?: string | null;
}

const SERIES_STYLES = [
  { stroke: "#2C5E4F", fill: "rgba(44, 94, 79, 0.18)", dash: "" },
  { stroke: "#2B5B84", fill: "rgba(43, 91, 132, 0.15)", dash: "6 3" },
  { stroke: "#B46529", fill: "rgba(180, 101, 41, 0.14)", dash: "2 3" },
  { stroke: "#7A4B8A", fill: "rgba(122, 75, 138, 0.14)", dash: "8 3 2 3" },
];

/**
 * PRD 7.4 B Interactive Multi-Option Radar Chart:
 * - Uniform 0..5 scale across all criteria in same RuleVersion
 * - Shows RAW dimension scores (NOT weighted contributions); weights labeled on axes
 * - Missing/null (unassessable) values NEVER drawn as 0 or falsely bridged!
 *   Continuous segments are drawn only between adjacent non-null axes, and missing
 *   axes display a hollow "待验证" marker.
 */
export function RadarChart({
  rule,
  results,
  snapshots,
  selectedOptionIds,
  onToggleOption,
  onSelectCriterion,
  activeCriterionId,
}: RadarChartProps) {
  const criteria = rule.criteria;
  const count = criteria.length;
  if (count < 3) {
    return (
      <div className="rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-4 text-center text-xs text-[#6B706C]">
        至少需要 3 个评分维度才可渲染雷达图（当前 {count} 个维度）
      </div>
    );
  }

  const size = 272;
  const cx = size / 2;
  const cy = size / 2 + 2;
  const maxR = 86;
  const levels = [1, 2, 3, 4, 5];

  const getPoint = (axisIndex: number, value: number) => {
    const angle = (Math.PI * 2 * axisIndex) / count - Math.PI / 2;
    const r = (value / 5) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const visibleResults = results.filter((r) => selectedOptionIds.includes(r.optionId));

  const hasNonV1 = snapshots.some((s) => s.versionLabel && s.versionLabel !== "V1");

  return (
    <div className="rounded-xl border border-[#E5E1D8] bg-white p-3">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h4 className="text-xs font-bold text-[#1D211F]">多维评分对比</h4>
        <span className="text-[10px] text-[#7A807C]">
          0–5 原始分 · 空心点为待验证
        </span>
      </div>

      {/* Legend toggles */}
      <div className="mb-1.5 flex flex-wrap gap-1.5">
        {results.map((res, idx) => {
          const snap = snapshots.find((s) => s.optionId === res.optionId);
          const checked = selectedOptionIds.includes(res.optionId);
          const style = SERIES_STYLES[idx % SERIES_STYLES.length];
          const hasMissing = res.criterionScores.some((c) => c.score === null);
          return (
            <button
              key={res.optionId}
              type="button"
              onClick={() => onToggleOption?.(res.optionId)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${
                checked
                  ? "border-[#1D211F]/25 bg-[#F5F3EE] font-medium text-[#1D211F]"
                  : "border-[#E5E1D8] bg-white text-[#7A807C] opacity-65 hover:opacity-100"
              }`}
            >
              <svg width="14" height="8" className="shrink-0">
                <line
                  x1="0"
                  y1="4"
                  x2="14"
                  y2="4"
                  stroke={style.stroke}
                  strokeWidth="2.5"
                  strokeDasharray={style.dash}
                />
              </svg>
              <span>
                方案 {snap?.optionCode || res.optionId}
                {hasNonV1 && snap?.versionLabel ? ` (${snap.versionLabel})` : ""}
              </span>
              {hasMissing && (
                <span className="rounded bg-amber-100 px-1 text-[9.5px] text-amber-800">
                  含待验
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex justify-center">
        <svg viewBox={`0 0 ${size} ${size}`} className="h-[234px] w-[234px] overflow-visible">
          {/* Concentric scale polygons */}
          {levels.map((lv) => {
            const pts = criteria
              .map((_, i) => {
                const p = getPoint(i, lv);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(" ");
            return (
              <g key={lv}>
                <polygon
                  points={pts}
                  fill={lv === 5 ? "#FAF9F6" : "none"}
                  stroke="#E3DFD6"
                  strokeWidth={lv === 5 ? 1.2 : 0.8}
                />
                <text
                  x={cx + 4}
                  y={cy - (lv / 5) * maxR + 3}
                  fontSize="9"
                  fill="#9A968C"
                >
                  {lv}
                </text>
              </g>
            );
          })}

          {/* Axis spokes & clickable labels */}
          {criteria.map((crit, i) => {
            const end = getPoint(i, 5);
            const labelPt = getPoint(i, 6.25);
            const isActive = activeCriterionId === crit.id;
            return (
              <g
                key={crit.id}
                onClick={() => onSelectCriterion?.(crit.id)}
                className="cursor-pointer"
              >
                <line
                  x1={cx}
                  y1={cy}
                  x2={end.x}
                  y2={end.y}
                  stroke={isActive ? "#2C5E4F" : "#DFDBD1"}
                  strokeWidth={isActive ? 1.6 : 1}
                />
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="10.5"
                  fontWeight={isActive ? "700" : "500"}
                  fill={isActive ? "#2C5E4F" : "#383D3A"}
                >
                  {crit.name}
                </text>
                <text
                  x={labelPt.x}
                  y={labelPt.y + 12}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="9"
                  fill="#838985"
                >
                  权重 {crit.weight}%
                </text>
              </g>
            );
          })}

          {/* Option polygons / broken segments */}
          {visibleResults.map((res) => {
            const origIdx = results.findIndex((r) => r.optionId === res.optionId);
            const style = SERIES_STYLES[(origIdx >= 0 ? origIdx : 0) % SERIES_STYLES.length];
            const values = criteria.map((c) => {
              const found = res.criterionScores.find((s) => s.criterionId === c.id);
              return found && found.status === "scored" && found.score !== null
                ? found.score
                : null;
            });

            const allPresent = values.every((v) => v !== null);

            // Build open polyline segments when any value is null so we NEVER connect across missing axes or plot as 0!
            const segments: string[] = [];
            if (!allPresent) {
              for (let i = 0; i < count; i++) {
                const next = (i + 1) % count;
                const v1 = values[i];
                const v2 = values[next];
                if (v1 !== null && v2 !== null) {
                  const p1 = getPoint(i, v1);
                  const p2 = getPoint(next, v2);
                  segments.push(`M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`);
                }
              }
            }

            return (
              <g key={res.optionId}>
                {allPresent ? (
                  <polygon
                    points={values
                      .map((v, i) => {
                        const p = getPoint(i, v!);
                        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                      })
                      .join(" ")}
                    fill={style.fill}
                    stroke={style.stroke}
                    strokeWidth="2.2"
                    strokeDasharray={style.dash}
                  />
                ) : (
                  segments.map((d, si) => (
                    <path
                      key={si}
                      d={d}
                      fill="none"
                      stroke={style.stroke}
                      strokeWidth="2.2"
                      strokeDasharray={style.dash || "5 3"}
                    />
                  ))
                )}

                {/* Data points & hollow missing indicators */}
                {values.map((v, i) => {
                  if (v === null) {
                    const mp = getPoint(i, 2.5);
                    return (
                      <g key={i}>
                        <circle
                          cx={mp.x}
                          cy={mp.y}
                          r="4.5"
                          fill="#FFFFFF"
                          stroke="#D97706"
                          strokeWidth="1.8"
                          strokeDasharray="2 1"
                        />
                        <text
                          x={mp.x}
                          y={mp.y - 8}
                          textAnchor="middle"
                          fontSize="8.5"
                          fill="#B45309"
                          fontWeight="600"
                        >
                          待验证
                        </text>
                      </g>
                    );
                  }
                  const p = getPoint(i, v);
                  return (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r="3.4"
                      fill={style.stroke}
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Numeric breakdown for unassessable clarity */}
      {visibleResults.length > 0 && (
        <div className="mt-2 border-t border-[#EFECE4] pt-2">
          <div className="grid grid-cols-1 gap-1">
            {visibleResults.map((res) => {
              const snap = snapshots.find((s) => s.optionId === res.optionId);
              return (
                <div
                  key={res.optionId}
                  className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#4C524E]"
                >
                  <span className="font-medium text-[#1D211F]">
                    方案 {snap?.optionCode} {snap?.versionLabel}:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {criteria.map((c) => {
                      const cs = res.criterionScores.find((x) => x.criterionId === c.id);
                      const isMissing = !cs || cs.score === null || cs.status !== "scored";
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onSelectCriterion?.(c.id)}
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            isMissing
                              ? "bg-amber-50 font-medium text-amber-800"
                              : "bg-[#F4F2EC] text-[#2D3330] hover:bg-[#E8E4DA]"
                          }`}
                        >
                          {c.name.slice(0, 2)}:{isMissing ? "待验" : cs.score}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
