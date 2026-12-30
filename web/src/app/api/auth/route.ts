import { NextRequest, NextResponse } from "next/server";
import { getAuthContext, sanitizeUser, SESSION_COOKIE, SIM_ROLE_COOKIE } from "@/lib/auth";
import { getDb, mutateDb } from "@/lib/store";
import type { Role } from "@/lib/types";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(req: NextRequest) {
  const db = getDb();
  const auth = await getAuthContext(req);
  const tokensForUser = auth
    ? db.extensionTokens.filter((t) => t.userId === auth.realUser.id)
    : [];

  return NextResponse.json(
    {
      authenticated: Boolean(auth),
      realUser: auth ? sanitizeUser(auth.realUser) : null,
      effectiveUser: auth ? sanitizeUser(auth.effectiveUser) : null,
      isSimulating: auth?.isSimulating ?? false,
      extensionToken: tokensForUser[0]?.token ?? null,
      accounts: db.users.map((u) => ({
        ...sanitizeUser(u),
        hintPassword: u.password,
      })),
    },
    { headers: CORS_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    username?: string;
    password?: string;
    role?: Role | null;
  };
  const db = getDb();

  if (body.action === "login") {
    const user = db.users.find(
      (u) =>
        u.username === (body.username || "").trim() &&
        u.password === (body.password || "").trim()
    );
    if (!user) {
      return NextResponse.json(
        { error: "用户名或密码错误（测试密码均为 123）" },
        { status: 401, headers: CORS_HEADERS }
      );
    }
    const token = mutateDb((state) => {
      let existing = state.extensionTokens.find((t) => t.userId === user.id);
      if (!existing) {
        existing = {
          token: `ext_${user.username}_${Date.now().toString(36)}`,
          userId: user.id,
          createdAt: new Date().toISOString(),
        };
        state.extensionTokens.push(existing);
      }
      return existing.token;
    });

    const res = NextResponse.json(
      {
        ok: true,
        realUser: sanitizeUser(user),
        effectiveUser: sanitizeUser(user),
        isSimulating: false,
        extensionToken: token,
      },
      { headers: CORS_HEADERS }
    );
    res.cookies.set(SESSION_COOKIE, user.id, { path: "/", httpOnly: false, sameSite: "lax" });
    res.cookies.delete(SIM_ROLE_COOKIE);
    return res;
  }

  if (body.action === "logout") {
    const res = NextResponse.json({ ok: true }, { headers: CORS_HEADERS });
    res.cookies.set(SESSION_COOKIE, "logged_out", { path: "/", httpOnly: false, sameSite: "lax" });
    res.cookies.delete(SIM_ROLE_COOKIE);
    return res;
  }

  if (body.action === "simulate") {
    const auth = await getAuthContext(req);
    if (!auth) {
      return NextResponse.json({ error: "请先登录账号" }, { status: 401 });
    }
    if (auth.realUser.role !== "designer" && auth.realUser.role !== "lead") {
      return NextResponse.json(
        { error: "仅设计师或项目负责人账号可开启答辩角色模拟模式" },
        { status: 403 }
      );
    }
    const res = NextResponse.json({ ok: true, simulatedRole: body.role || null });
    if (!body.role || body.role === auth.realUser.role) {
      res.cookies.delete(SIM_ROLE_COOKIE);
    } else {
      res.cookies.set(SIM_ROLE_COOKIE, body.role, {
        path: "/",
        httpOnly: false,
        sameSite: "lax",
      });
    }
    return res;
  }

  return NextResponse.json({ error: "未知认证操作" }, { status: 400 });
}
