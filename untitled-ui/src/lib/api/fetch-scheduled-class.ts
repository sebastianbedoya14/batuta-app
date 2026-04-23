import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEDULE_CLASS_EMBEDDED_SELECT } from "@/lib/api/schedule-queries";
import { mapScheduledClassFromDb } from "@/lib/mappers/schedule";
import type { ScheduledClass } from "@/types/business";

export async function fetchScheduledClassById(
    supabase: SupabaseClient,
    id: string,
): Promise<{ class: ScheduledClass | null; error: string | null }> {
    const { data, error } = await supabase.from("scheduled_classes").select(SCHEDULE_CLASS_EMBEDDED_SELECT).eq("id", id).maybeSingle();

    if (error) {
        return { class: null, error: error.message };
    }

    if (!data) {
        return { class: null, error: null };
    }

    return {
        class: mapScheduledClassFromDb(data as unknown as Parameters<typeof mapScheduledClassFromDb>[0]),
        error: null,
    };
}
