import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { req } from "./env";
import { isSandbox } from "./sandbox/mode";
import { localClient } from "./sandbox/store";

let client: SupabaseClient | null = null;

/**
 * Server-side Supabase client (service-role). Never import this from a client component.
 * In sandbox mode (credentials missing) this is a Supabase-compatible client over data/local-state.json.
 */
export function db(): SupabaseClient {
  if (isSandbox()) return localClient() as SupabaseClient;
  if (!client) {
    client = createClient(req("NEXT_PUBLIC_SUPABASE_URL"), req("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/** Unwrap a Supabase response or throw a readable error. */
export function must<T>(res: { data: T | null; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) throw new Error(`Supabase ${what}: ${res.error.message}`);
  return res.data as T;
}
