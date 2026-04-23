import { NextResponse } from "next/server";
import { fetchScheduledClassById } from "@/lib/api/fetch-scheduled-class";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";

type RouteContext = { params: Promise<{ id: string; studentId: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id: classId, studentId } = await context.params;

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

    const { error: delErr } = await session.supabase
        .from("class_group_enrollments")
        .delete()
        .eq("class_id", classId)
        .eq("student_id", studentId);

    if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    const { class: scheduledClass, error: upErr } = await fetchScheduledClassById(session.supabase, classId);

    if (upErr || !scheduledClass) {
        return NextResponse.json({ error: upErr ?? "No se pudo recargar la clase" }, { status: 500 });
    }
    return NextResponse.json({ success: true, class: scheduledClass });
}
