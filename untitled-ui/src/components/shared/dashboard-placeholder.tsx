import type { UserRole } from "@/types/business";

interface DashboardPlaceholderProps {
    role: UserRole;
    fullName: string;
    email: string;
}

export function DashboardPlaceholder({ role, fullName, email }: DashboardPlaceholderProps) {
    return (
        <section className="rounded-xl border border-secondary bg-primary p-6">
            <h1 className="text-display-xs font-semibold text-primary">Dashboard {role}</h1>
            <p className="mt-2 text-md text-tertiary">Sprint 1 activo. Esta vista ya está protegida por autenticación y rol.</p>

            <dl className="mt-6 grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-secondary bg-secondary p-4">
                    <dt className="text-sm font-medium text-tertiary">Usuario autenticado</dt>
                    <dd className="mt-1 text-md font-semibold text-primary">{fullName}</dd>
                </div>
                <div className="rounded-lg border border-secondary bg-secondary p-4">
                    <dt className="text-sm font-medium text-tertiary">Correo</dt>
                    <dd className="mt-1 text-md font-semibold text-primary">{email}</dd>
                </div>
            </dl>
        </section>
    );
}
