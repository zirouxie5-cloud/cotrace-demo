import type { CommentItem, Role, StageId, Visibility } from "./types";

export interface CommentFilterState {
  showPins: boolean;
  showResolved: boolean;
  role: "all" | Role;
  visibility: "all" | Visibility;
  scope: "all" | "selected";
  sort: "newest" | "oldest";
}

export const DEFAULT_COMMENT_FILTERS: CommentFilterState = {
  showPins: true,
  showResolved: false,
  role: "all",
  visibility: "all",
  scope: "all",
  sort: "newest",
};

export function filterCommentsForView(
  comments: CommentItem[],
  opts: {
    stage: StageId;
    reviewSessionId?: string;
    userRole: Role;
    filters: CommentFilterState;
    selectedNodeIds?: string[];
    selectedOptionIds?: string[];
    includeRetracted?: boolean;
  }
): CommentItem[] {
  const { stage, reviewSessionId, userRole, filters, selectedNodeIds = [], selectedOptionIds = [] } = opts;

  const filtered = comments.filter((c) => {
    if (!opts.includeRetracted && c.retracted) return false;

    // Stage scoping
    const cStage: StageId = c.stage || (c.reviewSessionId ? "stage2" : "stage1");
    if (cStage !== stage) return false;
    if (stage === "stage2" && reviewSessionId && c.reviewSessionId !== reviewSessionId) {
      return false;
    }

    // Strict Client permission guard (in addition to server-side strip)
    if (userRole === "client" && (c.visibility === "internal" || cStage === "stage1")) {
      return false;
    }

    // Figma Resolved filter: hide resolved by default unless toggled on
    if (!filters.showResolved && c.status === "resolved") {
      return false;
    }

    // Role filter
    if (filters.role !== "all" && c.authorRole !== filters.role) {
      return false;
    }

    // Visibility filter
    if (filters.visibility !== "all" && c.visibility !== filters.visibility) {
      return false;
    }

    // Scope filter (only selected option / node)
    if (filters.scope === "selected" && (selectedNodeIds.length > 0 || selectedOptionIds.length > 0)) {
      const matchOption = c.optionId && selectedOptionIds.includes(c.optionId);
      const matchNode = c.targetNodeId && selectedNodeIds.includes(c.targetNodeId);
      if (!matchOption && !matchNode) return false;
    }

    return true;
  });

  return filtered.sort((a, b) => {
    const ta = new Date(a.updatedAt || a.createdAt).getTime();
    const tb = new Date(b.updatedAt || b.createdAt).getTime();
    return filters.sort === "newest" ? tb - ta : ta - tb;
  });
}

export const ROLE_PIN_STYLE: Record<
  Role,
  { bg: string; ring: string; badgeBg: string; badgeText: string; label: string }
> = {
  designer: {
    bg: "#2C5E4F",
    ring: "#8AD1B9",
    badgeBg: "bg-emerald-50",
    badgeText: "text-emerald-800",
    label: "设计师",
  },
  lead: {
    bg: "#27496D",
    ring: "#8BB6E0",
    badgeBg: "bg-sky-50",
    badgeText: "text-sky-800",
    label: "负责人",
  },
  marketer: {
    bg: "#B46529",
    ring: "#E8B182",
    badgeBg: "bg-amber-50",
    badgeText: "text-amber-800",
    label: "市场",
  },
  client: {
    bg: "#6B4C7A",
    ring: "#C4A3D4",
    badgeBg: "bg-purple-50",
    badgeText: "text-purple-800",
    label: "客户",
  },
};
