import { createBrowserClient } from "@supabase/ssr";

function getSupabaseUrl() {
    const value = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!value) {
        throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL");
    }

    return value;
}

function getSupabasePublishableKey() {
    const value = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!value) {
        throw new Error("Missing NEXT_PUBLIC_SUPABASE_ANON_KEY or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    }

    return value;
}

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function createSupabaseBrowserClient() {
    if (!browserClient) {
        browserClient = createBrowserClient(getSupabaseUrl(), getSupabasePublishableKey());
    }

    return browserClient;
}
