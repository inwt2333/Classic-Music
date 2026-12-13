import { randomUUID } from "node:crypto";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const supabaseUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, "");
const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !publishableKey) {
  throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are required");
}

function publicHttpOrigin(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("VITE_SUPABASE_URL must use http or https");
  }
  const host = url.hostname.toLowerCase();
  const privateHost = host === "localhost" || host === "[::1]" || host.endsWith(".localhost")
    || /^(?:127\.|0\.|10\.|192\.168\.|169\.254\.)/.test(host)
    || /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)
    || /^(?:f[cd][0-9a-f]{2}:|fe80:)/.test(host);
  if (process.argv.includes("--local") && ["localhost", "127.0.0.1", "[::1]"].includes(host)) return url.origin;
  if (privateHost) {
    throw new Error("VITE_SUPABASE_URL must not point at a loopback, private, or reserved address");
  }
  return url.origin;
}

const supabaseOrigin = publicHttpOrigin(supabaseUrl);

const headers = {
  apikey: publishableKey,
  authorization: `Bearer ${publishableKey}`,
};

async function request(path: string, init?: RequestInit) {
  return fetch(`${supabaseOrigin}/${path}`, {
    signal: AbortSignal.timeout(15000),
    ...init,
    headers: {
      ...headers,
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
}

type PrivateTable = "profiles" | "user_roles" | "personal_events" | "user_preferences";

async function expectPrivateTable(table: PrivateTable) {
  const response = await request(`rest/v1/${table}?select=*&limit=1`);
  if (response.status === 401 || response.status === 403) {
    const denial = await response.json() as { code?: string; message?: string };
    if (denial.code === "42501" && denial.message?.includes(table)) return;
  }
  if (!response.ok) {
    const migration = table === "profiles" || table === "user_roles"
      ? "202608100001_user_identity.sql"
      : "202608100002_personal_events.sql";
    throw new Error(`${table} is unavailable (HTTP ${response.status}); apply ${migration}`);
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 0) {
    throw new Error(`${table} exposed rows to the anonymous role`);
  }
}

async function expectAnonymousWriteDenied(table: PrivateTable, body: Record<string, unknown>) {
  const response = await request(`rest/v1/${table}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (response.ok) throw new Error(`${table} accepted an anonymous insert`);
  const denial = await response.json() as { code?: string };
  if (![401, 403].includes(response.status) || denial.code !== "42501") {
    throw new Error(`${table} returned HTTP ${response.status} (${denial.code ?? "unknown"}) instead of a permission denial`);
  }
}

async function main() {
  try {
    await verifySupabase();
  } catch (error) {
    // 演出数据是纯静态产物，不应因登录后端不可用而停发。
    // 网络层失败（DNS 不存在/拒连/超时）视为项目级外部故障：警告放行；
    // 配置类错误（缺变量、私网地址、迁移缺失、RLS 失效）仍然硬失败。
    if (isProjectOutage(error) && process.argv.includes("--allow-outage")) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(
        `::warning::Supabase 项目不可达（${message}）。登录与个人功能在项目恢复前不可用，静态演出数据不受影响，部署继续。` +
          "若项目已被删除或长期暂停，请到 supabase.com 恢复/重建项目，更新 Actions variables 中的 VITE_SUPABASE_URL 与 VITE_SUPABASE_PUBLISHABLE_KEY，并执行 supabase/migrations 下的迁移。",
      );
      return;
    }
    throw error;
  }
}

function isProjectOutage(error: unknown) {
  if (error instanceof Error && /HTTP 540/.test(error.message)) return true;
  const code = (error as { cause?: { code?: string } })?.cause?.code ?? "";
  if (/^E(?:NOTFOUND|CONNREFUSED|CONNRESET|TIMEDOUT|AI_AGAIN|HOSTUNREACH|NETUNREACH)$/.test(code)) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|timeout|aborted|network/i.test(message);
}

async function verifySupabase() {
  const settingsResponse = await request("auth/v1/settings");
  if (!settingsResponse.ok) throw new Error(`Supabase Auth is unavailable (HTTP ${settingsResponse.status})`);
  const settings = await settingsResponse.json() as { external?: { email?: boolean }; disable_signup?: boolean; mailer_autoconfirm?: boolean };
  if (!settings.external?.email) throw new Error("Email authentication is disabled");
  if (settings.disable_signup) throw new Error("New account registration is disabled");
  if (!settings.mailer_autoconfirm) {
    console.log("Email confirmation is enabled; users must confirm their email before signing in.");
  }

  await expectPrivateTable("profiles");
  await expectPrivateTable("user_roles");
  await expectPrivateTable("personal_events");
  await expectPrivateTable("user_preferences");

  const fakeUserId = randomUUID();
  await expectAnonymousWriteDenied("profiles", { id: fakeUserId, display_name: "anonymous-test" });
  await expectAnonymousWriteDenied("user_roles", { user_id: fakeUserId, role: "admin" });
  await expectAnonymousWriteDenied("personal_events", {
    user_id: fakeUserId,
    event_id: "anonymous-test",
    status: "attended",
    snapshot: { title: "anonymous-test" },
  });
  await expectAnonymousWriteDenied("user_preferences", {
    user_id: fakeUserId,
    follows: {},
    saved_filters: [],
  });

  const adminCheck = await request("rest/v1/rpc/is_admin", { method: "POST", body: "{}" });
  if (![401, 403].includes(adminCheck.status) || (await adminCheck.json()).code !== "42501") {
    throw new Error(`is_admin RPC did not return the expected permission denial (HTTP ${adminCheck.status})`);
  }

  console.log("Supabase checks passed: Auth online, identity and personal data tables isolated, anonymous writes denied.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
