/** Embedded select for attendance_records + student summary. */
export const ATTENDANCE_EMBEDDED_SELECT = [
    "*",
    "student:users!attendance_records_student_id_fkey(id, email, full_name, role)",
].join(",");
