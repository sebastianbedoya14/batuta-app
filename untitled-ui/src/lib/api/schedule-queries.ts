/** Embedded select for scheduled_classes + relations (Supabase/PostgREST). */
export const SCHEDULE_CLASS_EMBEDDED_SELECT = [
    "*",
    "teacher:users!scheduled_classes_teacher_id_fkey(id, email, full_name, role)",
    "student:users!scheduled_classes_student_id_fkey(id, email, full_name, role)",
    "service_categories(*)",
    "enrollments:class_group_enrollments(id, class_id, student_id, enrolled_at, enrolled_by, is_active, student:users!class_group_enrollments_student_id_fkey(id, email, full_name, role))",
].join(",");
