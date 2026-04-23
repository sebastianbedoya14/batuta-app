import type { SupabaseClient } from "@supabase/supabase-js";

export async function assertScheduleActors(
    supabase: SupabaseClient,
    teacherId: string,
    studentId: string | null | undefined,
    enrolledIds: string[],
): Promise<{ ok: true } | { ok: false; message: string }> {
    const { data: teacher, error: e1 } = await supabase.from("users").select("id, role").eq("id", teacherId).maybeSingle();
    if (e1 || !teacher || teacher.role !== "teacher") {
        return { ok: false, message: "Profesor inválido" };
    }

    if (studentId) {
        const { data: st, error: e2 } = await supabase.from("users").select("id, role").eq("id", studentId).maybeSingle();
        if (e2 || !st || st.role !== "student") {
            return { ok: false, message: "Estudiante inválido" };
        }
    }

    if (enrolledIds.length > 0) {
        const { data: students, error: e3 } = await supabase.from("users").select("id, role").in("id", enrolledIds);
        if (e3 || !students || students.length !== enrolledIds.length) {
            return { ok: false, message: "Uno o más estudiantes de inscripción no existen" };
        }
        if (students.some((u) => u.role !== "student")) {
            return { ok: false, message: "Las inscripciones solo pueden ser estudiantes" };
        }
    }

    return { ok: true };
}
