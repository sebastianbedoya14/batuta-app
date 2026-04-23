import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { mapScheduledClassFromDb } from "@/lib/mappers/schedule";
import type { ScheduledClass } from "@/types/business";

export type ScheduledClassRealtimeEvent =
    | { eventType: "INSERT"; record: ScheduledClass }
    | { eventType: "UPDATE"; record: ScheduledClass }
    | { eventType: "DELETE"; id: string };

type Snaked = Record<string, unknown>;

function isSnakedClassRow(row: Snaked): row is Parameters<typeof mapScheduledClassFromDb>[0] {
    return typeof row.id === "string" && typeof row.teacher_id === "string" && typeof row.scheduled_at === "string";
}

export function parseScheduledClassRealtimePayload(
    payload: RealtimePostgresChangesPayload<Snaked>,
): ScheduledClassRealtimeEvent | null {
    const eventType = payload.eventType;
    if (eventType === "DELETE") {
        const id = payload.old?.id;
        return typeof id === "string" ? { eventType: "DELETE", id } : null;
    }
    const row = payload.new;
    if (!row || !isSnakedClassRow(row as Snaked)) {
        return null;
    }
    try {
        const record = mapScheduledClassFromDb(row as Parameters<typeof mapScheduledClassFromDb>[0]);
        return eventType === "INSERT" ? { eventType: "INSERT", record } : { eventType: "UPDATE", record };
    } catch {
        return null;
    }
}
