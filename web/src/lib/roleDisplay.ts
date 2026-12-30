import type { Role } from "./types";

export const ROLE_LABEL_MAP: Record<Role, string> = {
  designer: "包装设计师",
  lead: "项目负责人",
  marketer: "市场策略",
  client: "客户代表",
};

const ROLE_ORDER: Record<Role, number> = {
  designer: 0,
  lead: 1,
  marketer: 2,
  client: 3,
};

const ROLE_VALUES = new Set(Object.values(ROLE_LABEL_MAP));

/**
 * Extract pure person name whether stored as "林浅（包装设计师）", "包装设计师 · 林浅", or "林浅".
 */
export function extractPersonName(rawName: string): string {
  const trimmed = (rawName || "").trim();
  if (!trimmed) return "";
  if (trimmed.includes("·")) {
    const parts = trimmed
      .split("·")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 2 && ROLE_VALUES.has(parts[0])) {
      return parts[parts.length - 1];
    }
    return parts[0] || trimmed;
  }
  const parenMatch = trimmed.match(/^(.+?)[（(]([^）)]+)[）)]$/);
  if (parenMatch) {
    const left = parenMatch[1].trim();
    const right = parenMatch[2].trim();
    if (ROLE_VALUES.has(left)) return right;
    return left;
  }
  return trimmed;
}

/**
 * Format user display with role first and person name after:
 * e.g. "包装设计师 · 林浅", "项目负责人 · 周明远", "市场策略 · 陈思羽", "客户代表 · 沈青禾".
 */
export function formatRoleFirst(user: { name: string; role: Role }): string {
  const roleLabel = ROLE_LABEL_MAP[user.role] || user.role;
  const person = extractPersonName(user.name);
  return person ? `${roleLabel} · ${person}` : roleLabel;
}

/**
 * Ensure accounts/members list places Designer first, then Lead, Marketer, Client.
 */
export function sortByRolePriority<T extends { role: Role }>(list: T[]): T[] {
  return [...list].sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9));
}
