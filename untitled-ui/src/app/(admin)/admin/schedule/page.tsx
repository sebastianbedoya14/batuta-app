import { ScheduleAgendaClient } from "@/components/schedule/schedule-agenda-client";
import { fetchScheduleClasses } from "@/lib/api/fetch-schedule-classes";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { getServerWeekScheduleSeed } from "@/lib/schedule/date-ranges";

export default async function AdminSchedulePage() {
    const profile = await requireRole("admin");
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
            title="Agenda"
            description="Vista día, semana y mes. Crea clases individuales o grupales."
            showNewClass
            allowClassManagement
            initialClasses={classes}
            initialScheduleRange={{ fromIso: seed.fromIso, toIso: seed.toIso }}
            initialAnchorIso={seed.anchorIso}
            viewerRole="admin"
            viewerUserId={profile.id}
        />
    );
}
