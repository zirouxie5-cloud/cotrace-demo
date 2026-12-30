"use client";

import React, { useMemo, useState } from "react";
import {
  Plus,
  Puzzle,
  LogIn,
  RotateCcw,
  FolderOpen,
  Search,
  MoreHorizontal,
} from "lucide-react";
import type { Role, StageId } from "@/lib/types";
import {
  SHUANGXI_PROJECT_META,
  isLegacyWalkthroughProject,
  isShuangxiWalkthroughProject,
} from "@/lib/shuangxiCase";
import { formatRoleFirst } from "@/lib/roleDisplay";

interface SafeUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  title: string;
  avatarColor: string;
}

export interface ProjectHubItem {
  id: string;
  name: string;
  description: string;
  projectKind?: "showcase" | "walkthrough" | "custom";
  status: string;
  myRole: Role;
  optionCount: number;
  reviewCount: number;
  updatedAt?: string;
}

interface ProjectHubProps {
  user: SafeUser | null;
  projects: ProjectHubItem[];
  onOpenProject: (
    projectId: string,
    opts?: {
      stage?: StageId;
      stage2Tab?: "scoring" | "discussion" | "consensus" | "actions";
      rightMode?: "inspector" | "ai";
      selectCardType?: string;
    }
  ) => void;
  onCreateNewProject: () => void;
  onResetWalkthrough: () => Promise<void>;
  onOpenLogin: () => void;
  onOpenExtensionGuide: () => void;
  onOpenShortcuts: () => void;
}

const MEMBER_AVATARS = [
  { label: "林", bg: "#2F6F5E", title: "包装设计师 · 林浅" },
  { label: "周", bg: "#2B4C7E", title: "项目负责人 · 周明远" },
  { label: "陈", bg: "#9A5B25", title: "市场策略 · 陈思羽" },
  { label: "沈", bg: "#6B4C7A", title: "客户代表 · 沈青禾" },
];

const STATUS_META: Record<string, { label: string; dot: string }> = {
  in_progress: { label: "进行中", dot: "bg-emerald-500" },
  pending_final_confirmation: { label: "待最终确认", dot: "bg-amber-500" },
  confirmed: { label: "已确认", dot: "bg-sky-500" },
  delivered: { label: "已交付", dot: "bg-teal-600" },
  archived: { label: "已归档", dot: "bg-stone-400" },
};

function getProjectPresentation(p: ProjectHubItem) {
  if (isShuangxiWalkthroughProject(p)) {
    const hasProgress = p.optionCount > 0 || p.reviewCount > 0;
    return {
      title: SHUANGXI_PROJECT_META.title,
      subtitle: SHUANGXI_PROJECT_META.subtitle,
      coverUrl: SHUANGXI_PROJECT_META.coverUrl,
      coverBg: "bg-gradient-to-b from-[#E1D8D6] via-[#E5DCDB] to-[#E9E0DF]",
      featherEdges: true,
      badge: "演示项目",
      badgeCls: "bg-[#285C50]/90 text-white",
      meta: hasProgress
        ? `${p.optionCount} 套方案 · ${p.reviewCount} 轮评审`
        : "尚未开始",
      hasProgress,
      isWalkthrough: true,
      isShowcase: false,
      isLegacy: false,
    };
  }
  if (isLegacyWalkthroughProject(p)) {
    const hasProgress = p.optionCount > 0 || p.reviewCount > 0;
    return {
      title: "双喜·春天（旧版历史进度）",
      subtitle: "保留的旧版演练历史进度与评论记录，与新版演示相互独立",
      coverUrl: "/demo/shuangxi-spring-a-v1.png",
      coverBg: "bg-white",
      featherEdges: false,
      badge: "历史进度",
      badgeCls: "bg-[#6B706C]/85 text-white",
      meta: hasProgress
        ? `${p.optionCount} 套方案 · ${p.reviewCount} 轮评审`
        : "历史记录",
      hasProgress,
      isWalkthrough: false,
      isShowcase: false,
      isLegacy: true,
    };
  }
  if (p.projectKind === "showcase" || p.id === "proj_shanlan_tea") {
    return {
      title: "山岚清韵 · 东方冷泡茶礼盒",
      subtitle: "夏季冷泡茶礼盒候选方案与多方评审",
      coverUrl: "/demo/option-a-v1.svg",
      coverBg: "bg-gradient-to-b from-[#F5F3EE] to-[#E4E1D8]",
      featherEdges: false,
      badge: "演示项目",
      badgeCls: "bg-[#25302C]/85 text-white",
      meta: `${p.optionCount} 套方案 · ${p.reviewCount} 轮评审`,
      hasProgress: true,
      isWalkthrough: false,
      isShowcase: true,
      isLegacy: false,
    };
  }
  return {
    title: p.name,
    subtitle: p.description || "包装设计协同项目",
    coverUrl: "/demo/brief-white-model.svg",
    coverBg: "bg-gradient-to-b from-[#FAFAFA] to-[#F1F0EC]",
    featherEdges: false,
    badge: "自建项目",
    badgeCls: "bg-white/90 text-[#4C524E]",
    meta:
      p.optionCount > 0
        ? `${p.optionCount} 套方案 · ${p.reviewCount} 轮评审`
        : "需求筹备中",
    hasProgress: p.optionCount > 0 || p.reviewCount > 0,
    isWalkthrough: false,
    isShowcase: false,
    isLegacy: false,
  };
}

