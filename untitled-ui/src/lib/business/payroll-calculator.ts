import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Sprint 5 — Cálculo de nómina por período.
 *
 * Reglas de negocio mínimas:
 * - Solo cuentan clases con `scheduled_classes.status = 'completed'` cuyo `scheduled_at`
 *   esté en `[periodStart, periodEnd]` inclusive en fechas (la API resolverá los límites).
 * - El monto por clase se toma de `service_categories.teacher_rate` en el momento del cálculo.
 *   Ese valor se copia en `teacher_payroll_detail.teacher_rate` como SNAPSHOT — un cambio
 *   posterior en la categoría NO modifica el histórico.
 * - Por simplicidad MVP: las clases grupales suman una sola vez por evento dictado
 *   (no por estudiante asistente). Si más adelante surge una regla distinta, se añade aquí.
 */

export interface PayrollDetailDraft {
    classId: string;
    categoryName: string;
    teacherRate: number;
}

export interface PayrollDraft {
    teacherId: string;
    totalClasses: number;
    grossAmount: number;
    details: PayrollDetailDraft[];
}

interface RawCompletedClassRow {
    id: string;
    teacher_id: string;
    service_categories: {
        name: string;
        teacher_rate: number | string | null;
    } | null;
}

export interface CalculateForPeriodArgs {
    supabase: SupabaseClient;
    /** ISO datetime UTC inclusivo del inicio del período. */
    periodStartIso: string;
    /** ISO datetime UTC inclusivo del fin del período. */
    periodEndIso: string;
}

function toNumber(rate: number | string | null): number {
    if (rate === null || rate === undefined) {
        return 0;
    }
    if (typeof rate === "number") {
        return Number.isFinite(rate) ? rate : 0;
    }
    const n = Number(rate);
    return Number.isFinite(n) ? n : 0;
}

export async function calculateForPeriod({
    supabase,
    periodStartIso,
    periodEndIso,
}: CalculateForPeriodArgs): Promise<{ drafts: PayrollDraft[] } | { error: string }> {
    const { data, error } = await supabase
        .from("scheduled_classes")
        .select(
            [
                "id",
                "teacher_id",
                "service_categories(name, teacher_rate)",
            ].join(","),
        )
        .eq("status", "completed")
        .gte("scheduled_at", periodStartIso)
        .lte("scheduled_at", periodEndIso);

    if (error) {
        return { error: error.message };
    }

    const rows = (data as unknown as RawCompletedClassRow[] | null) ?? [];
    const byTeacher = new Map<string, PayrollDraft>();

    for (const row of rows) {
        const teacherId = row.teacher_id;
        if (!teacherId) {
            continue;
        }
        const categoryName = row.service_categories?.name?.trim() || "Sin categoría";
        const rate = toNumber(row.service_categories?.teacher_rate ?? null);

        let draft = byTeacher.get(teacherId);
        if (!draft) {
            draft = {
                teacherId,
                totalClasses: 0,
                grossAmount: 0,
                details: [],
            };
            byTeacher.set(teacherId, draft);
        }
        draft.totalClasses += 1;
        draft.grossAmount += rate;
        draft.details.push({
            classId: row.id,
            categoryName,
            teacherRate: rate,
        });
    }

    const drafts = Array.from(byTeacher.values()).sort((a, b) => a.teacherId.localeCompare(b.teacherId));
    return { drafts };
}
