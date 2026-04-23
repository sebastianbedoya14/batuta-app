import type {
    AttendanceRecord,
    AttendanceStatus,
    ClassGroupEnrollment,
    ScheduledClass,
    UserSummary,
} from "@/types/business";

export type ClassAttendanceParticipant = { studentId: string; label: string };

export type AttendancePostResult = { success: true } | { success: false; error: string };

function displayStudentLabel(student: UserSummary | undefined): string {
    const name = student?.fullName?.trim();
    if (name) {
        return name;
    }
    const email = student?.email?.trim();
    if (email) {
        return email.length > 36 ? `${email.slice(0, 33)}…` : email;
    }
    return "Estudiante";
}

function displayEnrollmentLabel(e: ClassGroupEnrollment): string {
    return displayStudentLabel(e.student);
}

/** Participantes para asistencia (grupal: inscripciones activas; individual: un alumno). */
export function buildClassAttendanceParticipants(cls: ScheduledClass): ClassAttendanceParticipant[] {
    if (cls.isGroup) {
        return (cls.enrollments ?? [])
            .filter((e) => e.isActive)
            .map((e) => ({ studentId: e.studentId, label: displayEnrollmentLabel(e) }));
    }
    if (!cls.studentId) {
        return [];
    }
    return [{ studentId: cls.studentId, label: displayStudentLabel(cls.student ?? undefined) }];
}

/** Mapa asistió (checkbox) por studentId a partir de registros existentes. */
export function initialAttendanceSelection(
    participants: ClassAttendanceParticipant[],
    records: AttendanceRecord[],
): Record<string, boolean> {
    const byStudent = new Map<string, AttendanceRecord>();
    for (const r of records) {
        byStudent.set(r.studentId, r);
    }
    const out: Record<string, boolean> = {};
    for (const p of participants) {
        const r = byStudent.get(p.studentId);
        if (!r) {
            out[p.studentId] = true;
        } else if (r.status === "absent") {
            out[p.studentId] = false;
        } else {
            out[p.studentId] = true;
        }
    }
    return out;
}

export async function postClassAttendance(
    classId: string,
    studentId: string,
    status: AttendanceStatus,
    notes: string | null,
): Promise<AttendancePostResult> {
    try {
        const res = await fetch(`/api/classes/${classId}/attendance`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ studentId, status, notes }),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
            return { success: false, error: json.error ?? "No se pudo guardar la asistencia" };
        }
        return { success: true };
    } catch {
        return { success: false, error: "Error de red al guardar la asistencia" };
    }
}
