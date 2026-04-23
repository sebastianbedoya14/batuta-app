"use client";

import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/application/empty-state/empty-state";
import { ClassDetailDrawer } from "@/components/schedule/class-detail-drawer";
import { ClassStatusBadge } from "@/components/shared/ClassStatusBadge";
import type { ScheduledClass } from "@/types/business";

export interface TeacherAttendanceHubProps {
    viewerUserId: string;
    initialClasses: ScheduledClass[];
    fromIso: string;
    toIso: string;
    fetchError: string | null;
}

export function TeacherAttendanceHub({ viewerUserId, initialClasses, fromIso, toIso, fetchError }: TeacherAttendanceHubProps) {
    const [classes, setClasses] = useState<ScheduledClass[]>(initialClasses);
    const [loadError, setLoadError] = useState<string | null>(fetchError);
    const [selected, setSelected] = useState<ScheduledClass | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);

    const load = useCallback(async () => {
        setLoadError(null);
        try {
            const res = await fetch(
                `/api/schedule?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
            );
            const json = (await res.json()) as { classes?: ScheduledClass[]; error?: string };
            if (!res.ok) {
                setLoadError(json.error ?? "Error al cargar");
                setClasses([]);
                return;
            }
            setClasses(json.classes ?? []);
        } catch {
            setLoadError("Error de red");
            setClasses([]);
        }
    }, [fromIso, toIso]);

    const rows = useMemo(() => {
        return [...classes].sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
    }, [classes]);

    const combinedError = loadError;

    return (
        <div className="flex flex-col gap-6">
            <div>
                <h1 className="text-display-xs font-semibold text-primary">Pasar lista</h1>
                <p className="mt-1 text-sm text-tertiary">
                    Clases de ayer a mañana. Abre una clase para registrar asistencia (la misma vista que en la agenda).
                </p>
            </div>

            {combinedError ? <p className="text-sm text-utility-red-700">{combinedError}</p> : null}

            {rows.length === 0 && !combinedError ? (
                <EmptyState size="md">
                    <EmptyState.Header pattern="none" />
                    <EmptyState.Content>
                        <EmptyState.Title>No hay clases en esta ventana</EmptyState.Title>
                        <EmptyState.Description>
                            Revisa tu agenda completa o cambia de día para encontrar una clase grupal o individual.
                        </EmptyState.Description>
                    </EmptyState.Content>
                    <EmptyState.Footer>
                        <Button href="/teacher/schedule" color="primary">
                            Ir a mi agenda
                        </Button>
                    </EmptyState.Footer>
                </EmptyState>
            ) : null}

            {rows.length > 0 ? (
                <ul className="flex flex-col gap-2">
                    {rows.map((c) => {
                        const when = new Date(c.scheduledAt).toLocaleString("es", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                        });
                        return (
                            <li
                                key={c.id}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-secondary bg-primary px-4 py-3 shadow-xs"
                            >
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-primary">{c.serviceCategory?.name ?? "Clase"}</p>
                                    <p className="text-xs text-tertiary">{when}</p>
                                    <div className="mt-1 flex flex-wrap items-center gap-2">
                                        <ClassStatusBadge status={c.status} />
                                        <span className="text-xs text-quaternary">{c.isGroup ? "Grupal" : "Individual"}</span>
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    color="primary"
                                    size="sm"
                                    onClick={() => {
                                        setSelected(c);
                                        setDrawerOpen(true);
                                    }}
                                >
                                    Abrir
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            ) : null}

            <ClassDetailDrawer
                open={drawerOpen}
                onOpenChange={(open) => {
                    setDrawerOpen(open);
                    if (!open) {
                        setSelected(null);
                    }
                }}
                class={selected}
                allowManagement={false}
                onEdit={() => {}}
                onDeleted={() => {
                    void load();
                    setDrawerOpen(false);
                    setSelected(null);
                }}
                viewerRole="teacher"
                viewerUserId={viewerUserId}
                onClassUpdated={(c) => {
                    setSelected(c);
                    setClasses((prev) => prev.map((x) => (x.id === c.id ? c : x)));
                }}
            />
        </div>
    );
}
