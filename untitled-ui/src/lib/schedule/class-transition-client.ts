import type { ScheduledClass } from "@/types/business";

export type ClassTransitionResult =
    | { success: true; class?: ScheduledClass }
    | { success: false; error: string };

export async function postClassTransition(
    classId: string,
    body: Record<string, unknown>,
): Promise<ClassTransitionResult> {
    try {
        const res = await fetch(`/api/classes/${classId}/transition`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        const json = (await res.json()) as { class?: ScheduledClass; error?: string };
        if (!res.ok) {
            return { success: false, error: json.error ?? "No se pudo actualizar la clase" };
        }
        return { success: true, class: json.class };
    } catch {
        return { success: false, error: "Error de red al actualizar la clase" };
    }
}
