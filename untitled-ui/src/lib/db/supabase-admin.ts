import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase con service_role.
 *
 * USO EXCLUSIVO para tareas server-only sin contexto de sesión (p. ej. cron jobs).
 * Bypasea RLS, así que NO debe usarse desde rutas que respondan al usuario; para esos
 * casos usar `createSupabaseServerClient` (cookies + RLS).
 */
let cached: SupabaseClient | null = null;

export function createSupabaseServiceRoleClient(): SupabaseClient {
    if (cached) {
        return cached;
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url) {
        throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL");
    }
    if (!serviceKey) {
        throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
    }
    cached = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    return cached;
}
