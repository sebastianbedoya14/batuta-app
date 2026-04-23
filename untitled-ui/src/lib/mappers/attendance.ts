import { mapUserSummaryFromDb } from "@/lib/mappers/schedule";
import type { AttendanceRecord, AttendanceStatus, UserRole } from "@/types/business";

/** Map legacy DB / Realtime values to domain intents. */
export function legacyToNewAttendance(raw: string): AttendanceStatus {
    switch (raw) {
        case "present":
        case "late":
            return "attended";
        case "pending":
            return "absent";
        case "attended":
        case "absent":
        case "cannot_attend":
            return raw;
        default:
            return "absent";
    }
}

export function mapAttendanceRecordFromDb(row: {
    id: string;
    class_id: string;
    student_id: string;
    status: string;
    marked_by: string | null;
    marked_at: string;
    notes: string | null;
    created_at: string;
    student?: { id: string; email: string; full_name: string; role: UserRole } | null;
}): AttendanceRecord {
    return {
        id: row.id,
        classId: row.class_id,
        studentId: row.student_id,
        status: legacyToNewAttendance(row.status),
        markedBy: row.marked_by,
        markedAt: row.marked_at,
        notes: row.notes,
        createdAt: row.created_at,
        student: row.student ? mapUserSummaryFromDb(row.student) : undefined,
    };
}
