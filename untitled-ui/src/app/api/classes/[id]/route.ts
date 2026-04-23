import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { assertScheduleActors } from "@/lib/api/assert-schedule-actors";
import { fetchScheduledClassById } from "@/lib/api/fetch-scheduled-class";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { scheduleClassPatchSchema, type ScheduleClassPatch } from "@/lib/validation/sprint2";
import type { ScheduledClass } from "@/types/business";

type RouteContext = { params: Promise<{ id: string }> };

type CategoryRow = { format: "individual" | "group" };

export async function GET(_request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    const { id } = await context.params;
    const { class: scheduledClass, error } = await fetchScheduledClassById(session.supabase, id);
    if (error) {
        return NextResponse.json({ error }, { status: 500 });
    }
    if (!scheduledClass) {
        return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    }

    return NextResponse.json({ class: scheduledClass });
}

async function fetchCategoryFormat(supabase: SupabaseClient, categoryId: string): Promise<{ format: "individual" | "group" } | null> {
    const { data, error } = await supabase.from("service_categories").select("format").eq("id", categoryId).maybeSingle();
    if (error || !data) {
        return null;
    }
    return data as CategoryRow;
}

function mergePatch(existing: ScheduledClass, patch: ScheduleClassPatch): ScheduledClass {
    return {
        ...existing,
        teacherId: patch.teacherId ?? existing.teacherId,
        studentId: patch.studentId !== undefined ? patch.studentId : existing.studentId,
        serviceCategoryId: patch.serviceCategoryId ?? existing.serviceCategoryId,
        scheduledAt: patch.scheduledAt ?? existing.scheduledAt,
        durationMinutes: patch.durationMinutes ?? existing.durationMinutes,
        location: patch.location !== undefined ? patch.location : existing.location,
        notes: patch.notes !== undefined ? patch.notes : existing.notes,
        classType: patch.classType ?? existing.classType,
        parentClassId: patch.parentClassId !== undefined ? patch.parentClassId : existing.parentClassId,
        maxStudents: patch.maxStudents !== undefined ? patch.maxStudents : existing.maxStudents,
    };
}

export async function PATCH(request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id } = await context.params;

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    if (body && typeof body === "object" && "isGroup" in body) {
        return NextResponse.json({ error: "No se puede cambiar individual/grupal por esta vía" }, { status: 400 });
    }

    const parsed = scheduleClassPatchSchema.safeParse(body);
    if (!parsed.success) {
        const msg = parsed.error.issues.map((e) => e.message).join("; ");
        return NextResponse.json({ error: msg || "Validación fallida" }, { status: 400 });
    }

    const { class: existing, error: loadErr } = await fetchScheduledClassById(session.supabase, id);
    if (loadErr) {
        return NextResponse.json({ error: loadErr }, { status: 500 });
    }
    if (!existing) {
        return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    }

    if (existing.status !== "scheduled" && existing.status !== "pending_resolution") {
        return NextResponse.json(
            {
                error: "La clase ya no es editable en este flujo (solo programada o en resolución para reprogramar)",
            },
            { status: 409 },
        );
    }

    const merged = mergePatch(existing, parsed.data);

    const cat = await fetchCategoryFormat(session.supabase, merged.serviceCategoryId);
    if (!cat) {
        return NextResponse.json({ error: "Categoría inválida" }, { status: 400 });
    }

    const needGroup = cat.format === "group";
    if (merged.isGroup !== needGroup) {
        return NextResponse.json({ error: "El formato de la categoría no coincide con el tipo de clase" }, { status: 400 });
    }

    if (merged.isGroup) {
        if (merged.studentId !== null) {
            return NextResponse.json({ error: "Clase grupal: studentId debe ser null" }, { status: 400 });
        }
    } else if (!merged.studentId) {
        return NextResponse.json({ error: "Clase individual: estudiante obligatorio" }, { status: 400 });
    }

    const roleCheck = await assertScheduleActors(session.supabase, merged.teacherId, merged.studentId, []);
    if (!roleCheck.ok) {
        return NextResponse.json({ error: roleCheck.message }, { status: 400 });
    }

    const row: Record<string, unknown> = {};
    const p = parsed.data;
    if (p.teacherId !== undefined) row.teacher_id = p.teacherId;
    if (p.studentId !== undefined) row.student_id = p.studentId;
    if (p.serviceCategoryId !== undefined) row.service_category_id = p.serviceCategoryId;
    if (p.scheduledAt !== undefined) row.scheduled_at = p.scheduledAt;
    if (p.durationMinutes !== undefined) row.duration_minutes = p.durationMinutes;
    if (p.location !== undefined) row.location = p.location;
    if (p.notes !== undefined) row.notes = p.notes;
    if (p.classType !== undefined) row.class_type = p.classType;
    if (p.parentClassId !== undefined) row.parent_class_id = p.parentClassId;
    if (p.maxStudents !== undefined) row.max_students = p.maxStudents;

    if (Object.keys(row).length === 0) {
        return NextResponse.json({ error: "Nada que actualizar" }, { status: 400 });
    }

    const { error: upErr } = await session.supabase
        .from("scheduled_classes")
        .update(row)
        .eq("id", id)
        .in("status", ["scheduled", "pending_resolution"]);

    if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
    }

    const { class: scheduledClass, error: fetchErr } = await fetchScheduledClassById(session.supabase, id);
    if (fetchErr || !scheduledClass) {
        return NextResponse.json({ error: fetchErr ?? "Actualizado pero no se pudo leer la clase" }, { status: 500 });
    }

    return NextResponse.json({ success: true, class: scheduledClass });
}

export async function DELETE(_request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id } = await context.params;

    const { class: existing, error: loadErr } = await fetchScheduledClassById(session.supabase, id);
    if (loadErr) {
        return NextResponse.json({ error: loadErr }, { status: 500 });
    }
    if (!existing) {
        return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    }

    if (existing.status !== "scheduled") {
        return NextResponse.json(
            { error: "Solo se puede eliminar una clase en estado programada" },
            { status: 409 },
        );
    }

    const { error: delErr } = await session.supabase.from("scheduled_classes").delete().eq("id", id).eq("status", "scheduled");

    if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
}
