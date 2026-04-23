import { TeacherAttendanceHub } from "@/components/schedule/teacher-attendance-hub";
import { fetchScheduleClasses } from "@/lib/api/fetch-schedule-classes";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getTeacherAttendanceHubRange } from "@/lib/schedule/attendance-hub-range";

export default async function TeacherAttendancePage() {
    const profile = await requireRole("teacher");
    const supabase = await createSupabaseServerClient();
    const { fromIso, toIso } = getTeacherAttendanceHubRange();
    const { classes, error } = await fetchScheduleClasses(supabase, {
        userId: profile.id,
        role: "teacher",
        from: fromIso,
        to: toIso,
    });

    return (
        <TeacherAttendanceHub
            viewerUserId={profile.id}
            initialClasses={classes}
            fromIso={fromIso}
            toIso={toIso}
            fetchError={error}
        />
    );
}
