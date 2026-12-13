import type { SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export function needsSessionRestore() {
  if (!supabaseConfigured) return false;
  if (window.location.hash.includes("access_token=") || new URLSearchParams(window.location.search).has("code")) return true;
  try {
    const project = new URL(supabaseUrl!).hostname.split(".")[0];
    return Boolean(localStorage.getItem(`sb-${project}-auth-token`));
  } catch {
    return true;
  }
}

let clientPromise: Promise<SupabaseClient | null> | undefined;

export function getSupabase() {
  if (!supabaseUrl || !supabasePublishableKey) return Promise.resolve(null);
  clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) => createClient(
    supabaseUrl,
    supabasePublishableKey,
    {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "implicit",
        persistSession: true,
      },
    },
  )).catch((error) => {
    clientPromise = undefined;
    throw error;
  });
  return clientPromise;
}
