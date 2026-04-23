import type { PropsWithChildren } from "react";
import { RoleLayoutShell } from "@/components/shared/role-layout-shell";
import { RealtimeSessionProvider } from "@/contexts/realtime-session-context";
import { requireRole } from "@/lib/auth/session";

export default async function TeacherLayout({ children }: PropsWithChildren) {
    const profile = await requireRole("teacher");

    return (
        <RealtimeSessionProvider userId={profile.id} role="teacher">
            <RoleLayoutShell role="teacher" userName={profile.full_name} email={profile.email}>
                {children}
            </RoleLayoutShell>
        </RealtimeSessionProvider>
    );
}
