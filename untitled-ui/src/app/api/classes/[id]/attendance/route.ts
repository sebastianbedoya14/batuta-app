import { NextResponse } from "next/server";
import { ATTENDANCE_EMBEDDED_SELECT } from "@/lib/api/attendance-queries";
import { fetchScheduledClassById } from "@/lib/api/fetch-scheduled-class";
import { getRouteSession } from "@/lib/api/route-session";
import { mapAttendanceRecordFromDb } from "@/lib/mappers/attendance";
import { attendanceUpsertBodySchema } from "@/lib/validation/sprint3";
import type { AttendanceStatus, AttendanceRecord, ScheduledClass, UserRole } from "@/types/business";

type RouteContext = { params: Promise<{ id: string }> };

type AttendanceRow = Parameters<typeof mapAttendanceRecordFromDb>[0];

function isEnrolledActive(cls: ScheduledClass, studentId: string): boolean {
    if (cls.isGroup) {
        return (cls.enrollments ?? []).some((e) => e.isActive && e.studentId === studentId);
    }
    return cls.studentId === studentId;
}

function canUpsertAttendance(role: UserRole, userId: string, cls: ScheduledClass, _studentId: string): boolean {
    if (role === "admin") {
        return true;
    }
    if (role === "teacher") {
        return cls.teacherId === userId;
    }
    // El estudiante NO puede escribir en attendance_records desde la API.
    // Cualquier toma de asistencia la realiza el profesor (o admin).
    return false;
}

const ATTENDANCE_INVALID_STATE_MESSAGE = "La clase no admite asistencia en su estado actual";

function validateAttendanceIntent(
    cls: ScheduledClass,
    role: UserRole,
    userId: string,
    studentId: string,
    status: AttendanceStatus,
): { ok: true } | { ok: false; message: string } {
    if (cls.status !== "scheduled") {
        return { ok: false, message: ATTENDANCE_INVALID_STATE_MESSAGE };
    }
    if (!isEnrolledActive(cls, studentId)) {
        return { ok: false, message: "El estudiante no está inscrito en esta clase" };
    }
    if (!canUpsertAttendance(role, userId, cls, studentId)) {
        return { ok: false, message: "No autorizado" };
    }

    if (cls.isGroup) {
        if (status === "cannot_attend") {
            return { ok: false, message: "En clase grupal use Asistió o No asistió" };
        }
    } else {
        if (status === "absent") {
            return { ok: false, message: "En clase individual use Asistió o No puede asistir (con motivo)" };
        }
        if (status !== "attended" && status !== "cannot_attend") {
            return { ok: false, message: "Estado no permitido" };
        }
    }
    return { ok: true };
}

export async function GET(_request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    const { id: classId } = await context.params;

    const { class: cls, error: loadErr } = await fetchScheduledClassById(session.supabase, classId);
    if (loadErr) {
        return NextResponse.json({ error: loadErr }, { status: 500 });
    }
    if (!cls) {
        return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    }

    const { data, error } = await session.supabase
        .from("attendance_records")
        .select(ATTENDANCE_EMBEDDED_SELECT)
        .eq("class_id", classId)
        .order("marked_at", { ascending: false });

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const records: AttendanceRecord[] = ((data as unknown as AttendanceRow[] | null) ?? []).map((row) =>
        mapAttendanceRecordFromDb(row),
    );

    return NextResponse.json({ records });
}

export async function POST(request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    const { id: classId } = await context.params;

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = attendanceUpsertBodySchema.safeParse(body);
    if (!parsed.success) {
        const msg = parsed.error.issues.map((e) => e.message).join("; ");
        return NextResponse.json({ error: msg || "Validación fallida" }, { status: 400 });
    }

    const { class: cls, error: loadErr } = await fetchScheduledClassById(session.supabase, classId);
    if (loadErr) {
        return NextResponse.json({ error: loadErr }, { status: 500 });
    }
    if (!cls) {
        return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    }

    const role = session.profile.role;
    const intent = validateAttendanceIntent(cls, role, session.userId, parsed.data.studentId, parsed.data.status);
    if (!intent.ok) {
        const status =
            intent.message === "No autorizado"
                ? 403
                : intent.message === ATTENDANCE_INVALID_STATE_MESSAGE
                  ? 409
                  : 400;
        return NextResponse.json({ error: intent.message }, { status });
    }

    const notesTrimmed =
        parsed.data.status === "cannot_attend" ? (parsed.data.notes ?? "").trim() : (parsed.data.notes ?? null)?.trim() || null;

    const row = {
        class_id: classId,
        student_id: parsed.data.studentId,
        status: parsed.data.status,
        marked_by: session.userId,
        marked_at: new Date().toISOString(),
        notes: notesTrimmed,
    };

    const { data, error } = await session.supabase
        .from("attendance_records")
        .upsert(row, { onConflict: "class_id,student_id" })
        .select(ATTENDANCE_EMBEDDED_SELECT)
        .single();

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const record = mapAttendanceRecordFromDb(data as unknown as AttendanceRow);
    // notifyAdmin se mantiene en la respuesta por compatibilidad con consumidores existentes,
    // pero hoy el estudiante no puede llamar a este endpoint (devuelve 403); siempre es false.
    const notifyAdmin = false;

    return NextResponse.json({ record, notifyAdmin });
}
