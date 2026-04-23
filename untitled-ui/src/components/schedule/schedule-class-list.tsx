"use client";

import { ClassStatusBadge } from "@/components/shared/ClassStatusBadge";
import { cx } from "@/utils/cx";
import type { ScheduledClass } from "@/types/business";

interface ScheduleClassListProps {
    classes: ScheduledClass[];
    emptyLabel?: string;
    /** Abre detalle / edición al hacer clic en una fila. */
    onClassClick?: (c: ScheduledClass) => void;
}

export function ScheduleClassList({
    classes,
    emptyLabel = "No hay clases en este periodo.",
    onClassClick,
}: ScheduleClassListProps) {
    if (classes.length === 0) {
        return <p className="rounded-lg border border-secondary bg-primary_alt px-4 py-8 text-center text-sm text-tertiary">{emptyLabel}</p>;
    }

    return (
        <ul className="flex flex-col gap-2">
            {classes.map((c) => {
                const when = new Date(c.scheduledAt).toLocaleString("es", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                });
                const cat = c.serviceCategory?.name ?? "Categoría";
                const teacher = c.teacher?.fullName ?? "Profesor";
                const studentLabel = c.isGroup
                    ? `Grupo (${c.enrollments?.filter((e) => e.isActive).length ?? 0} inscritos)`
                    : (c.student?.fullName ?? "Individual");

                return (
                    <li
                        key={c.id}
                        className={cx(
                            "flex flex-col gap-2 rounded-lg border border-secondary bg-primary px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between",
                            onClassClick && "cursor-pointer transition-colors hover:bg-primary_hover",
                        )}
                        onClick={onClassClick ? () => onClassClick(c) : undefined}
                        onKeyDown={
                            onClassClick
                                ? (e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                          e.preventDefault();
                                          onClassClick(c);
                                      }
                                  }
                                : undefined
                        }
                        role={onClassClick ? "button" : undefined}
                        tabIndex={onClassClick ? 0 : undefined}
                    >
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-primary">{when}</p>
                            <p className="truncate text-sm text-secondary">
                                {cat} · {teacher}
                            </p>
                            <p className="truncate text-xs text-tertiary">{studentLabel}</p>
                        </div>
                        <div className="shrink-0">
                            <ClassStatusBadge status={c.status} />
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
