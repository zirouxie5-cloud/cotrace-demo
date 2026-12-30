"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Scale,
  MessageSquare,
  Sparkles,
  CheckSquare,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Clock,
  Send,
  GitCompare,
  ArrowRightCircle,
  Lock,
  Upload,
  PlayCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
} from "lucide-react";
import { RadarChart } from "./RadarChart";
import {
  filterCommentsForView,
  type CommentFilterState,
} from "@/lib/commentFilters";
import type {
  CommentItem,
  Project,
  ReviewSession,
  Role,
  RuleCriterion,
  RuleVersion,
  Visibility,
} from "@/lib/types";
import {
  evaluateShuangxiEvidence,
  getShuangxiSampleComment,
  isShuangxiWalkthroughProject,
} from "@/lib/shuangxiCase";
import { evaluateReviewReadiness } from "@/lib/gapUtils";

interface Stage2PanelProps {
  project: Project;
  activeReview: ReviewSession | undefined;
  activeRule: RuleVersion | undefined;
  userRole: Role;
  userId: string;
  selectedOptionId: string | null;
  selectedNodeIds: string[];
  focusedCriterion: { optionId: string; criterionId: string } | null;
  activeTab: "scoring" | "discussion" | "consensus" | "actions";
  onChangeTab: (tab: "scoring" | "discussion" | "consensus" | "actions") => void;
  busy: boolean;
  onAction: (type: string, payload?: Record<string, unknown>) => Promise<unknown>;
  onLocateOption: (optionId: string) => void;
  onFocusComment: (commentId: string) => void;
  commentFilters: CommentFilterState;
  onUpdateCommentFilters: (patch: Partial<CommentFilterState>) => void;
  pendingConversion?: { mode: "task" | "rule" | "verify"; comment: CommentItem } | null;
  onClearPendingConversion?: () => void;
  onOpenVersionCompare: (optionId: string) => void;
  onOpenImportV2: (optionId?: string) => void;
  onStartNewReview: () => void;
  onOpenBriefDetail?: () => void;
  onSwitchToLead?: () => void;
  questionOptionId?: string | null;
  onClearQuestionOption?: () => void;
}

const ROLE_BADGE: Record<Role, { label: string; cls: string }> = {
  designer: { label: "设计师", cls: "bg-emerald-50 text-emerald-800" },
  lead: { label: "负责人", cls: "bg-sky-50 text-sky-800" },
  marketer: { label: "市场", cls: "bg-amber-50 text-amber-800" },
  client: { label: "客户", cls: "bg-purple-50 text-purple-800" },
};

function shortName(name: string): string {
  return name.replace(/[（(][^）)]*[）)]/g, "").trim() || name;
}

