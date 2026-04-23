export type UserRole = "admin" | "teacher" | "student";

export interface UserProfile {
    id: string;
    email: string;
    full_name: string;
    role: UserRole;
    is_active: boolean;
}

/** Public user summary returned in API payloads (camelCase). */
export interface UserSummary {
    id: string;
    email: string;
    fullName: string;
    role: UserRole;
}

/** Global lifecycle of a scheduled class (normalized; DB may still emit legacy values until cleaned). */
export type ClassStatus =
    | "scheduled"
    | "completed"
    | "cancelled"
    | "not_completed"
    | "pending_resolution";

export type ClassType = "regular" | "makeup";

export type StudentConfirmation = "confirmed" | "denied";

export type ServiceCategoryFormat = "individual" | "group";

export type ServiceCategoryModality = "in_studio" | "at_home";

export interface ServiceCategory {
    id: string;
    name: string;
    format: ServiceCategoryFormat;
    modality: ServiceCategoryModality;
    discipline: string | null;
    studentPrice: string;
    teacherRate: string;
    isActive: boolean;
    createdAt: string;
}

export interface ClassGroupEnrollment {
    id: string;
    classId: string;
    studentId: string;
    enrolledAt: string;
    enrolledBy: string | null;
    isActive: boolean;
    student?: UserSummary;
}

export interface ScheduledClass {
    id: string;
    teacherId: string;
    studentId: string | null;
    serviceCategoryId: string;
    scheduledAt: string;
    durationMinutes: number;
    location: string | null;
    notes: string | null;
    isRecurring: boolean;
    recurrenceRule: string | null;
    parentClassId: string | null;
    classType: ClassType;
    isGroup: boolean;
    maxStudents: number | null;
    status: ClassStatus;
    confirmedByTeacherAt: string | null;
    confirmedByStudentAt: string | null;
    studentConfirmation: StudentConfirmation | null;
    cancelledBy: string | null;
    cancelledAt: string | null;
    cancellationReason: string | null;
    disputeReason: string | null;
    disputeResolvedBy: string | null;
    disputeResolvedAt: string | null;
    disputeResolution: string | null;
    teacherPaid: boolean;
    createdBy: string | null;
    createdAt: string;
    updatedAt: string;
    teacher?: UserSummary;
    student?: UserSummary | null;
    serviceCategory?: ServiceCategory;
    enrollments?: ClassGroupEnrollment[];
}

export interface ScheduleResponse {
    classes: ScheduledClass[];
}

export type AttendanceStatus = "attended" | "absent" | "cannot_attend";

export interface AttendanceRecord {
    id: string;
    classId: string;
    studentId: string;
    status: AttendanceStatus;
    markedBy: string | null;
    markedAt: string;
    notes: string | null;
    createdAt: string;
    student?: UserSummary;
}
