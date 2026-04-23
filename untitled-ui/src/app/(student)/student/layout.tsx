import type { PropsWithChildren } from "react";
import { RoleLayoutShell } from "@/components/shared/role-layout-shell";
import { RealtimeSessionProvider } from "@/contexts/realtime-session-context";
import { requireRole } from "@/lib/auth/session";

export default async function StudentLayout({ children }: PropsWithChildren) {
    const profile = await requireRole("student");

    return (
        <RealtimeSessionProvider userId={profile.id} role="student">
            <RoleLayoutShell role="student" userName={profile.full_name} email={profile.email}>
                {children}
            </RoleLayoutShell>
        </RealtimeSessionProvider>
    );
}
