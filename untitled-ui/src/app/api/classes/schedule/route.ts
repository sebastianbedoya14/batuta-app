import { NextResponse } from "next/server";
import { assertScheduleActors } from "@/lib/api/assert-schedule-actors";
import { fetchScheduledClassById } from "@/lib/api/fetch-scheduled-class";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { scheduleClassBodySchema } from "@/lib/validation/sprint2";

export async function POST(request: Request) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = scheduleClassBodySchema.safeParse(body);
    if (!parsed.success) {
        const msg = parsed.error.issues.map((e) => e.message).join("; ");
        return NextResponse.json({ error: msg || "Validación fallida" }, { status: 400 });
    }

    const b = parsed.data;
    const isGroup = b.isGroup === true;
    const enrolledStudentIds = isGroup ? [...new Set(b.enrolledStudentIds ?? [])] : [];

    const roleCheck = await assertScheduleActors(session.supabase, b.teacherId, b.studentId ?? null, enrolledStudentIds);
    if (!roleCheck.ok) {
        return NextResponse.json({ error: roleCheck.message }, { status: 400 });
    }

    const { data: rpcId, error: rpcError } = await session.supabase.rpc("create_scheduled_class", {
        p_teacher_id: b.teacherId,
        p_service_category_id: b.serviceCategoryId,
        p_scheduled_at: b.scheduledAt,
        p_duration_minutes: b.durationMinutes ?? null,
        p_location: b.location ?? null,
        p_notes: b.notes ?? null,
        p_is_group: isGroup,
        p_student_id: isGroup ? null : (b.studentId ?? null),
        p_max_students: b.maxStudents ?? null,
        p_class_type: b.classType ?? null,
        p_parent_class_id: b.parentClassId ?? null,
        p_enrolled_student_ids: isGroup ? enrolledStudentIds : null,
    });

    if (rpcError) {
        return NextResponse.json({ error: rpcError.message }, { status: 400 });
    }

    if (!rpcId || typeof rpcId !== "string") {
        return NextResponse.json({ error: "No se pudo crear la clase" }, { status: 500 });
    }

    const { class: scheduledClass, error: fetchErr } = await fetchScheduledClassById(session.supabase, rpcId);
    if (fetchErr || !scheduledClass) {
        return NextResponse.json({ error: fetchErr ?? "Clase creada pero no se pudo leer" }, { status: 500 });
    }

    return NextResponse.json({ success: true, class: scheduledClass }, { status: 201 });
}
