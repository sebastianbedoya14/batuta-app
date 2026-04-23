import type { ScheduledClass } from "@/types/business";
import type { ScheduledClassRealtimeEvent } from "@/lib/realtime/parse-scheduled-class-payload";

/** Realtime payloads are flat rows: keep nested relations from the previous client row when missing. */
function mergeScheduledClassPreserveRelations(prev: ScheduledClass, incoming: ScheduledClass): ScheduledClass {
    const hasEnrollments = incoming.enrollments != null && incoming.enrollments.length > 0;
    const hasTeacher = incoming.teacher != null;
    const hasServiceCategory = incoming.serviceCategory != null;
    const hasStudent = incoming.student !== undefined;

    return {
        ...incoming,
        enrollments: hasEnrollments ? incoming.enrollments : prev.enrollments,
        teacher: hasTeacher ? incoming.teacher : prev.teacher,
        serviceCategory: hasServiceCategory ? incoming.serviceCategory : prev.serviceCategory,
        student: hasStudent ? incoming.student : prev.student,
    };
}

export function scheduledClassInFetchRange(c: ScheduledClass, fromIso: string, toIso: string): boolean {
    return c.scheduledAt >= fromIso && c.scheduledAt < toIso;
}

function byScheduledAt(a: ScheduledClass, b: ScheduledClass): number {
    return a.scheduledAt.localeCompare(b.scheduledAt);
}

export function mergeScheduledClassesRealtime(
    prev: ScheduledClass[],
    event: ScheduledClassRealtimeEvent,
    fromIso: string,
    toIso: string,
): ScheduledClass[] {
    if (event.eventType === "DELETE") {
        return prev.filter((c) => c.id !== event.id);
    }

    const { record } = event;
    const inRange = scheduledClassInFetchRange(record, fromIso, toIso);
    const idx = prev.findIndex((c) => c.id === record.id);

    if (event.eventType === "INSERT") {
        if (!inRange) {
            return prev;
        }
        if (idx >= 0) {
            const next = [...prev];
            next[idx] = mergeScheduledClassPreserveRelations(prev[idx], record);
            return next.sort(byScheduledAt);
        }
        return [...prev, record].sort(byScheduledAt);
    }

    // UPDATE
    if (!inRange) {
        if (idx >= 0) {
            return prev.filter((c) => c.id !== record.id);
        }
        return prev;
    }
    if (idx >= 0) {
        const next = [...prev];
        next[idx] = mergeScheduledClassPreserveRelations(prev[idx], record);
        return next.sort(byScheduledAt);
    }
    return [...prev, record].sort(byScheduledAt);
}
