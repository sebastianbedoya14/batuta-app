import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import type { UserProfile, UserRole } from "@/types/business";

export type RouteSessionOk = {
    supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
    userId: string;
    profile: UserProfile;
};

export type RouteSessionErr = { error: string; status: 401 | 403 };

export async function getRouteSession(): Promise<RouteSessionOk | RouteSessionErr> {
    const supabase = await createSupabaseServerClient();

    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
        return { error: "No autorizado", status: 401 };
    }

    const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("id, email, full_name, role, is_active")
        .eq("id", user.id)
        .single<UserProfile>();

    if (profileError || !profile || !profile.is_active) {
        return { error: "No autorizado", status: 401 };
    }

    return { supabase, userId: user.id, profile };
}

export function requireAdmin(session: RouteSessionOk | RouteSessionErr): session is RouteSessionOk {
    if ("error" in session) {
        return false;
    }
    return session.profile.role === "admin";
}

export function requireRole(session: RouteSessionOk | RouteSessionErr, role: UserRole): session is RouteSessionOk {
    if ("error" in session) {
        return false;
    }
    return session.profile.role === role;
}
