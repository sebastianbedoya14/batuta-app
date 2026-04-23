import { Activity, Calendar, CreditCardRefresh, Grid01, LayoutAlt01, Users01, UsersCheck, Wallet01 } from "@untitledui/icons";
import type { NavItemType } from "@/components/application/app-navigation/config";
import type { UserRole } from "@/types/business";

export const ROLE_NAV_ITEMS: Record<UserRole, NavItemType[]> = {
    admin: [
        { label: "Dashboard", href: "/admin/dashboard", icon: LayoutAlt01 },
        { label: "Monitor en vivo", href: "/admin/monitor", icon: Activity },
        { label: "Agenda", href: "/admin/schedule", icon: Calendar },
        { label: "Categorías", href: "/admin/categories", icon: Grid01 },
        { label: "Profesores", href: "/admin/teachers", icon: Users01 },
        { label: "Nómina", href: "/admin/payroll", icon: CreditCardRefresh },
    ],
    teacher: [
        { label: "Dashboard", href: "/teacher/dashboard", icon: LayoutAlt01 },
        { label: "Pasar lista", href: "/teacher/attendance", icon: UsersCheck },
        { label: "Mi agenda", href: "/teacher/schedule", icon: Calendar },
        { label: "Mis pagos", href: "/teacher/payroll", icon: CreditCardRefresh },
    ],
    student: [
        { label: "Dashboard", href: "/student/dashboard", icon: LayoutAlt01 },
        { label: "Mis clases", href: "/student/schedule", icon: Calendar },
        { label: "Mi saldo", href: "/student/balance", icon: Wallet01 },
    ],
};
