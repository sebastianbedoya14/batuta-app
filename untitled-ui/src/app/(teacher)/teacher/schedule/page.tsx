import { ScheduleAgendaClient } from "@/components/schedule/schedule-agenda-client";
import { fetchScheduleClasses } from "@/lib/api/fetch-schedule-classes";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getServerWeekScheduleSeed } from "@/lib/schedule/date-ranges";

export default async function TeacherSchedulePage() {
    const profile = await requireRole("teacher");
    const supabase = await createSupabaseServerClient();
    const seed = getServerWeekScheduleSeed();
    const { classes } = await fetchScheduleClasses(supabase, {
        userId: profile.id,
        role: profile.role,
        from: seed.fromIso,
        to: seed.toIso,
    });

    return (
        <ScheduleAgendaClient
            title="Mi agenda"
            description="Tus clases en vista día, semana, mes y agenda."
            initialClasses={classes}
            initialScheduleRange={{ fromIso: seed.fromIso, toIso: seed.toIso }}
            initialAnchorIso={seed.anchorIso}
            viewerRole="teacher"
            viewerUserId={profile.id}
        />
    );
}
