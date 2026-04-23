import type { PropsWithChildren } from "react";
import { MobileNavigationHeader } from "@/components/application/app-navigation/base-components/mobile-header";
import { RoleLayoutHeaderChrome } from "@/components/realtime/role-layout-header-chrome";
import { RoleSidebarBody } from "@/components/shared/role-sidebar-body";
import type { UserRole } from "@/types/business";

/** Static classes for the desktop sidebar wrapper (Server Component) to avoid client-hydration mismatches on this node. */
const ROLE_LAYOUT_SIDEBAR_DESKTOP_ASIDE_CLASS =
    "z-30 hidden h-dvh w-72 shrink-0 overflow-hidden border-r border-secondary bg-primary lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:flex-col";

interface RoleLayoutShellProps extends PropsWithChildren {
    role: UserRole;
    userName: string;
    email: string;
}

export function RoleLayoutShell({ role, userName, email, children }: RoleLayoutShellProps) {
    return (
        <div className="flex h-dvh max-h-dvh min-h-0 flex-col overflow-hidden bg-primary lg:flex-row">
            <aside className={ROLE_LAYOUT_SIDEBAR_DESKTOP_ASIDE_CLASS}>
                <RoleSidebarBody role={role} userName={userName} email={email} />
            </aside>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:pl-72">
                <MobileNavigationHeader>
                    <aside className="flex h-full min-h-0 flex-col overflow-hidden bg-primary">
                        <RoleSidebarBody role={role} userName={userName} email={email} />
                    </aside>
                </MobileNavigationHeader>

                <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-secondary px-4 lg:px-8">
                    <div>
                        <p className="text-sm text-tertiary">Sesión activa</p>
                        <p className="text-md font-semibold text-primary">{userName}</p>
                    </div>
                    <RoleLayoutHeaderChrome />
                </header>

                <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6 lg:px-8">{children}</main>
            </div>
        </div>
    );
}
