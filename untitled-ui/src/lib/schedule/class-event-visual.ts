import type { ClassStatus, ScheduledClass } from "@/types/business";

export function getClassStatusShortLabelEs(status: ClassStatus): string {
    switch (status) {
        case "scheduled":
            return "Programada";
        case "completed":
            return "Dictada";
        case "cancelled":
            return "Cancelada";
        case "not_completed":
            return "No completada";
        case "pending_resolution":
            return "En resolución · reprogramar";
    }
}

/** Border + background by lifecycle (readable in light + `.dark-mode` via theme tokens). */
export function getClassStatusSurfaceClasses(status: ClassStatus): string {
    switch (status) {
        case "scheduled":
            return "border-utility-yellow-200 bg-utility-yellow-50";
        case "completed":
            return "border-utility-green-200 bg-utility-green-50";
        case "cancelled":
            return "border-utility-red-200 bg-utility-red-50";
        case "pending_resolution":
            return "border-utility-orange-200 bg-utility-orange-50";
        case "not_completed":
            return "border-utility-neutral-200 bg-utility-neutral-100";
    }
}

export function getClassStatusPrimaryTextClass(status: ClassStatus): string {
    switch (status) {
        case "scheduled":
            return "text-utility-yellow-900";
        case "completed":
            return "text-utility-green-900";
        case "cancelled":
            return "text-utility-red-900";
        case "pending_resolution":
            return "text-utility-orange-900";
        case "not_completed":
            return "text-utility-neutral-900";
    }
}

export function getClassStatusSecondaryTextClass(status: ClassStatus): string {
    switch (status) {
        case "scheduled":
            return "text-utility-yellow-800";
        case "completed":
            return "text-utility-green-800";
        case "cancelled":
            return "text-utility-red-800";
        case "pending_resolution":
            return "text-utility-orange-800";
        case "not_completed":
            return "text-utility-neutral-700";
    }
}

/** Left accent when class is at home (status still drives fill color). */
export function getAtHomeModalityAccentClasses(): string {
    return "border-l-2 border-l-utility-blue-500 pl-1.5";
}

export function classScheduledEndLocal(cls: ScheduledClass): Date {
    const start = new Date(cls.scheduledAt);
    const end = new Date(start);
    end.setMinutes(end.getMinutes() + cls.durationMinutes);
    return end;
}

export function isClassEndBeforeNow(cls: ScheduledClass, now: Date): boolean {
    return classScheduledEndLocal(cls).getTime() < now.getTime();
}

export function getClassEventOpacityClass(cls: ScheduledClass, now: Date): "opacity-60" | "opacity-100" {
    return isClassEndBeforeNow(cls, now) ? "opacity-60" : "opacity-100";
}

function activeEnrollmentCount(cls: ScheduledClass): number {
    return cls.enrollments?.filter((e) => e.isActive).length ?? 0;
}

export function getClassStudentPrimaryLabel(cls: ScheduledClass): string {
    if (cls.isGroup) {
        const active = cls.enrollments?.filter((e) => e.isActive) ?? [];
        if (active.length > 0 && active.length <= 2) {
            const names = active
                .map((e) => e.student?.fullName)
                .filter((n): n is string => Boolean(n && n.trim()));
            if (names.length === active.length) {
                return names.join(", ");
            }
        }
        const n = activeEnrollmentCount(cls);
        return `Grupo (${n} inscritos)`;
    }
    return cls.student?.fullName?.trim() || "Individual";
}

export function buildClassEventAriaLabel(cls: ScheduledClass): string {
    const status = getClassStatusShortLabelEs(cls.status);
    const student = getClassStudentPrimaryLabel(cls);
    const cat = cls.serviceCategory?.name ?? "Clase";
    const when = new Date(cls.scheduledAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
    const teacher = cls.teacher?.fullName?.trim();
    return teacher ? `${status}: ${student}, ${cat}, ${when}, ${teacher}` : `${status}: ${student}, ${cat}, ${when}`;
}

export function hasAtHomeModality(cls: ScheduledClass): boolean {
    return cls.serviceCategory?.modality === "at_home";
}
