import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEDULE_CLASS_EMBEDDED_SELECT } from "@/lib/api/schedule-queries";
import { mapScheduledClassFromDb } from "@/lib/mappers/schedule";
import type { ScheduledClass, UserRole } from "@/types/business";

type ScheduledClassDbRow = Parameters<typeof mapScheduledClassFromDb>[0];

export async function fetchScheduleClasses(
    supabase: SupabaseClient,
    opts: { userId: string; role: UserRole; from: string; to: string },
): Promise<{ classes: ScheduledClass[]; error: string | null }> {
    const mapRows = (rows: ScheduledClassDbRow[] | null): ScheduledClass[] =>
        (rows ?? []).map((row) => mapScheduledClassFromDb(row));

    const { userId, role, from, to } = opts;

    if (role === "admin") {
        const { data, error } = await supabase
            .from("scheduled_classes")
            .select(SCHEDULE_CLASS_EMBEDDED_SELECT)
            .gte("scheduled_at", from)
            .lte("scheduled_at", to)
            .order("scheduled_at", { ascending: true });

        if (error) {
            return { classes: [], error: error.message };
        }
        return { classes: mapRows((data as unknown as ScheduledClassDbRow[] | null) ?? null), error: null };
    }

    if (role === "teacher") {
        const { data, error } = await supabase
            .from("scheduled_classes")
            .select(SCHEDULE_CLASS_EMBEDDED_SELECT)
            .eq("teacher_id", userId)
            .gte("scheduled_at", from)
            .lte("scheduled_at", to)
            .order("scheduled_at", { ascending: true });

        if (error) {
            return { classes: [], error: error.message };
        }
        return { classes: mapRows((data as unknown as ScheduledClassDbRow[] | null) ?? null), error: null };
    }

    const { data: individual, error: e1 } = await supabase
        .from("scheduled_classes")
        .select(SCHEDULE_CLASS_EMBEDDED_SELECT)
        .eq("student_id", userId)
        .gte("scheduled_at", from)
        .lte("scheduled_at", to)
        .order("scheduled_at", { ascending: true });

    if (e1) {
        return { classes: [], error: e1.message };
    }

    const { data: enrollmentRows, error: e2 } = await supabase
        .from("class_group_enrollments")
        .select("class_id")
        .eq("student_id", userId)
        .eq("is_active", true);

    if (e2) {
        return { classes: [], error: e2.message };
    }

    const classIds = [...new Set((enrollmentRows ?? []).map((r) => r.class_id))];

    let groupClasses: ScheduledClassDbRow[] = [];
    if (classIds.length > 0) {
        const { data: grp, error: e3 } = await supabase
            .from("scheduled_classes")
            .select(SCHEDULE_CLASS_EMBEDDED_SELECT)
            .in("id", classIds)
            .gte("scheduled_at", from)
            .lte("scheduled_at", to)
            .order("scheduled_at", { ascending: true });

        if (e3) {
            return { classes: [], error: e3.message };
        }
        groupClasses = (grp as unknown as ScheduledClassDbRow[] | null) ?? [];
    }

    const merged = new Map<string, ScheduledClassDbRow>();
    const indRows = (individual as unknown as ScheduledClassDbRow[] | null) ?? [];
    for (const row of [...indRows, ...groupClasses]) {
        merged.set(row.id, row);
    }

    const sorted = [...merged.values()].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    return { classes: mapRows(sorted), error: null };
}
