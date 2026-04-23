import { NextResponse } from "next/server";
import { assertScheduleActors } from "@/lib/api/assert-schedule-actors";
import { fetchScheduledClassById } from "@/lib/api/fetch-scheduled-class";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { classEnrollmentBodySchema } from "@/lib/validation/sprint2";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id: classId } = await context.params;

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = classEnrollmentBodySchema.safeParse(body);
    if (!parsed.success) {
        const msg = parsed.error.issues.map((e) => e.message).join("; ");
        return NextResponse.json({ error: msg || "Validación fallida" }, { status: 400 });
    }

    const { studentId } = parsed.data;

    const { class: cls, error: loadErr } = await fetchScheduledClassById(session.supabase, classId);
    if (loadErr) {
        return NextResponse.json({ error: loadErr }, { status: 500 });
    }
    if (!cls) {
        return NextResponse.json({ error: "Clase no encontrada" }, { status: 404 });
    }
    if (cls.status !== "scheduled") {
        return NextResponse.json({ error: "Solo se pueden editar inscripciones en clases programadas" }, { status: 409 });
    }
    if (!cls.isGroup) {
        return NextResponse.json({ error: "Solo aplica a clases grupales" }, { status: 400 });
    }

    const roleCheck = await assertScheduleActors(session.supabase, cls.teacherId, null, [studentId]);
    if (!roleCheck.ok) {
        return NextResponse.json({ error: roleCheck.message }, { status: 400 });
    }

    const { data: existingRow, error: exErr } = await session.supabase
        .from("class_group_enrollments")
        .select("id, is_active")
        .eq("class_id", classId)
        .eq("student_id", studentId)
        .maybeSingle();

    if (exErr) {
        return NextResponse.json({ error: exErr.message }, { status: 500 });
    }

    if (existingRow?.is_active) {
        return NextResponse.json({ error: "El estudiante ya está inscrito" }, { status: 409 });
    }

    const { data: allActive, error: cntErr } = await session.supabase
        .from("class_group_enrollments")
        .select("id")
        .eq("class_id", classId)
        .eq("is_active", true);

    if (cntErr) {
        return NextResponse.json({ error: cntErr.message }, { status: 500 });
    }

    const count = (allActive ?? []).length;
    if (cls.maxStudents !== null && cls.maxStudents !== undefined && count >= cls.maxStudents) {
        return NextResponse.json({ error: "Capacidad máxima alcanzada" }, { status: 409 });
    }

    if (existingRow && !existingRow.is_active) {
        const { error: reErr } = await session.supabase
            .from("class_group_enrollments")
            .update({ is_active: true, enrolled_by: session.userId })
            .eq("id", existingRow.id);

        if (reErr) {
            return NextResponse.json({ error: reErr.message }, { status: 400 });
        }
    } else {
        const { error: insErr } = await session.supabase.from("class_group_enrollments").insert({
            class_id: classId,
            student_id: studentId,
            enrolled_by: session.userId,
            is_active: true,
        });

        if (insErr) {
            return NextResponse.json({ error: insErr.message }, { status: 400 });
        }
    }

    const { class: scheduledClass, error: upErr } = await fetchScheduledClassById(session.supabase, classId);

    if (upErr || !scheduledClass) {
        return NextResponse.json({ error: upErr ?? "Inscrito pero no se pudo recargar la clase" }, { status: 500 });
    }
    return NextResponse.json({ success: true, class: scheduledClass }, { status: 201 });
}
