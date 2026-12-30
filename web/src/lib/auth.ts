import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { getDb } from "./store";
import type { AuthContext, Role, UserAccount } from "./types";

export const SESSION_COOKIE = "packflow_uid";
export const SIM_ROLE_COOKIE = "packflow_sim_role";

/**
 * Resolves authenticated user from:
 * 1. Authorization: Bearer <extension-token> (used by Chrome MV3 Extension)
 * 2. Cookie `packflow_uid` (real multi-window session)
 * Defaults to `u_designer` on initial demo visit if no cookie is set yet,
 * so the user immediately lands in an operational workspace while still
 * supporting explicit login/logout and separate browser-window accounts.
 */
export async function getAuthContext(req?: NextRequest): Promise<AuthContext | null> {
  const db = getDb();

  // 1. Extension Bearer Token
  const authHeader = req?.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const record = db.extensionTokens.find((t) => t.token === token);
    if (!record) return null;
    const realUser = db.users.find((u) => u.id === record.userId);
    if (!realUser) return null;
    return { realUser, effectiveUser: realUser, isSimulating: false };
  }

  // 2. Cookie-based real session
  const cookieStore = await cookies();
  const uid = cookieStore.get(SESSION_COOKIE)?.value;
  if (uid === "logged_out") {
    return null;
  }

  const realUser =
    (uid ? db.users.find((u) => u.id === uid) : undefined) ??
    db.users.find((u) => u.id === "u_designer") ??
    db.users[0];

  if (!realUser) return null;

  // 3. Explicit Role Simulation Mode (PRD 8.1 / 11: clearly badged, never silent)
  const simRole = cookieStore.get(SIM_ROLE_COOKIE)?.value as Role | undefined;
  if (
    simRole &&
    simRole !== realUser.role &&
    (realUser.role === "designer" || realUser.role === "lead")
  ) {
    const simulatedUser = db.users.find((u) => u.role === simRole);
    if (simulatedUser) {
      return {
        realUser,
        effectiveUser: simulatedUser,
        isSimulating: true,
      };
    }
  }

  return {
    realUser,
    effectiveUser: realUser,
    isSimulating: false,
  };
}

export function sanitizeUser(user: UserAccount) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    title: user.title,
    avatarColor: user.avatarColor,
  };
}