export function Stage2Panel({
  project,
  activeReview,
  activeRule,
  userRole,
  userId,
  selectedOptionId,
  selectedNodeIds,
  focusedCriterion,
  activeTab,
  onChangeTab,
  busy,
  onAction,
  onLocateOption,
  onFocusComment,
  commentFilters,
  onUpdateCommentFilters,
  pendingConversion,
  onClearPendingConversion,
  onOpenVersionCompare,
  onOpenImportV2,
  onStartNewReview,
  onOpenBriefDetail,
  onSwitchToLead,
  questionOptionId,
  onClearQuestionOption,
}: Stage2PanelProps) {
  const isLead = userRole === "lead";
  const canEdit = userRole === "designer" || userRole === "lead";
  const evidenceRef = useRef<HTMLDivElement>(null);
  const [highlightEvidence, setHighlightEvidence] = useState(false);

  // Scoring tab state
  const [editingCriteria, setEditingCriteria] = useState<RuleCriterion[] | null>(null);
  const [viewingWeights, setViewingWeights] = useState(false);
  const [showInfoGaps, setShowInfoGaps] = useState(false);
  const [radarOptionIds, setRadarOptionIds] = useState<string[]>([]);
  const [selectedCritId, setSelectedCritId] = useState<string | null>(null);
  const [evidenceOptionId, setEvidenceOptionId] = useState<string>("");
  const [showRanking, setShowRanking] = useState(true);
  const [showDiscussionFilters, setShowDiscussionFilters] = useState(false);

  // Discussion tab state
  const [commentText, setCommentText] = useState("");
  const [commentVisibility, setCommentVisibility] = useState<Visibility>("shared");
  const [commentOptionId, setCommentOptionId] = useState<string>("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [openReplyCommentId, setOpenReplyCommentId] = useState<string | null>(null);

  // Opinion conversion inline modal/form state
  const [convertingFrom, setConvertingFrom] = useState<{
    mode: "task" | "rule" | "verify" | "reject";
    sourceCommentIds: string[];
    optionId?: string;
    defaultText: string;
  } | null>(null);
  const [convTitle, setConvTitle] = useState("");
  const [convDetail, setConvDetail] = useState("");

  // Conclusion state
  const [conclusionSummary, setConclusionSummary] = useState("");

  // Sync radar options when review session changes
  useEffect(() => {
    if (activeReview) {
      setRadarOptionIds(
        activeReview.optionSnapshots.filter((s) => !s.withdrawn).map((s) => s.optionId)
      );
      setEditingCriteria(null);
      const firstOpt = activeReview.optionSnapshots[0];
      if (firstOpt && !commentOptionId) setCommentOptionId(firstOpt.optionId);
      if (firstOpt) setEvidenceOptionId(firstOpt.optionId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReview?.id]);

  // Sync focused criterion from Canvas Score Card click & scroll smoothly to evidence breakdown
  useEffect(() => {
    if (focusedCriterion) {
      setSelectedCritId(focusedCriterion.criterionId);
      setEvidenceOptionId(focusedCriterion.optionId);
      setCommentOptionId(focusedCriterion.optionId);
      setHighlightEvidence(true);
      setTimeout(() => {
        evidenceRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
      const t = setTimeout(() => setHighlightEvidence(false), 1800);
      return () => clearTimeout(t);
    }
  }, [focusedCriterion]);

  // Pre-select option when user clicks "对评分提意见" on a canvas score card
  useEffect(() => {
    if (questionOptionId) {
      setCommentOptionId(questionOptionId);
      onClearQuestionOption?.();
    }
  }, [questionOptionId, onClearQuestionOption]);

  useEffect(() => {
    if (pendingConversion) {
      setConvertingFrom({
        mode: pendingConversion.mode,
        sourceCommentIds: [pendingConversion.comment.id],
        optionId: pendingConversion.comment.optionId,
        defaultText: pendingConversion.comment.content,
      });
      setConvTitle(
        pendingConversion.mode === "task"
          ? `优化：${pendingConversion.comment.content.slice(0, 18)}`
          : pendingConversion.mode === "verify"
            ? `待验证：${pendingConversion.comment.content.slice(0, 16)}`
            : "新增项目设计规则"
      );
      setConvDetail(pendingConversion.comment.content);
      onChangeTab("discussion");
      onClearPendingConversion?.();
    }
  }, [pendingConversion, onChangeTab, onClearPendingConversion]);

  const activeScoreSnapshot = useMemo(() => {
    if (!activeReview) return undefined;
    return activeReview.scoreResultSnapshots.find(
      (s) => s.id === activeReview.activeScoreResultSnapshotId
    );
  }, [activeReview]);

  const criteriaToEdit = editingCriteria ?? activeRule?.criteria ?? [];
  const weightSum = criteriaToEdit.reduce((acc, c) => acc + (Number(c.weight) || 0), 0);
  const weightValid =
    criteriaToEdit.length > 0 &&
    criteriaToEdit.every((c) => Number(c.weight) > 0) &&
    Math.abs(weightSum - 100) < 0.01;

  const roundComments = useMemo(() => {
    if (!activeReview) return [];
    return filterCommentsForView(project.comments, {
      stage: "stage2",
      reviewSessionId: activeReview.id,
      userRole,
      filters: commentFilters,
      selectedNodeIds,
      selectedOptionIds: selectedOptionId ? [selectedOptionId] : [],
      includeRetracted: true,
    });
  }, [
    project.comments,
    activeReview,
    userRole,
    commentFilters,
    selectedNodeIds,
    selectedOptionId,
  ]);

  const roundConsensus = useMemo(() => {
    if (!activeReview) return [];
    return project.consensusItems.filter((c) => c.reviewSessionId === activeReview.id);
  }, [project.consensusItems, activeReview]);

  const rankedEligible = useMemo(() => {
    if (!activeScoreSnapshot) return [];
    return activeScoreSnapshot.results
      .filter((r) => r.computed.rankEligible)
      .sort((a, b) => (b.computed.exactScore ?? -1) - (a.computed.exactScore ?? -1));
  }, [activeScoreSnapshot]);

  const ineligibleResults = useMemo(() => {
    if (!activeScoreSnapshot) return [];
    return activeScoreSnapshot.results.filter((r) => !r.computed.rankEligible);
  }, [activeScoreSnapshot]);

  // Lookup earlier V1 score for any option so V2 rounds can show direct V1->V2 score deltas
  const v1ScoreByOptionId = useMemo(() => {
    const map = new Map<string, { score: number | null; rank: number | null; roundCode: string }>();
    for (const rev of project.reviewSessions) {
      const snap = rev.scoreResultSnapshots.find((s) => s.id === rev.activeScoreResultSnapshotId);
      if (!snap) continue;
      for (const res of snap.results) {
        const optSnap = rev.optionSnapshots.find((o) => o.optionId === res.optionId);
        if (optSnap?.versionLabel === "V1" && !map.has(res.optionId)) {
          map.set(res.optionId, {
            score: res.computed.weightedScore,
            rank: res.computed.rank,
            roundCode: rev.code,
          });
        }
      }
    }
    return map;
  }, [project.reviewSessions]);

  const reviewReadiness = useMemo(() => evaluateReviewReadiness(project), [project]);
  const isShuangxi = isShuangxiWalkthroughProject(project);
  const shuangxiEvidence = useMemo(
    () => (isShuangxi ? evaluateShuangxiEvidence(project) : null),
    [isShuangxi, project]
  );

  if (!activeReview) {
    return (
      <div className="p-4 text-xs text-[#6B706C]">
        当前尚无阶段二评审轮次。请在画布框选候选方案后点击「发起智能评审」。
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Stage 2 Sub-Navigation Tabs (PRD 4.1 & 8.2) */}
      <div className="grid grid-cols-4 border-b border-[#E5E1D8] bg-[#F3F2EE]/75 p-1 text-[11px]">
        {[
          { id: "scoring", label: "评分与对比", icon: Scale },
          { id: "discussion", label: `讨论 (${roundComments.length})`, icon: MessageSquare },
          { id: "consensus", label: "共识与分歧", icon: Sparkles },
          { id: "actions", label: "任务与规则", icon: CheckSquare },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id as typeof activeTab)}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium transition ${
                active
                  ? "bg-white text-[#285C50] shadow-xs"
                  : "text-[#616864] hover:text-[#25302C]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Single Unified Round + Role Action Bar */}
      {(() => {
        const roundTitle = activeReview.code.replace(/^R(\d+)$/i, "第 $1 轮");
        const activeOptionCount = activeReview.optionSnapshots.length;
        const roundScopeLabel =
          activeOptionCount === 1
            ? `仅方案 ${activeReview.optionSnapshots[0].optionCode} 参评`
            : `${activeOptionCount} 套参评`;
        const pendingConsensusCount = roundConsensus.filter(
          (c) => c.status !== "confirmed"
        ).length;

        return (
          <div className="flex items-center justify-between gap-2 border-b border-[#EFECE4] bg-white px-3 py-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="shrink-0 font-bold text-[#25302C]">{roundTitle}</span>
              <span className="truncate rounded bg-[#F3F2EE] px-1.5 py-0.5 text-[10px] font-medium text-[#5B625E]">
                {roundScopeLabel}
              </span>
              {activeReview.status === "closed" && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-stone-200 px-1.5 py-0.5 text-[10px] text-stone-700">
                  <Lock className="h-2.5 w-2.5" /> 已结束
                </span>
              )}
              {activeRule && !activeRule.confirmedAt && (
                <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                  标准待确认
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {activeReview.status === "closed" ? (
                canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenImportV2()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D4CFC4] bg-white px-2 py-1 text-[11px] font-medium text-[#25302C] hover:bg-[#F3F1EC]"
                    >
                      <Upload className="h-3 w-3" />
                      传新版
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onStartNewReview}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#285C50] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-50"
                    >
                      <PlayCircle className="h-3 w-3" />
                      发起复评
                    </button>
                  </>
                )
              ) : userRole === "designer" ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenImportV2(project.revisionTasks[0]?.optionId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#285C50] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1F4A40]"
                  >
                    <Upload className="h-3 w-3" />
                    上传修改版
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onStartNewReview}
                    className="rounded-lg border border-[#D4CFC4] bg-white px-2 py-1 text-[11px] font-medium text-[#3C423F] hover:bg-[#F4F2EC] disabled:opacity-50"
                  >
                    发起复评
                  </button>
                </>
              ) : userRole === "lead" ? (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTab(pendingConsensusCount > 0 ? "consensus" : "actions")
                    }
                    className="rounded-lg bg-[#285C50] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1F4A40]"
                  >
                    {pendingConsensusCount > 0 ? `确认共识 (${pendingConsensusCount})` : "定稿交付"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onStartNewReview}
                    className="rounded-lg border border-[#D4CFC4] bg-white px-2 py-1 text-[11px] font-medium text-[#3C423F] hover:bg-[#F4F2EC] disabled:opacity-50"
                  >
                    发起复评
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onChangeTab("discussion")}
                  className="rounded-lg bg-[#27496D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E3B59]"
                >
                  发表意见
                </button>
              )}
            </div>
          </div>
        );
      })()}

      <div className="flex-1 overflow-y-auto p-3 text-xs">
        {/* ==================== TAB 1: SCORING, RADAR, RANKING (PRD 7) ==================== */}
        {activeTab === "scoring" && activeRule && (
          <div className="space-y-2.5">
            {/* Compact 1-line Rule Bar */}
            <div className="rounded-xl border border-[#E5E1D8] bg-[#F3F2EE]/75 px-2.5 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#3C423F]">
                  权重标准 · {activeRule.criteria.length} 项
                  {project.ruleVersions.length > 1 ? ` (V${activeRule.versionNumber})` : ""}
                </span>
                {activeReview.status !== "closed" && isLead ? (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingCriteria(
                        editingCriteria ? null : structuredClone(activeRule.criteria)
                      )
                    }
                    className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#285C50] hover:underline"
                  >
                    {editingCriteria ? "收起" : "调整权重"}
                    {editingCriteria ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setViewingWeights((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#5B625E] hover:text-[#25302C]"
                  >
                    {viewingWeights ? "收起" : "查看权重"}
                    {viewingWeights ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                )}
              </div>

              {(editingCriteria || !activeRule.confirmedAt) && isLead && (
                <div className="mt-2 space-y-1.5 border-t border-[#EAE6DD] pt-2">
                  {!activeRule.confirmedAt && (
                    <div className="rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1.5 text-[10.5px] leading-snug text-sky-900">
                      <span className="font-semibold">下一步：</span>
                      核对下方 5 项评分维度权重（合计需为 100%），点击「确认并评分」即可启动本轮五维量化评分、雷达图与综合排名。
                    </div>
                  )}
                  {criteriaToEdit.map((crit, idx) => (
                    <div
                      key={crit.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E1D8] bg-white px-2 py-1"
                    >
                      <span className="flex-1 text-[11px] font-medium text-[#25302C]">
                        {crit.name}
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={crit.weight}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            const next = structuredClone(criteriaToEdit);
                            next[idx].weight = Number.isNaN(val) ? 0 : val;
                            setEditingCriteria(next);
                          }}
                          className="w-14 rounded border border-[#D4CFC4] px-1.5 py-0.5 text-right text-[11px]"
                        />
                        <span className="text-[10.5px] text-[#6B706C]">%</span>
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-0.5 text-[11px]">
                    <span className={weightValid ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                      合计 {weightSum}% {weightValid ? "✓" : "（需满 100%）"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !weightValid}
                    onClick={async () => {
                      await onAction("confirm_rule_and_score", {
                        reviewSessionId: activeReview.id,
                        criteria: criteriaToEdit,
                        hardConstraints: activeRule.hardConstraints,
                      });
                      setEditingCriteria(null);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#285C50] py-1.5 text-xs font-medium text-white hover:bg-[#1F4A40] disabled:opacity-60"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        AI 正在看图评估中，请稍候…
                      </>
                    ) : activeRule.confirmedAt ? (
                      "应用并重算"
                    ) : (
                      "确认并评分"
                    )}
                  </button>
                </div>
              )}

              {!isLead && (viewingWeights || !activeRule.confirmedAt) && (
                <div className="mt-2 space-y-2 border-t border-[#EAE6DD] pt-2 text-[10.5px] text-[#5B625E]">
                  {!activeRule.confirmedAt && activeReview.status !== "closed" && (
                    <div className="space-y-1.5 rounded-lg border border-sky-200 bg-sky-50/85 p-2 text-[10.5px] text-sky-950">
                      <div className="font-semibold">
                        下一步：需由项目负责人确认评分标准后启动本轮评分
                      </div>
                      <p className="leading-snug text-sky-900/85">
                        {onSwitchToLead
                          ? "点击下方按钮切换为「项目负责人 · 周明远」视角，核对权重后点「确认并评分」即可生成完整五维评分与排名。"
                          : "请联系「项目负责人 · 周明远」确认下方 5 项维度权重并启动评分。"}
                      </p>
                      {onSwitchToLead && (
                        <button
                          type="button"
                          onClick={onSwitchToLead}
                          className="w-full rounded-lg bg-[#285C50] py-1.5 text-[11px] font-semibold text-white hover:bg-[#1F4A40]"
                        >
                          切换为负责人视角并确认评分标准 →
                        </button>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {activeRule.criteria.map((c) => (
                      <span
                        key={c.id}
                        className="rounded border border-[#E5E1D8] bg-white px-1.5 py-0.5"
                      >
                        {c.name} {c.weight}%
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Same-rule V2 re-evaluation quick start when rule is already confirmed but this round has no score yet */}
              {activeRule.confirmedAt &&
                !activeScoreSnapshot &&
                activeReview.status !== "closed" &&
                canEdit && (
                  <div className="mt-2 space-y-1.5 border-t border-[#EAE6DD] pt-2">
                    <div className="text-[10.5px] text-[#3C423F]">
                      已复用已确认评分规则 <span className="font-semibold">{activeRule.code}</span>，可直接启动本轮同规则复评以生成 V2 与 V1 对比。
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onAction("rescore_session", {
                          reviewSessionId: activeReview.id,
                          reason: `${activeReview.code} 复用锁定规则 ${activeRule.code} 执行同规则复评`,
                        })
                      }
                      className="w-full rounded-lg bg-[#285C50] py-1.5 text-xs font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                    >
                      {busy ? "正在评分…" : `使用规则 ${activeRule.code} 立即开始复评评分`}
                    </button>
                  </div>
                )}
            </div>

            {/* Readiness & Blocking vs Supplementary Info Gap Strip */}
            {(() => {
              const unrankedInRound = ineligibleResults
                .map((r) => ({
                  result: r,
                  snap: activeReview.optionSnapshots.find((s) => s.optionId === r.optionId),
                }))
                .filter((x) => Boolean(x.snap));

              // Synchronize with live Brief blocking gaps so supplemented items disappear immediately!
              const blockingGapTitles =
                reviewReadiness.blockingGaps.length > 0
                  ? reviewReadiness.blockingGaps.map((g) => g.title)
                  : activeReview.status === "closed"
                    ? activeRule.infoGaps
                    : [];
              const supplementaryGaps = reviewReadiness.supplementaryGaps;
              const missingShuangxiSimEvidence = Boolean(
                isShuangxi &&
                  canEdit &&
                  activeReview.status !== "closed" &&
                  (blockingGapTitles.length > 0 ||
                    !shuangxiEvidence?.hasMarketEvidence ||
                    !shuangxiEvidence?.hasProductionEvidence)
              );
              const isAllReady =
                unrankedInRound.length === 0 &&
                blockingGapTitles.length === 0 &&
                !missingShuangxiSimEvidence;

              if (isAllReady) {
                return (
                  <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/75 px-2.5 py-1.5 text-[10.5px] text-emerald-900">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        资料已满足本轮评审要求
                      </span>
                      {supplementaryGaps.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowInfoGaps((v) => !v)}
                          className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-emerald-800 hover:underline"
                        >
                          补充参考 ({supplementaryGaps.length})
                          {showInfoGaps ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                    {showInfoGaps && supplementaryGaps.length > 0 && (
                      <div className="mt-1.5 space-y-1 border-t border-emerald-200/60 pt-1.5 text-[10px] leading-snug text-emerald-950/85">
                        <div className="font-medium">以下为补充参考资料（不影响本轮五维评分与排名）：</div>
                        {supplementaryGaps.map((g) => (
                          <div key={g.id}>• {g.title}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              const unrankedNames = unrankedInRound
                .map((x) => `方案 ${x.snap!.optionCode}`)
                .join("、");
              const missingExtraCount =
                (isShuangxi && !shuangxiEvidence?.hasMarketEvidence ? 1 : 0) +
                (isShuangxi && !shuangxiEvidence?.hasProductionEvidence ? 1 : 0);
              const totalBlockingCount = blockingGapTitles.length || missingExtraCount;
              const summaryText =
                unrankedInRound.length > 0
                  ? `${unrankedNames} 缺必要验证资料暂不排名${totalBlockingCount > 0 ? ` · ${totalBlockingCount} 项必要待补` : ""}`
                  : blockingGapTitles.length > 0
                    ? `有 ${blockingGapTitles.length} 项阻止完整评审的必要资料待补`
                    : `缺少市场调研或供应商报价反馈（补齐后可完整五维评分）`;

              return (
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/75 px-2.5 py-2 text-[10.5px] text-amber-900">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowInfoGaps((v) => !v)}
                      className="flex min-w-0 flex-1 items-center gap-1 text-left font-medium"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span className="truncate">{summaryText}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowInfoGaps((v) => !v)}
                      className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-amber-800"
                    >
                      {showInfoGaps ? "收起" : "详情"}
                      {showInfoGaps ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                  </div>

                  {missingShuangxiSimEvidence && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-amber-200/60 pt-1.5">
                      <span className="text-[10px] text-amber-900/90">
                        可补齐本例模拟资料（不重置已有进度），自动消除待确认提示
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          await onAction("supplement_shuangxi_demo_data", {});
                          if (activeRule.confirmedAt && activeScoreSnapshot) {
                            await onAction("rescore_session", {
                              reviewSessionId: activeReview.id,
                              reason: "补齐模拟演示资料后重新执行完整五维评分",
                            });
                          }
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#285C50] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#1F4A40] disabled:opacity-45"
                      >
                        <Sparkles className="h-3 w-3" />
                        一键补齐模拟资料
                      </button>
                    </div>
                  )}

                  {showInfoGaps && (
                    <div className="mt-1.5 space-y-2 border-t border-amber-200/60 pt-1.5 leading-snug">
                      {unrankedInRound.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-amber-950">本轮暂不排名原因：</span>
                            <button
                              type="button"
                              onClick={() => onChangeTab("actions")}
                              className="shrink-0 font-medium text-[#285C50] hover:underline"
                            >
                              去待验证清单处理 →
                            </button>
                          </div>
                          {unrankedInRound.map(({ result, snap }) => (
                            <div key={result.optionId}>
                              • 方案 {snap!.optionCode}：{result.computed.ineligibilityReasons.join("；")}
                            </div>
                          ))}
                        </div>
                      )}
                      {blockingGapTitles.length > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-amber-950">阻止评审的必要资料：</span>
                            {canEdit && onOpenBriefDetail && (
                              <button
                                type="button"
                                onClick={onOpenBriefDetail}
                                className="shrink-0 rounded border border-amber-300 bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-[#285C50] hover:bg-white"
                              >
                                去 Brief 补充 →
                              </button>
                            )}
                          </div>
                          {blockingGapTitles.map((g, i) => (
                            <div key={i}>• {g}</div>
                          ))}
                        </div>
                      )}
                      {isShuangxi && shuangxiEvidence && (!shuangxiEvidence.hasMarketEvidence || !shuangxiEvidence.hasProductionEvidence) && (
                        <div className="space-y-1">
                          <div className="font-semibold text-amber-950">维度评分缺失资料：</div>
                          {!shuangxiEvidence.hasMarketEvidence && (
                            <div>• {shuangxiEvidence.missingMarketReason}</div>
                          )}
                          {!shuangxiEvidence.hasProductionEvidence && (
                            <div>• {shuangxiEvidence.missingProductionReason}</div>
                          )}
                        </div>
                      )}
                      {supplementaryGaps.length > 0 && (
                        <div className="space-y-0.5 border-t border-amber-200/50 pt-1 text-[10px] text-[#5B625E]">
                          <div className="font-medium">补充参考资料（不影响本轮评审）：</div>
                          {supplementaryGaps.map((g) => (
                            <div key={g.id}>• {g.title}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* VIEW B: Interactive Multi-Option Radar Chart */}
            {activeScoreSnapshot && (
              <RadarChart
                rule={activeRule}
                results={activeScoreSnapshot.results}
                snapshots={activeReview.optionSnapshots}
                selectedOptionIds={radarOptionIds}
                onToggleOption={(optId) => {
                  setRadarOptionIds((prev) =>
                    prev.includes(optId) ? prev.filter((x) => x !== optId) : [...prev, optId]
                  );
                  onLocateOption(optId);
                }}
                activeCriterionId={selectedCritId}
                onSelectCriterion={(cid) => setSelectedCritId(cid)}
              />
            )}

            {/* VIEW C: Clean Comprehensive Ranking */}
            {activeScoreSnapshot && (
              <div className="rounded-xl border border-[#E5E1D8] bg-[#FFFEFA] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h4
                    className="text-xs font-bold text-[#25302C]"
                    title="按权重精确加权，仅作决策参考，负责人可记录理由选择非第一名"
                  >
                    综合排名
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowRanking((v) => !v)}
                    className="text-[10.5px] text-[#6B706C] hover:text-[#25302C]"
                  >
                    {showRanking ? "隐藏" : "展开"}
                  </button>
                </div>

                {showRanking && (
                  <div className="space-y-1.5">
                    {activeScoreSnapshot.comparableCount < 2 && (
                      <div className="rounded-lg border border-dashed border-[#D3CEC3] bg-[#FAF9F6] px-2.5 py-2 text-[11px] text-[#5B625E]">
                        当前完整合格方案不足 2 个，暂不生成排名。
                      </div>
                    )}

                    {rankedEligible.map((res) => {
                      const snap = activeReview.optionSnapshots.find(
                        (s) => s.optionId === res.optionId
                      );
                      const isNewerVersion = Boolean(snap?.versionLabel && snap.versionLabel !== "V1");
                      const prevV1 = isNewerVersion ? v1ScoreByOptionId.get(res.optionId) : undefined;
                      const scoreDelta =
                        prevV1 &&
                        prevV1.score !== null &&
                        res.computed.weightedScore !== null
                          ? Math.round((res.computed.weightedScore - prevV1.score) * 10) / 10
                          : null;
                      return (
                        <div
                          key={res.optionId}
                          onClick={() => onLocateOption(res.optionId)}
                          className="flex cursor-pointer items-center justify-between rounded-lg border border-[#E5E1D8] bg-[#F3F2EE]/75 px-2.5 py-2 transition hover:border-[#285C50]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {res.computed.rank ? (
                              <span className="flex h-5 min-w-[24px] shrink-0 items-center justify-center rounded bg-[#285C50] px-1 text-[10.5px] font-bold text-white">
                                {res.computed.isTied ? `=#${res.computed.rank}` : `#${res.computed.rank}`}
                              </span>
                            ) : (
                              <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] text-stone-700">
                                单选
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-[#25302C]">
                                方案 {snap?.optionCode} · {snap?.optionName}
                                {isNewerVersion ? ` (${snap?.versionLabel})` : ""}
                              </div>
                              {isNewerVersion && (
                                <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                                  {scoreDelta !== null && (
                                    <span
                                      className={`rounded px-1 py-0.2 font-semibold ${
                                        scoreDelta > 0
                                          ? "bg-emerald-100 text-emerald-800"
                                          : scoreDelta < 0
                                            ? "bg-rose-100 text-rose-800"
                                            : "bg-stone-200 text-stone-700"
                                      }`}
                                    >
                                      较 V1 {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta} 分
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenVersionCompare(res.optionId);
                                    }}
                                    className="font-medium text-[#285C50] hover:underline"
                                  >
                                    对比 V1/V2 →
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0 pl-2 text-sm font-extrabold text-[#25302C]">
                            {res.computed.displayScore}
                            <span className="ml-0.5 text-[10px] font-normal text-[#7A807C]">分</span>
                          </div>
                        </div>
                      );
                    })}

                    {ineligibleResults.length > 0 && (
                      <div className="space-y-1.5 border-t border-[#EFECE4] pt-2">
                        {ineligibleResults.map((res) => {
                          const snap = activeReview.optionSnapshots.find(
                            (s) => s.optionId === res.optionId
                          );
                          return (
                            <div
                              key={res.optionId}
                              onClick={() => onLocateOption(res.optionId)}
                              title={`已评权重贡献 ${res.computed.partialContribution}/${res.computed.evaluatedWeightCoverage}，不与完整综合分混比`}
                              className="cursor-pointer rounded-lg border border-amber-200/80 bg-amber-50/50 px-2.5 py-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-semibold text-[#25302C]">
                                  方案 {snap?.optionCode} · {snap?.optionName}
                                  {snap?.versionLabel && snap.versionLabel !== "V1"
                                    ? ` (${snap.versionLabel})`
                                    : ""}
                                </span>
                                <span className="shrink-0 rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                  {res.computed.evaluatedWeightCoverage > 0 &&
                                  res.computed.evaluatedWeightCoverage < 100
                                    ? `已评 ${res.computed.partialContribution}/${res.computed.evaluatedWeightCoverage} · 暂不排名`
                                    : "暂不排名"}
                                </span>
                              </div>
                              <div className="mt-0.5 truncate text-[10.5px] text-amber-900/90">
                                {res.computed.ineligibilityReasons.join("；")}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Criterion Evidence Drill-down (Single-Option Switcher — cuts text wall by 67%!) */}
            {activeScoreSnapshot && (
              <div
                ref={evidenceRef}
                className={`rounded-xl border bg-[#FFFEFA] p-3 transition ${
                  highlightEvidence
                    ? "border-[#285C50] ring-2 ring-[#285C50]/30"
                    : "border-[#E5E1D8]"
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#25302C]">评分依据</span>
                  <select
                    value={selectedCritId || activeRule.criteria[0]?.id || ""}
                    onChange={(e) => setSelectedCritId(e.target.value)}
                    className="rounded border border-[#DAD5C9] bg-[#FAF9F6] px-1.5 py-0.5 text-[11px]"
                  >
                    {activeRule.criteria.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.weight}%)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Option tabs so user reads 1 focused card instead of 12 paragraphs */}
                <div className="mb-2 flex gap-1">
                  {activeScoreSnapshot.results.map((res) => {
                    const snap = activeReview.optionSnapshots.find(
                      (s) => s.optionId === res.optionId
                    );
                    const activeOptId =
                      evidenceOptionId || activeScoreSnapshot.results[0]?.optionId;
                    const isActive = res.optionId === activeOptId;
                    const critId = selectedCritId || activeRule.criteria[0]?.id;
                    const cs = res.criterionScores.find((x) => x.criterionId === critId);
                    return (
                      <button
                        key={res.optionId}
                        type="button"
                        onClick={() => {
                          setEvidenceOptionId(res.optionId);
                          onLocateOption(res.optionId);
                        }}
                        className={`flex-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                          isActive
                            ? "border-[#285C50] bg-[#EDF5F1] text-[#1F4A3D]"
                            : "border-[#ECE8DF] bg-[#FAF9F6] text-[#5B625E] hover:border-[#CFCAC0]"
                        }`}
                      >
                        方案 {snap?.optionCode}{" "}
                        <span className="text-[10px] opacity-80">
                          {cs?.score === null || cs?.score === undefined ? "待验" : `${cs.score}分`}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const activeOptId =
                    evidenceOptionId || activeScoreSnapshot.results[0]?.optionId;
                  const res =
                    activeScoreSnapshot.results.find((r) => r.optionId === activeOptId) ||
                    activeScoreSnapshot.results[0];
                  const critId = selectedCritId || activeRule.criteria[0]?.id;
                  const cs = res?.criterionScores.find((x) => x.criterionId === critId);
                  if (!res || !cs) return null;
                  return (
                    <div className="space-y-1.5 rounded-lg border border-[#ECE8DF] bg-[#FAF9F6] p-2.5 text-[11px] leading-relaxed">
                      {cs.facts.length > 0 && (
                        <div className="text-[#2B4E42]">
                          <span className="mr-1 rounded bg-emerald-100/80 px-1 py-0.2 text-[9.5px] font-semibold text-emerald-900">
                            事实
                          </span>
                          {cs.facts.join(" ")}
                        </div>
                      )}
                      {cs.visualObservations.length > 0 && (
                        <div className="text-[#2B4B6B]">
                          <span className="mr-1 rounded bg-sky-100/80 px-1 py-0.2 text-[9.5px] font-semibold text-sky-900">
                            观察
                          </span>
                          {cs.visualObservations.join(" ")}
                        </div>
                      )}
                      {cs.aiInferences.length > 0 && (
                        <div className="text-[#6B5427]">
                          <span className="mr-1 rounded bg-amber-100/70 px-1 py-0.2 text-[9.5px] font-semibold text-amber-900">
                            推断
                          </span>
                          {cs.aiInferences.join(" ")}
                        </div>
                      )}
                      {cs.toVerify.length > 0 && (
                        <div className="rounded bg-amber-50 px-2 py-1 text-[10.5px] text-amber-900">
                          <strong>待验证：</strong>
                          {cs.toVerify.join("；")}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: MULTI-ROLE DISCUSSION (#26) ==================== */}
        {activeTab === "discussion" && (() => {
          const totalRoundComments = project.comments.filter(
            (c) =>
              c.stage === "stage2" &&
              (!activeReview.id || !c.reviewSessionId || c.reviewSessionId === activeReview.id) &&
              (userRole !== "client" || c.visibility === "shared")
          ).length;

          return (
          <div className="space-y-2.5">
            {/* Compact Filter Bar — hidden when there are 0 comments so empty state stays clean! */}
            {totalRoundComments > 0 && (
            <div className="rounded-xl border border-[#E5E1D8] bg-[#F3F2EE]/75 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(["all", "designer", "lead", "marketer", "client"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => onUpdateCommentFilters({ role: r })}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                        commentFilters.role === r
                          ? "bg-[#285C50] text-white"
                          : "border border-[#E2DDD4] bg-white text-[#5B625E] hover:border-[#285C50]"
                      }`}
                    >
                      {r === "all"
                        ? "全部"
                        : r === "designer"
                          ? "设计师"
                          : r === "lead"
                            ? "负责人"
                            : r === "marketer"
                              ? "市场"
                              : "客户"}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowDiscussionFilters((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-[#5B625E] hover:text-[#25302C]"
                >
                  更多
                  {showDiscussionFilters ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </button>
              </div>

              {showDiscussionFilters && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#EAE6DD] pt-2 text-[10.5px]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCommentFilters({
                          scope: commentFilters.scope === "all" ? "selected" : "all",
                        })
                      }
                      className={`rounded px-2 py-0.5 text-[10px] ${
                        commentFilters.scope === "selected"
                          ? "bg-[#25302C] text-white"
                          : "border border-[#E2DDD4] bg-white text-[#5B625E]"
                      }`}
                    >
                      仅选中对象
                    </button>
                    <label className="flex cursor-pointer items-center gap-1 text-[10px] text-[#4C524E]">
                      <input
                        type="checkbox"
                        checked={commentFilters.showResolved}
                        onChange={(e) =>
                          onUpdateCommentFilters({ showResolved: e.target.checked })
                        }
                        className="accent-[#285C50]"
                      />
                      含已解决
                    </label>
                  </div>
                  <div className="flex items-center gap-1">
                    {userRole !== "client" && (
                      <select
                        value={commentFilters.visibility}
                        onChange={(e) =>
                          onUpdateCommentFilters({
                            visibility: e.target.value as CommentFilterState["visibility"],
                          })
                        }
                        className="rounded border border-[#DFDBD2] bg-white px-1.5 py-0.5 text-[10px]"
                      >
                        <option value="all">全部可见</option>
                        <option value="shared">客户可见</option>
                        <option value="internal">仅内部</option>
                      </select>
                    )}
                    <select
                      value={commentFilters.sort}
                      onChange={(e) =>
                        onUpdateCommentFilters({
                          sort: e.target.value as CommentFilterState["sort"],
                        })
                      }
                      className="rounded border border-[#DFDBD2] bg-white px-1.5 py-0.5 text-[10px]"
                    >
                      <option value="newest">最新</option>
                      <option value="oldest">最早</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Quick comment composer — explicit audience clarity! */}
            {activeReview.status !== "closed" && (
              <div className="space-y-1.5 rounded-xl border border-[#DAD5C9] bg-white p-2.5">
                <div className="flex items-center gap-1.5">
                  <select
                    value={commentOptionId}
                    onChange={(e) => setCommentOptionId(e.target.value)}
                    className="flex-1 rounded border border-[#DAD5C9] bg-[#FAF9F6] px-2 py-1 text-[11px]"
                  >
                    {activeReview.optionSnapshots.map((s) => (
                      <option key={s.optionId} value={s.optionId}>
                        方案 {s.optionCode} · {s.optionName}
                      </option>
                    ))}
                  </select>
                  {userRole !== "client" && (
                    <select
                      value={commentVisibility}
                      onChange={(e) => setCommentVisibility(e.target.value as Visibility)}
                      className={`rounded border px-1.5 py-1 text-[11px] font-medium ${
                        commentVisibility === "internal"
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-[#DAD5C9] bg-[#FAF9F6] text-[#25302C]"
                      }`}
                    >
                      <option value="shared">客户可见</option>
                      <option value="internal">仅内部团队</option>
                    </select>
                  )}
                </div>

                <textarea
                  rows={2}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.altKey && e.key.toLowerCase() === "f") {
                      e.preventDefault();
                      const targetOptId =
                        commentOptionId || activeReview.optionSnapshots[0]?.optionId;
                      const snap = activeReview.optionSnapshots.find(
                        (s) => s.optionId === targetOptId
                      );
                      const targetOpt = project.options.find((o) => o.id === targetOptId);
                      setCommentText(
                        isShuangxiWalkthroughProject(project)
                          ? getShuangxiSampleComment({
                              stage: "stage2",
                              userRole,
                              visibility: userRole === "client" ? "shared" : commentVisibility,
                              option: targetOpt,
                              optionCode: snap?.optionCode,
                              optionName: snap?.optionName,
                            })
                          : "整体清透质感很贴合夏季冷泡茶定位，建议将正面腰封品类字号再加大一档，并补充单材质环保内托说明。"
                      );
                    }
                  }}
                  placeholder="写下意见或疑问（也可按 C 在画布标点）…"
                  className="w-full rounded-lg border border-[#DAD5C9] p-2 text-[11.5px] outline-none focus:border-[#285C50]"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const targetOptId =
                        commentOptionId || activeReview.optionSnapshots[0]?.optionId;
                      const snap = activeReview.optionSnapshots.find(
                        (s) => s.optionId === targetOptId
                      );
                      const targetOpt = project.options.find((o) => o.id === targetOptId);
                      setCommentText(
                        isShuangxiWalkthroughProject(project)
                          ? getShuangxiSampleComment({
                              stage: "stage2",
                              userRole,
                              visibility: userRole === "client" ? "shared" : commentVisibility,
                              option: targetOpt,
                              optionCode: snap?.optionCode,
                              optionName: snap?.optionName,
                            })
                          : "整体清透质感很贴合夏季冷泡茶定位，建议将正面腰封品类字号再加大一档，并补充单材质环保内托说明。"
                      );
                    }}
                    title="填入当前案例示例评论，需手动点击发布"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#D8D3C8] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-[#4C524E] hover:border-[#285C50] hover:text-[#285C50]"
                  >
                    <Sparkles className="h-3 w-3" />
                    使用示例
                  </button>
                  <button
                    type="button"
                    disabled={busy || !commentText.trim()}
                    onClick={async () => {
                      const targetOptId = commentOptionId || activeReview.optionSnapshots[0]?.optionId;
                      const snap = activeReview.optionSnapshots.find((s) => s.optionId === targetOptId);
                      await onAction("add_comment", {
                        stage: "stage2",
                        reviewSessionId: activeReview.id,
                        optionId: targetOptId,
                        optionVersionId: snap?.optionVersionId,
                        targetLabel: snap ? `方案 ${snap.optionCode}` : "本轮评审",
                        targetType: "option",
                        content: commentText,
                        visibility: userRole === "client" ? "shared" : commentVisibility,
                      });
                      setCommentText("");
                    }}
                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium text-white disabled:opacity-45 ${
                      userRole !== "client" && commentVisibility === "internal"
                        ? "bg-amber-700 hover:bg-amber-800"
                        : "bg-[#285C50] hover:bg-[#1F4A40]"
                    }`}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {userRole === "client" || commentVisibility === "shared"
                      ? "发给客户和团队"
                      : "仅发给内部团队"}
                  </button>
                </div>
              </div>
            )}

            {/* Empty Discussion State */}
            {roundComments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D8D3C8] bg-[#FAF9F6] p-4 text-center text-[11px] text-[#6B706C]">
                {totalRoundComments === 0
                  ? "本轮还没有讨论，可以在上方写下第一条意见，或按 C 在画布图片上直接标点。"
                  : "当前筛选条件下没有讨论，可切换角色或清除筛选。"}
              </div>
            ) : (
            <div className="space-y-2">
              {roundComments.map((cmt) => {
                const roleMeta = ROLE_BADGE[cmt.authorRole] || ROLE_BADGE.designer;
                const snap = activeReview.optionSnapshots.find((s) => s.optionId === cmt.optionId);
                const isReplying = openReplyCommentId === cmt.id;
                return (
                  <div
                    key={cmt.id}
                    className={`rounded-xl border bg-[#FFFEFA] p-2.5 ${
                      cmt.visibility === "internal"
                        ? "border-dashed border-amber-300 bg-amber-50/20"
                        : "border-[#E5E1D8]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-semibold text-[#25302C]">
                          {shortName(cmt.authorName)}
                        </span>
                        <span className={`rounded px-1.5 py-0.2 text-[9.5px] font-medium ${roleMeta.cls}`}>
                          {roleMeta.label}
                        </span>
                        {cmt.visibility === "internal" ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.2 text-[9.5px] font-semibold text-amber-900">
                            仅内部
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[9.5px] text-emerald-700">
                            客户可见
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {snap && (
                          <button
                            type="button"
                            onClick={() => {
                              onLocateOption(snap.optionId);
                              onFocusComment(cmt.id);
                            }}
                            className="text-[10px] font-medium text-[#285C50] hover:underline"
                          >
                            方案 {snap.optionCode}
                          </button>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9.5px] ${
                            cmt.status === "resolved"
                              ? "bg-emerald-50 text-emerald-700"
                              : cmt.status === "responded"
                                ? "bg-sky-50 text-sky-700"
                                : "bg-stone-100 text-stone-600"
                          }`}
                        >
                          {cmt.status === "resolved"
                            ? "已解决"
                            : cmt.status === "responded"
                              ? "已回应"
                              : "待处理"}
                        </span>
                      </div>
                    </div>

                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#2D3330]">
                      {cmt.retracted ? (
                        <span className="italic text-[#8A908C]">（已撤回）</span>
                      ) : (
                        cmt.content
                      )}
                    </p>

                    {/* Replies */}
                    {cmt.replies.length > 0 && (
                      <div className="mt-2 space-y-1 border-l-2 border-[#E3DFD6] pl-2.5">
                        {cmt.replies.map((r) => (
                          <div key={r.id} className="text-[11px]">
                            <span className="font-semibold text-[#25302C]">
                              {shortName(r.authorName)}：
                            </span>
                            <span className="text-[#4C524E]">{r.content}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* On-demand reply box & compact action row */}
                    {!cmt.retracted && activeReview.status !== "closed" && (
                      <div className="mt-2 space-y-1.5 border-t border-[#F1EEE7] pt-1.5">
                        {isReplying && (
                          <div className="flex gap-1">
                            <input
                              autoFocus
                              value={replyDrafts[cmt.id] || ""}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({ ...prev, [cmt.id]: e.target.value }))
                              }
                              onKeyDown={async (e) => {
                                if (e.key === "Enter" && (replyDrafts[cmt.id] || "").trim()) {
                                  await onAction("reply_comment", {
                                    commentId: cmt.id,
                                    content: replyDrafts[cmt.id],
                                  });
                                  setReplyDrafts((prev) => ({ ...prev, [cmt.id]: "" }));
                                  setOpenReplyCommentId(null);
                                }
                              }}
                              placeholder="写下回复…"
                              className="flex-1 rounded border border-[#E2DDD4] px-2 py-1 text-[10.5px] outline-none focus:border-[#285C50]"
                            />
                            <button
                              type="button"
                              disabled={busy || !(replyDrafts[cmt.id] || "").trim()}
                              onClick={async () => {
                                await onAction("reply_comment", {
                                  commentId: cmt.id,
                                  content: replyDrafts[cmt.id],
                                });
                                setReplyDrafts((prev) => ({ ...prev, [cmt.id]: "" }));
                                setOpenReplyCommentId(null);
                              }}
                              className="rounded bg-[#285C50] px-2 py-1 text-[10.5px] font-medium text-white disabled:opacity-45"
                            >
                              发送
                            </button>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenReplyCommentId(isReplying ? null : cmt.id)
                            }
                            className="rounded bg-[#F2F0EA] px-1.5 py-0.5 font-medium text-[#3C423F] hover:bg-[#E5E1D8]"
                          >
                            {isReplying ? "收起回复" : "回复"}
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConvertingFrom({
                                    mode: "task",
                                    sourceCommentIds: [cmt.id],
                                    optionId: cmt.optionId,
                                    defaultText: cmt.content,
                                  });
                                  setConvTitle(`优化：${cmt.content.slice(0, 18)}`);
                                  setConvDetail(cmt.content);
                                }}
                                className="rounded bg-[#EDF5F1] px-1.5 py-0.5 font-medium text-[#285C50] hover:bg-[#DCECE4]"
                              >
                                转任务
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConvertingFrom({
                                    mode: "rule",
                                    sourceCommentIds: [cmt.id],
                                    optionId: cmt.optionId,
                                    defaultText: cmt.content,
                                  });
                                  setConvTitle("新增设计规则");
                                  setConvDetail(cmt.content);
                                }}
                                className="rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-800 hover:bg-indigo-100"
                              >
                                转规则
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConvertingFrom({
                                    mode: "verify",
                                    sourceCommentIds: [cmt.id],
                                    optionId: cmt.optionId,
                                    defaultText: cmt.content,
                                  });
                                  setConvTitle(`待验证：${cmt.content.slice(0, 16)}`);
                                  setConvDetail(cmt.content);
                                }}
                                className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 hover:bg-amber-100"
                              >
                                待验证
                              </button>
                            </>
                          )}
                          {cmt.status !== "resolved" && (
                            <button
                              type="button"
                              onClick={() =>
                                onAction("update_comment_status", {
                                  commentId: cmt.id,
                                  status: "resolved",
                                })
                              }
                              className="ml-auto text-[#6B706C] hover:text-emerald-700"
                            >
                              标为已解决
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}

            {/* Inline Opinion Conversion Drawer */}
            {convertingFrom && (
              <div className="space-y-2 rounded-xl border-2 border-[#285C50] bg-[#F3F2EE]/75 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#285C50]">
                    转为
                    {convertingFrom.mode === "task"
                      ? "修改任务"
                      : convertingFrom.mode === "rule"
                        ? "设计规则"
                        : convertingFrom.mode === "verify"
                          ? "待验证项"
                          : "暂缓记录"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConvertingFrom(null)}
                    className="text-[11px] text-[#6B706C]"
                  >
                    取消
                  </button>
                </div>
                {convertingFrom.mode !== "rule" && (
                  <input
                    value={convTitle}
                    onChange={(e) => setConvTitle(e.target.value)}
                    placeholder="标题…"
                    className="w-full rounded border border-[#D4CFC4] bg-white px-2 py-1 text-[11px]"
                  />
                )}
                <textarea
                  rows={2}
                  value={convDetail}
                  onChange={(e) => setConvDetail(e.target.value)}
                  placeholder="具体内容…"
                  className="w-full rounded border border-[#D4CFC4] bg-white p-2 text-[11px]"
                />
                <button
                  type="button"
                  disabled={busy || !convDetail.trim()}
                  onClick={async () => {
                    if (convertingFrom.mode === "task") {
                      await onAction("convert_to_task", {
                        reviewSessionId: activeReview.id,
                        optionId: convertingFrom.optionId || activeReview.optionSnapshots[0]?.optionId,
                        sourceCommentIds: convertingFrom.sourceCommentIds,
                        title: convTitle || "方案修改任务",
                        whatToChange: convDetail,
                      });
                    } else if (convertingFrom.mode === "rule") {
                      await onAction("convert_to_rule", {
                        reviewSessionId: activeReview.id,
                        sourceCommentIds: convertingFrom.sourceCommentIds,
                        ruleContent: convDetail,
                      });
                    } else if (convertingFrom.mode === "verify") {
                      await onAction("convert_to_verify_issue", {
                        reviewSessionId: activeReview.id,
                        optionId: convertingFrom.optionId,
                        sourceCommentIds: convertingFrom.sourceCommentIds,
                        title: convTitle || "待验证问题",
                        missingEvidence: convDetail,
                      });
                    } else {
                      await onAction("reject_opinion", {
                        reviewSessionId: activeReview.id,
                        sourceCommentIds: convertingFrom.sourceCommentIds,
                        reason: convDetail,
                      });
                    }
                    setConvertingFrom(null);
                    onChangeTab("actions");
                  }}
                  className="w-full rounded-lg bg-[#285C50] py-1.5 text-xs font-medium text-white hover:bg-[#1F4A40]"
                >
                  确认保存
                </button>
              </div>
            )}
          </div>
          );
        })()}

        {/* ==================== TAB 3: CONSENSUS & DISAGREEMENT (#30) ==================== */}
        {activeTab === "consensus" && (() => {
          const hasAnyRoundComment = project.comments.some(
            (c) =>
              c.stage === "stage2" &&
              (!c.reviewSessionId || c.reviewSessionId === activeReview.id)
          );

          if (roundConsensus.length === 0 && !hasAnyRoundComment) {
            return (
              <div className="space-y-2.5 rounded-xl border border-dashed border-[#D8D3C8] bg-[#FAF9F6] p-5 text-center">
                <div className="font-semibold text-[#25302C]">还没有可归纳的讨论</div>
                <p className="text-[11px] text-[#6B706C]">
                  先在「讨论」中发表评审意见或画布标注，再回到这里一键汇总多方共识与分歧。
                </p>
                <button
                  type="button"
                  onClick={() => onChangeTab("discussion")}
                  className="rounded-lg bg-[#285C50] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
                >
                  去发表讨论
                </button>
              </div>
            );
          }

          return (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl border border-[#E5E1D8] bg-[#F3F2EE]/75 px-2.5 py-2">
              <span
                className="font-semibold text-[#25302C]"
                title="AI 自动归纳讨论要点，须负责人确认后生效；出现新异议需重新确认"
              >
                共识与分歧 ({roundConsensus.length})
              </span>
              {hasAnyRoundComment && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAction("run_consensus_summary", { reviewSessionId: activeReview.id })
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#285C50] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1F4A40]"
                >
                  <Sparkles className="h-3 w-3" />
                  重新归纳
                </button>
              )}
            </div>

            {roundConsensus.map((cons) => {
              const linkedTask = project.revisionTasks.find((t) =>
                t.sourceCommentIds.some((cid) => cons.sourceCommentIds.includes(cid))
              );
              return (
              <div
                key={cons.id}
                className={`rounded-xl border bg-[#FFFEFA] p-2.5 ${
                  cons.status === "needs_reconfirm"
                    ? "border-rose-300 bg-rose-50/30"
                    : cons.status === "confirmed"
                      ? "border-emerald-300"
                      : "border-[#E5E1D8]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-[#25302C]">{cons.topic}</div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      cons.status === "needs_reconfirm"
                        ? "bg-rose-100 text-rose-800"
                        : cons.status === "confirmed"
                          ? "bg-emerald-100 text-emerald-800"
                          : cons.category === "disagreement"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-sky-100 text-sky-800"
                    }`}
                  >
                    {cons.status === "needs_reconfirm"
                      ? "待重确认"
                      : cons.status === "confirmed"
                        ? "已确认"
                        : cons.category === "disagreement"
                          ? "有分歧"
                          : cons.category === "pending_clarification"
                            ? "待澄清"
                            : "待确认"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#4C524E]">
                  {cons.summary}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-[#F1EEE7] pt-2 text-[10.5px]">
                  <span className="text-[#7A807C]">
                    引用 {cons.sourceCommentIds.length} 条讨论
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {isLead && cons.status !== "confirmed" && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onAction("confirm_consensus", {
                              consensusId: cons.id,
                              decision: "confirmed",
                            })
                          }
                          className="rounded bg-emerald-700 px-2 py-0.5 text-white hover:bg-emerald-800"
                        >
                          确认
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onAction("confirm_consensus", {
                              consensusId: cons.id,
                              decision: "rejected",
                            })
                          }
                          className="rounded border border-[#D4CFC4] px-2 py-0.5 text-[#5B625E]"
                        >
                          忽略
                        </button>
                      </>
                    )}
                    {linkedTask ? (
                      <button
                        type="button"
                        onClick={() => onChangeTab("actions")}
                        className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-2 py-0.5 font-medium text-sky-800 hover:bg-sky-100"
                      >
                        查看任务 →
                      </button>
                    ) : (
                      canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setConvertingFrom({
                              mode: "task",
                              sourceCommentIds: cons.sourceCommentIds,
                              optionId: cons.optionIds[0],
                              defaultText: cons.summary,
                            });
                            setConvTitle(cons.topic);
                            setConvDetail(cons.summary);
                            onChangeTab("discussion");
                          }}
                          className="inline-flex items-center gap-0.5 rounded bg-[#EDF5F1] px-2 py-0.5 font-medium text-[#285C50]"
                        >
                          <ArrowRightCircle className="h-3 w-3" />
                          转任务
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
          );
        })()}

        {/* ==================== TAB 4: TASKS, RULES & DELIVERY (#31) ==================== */}
        {activeTab === "actions" && (() => {
          const allEmpty =
            project.revisionTasks.length === 0 &&
            project.verifyIssues.length === 0 &&
            project.designRules.length === 0;

          return (
          <div className="space-y-3.5">
            {allEmpty && (
              <div className="space-y-2 rounded-xl border border-dashed border-[#D8D3C8] bg-[#FAF9F6] p-4 text-center">
                <div className="font-semibold text-[#25302C]">本轮还没有待办任务</div>
                <p className="text-[11px] text-[#6B706C]">
                  可在「讨论」中将具体评审意见一键转为修改任务、待验证项或设计规则。
                </p>
                <button
                  type="button"
                  onClick={() => onChangeTab("discussion")}
                  className="rounded-lg border border-[#D4CFC4] bg-white px-3 py-1 text-[11px] font-medium text-[#25302C] hover:border-[#285C50]"
                >
                  去查看讨论
                </button>
              </div>
            )}

            {/* 1. Revision Tasks — no duplicate Upload button! */}
            {project.revisionTasks.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-bold text-[#25302C]">
                修改任务 ({project.revisionTasks.length})
              </h4>

              {project.revisionTasks.map((rt) => {
                const opt = project.options.find((o) => o.id === rt.optionId);
                return (
                  <div
                    key={rt.id}
                    className="rounded-xl border border-[#E5E1D8] bg-[#FFFEFA] p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-[#25302C]">{rt.title}</div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          rt.status === "resolved"
                            ? "bg-emerald-100 text-emerald-800"
                            : rt.status === "pending_verify"
                              ? "bg-sky-100 text-sky-800"
                              : rt.status === "returned"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {rt.status === "resolved"
                          ? "已完成"
                          : rt.status === "pending_verify"
                            ? "待核验"
                            : rt.status === "pending_confirm"
                              ? "待确认"
                              : rt.status === "returned"
                                ? "已退回"
                                : "待修改"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#4C524E]">
                      {rt.whatToChange}
                    </p>
                    <div
                      className="mt-1.5 flex items-center justify-between text-[10px] text-[#757B77]"
                      title={rt.verifyMethod ? `验证方式：${rt.verifyMethod}` : undefined}
                    >
                      <span>
                        方案 {opt?.code} · {shortName(rt.assigneeName)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {rt.status === "pending_confirm" && canEdit && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            onAction("confirm_task", { taskId: rt.id, status: "todo" })
                          }
                          className="rounded bg-[#285C50] px-2.5 py-1 text-[10.5px] font-medium text-white"
                        >
                          确认
                        </button>
                      )}
                      {rt.linkedNewOptionVersionId && opt && (
                        <button
                          type="button"
                          onClick={() => onOpenVersionCompare(opt.id)}
                          className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-1 text-[10.5px] font-medium text-sky-800"
                        >
                          <GitCompare className="h-3 w-3" />
                          新旧对比
                        </button>
                      )}
                      {(rt.status === "pending_verify" || rt.status === "todo") &&
                        (isLead || userRole === "client") && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onAction("verify_task", { taskId: rt.id, passed: true })
                              }
                              className="rounded bg-emerald-700 px-2.5 py-1 text-[10.5px] font-medium text-white"
                            >
                              通过
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onAction("verify_task", {
                                  taskId: rt.id,
                                  passed: false,
                                  reason: "新版本仍未完全解决货架字号与结构问题，退回继续修改",
                                })
                              }
                              className="rounded border border-rose-300 px-2 py-1 text-[10.5px] text-rose-700"
                            >
                              退回
                            </button>
                          </>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            {/* 2. To-Verify Issues — clear action verbs ("标为已验证" / "稍后处理") */}
            {project.verifyIssues.length > 0 && (
            <div className="space-y-1.5 border-t border-[#EAE6DD] pt-3">
              <h4 className="font-bold text-[#25302C]">
                待验证 ({project.verifyIssues.length})
              </h4>
              {project.verifyIssues.map((vi) => (
                <div
                  key={vi.id}
                  className="rounded-lg border border-amber-200/80 bg-amber-50/40 p-2.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#25302C]">{vi.title}</span>
                    <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                      {vi.status === "verified" ? "已验证" : vi.status === "deferred" ? "稍后处理" : "待验证"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-[#5B625E]">{vi.missingEvidence}</p>
                  {vi.status === "open" && (
                    <div className="mt-1.5 flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onAction("update_verify_issue", {
                            issueId: vi.id,
                            status: "verified",
                            evidenceNote: "已补充客观依据并完成人工核验",
                          })
                        }
                        className="rounded border border-emerald-600 bg-white px-2 py-0.5 text-[10px] font-medium text-emerald-800 hover:bg-emerald-50"
                      >
                        标为已验证
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onAction("update_verify_issue", {
                            issueId: vi.id,
                            status: "deferred",
                            evidenceNote: "经确认列为非阻塞后续跟踪项",
                          })
                        }
                        className="rounded border border-[#D4CFC4] bg-white px-2 py-0.5 text-[10px] text-[#5B625E] hover:bg-[#F3F2EE]"
                      >
                        稍后处理
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            )}

            {/* 3. Project Design Rules */}
            {project.designRules.length > 0 && (
            <div className="space-y-1.5 border-t border-[#EAE6DD] pt-3">
              <h4 className="font-bold text-[#25302C]">
                设计规则 ({project.designRules.length})
              </h4>
              {project.designRules.map((dr) => (
                <div
                  key={dr.id}
                  className="rounded-lg border border-[#E5E1D8] bg-[#FAF9F6] p-2.5 text-[11px]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-indigo-900">
                      {dr.severity === "hard" ? "硬性要求" : "设计规范"}
                    </span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">
                      {dr.status === "confirmed" ? "生效中" : dr.status === "inactive" ? "已停用" : "待确认"}
                    </span>
                  </div>
                  <p className="mt-1 text-[#2D3330]">{dr.ruleContent}</p>
                  {isLead && dr.status !== "confirmed" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onAction("confirm_rule", { ruleId: dr.id, status: "confirmed" })
                      }
                      className="mt-1.5 rounded bg-indigo-700 px-2 py-0.5 text-[10.5px] text-white"
                    >
                      确认生效
                    </button>
                  )}
                </div>
              ))}
            </div>
            )}

            {/* 4. Round Conclusion & Freeze */}
            {isLead && activeReview.status !== "closed" && (
              <div className="space-y-2 rounded-xl border border-[#D8D3C8] bg-[#F3F2EE]/75 p-3">
                <div className="font-bold text-[#25302C]">结束本轮评审</div>
                <textarea
                  rows={2}
                  value={conclusionSummary}
                  onChange={(e) => setConclusionSummary(e.target.value)}
                  placeholder="填写本轮结论…"
                  className="w-full rounded-lg border border-[#D4CFC4] bg-white p-2 text-[11px]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAction("confirm_conclusion_and_close", {
                      reviewSessionId: activeReview.id,
                      summary:
                        conclusionSummary ||
                        "同意围绕方案 A 深化优化腰封货架层级与环保卡纸内托，导入 V2 后同规则复评。",
                    })
                  }
                  className="w-full rounded-lg bg-[#25302C] py-1.5 text-xs font-medium text-white hover:bg-[#333936]"
                >
                  结束本轮并归档
                </button>
              </div>
            )}
          </div>
          );
        })()}
      </div>
    </div>
  );
}
