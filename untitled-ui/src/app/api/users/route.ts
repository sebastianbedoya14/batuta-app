import { NextResponse } from "next/server";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { usersListQuerySchema } from "@/lib/validation/sprint2";
import type { UserSummary } from "@/types/business";

export async function GET(request: Request) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const url = new URL(request.url);
    const parsed = usersListQuerySchema.safeParse({
        role: url.searchParams.get("role") ?? undefined,
    });

    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten().formErrors.join(", ") }, { status: 400 });
    }

    let query = session.supabase.from("users").select("id, email, full_name, role").eq("is_active", true);

    if (parsed.data.role) {
        query = query.eq("role", parsed.data.role);
    }

    const { data, error } = await query.order("full_name", { ascending: true });

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const users: UserSummary[] = (data ?? []).map((row) => ({
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
    }));

    return NextResponse.json({ users });
}