export function ProjectHub({
  user,
  projects,
  onOpenProject,
  onCreateNewProject,
  onResetWalkthrough,
  onOpenLogin,
  onOpenExtensionGuide,
  onOpenShortcuts,
}: ProjectHubProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | "in_progress" | "delivered">("all");
  const [query, setQuery] = useState("");
  const [openMenuProjectId, setOpenMenuProjectId] = useState<string | null>(null);
  const isClient = user?.role === "client";

  const totalAccessibleCount = useMemo(
    () =>
      projects.filter(
        (p) =>
          !(isClient && (isShuangxiWalkthroughProject(p) || isLegacyWalkthroughProject(p)))
      ).length,
    [projects, isClient]
  );

  const visibleProjects = useMemo(() => {
    const ordered = [...projects].sort((a, b) => {
      const rank = (p: ProjectHubItem) =>
        isShuangxiWalkthroughProject(p)
          ? 0
          : p.projectKind === "showcase" || p.id === "proj_shanlan_tea"
            ? 1
            : isLegacyWalkthroughProject(p)
              ? 3
              : 2;
      return rank(a) - rank(b);
    });

    return ordered.filter((p) => {
      if (isClient && (isShuangxiWalkthroughProject(p) || isLegacyWalkthroughProject(p))) {
        return false;
      }
      if (statusFilter === "in_progress" && p.status === "delivered") return false;
      if (statusFilter === "delivered" && p.status !== "delivered") return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const pres = getProjectPresentation(p);
        return (
          pres.title.toLowerCase().includes(q) ||
          pres.subtitle.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projects, isClient, statusFilter, query]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F3F2EE] text-[#25302C]">
      {/* CoTrace 合序 Top Navigation Bar (64px height) */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-[#E5E1D8] bg-[#FFFEFA]/95 px-6 backdrop-blur-xs">
        <div className="flex items-center">
          <div className="flex items-center gap-[10px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/cotrace-icon.svg"
              alt="CoTrace 合序"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0"
            />
            <span className="whitespace-nowrap text-[16px] font-semibold tracking-tight text-[#25302C]">
              CoTrace 合序
            </span>
          </div>
          <span className="mx-3 hidden h-4 w-px bg-[#B9D2C1] sm:inline-block" />
          <span className="hidden whitespace-nowrap text-[13px] text-[#668A78] sm:inline">
            设计评审与共创
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenExtensionGuide}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E1D8] bg-[#FFFEFA] px-2.5 py-1.5 text-xs font-medium text-[#4C5652] transition hover:border-[#B9D2C1] hover:text-[#25302C]"
          >
            <Puzzle className="h-3.5 w-3.5 text-[#668A78]" />
            <span className="hidden sm:inline">采集插件</span>
          </button>
          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#25302C] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#285C50]"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: user?.avatarColor || "#668A78" }}
            />
            <span>{user ? formatRoleFirst(user) : "登录"}</span>
            <LogIn className="h-3.5 w-3.5 opacity-75" />
          </button>
        </div>
      </header>

      {/* Main Project Space */}
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-6 py-8">
          {/* Workspace Header Row (Figma / MasterGo style) */}
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-baseline gap-2.5">
                <h1 className="text-xl font-bold tracking-tight text-[#25302C]">项目空间</h1>
                <span className="text-xs text-[#668A78]">
                  {statusFilter === "all" && !query.trim()
                    ? `共 ${totalAccessibleCount} 个项目`
                    : `显示 ${visibleProjects.length} / ${totalAccessibleCount} 个项目`}
                </span>
              </div>

              {/* Clean Status Filter Tabs */}
              <div className="mt-3 flex items-center gap-1.5">
                {(
                  [
                    { id: "all", label: "全部" },
                    { id: "in_progress", label: "进行中" },
                    { id: "delivered", label: "已交付" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      statusFilter === tab.id
                        ? "bg-[#25302C] text-white"
                        : "border border-[#E5E1D8] bg-[#FFFEFA] text-[#5A6561] hover:border-[#B9D2C1]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right Controls: Search + Primary New Project CTA */}
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#668A78]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索项目…"
                  className="w-44 rounded-xl border border-[#E2DDD4] bg-[#FFFEFA] py-1.5 pr-3 pl-8 text-xs text-[#25302C] outline-none transition focus:border-[#285C50] sm:w-52"
                />
              </div>

              {!isClient && (
                <button
                  type="button"
                  onClick={onCreateNewProject}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#285C50] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1F4A40]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建项目
                </button>
              )}
            </div>
          </div>

          {/* Unified Refined Project Cards Grid (#02: clean empty state with 1-click reset filter!) */}
          {visibleProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#B9D2C1] bg-[#FFFEFA]/80 py-12 text-center">
              <FolderOpen className="h-7 w-7 text-[#668A78]" />
              <div className="mt-2 text-sm font-semibold text-[#25302C]">
                {statusFilter === "delivered"
                  ? "还没有已交付的项目"
                  : query.trim()
                    ? `没有找到包含「${query.trim()}」的项目`
                    : "当前筛选下没有项目"}
              </div>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("all");
                  setQuery("");
                }}
                className="mt-3 rounded-lg border border-[#B9D2C1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#285C50] hover:bg-[#EDF5F1]"
              >
                查看全部项目（{totalAccessibleCount}）
              </button>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 gap-6 ${
                visibleProjects.length === 2
                  ? "md:grid-cols-2"
                  : "md:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {visibleProjects.map((proj) => {
                const pres = getProjectPresentation(proj);
                const st = STATUS_META[proj.status] || STATUS_META.in_progress;

                const openDefault = () => {
                  if (pres.isWalkthrough) {
                    onOpenProject(proj.id, {
                      stage: "stage1",
                      rightMode: "inspector",
                      selectCardType: "brief",
                    });
                  } else if (pres.isShowcase) {
                    onOpenProject(proj.id, {
                      stage: "stage2",
                      stage2Tab: "scoring",
                      rightMode: "inspector",
                    });
                  } else {
                    onOpenProject(proj.id, {
                      stage: isClient ? "stage2" : "stage1",
                      rightMode: "inspector",
                    });
                  }
                };

                return (
                  <article
                    key={proj.id}
                    onClick={openDefault}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[#E3DFD6] bg-[#FFFEFA] shadow-2xs transition duration-200 hover:-translate-y-0.5 hover:border-[#B9D2C1] hover:shadow-lg"
                  >
                    {/* 16:10 Packaging Studio Cover Preview */}
                    <div
                      className={`relative aspect-[16/10] w-full overflow-hidden border-b border-[#EFECE4] ${pres.coverBg}`}
                    >
                      <span
                        className={`absolute top-3.5 left-3.5 z-10 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium backdrop-blur-xs ${pres.badgeCls}`}
                      >
                        {pres.badge}
                      </span>

                      <div className="flex h-full w-full items-center justify-center transition duration-300 group-hover:scale-[1.03]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={pres.coverUrl}
                          alt={pres.title}
                          style={
                            pres.featherEdges
                              ? {
                                  WebkitMaskImage:
                                    "linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)",
                                  maskImage:
                                    "linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)",
                                }
                              : undefined
                          }
                          className="h-full w-full object-contain"
                        />
                      </div>
                    </div>

                    {/* Clean Minimalist Project Body */}
                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <h2 className="text-[15px] font-bold tracking-tight text-[#25302C] group-hover:text-[#285C50]">
                            {pres.title}
                          </h2>
                          <span className="inline-flex shrink-0 items-center gap-1.5 pt-0.5 text-[11px] text-[#666C68]">
                            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                            {st.label}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-1 text-xs text-[#6B706C]">
                          {pres.subtitle}
                        </p>
                      </div>

                      {/* Unified Footer Metadata & Subtle Actions */}
                      <div className="mt-5 flex items-center justify-between border-t border-[#F2EFE8] pt-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex -space-x-1.5">
                            {MEMBER_AVATARS.map((m) => (
                              <span
                                key={m.label}
                                title={m.title}
                                style={{ backgroundColor: m.bg }}
                                className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#FFFEFA] text-[10px] font-semibold text-white"
                              >
                                {m.label}
                              </span>
                            ))}
                          </div>
                          <span className="text-[11px] text-[#668A78]">{pres.meta}</span>
                        </div>

                        <div
                          className="relative flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {pres.isWalkthrough && (
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenMenuProjectId((prev) =>
                                    prev === proj.id ? null : proj.id
                                  )
                                }
                                className="inline-flex items-center justify-center rounded-lg border border-[#E5E1D8] p-1.5 text-[#5A6561] transition hover:border-[#B9D2C1] hover:bg-[#F3F2EE] hover:text-[#25302C]"
                                title="项目管理"
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </button>
                              {openMenuProjectId === proj.id && (
                                <div className="absolute right-0 bottom-9 z-20 w-44 rounded-xl border border-[#DFDBD2] bg-white p-1.5 text-xs shadow-xl">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setOpenMenuProjectId(null);
                                      await onResetWalkthrough();
                                    }}
                                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    重置此演示进度
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {pres.isShowcase && !isClient && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenProject(proj.id, {
                                  stage: "stage1",
                                  rightMode: "inspector",
                                })
                              }
                              className="rounded-lg border border-[#E5E1D8] px-2.5 py-1 text-[11px] font-medium text-[#5A6561] transition hover:border-[#B9D2C1] hover:bg-[#F3F2EE] hover:text-[#25302C]"
                            >
                              打开设计画布
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={openDefault}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#25302C] px-3 py-1 text-[11px] font-medium text-white transition hover:bg-[#285C50]"
                          >
                            {pres.isWalkthrough
                              ? pres.hasProgress
                                ? "继续体验"
                                : "开始体验"
                              : pres.isShowcase
                                ? "进入评审"
                                : "打开"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
