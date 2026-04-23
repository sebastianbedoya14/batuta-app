"use client";

import { usePathname } from "next/navigation";
import { NavList } from "@/components/application/app-navigation/base-components/nav-list";
import { UntitledLogo } from "@/components/foundations/logo/untitledui-logo";
import { LogoutButton } from "@/components/shared/logout-button";
import { ROLE_NAV_ITEMS } from "@/lib/navigation/role-navigation";
import { cx } from "@/utils/cx";
import type { UserRole } from "@/types/business";

const ROLE_ACCENT_CLASS: Record<UserRole, string> = {
    admin: "text-brand-300",
    teacher: "text-green-300",
    student: "text-orange-300",
};

export interface RoleSidebarBodyProps {
    role: UserRole;
    userName: string;
    email: string;
}

export function RoleSidebarBody({ role, userName, email }: RoleSidebarBodyProps) {
    const pathname = usePathname();

    return (
        <>
            <div className="shrink-0 px-5 py-6">
                <UntitledLogo className="h-6" />
                <p className={cx("mt-2 text-sm font-medium capitalize", ROLE_ACCENT_CLASS[role])}>Panel {role}</p>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
                <NavList activeUrl={pathname} items={ROLE_NAV_ITEMS[role]} className="pt-0" />
            </div>

            <div className="mt-auto shrink-0 border-t border-secondary px-5 py-4">
                <p className="text-sm font-semibold text-primary">{userName}</p>
                <p className="truncate text-sm text-tertiary">{email}</p>
                <div className="mt-3 w-full">
                    <LogoutButton className="w-full" />
                </div>
            </div>
        </>
    );
}
