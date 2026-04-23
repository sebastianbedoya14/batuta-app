import type { ScheduledClass } from "@/types/business";

/** Cuerpo de formulario compatible con `scheduleClassPatchFormSchema` (solo cambia fecha/hora). */
export function rescheduleDatetimePatchPayload(scheduledAtLocal: string): { scheduledAtLocal: string } {
    return { scheduledAtLocal };
}

/** Valor datetime-local mínimo: un minuto después de ahora (evita elegir instante ya pasado). */
export function minDatetimeLocalValue(from: Date = new Date()): string {
    const d = new Date(from.getTime() + 60_000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isDatetimeLocalInFuture(value: string, now: Date = new Date()): boolean {
    const t = new Date(value).getTime();
    return !Number.isNaN(t) && t > now.getTime();
}

export type PatchClassResult = { success: true; class: ScheduledClass } | { success: false; error: string };

export async function patchScheduledClass(classId: string, body: unknown): Promise<PatchClassResult> {
    try {
        const res = await fetch(`/api/classes/${classId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        const json = (await res.json()) as { error?: string; class?: ScheduledClass };
        if (!res.ok || !json.class) {
            return { success: false, error: json.error ?? "No se pudo guardar" };
        }
        return { success: true, class: json.class };
    } catch {
        return { success: false, error: "Error de red" };
    }
}
