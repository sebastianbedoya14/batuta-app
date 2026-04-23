import { NextResponse } from "next/server";
import { fetchScheduleClasses } from "@/lib/api/fetch-schedule-classes";
import { getRouteSession } from "@/lib/api/route-session";
import { scheduleRangeQuerySchema } from "@/lib/validation/sprint2";

export async function GET(request: Request) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    const url = new URL(request.url);
    const parsed = scheduleRangeQuerySchema.safeParse({
        from: url.searchParams.get("from") ?? "",
        to: url.searchParams.get("to") ?? "",
    });

    if (!parsed.success) {
        const msg = parsed.error.flatten().formErrors.join("; ") || parsed.error.message;
        return NextResponse.json({ error: msg }, { status: 400 });
    }

    const { from, to } = parsed.data;
    const { supabase, userId, profile } = session;

    const { classes, error } = await fetchScheduleClasses(supabase, {
        userId,
        role: profile.role,
        from,
        to,
    });

    if (error) {
        return NextResponse.json({ error }, { status: 500 });
    }

    return NextResponse.json({ classes });
}
