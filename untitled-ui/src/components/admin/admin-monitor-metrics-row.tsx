"use client";

export interface AdminMonitorMetricsRowProps {
    classesNowCount: number;
    pendingConfirmations: number;
    attendanceSessionsCount: number;
}

function MetricTile({
    label,
    value,
    description,
}: {
    label: string;
    value: number;
    description: string;
}) {
    return (
        <div className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
            <p className="text-xs font-medium text-tertiary">{label}</p>
            <p className="mt-1 text-display-sm font-semibold tabular-nums text-primary">{value}</p>
            <p className="mt-1 text-xs text-quaternary">{description}</p>
        </div>
    );
}

/** KPI strip for the admin live monitor (Untitled UI tokens, no extra kit deps). */
export function AdminMonitorMetricsRow({
    classesNowCount,
    pendingConfirmations,
    attendanceSessionsCount,
}: AdminMonitorMetricsRowProps) {
    return (
        <div className="grid gap-4 sm:grid-cols-3">
            <MetricTile label="Clases ahora" value={classesNowCount} description="En el intervalo de horario actual" />
            <MetricTile
                label="Pendientes de confirmación"
                value={pendingConfirmations}
                description="Programadas con inicio hace menos de 2 h"
            />
            <MetricTile
                label="Asistencia en curso"
                value={attendanceSessionsCount}
                description="Clases grupales en horario con pase de lista"
            />
        </div>
    );
}
