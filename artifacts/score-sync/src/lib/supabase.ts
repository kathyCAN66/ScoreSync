import { createClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

if (!rawUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase environment variables. ' +
    'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your Replit Secrets.',
  );
}

// Extract only the origin (scheme + host, no path) so that a trailing slash,
// extra path segments (e.g. "/rest/v1"), or other accidental input from the
// Supabase dashboard never corrupts the URLs that the client constructs
// internally (e.g. https://…/auth/v1/signup).
let supabaseUrl: string;
try {
  supabaseUrl = new URL(rawUrl).origin;
} catch {
  throw new Error(
    `VITE_SUPABASE_URL is not a valid URL: "${rawUrl}". ` +
    'It should look like https://abcdefghijklmnop.supabase.co',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
