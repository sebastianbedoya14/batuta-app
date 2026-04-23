import { legacyToNewClassStatus } from "@/lib/schedule/lifecycle";
import type {
    ClassGroupEnrollment,
    ClassStatus,
    ClassType,
    ScheduledClass,
    ServiceCategory,
    ServiceCategoryFormat,
    ServiceCategoryModality,
    StudentConfirmation,
    UserRole,
    UserSummary,
} from "@/types/business";

/** Numeric/amount columns from Postgres may arrive as string. */
function toDecimalString(value: string | number): string {
    return typeof value === "number" ? String(value) : value;
}

export function mapUserSummaryFromDb(row: {
    id: string;
    email: string;
    full_name: string;
    role: UserRole;
}): UserSummary {
    return {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
    };
}

export function mapServiceCategoryFromDb(row: {
    id: string;
    name: string;
    format: ServiceCategoryFormat;
    modality: ServiceCategoryModality;
    discipline: string | null;
    student_price: string | number;
    teacher_rate: string | number;
    is_active: boolean;
    created_at: string;
}): ServiceCategory {
    return {
        id: row.id,
        name: row.name,
        format: row.format,
        modality: row.modality,
        discipline: row.discipline,
        studentPrice: toDecimalString(row.student_price),
        teacherRate: toDecimalString(row.teacher_rate),
        isActive: row.is_active,
        createdAt: row.created_at,
    };
}

export function mapScheduledClassFromDb(row: {
    id: string;
    teacher_id: string;
    student_id: string | null;
    service_category_id: string;
    scheduled_at: string;
    duration_minutes: number;
    location: string | null;
    notes: string | null;
    is_recurring: boolean;
    recurrence_rule: string | null;
    parent_class_id: string | null;
    class_type: ClassType;
    is_group: boolean;
    max_students: number | null;
    status: string;
    confirmed_by_teacher_at: string | null;
    confirmed_by_student_at: string | null;
    student_confirmation: StudentConfirmation | null;
    cancelled_by: string | null;
    cancelled_at: string | null;
    cancellation_reason: string | null;
    dispute_reason: string | null;
    dispute_resolved_by: string | null;
    dispute_resolved_at: string | null;
    dispute_resolution: string | null;
    teacher_paid: boolean;
    created_by: string | null;
    created_at: string;
    updated_at: string;
    teacher?: { id: string; email: string; full_name: string; role: UserRole } | null;
    student?: { id: string; email: string; full_name: string; role: UserRole } | null;
    service_categories?: Parameters<typeof mapServiceCategoryFromDb>[0] | null;
    enrollments?: Array<{
        id: string;
        class_id: string;
        student_id: string;
        enrolled_at: string;
        enrolled_by: string | null;
        is_active: boolean;
        student?: { id: string; email: string; full_name: string; role: UserRole } | null;
    }> | null;
}): ScheduledClass {
    const enrollmentsMapped: ClassGroupEnrollment[] | undefined = row.enrollments
        ? row.enrollments.map((e) => ({
              id: e.id,
              classId: e.class_id,
              studentId: e.student_id,
              enrolledAt: e.enrolled_at,
              enrolledBy: e.enrolled_by,
              isActive: e.is_active,
              student: e.student ? mapUserSummaryFromDb(e.student) : undefined,
          }))
        : undefined;

    return {
        id: row.id,
        teacherId: row.teacher_id,
        studentId: row.student_id,
        serviceCategoryId: row.service_category_id,
        scheduledAt: row.scheduled_at,
        durationMinutes: row.duration_minutes,
        location: row.location,
        notes: row.notes,
        isRecurring: row.is_recurring,
        recurrenceRule: row.recurrence_rule,
        parentClassId: row.parent_class_id,
        classType: row.class_type,
        isGroup: row.is_group,
        maxStudents: row.max_students,
        status: legacyToNewClassStatus(row.status),
        confirmedByTeacherAt: row.confirmed_by_teacher_at,
        confirmedByStudentAt: row.confirmed_by_student_at,
        studentConfirmation: row.student_confirmation,
        cancelledBy: row.cancelled_by,
        cancelledAt: row.cancelled_at,
        cancellationReason: row.cancellation_reason,
        disputeReason: row.dispute_reason,
        disputeResolvedBy: row.dispute_resolved_by,
        disputeResolvedAt: row.dispute_resolved_at,
        disputeResolution: row.dispute_resolution,
        teacherPaid: row.teacher_paid,
        createdBy: row.created_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        teacher: row.teacher ? mapUserSummaryFromDb(row.teacher) : undefined,
        student: row.student ? mapUserSummaryFromDb(row.student) : row.student_id === null ? null : undefined,
        serviceCategory: row.service_categories ? mapServiceCategoryFromDb(row.service_categories) : undefined,
        enrollments: enrollmentsMapped,
    };
}
