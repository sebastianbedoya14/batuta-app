import type { ClassStatus } from "@/types/business";

const LEGACY_TO_NEW: Record<string, ClassStatus> = {
    scheduled: "scheduled",
    confirmed: "completed",
    cancelled: "cancelled",
    makeup_pending: "pending_resolution",
    dispute: "pending_resolution",
    dispute_resolved: "completed",
    no_show: "not_completed",
    completed: "completed",
    not_completed: "not_completed",
    pending_resolution: "pending_resolution",
};

/** Normalize DB / Realtime payloads that may still carry pre-migration values. */
export function legacyToNewClassStatus(raw: string): ClassStatus {
    return LEGACY_TO_NEW[raw] ?? "scheduled";
}

export type ClassLifecycleActor = "admin";

/** Admin-only transitions (teacher uses RPC `transition_scheduled_class_by_teacher`). */
export function isValidAdminTransition(from: ClassStatus, to: ClassStatus): boolean {
    if (from === to) {
        return false;
    }
    const fromScheduled: ClassStatus[] = ["completed", "cancelled", "not_completed", "pending_resolution"];
    const fromPending: ClassStatus[] = ["completed", "cancelled", "not_completed", "scheduled"];

    if (from === "scheduled") {
        return fromScheduled.includes(to);
    }
    if (from === "pending_resolution") {
        return fromPending.includes(to);
    }
    /** Admin puede reabrir una clase cancelada para gestión o reprogramación posterior. */
    if (from === "cancelled") {
        return to === "pending_resolution" || to === "scheduled";
    }
    return false;
}
