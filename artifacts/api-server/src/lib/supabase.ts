/**
 * Supabase clients used by the API.
 * The service-role client is reserved for JWT verification and narrowly scoped
 * server-only maintenance after a request-scoped client has applied RLS.
 * Application data queries use the caller's JWT so RLS remains active.
 */
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env["SUPABASE_URL"];
const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const anonKey = process.env["SUPABASE_ANON_KEY"] ?? process.env["VITE_SUPABASE_ANON_KEY"];

if (!supabaseUrl || !serviceRoleKey || !anonKey) {
  throw new Error(
    "Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or SUPABASE_ANON_KEY environment variables. " +
      "Add them to your Replit Secrets before starting the server.",
  );
}

export const adminSupabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    // Service-role client must not persist sessions of its own
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

export function createUserSupabase(accessToken: string) {
  return createClient(supabaseUrl!, anonKey!, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
