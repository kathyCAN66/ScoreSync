/**
 * Supabase service-role client.
 * Uses the service role key — bypasses Row Level Security.
 * Only used server-side; never exposed to the browser.
 */
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env["SUPABASE_URL"];
const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error(
    "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables. " +
      "Add them to your Replit Secrets before starting the server.",
  );
}

export const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    // Service-role client must not persist sessions of its own
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});
