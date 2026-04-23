import { redirect } from "next/navigation";
import { getOptionalProfile } from "@/lib/auth/session";

export default async function HomePage() {
    const profile = await getOptionalProfile();
    if (!profile || !profile.is_active) {
        redirect("/login");
    }

    redirect(`/${profile.role}/dashboard`);
}
