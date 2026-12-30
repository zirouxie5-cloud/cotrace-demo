"use client";

import React from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Eye,
  EyeOff,
} from "lucide-react";
import type { Project, StageId } from "@/lib/types";

export interface WalkthroughStepDef {
  index: number;
  stage: StageId;
  shortTitle: string;
  hintText: string;
  isDone: (project: Project) => boolean;
}

export const WALKTHROUGH_STEPS: WalkthroughStepDef[] = [
  {
    index: 0,
    stage: "stage1",
    shortTitle: "需求整理",
    hintText:
      "点击画布 Brief 卡 → 点「使用当前案例示例」→ 点击「整理为需求草稿」查看需求拆解与待补资料",
    isDone: (p) =>
      p.briefVersions.some((b) => b.items.length > 0 && b.items.some((i) => i.confirmed)),
  },
  {
    index: 1,
    stage: "stage1",
    shortTitle: "调研选词",
    hintText:
      "点底部「添加到画布 → 导入调研资料」导入原文 → 右侧识别后勾选并点击「添加所选词到画布」",
    isDone: (p) => p.keywords.length > 0,
  },
  {
    index: 2,
    stage: "stage1",
    shortTitle: "概念评审",
    hintText:
      "框选关键词卡 → 点「用所选词创建概念」生成概念卡 → 发起内部评审（可切换负责人视角通过）",
    isDone: (p) => p.concepts.some((c) => c.status === "approved"),
  },
  {
    index: 3,
    stage: "stage1",
    shortTitle: "视觉转译",
    hintText:
      "点底部「添加到画布 → 添加参考图」上传图片 → 收藏图中细节为元素 → 框选元素点「组合为设计方向」",
    isDone: (p) => p.references.length > 0 && p.visualDirections.length > 0,
  },
  {
    index: 4,
    stage: "stage1",
    shortTitle: "提交评审",
    hintText:
      "添加新方案后，框选要参评的方案卡片，点击「提交方案至多方评审」进入阶段二",
    isDone: (p) => p.submissions.filter((s) => s.status === "active").length >= 2,
  },
  {
    index: 5,
    stage: "stage2",
    shortTitle: "量化评分",
    hintText:
      "切至阶段二 → 查看雷达图、综合排名与评分依据；负责人可在右侧展开「调整权重」重新计算",
    isDone: (p) => p.reviewSessions.some((r) => r.scoreResultSnapshots.length > 0),
  },
  {
    index: 6,
    stage: "stage2",
    shortTitle: "评论转任务",
    hintText:
      "按 C 键在方案图上标点评论并发布 → 在气泡或右侧「讨论」中点「转任务」，并到「共识与分歧」归纳",
    isDone: (p) => p.comments.length > 0 && p.revisionTasks.length > 0,
  },
  {
    index: 7,
    stage: "stage2",
    shortTitle: "对比新旧版",
    hintText:
      "点击右上角「上传修改版」→ 选图或点「使用当前案例示例」上传第 2 版 → 点方案卡「对比」看新旧差异",
    isDone: (p) => p.options.some((o) => o.versions.length >= 2),
  },
];

interface WalkthroughBarProps {
  project: Project;
  currentStepIndex: number;
  collapsed: boolean;
  onSelectStep: (idx: number) => void;
  onToggleCollapse: () => void;
  onResetWalkthrough: () => Promise<void>;
}

/**
 * Pure-text minimalist step hint pill (NO auto-execution buttons!).
 * Guides the user where to click next while every real action is performed manually.
 */
export function WalkthroughBar({
  project,
  currentStepIndex,
  collapsed,
  onSelectStep,
  onToggleCollapse,
  onResetWalkthrough,
}: WalkthroughBarProps) {
  const step = WALKTHROUGH_STEPS[currentStepIndex] || WALKTHROUGH_STEPS[0];
  const completedCount = WALKTHROUGH_STEPS.filter((s) => s.isDone(project)).length;
  const stepDone = step.isDone(project);

  if (collapsed) {
    return (
      <div className="flex items-center justify-center border-b border-[#E8E4DC] bg-[#F3F2EE]/75 px-4 py-1 text-[11px]">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDBD2] bg-white px-3 py-0.5 text-[#4C524E] shadow-2xs hover:border-[#285C50] hover:text-[#285C50]"
        >
          <Eye className="h-3 w-3" />
          <span>
            流程提示 ({completedCount}/{WALKTHROUGH_STEPS.length}) · 当前：{step.shortTitle}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center border-b border-[#E8E4DC] bg-[#F3F2EE]/75 px-4 py-1.5">
      <div className="flex max-w-full flex-wrap items-center gap-2 rounded-full border border-[#DCD7CC] bg-white px-3 py-1 text-[11.5px] shadow-2xs">
        {/* Tutorial index badge (#06: distinguish tutorial page from completed tasks!) */}
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
            stepDone
              ? "bg-emerald-50 text-emerald-700"
              : "bg-[#EDF5F1] text-[#285C50]"
          }`}
        >
          {stepDone && <CheckCircle2 className="h-3 w-3" />}
          教程 {step.index + 1}/{WALKTHROUGH_STEPS.length} · {step.shortTitle}
        </span>

        {/* Pure-text guidance */}
        <span className="max-w-[660px] truncate text-[#434946]" title={step.hintText}>
          {step.hintText}
        </span>

        <div className="h-3.5 w-px bg-[#E5E1D8]" />

        {/* Prev / Next separated cleanly from Reset / Hide */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={currentStepIndex === 0}
            onClick={() => onSelectStep(currentStepIndex - 1)}
            className="rounded-full p-0.5 text-[#5A615D] hover:bg-[#F3F1EC] disabled:opacity-30"
            title="上一条教程"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={currentStepIndex === WALKTHROUGH_STEPS.length - 1}
            onClick={() => onSelectStep(currentStepIndex + 1)}
            className="rounded-full p-0.5 text-[#5A615D] hover:bg-[#F3F1EC] disabled:opacity-30"
            title="下一条教程"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-3 w-px bg-[#E5E1D8]" />
          <button
            type="button"
            onClick={onResetWalkthrough}
            className="rounded-full p-1 text-[#757B77] hover:bg-rose-50 hover:text-rose-700"
            title="重置该演示进度"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="rounded-full p-1 text-[#757B77] hover:bg-[#F3F1EC]"
            title="收起教程提示"
          >
            <EyeOff className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
