import { DashboardPlaceholder } from "@/components/shared/dashboard-placeholder";
import { requireRole } from "@/lib/auth/session";

export default async function StudentDashboardPage() {
    const profile = await requireRole("student");

    return <DashboardPlaceholder role="student" fullName={profile.full_name} email={profile.email} />;
}
