import type { UserRole } from "@/types/business";

export const ROLE_ROOT_PATH: Record<UserRole, string> = {
    admin: "/admin",
    teacher: "/teacher",
    student: "/student",
};

export const ROLE_DASHBOARD_PATH: Record<UserRole, string> = {
    admin: "/admin/dashboard",
    teacher: "/teacher/dashboard",
    student: "/student/dashboard",
};

export function getRequiredRoleFromPath(pathname: string): UserRole | null {
    if (pathname.startsWith("/admin")) {
        return "admin";
    }

    if (pathname.startsWith("/teacher")) {
        return "teacher";
    }

    if (pathname.startsWith("/student")) {
        return "student";
    }

    return null;
}
