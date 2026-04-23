import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import type { UserProfile, UserRole } from "@/types/business";

export async function getOptionalProfile(): Promise<UserProfile | null> {
    const supabase = await createSupabaseServerClient();

    const {
        data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
        return null;
    }

    const { data: profile } = await supabase
        .from("users")
        .select("id, email, full_name, role, is_active")
        .eq("id", user.id)
        .single<UserProfile>();

    return profile ?? null;
}

export async function requireProfile(): Promise<UserProfile> {
    const profile = await getOptionalProfile();
    if (!profile || !profile.is_active) {
        redirect("/login");
    }

    return profile;
}

export async function requireRole(role: UserRole): Promise<UserProfile> {
    const profile = await requireProfile();
    if (profile.role !== role) {
        redirect(`/${profile.role}/dashboard`);
    }

    return profile;
}
