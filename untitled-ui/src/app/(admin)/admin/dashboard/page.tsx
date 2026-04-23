import { DashboardPlaceholder } from "@/components/shared/dashboard-placeholder";
import { requireRole } from "@/lib/auth/session";

export default async function AdminDashboardPage() {
    const profile = await requireRole("admin");

    return <DashboardPlaceholder role="admin" fullName={profile.full_name} email={profile.email} />;
}
