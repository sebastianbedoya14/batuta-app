"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/db/supabase";
import { useRealtimeSession } from "@/contexts/realtime-session-context";
import { AdminMonitorMetricsRow } from "@/components/admin/admin-monitor-metrics-row";
import { LoadingIndicator } from "@/components/application/loading-indicator/loading-indicator";
import { useRealtimeClasses } from "@/hooks/useRealtimeClasses";
import { mapAttendanceRecordFromDb } from "@/lib/mappers/attendance";
import type { ScheduledClass } from "@/types/business";

function monitorWindow(): { fromIso: string; toIso: string } {
    const anchor = new Date();
    const from = new Date(anchor);
    from.setDate(from.getDate() - 2);
    from.setHours(0, 0, 0, 0);
    const to = new Date(anchor);
    to.setDate(to.getDate() + 14);
    to.setHours(23, 59, 59, 999);
    return { fromIso: from.toISOString(), toIso: to.toISOString() };
}

type ActivityItem = { id: string; at: string; text: string };

export function AdminMonitorClient() {
    const { userId, setChannelStatus, pushToast } = useRealtimeSession();
    const [{ fromIso, toIso }] = useState(() => monitorWindow());
    const [classes, setClasses] = useState<ScheduledClass[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [activities, setActivities] = useState<ActivityItem[]>([]);
    const [marksByClass, setMarksByClass] = useState<Record<string, number>>({});
    const attendanceFetchStarted = useRef(new Set<string>());

    const pushActivity = useCallback((text: string) => {
        setActivities((a) => [{ id: crypto.randomUUID(), at: new Date().toISOString(), text }, ...a].slice(0, 25));
    }, []);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/schedule?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`);
            const json = (await res.json()) as { classes?: ScheduledClass[]; error?: string };
            if (!res.ok) {
                setError(json.error ?? "Error al cargar");
                setClasses([]);
                return;
            }
            setClasses(json.classes ?? []);
        } catch {
            setError("Error de red");
            setClasses([]);
        } finally {
            setLoading(false);
        }
    }, [fromIso, toIso]);

    useEffect(() => {
        void load();
    }, [load]);

    useRealtimeClasses({
        role: "admin",
        userId,
        fromIso,
        toIso,
        setClasses,
        setChannelStatus,
        pushToast: (m) => {
            pushToast(m);
            pushActivity(m);
        },
        enabled: !!userId,
    });

    useEffect(() => {
        const supabase = createSupabaseBrowserClient();

        const handleAttendancePayload = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
            if (payload.eventType === "DELETE") {
                return;
            }
            const raw = payload.new as Record<string, unknown> | null;
            if (!raw || typeof raw.class_id !== "string") {
                return;
            }
            const cid = raw.class_id;
            let mapped;
            try {
                mapped = mapAttendanceRecordFromDb(
                    raw as unknown as Parameters<typeof mapAttendanceRecordFromDb>[0],
                );
            } catch {
                return;
            }

            if (mapped.status === "cannot_attend") {
                void (async () => {
                    try {
                        const res = await fetch(`/api/classes/${cid}`);
                        const json = (await res.json()) as { class?: ScheduledClass };
                        if (res.ok && json.class && !json.class.isGroup) {
                            const msg = `Estudiante no podrá asistir: ${mapped.notes?.trim() || "—"}`;
                            pushToast(msg);
                            pushActivity(msg);
                        }
                    } catch {
                        /* ignore */
                    }
                })();
            } else {
                pushActivity("Asistencia actualizada en una clase (progreso en vivo)");
            }
            void (async () => {
                try {
                    const res = await fetch(`/api/classes/${cid}/attendance`);
                    const json = (await res.json()) as { records?: unknown[] };
                    if (res.ok && Array.isArray(json.records)) {
                        setMarksByClass((prev) => ({ ...prev, [cid]: json.records!.length }));
                    }
                } catch {
                    /* ignore */
                }
            })();
        };

        const channel = supabase
            .channel(`monitor-attendance-feed-${userId}`)
            .on(
                "postgres_changes",
                { event: "INSERT", schema: "public", table: "attendance_records" },
                handleAttendancePayload,
            )
            .on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "attendance_records" },
                handleAttendancePayload,
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [userId, pushActivity, pushToast]);

    const { classesNow, pendingConfirmations, attendanceInProgress } = useMemo(() => {
        const now = Date.now();
        const nowClasses = classes.filter((c) => {
            const start = new Date(c.scheduledAt).getTime();
            const end = start + c.durationMinutes * 60_000;
            return now >= start && now < end;
        });

        const pendingConfirmationsCount = classes.filter((c) => {
            if (c.status !== "scheduled") {
                return false;
            }
            const start = new Date(c.scheduledAt).getTime();
            return start <= now && now - start <= 2 * 60 * 60_000;
        }).length;

        const attendanceInProgressRows = nowClasses
            .filter((c) => c.isGroup)
            .map((c) => ({
                classId: c.id,
                teacherName: c.teacher?.fullName ?? "—",
                totalStudents: c.enrollments?.filter((e) => e.isActive).length ?? 0,
                markedSoFar: marksByClass[c.id] ?? 0,
            }));

        return {
            classesNow: nowClasses,
            pendingConfirmations: pendingConfirmationsCount,
            attendanceInProgress: attendanceInProgressRows,
        };
    }, [classes, marksByClass]);

    useEffect(() => {
        void (async () => {
            for (const c of classesNow) {
                if (!c.isGroup) {
                    continue;
                }
                if (attendanceFetchStarted.current.has(c.id)) {
                    continue;
                }
                attendanceFetchStarted.current.add(c.id);
                try {
                    const res = await fetch(`/api/classes/${c.id}/attendance`);
                    const json = (await res.json()) as { records?: unknown[] };
                    if (res.ok && Array.isArray(json.records)) {
                        setMarksByClass((prev) => ({ ...prev, [c.id]: json.records!.length }));
                    } else {
                        setMarksByClass((prev) => ({ ...prev, [c.id]: prev[c.id] ?? 0 }));
                    }
                } catch {
                    setMarksByClass((prev) => ({ ...prev, [c.id]: prev[c.id] ?? 0 }));
                }
            }
        })();
    }, [classesNow]);

    return (
        <div className="flex flex-col gap-8">
            <div>
                <h1 className="text-display-xs font-semibold text-primary">Monitor en vivo</h1>
                <p className="mt-1 text-sm text-tertiary">
                    Vista operativa: clases en curso, pendientes de confirmación, asistencia grupal y actividad reciente.
                </p>
            </div>

            {loading ? (
                <div className="flex justify-center py-10">
                    <LoadingIndicator type="line-spinner" size="md" label="Cargando agenda…" />
                </div>
            ) : null}
            {error ? <p className="text-sm text-utility-red-700">{error}</p> : null}

            {!loading && !error ? (
                <div className="flex flex-col gap-6">
                    <AdminMonitorMetricsRow
                        classesNowCount={classesNow.length}
                        pendingConfirmations={pendingConfirmations}
                        attendanceSessionsCount={attendanceInProgress.length}
                    />
                    <div className="flex flex-col gap-6">
                    <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                        <h2 className="text-sm font-semibold text-primary">Clases ahora</h2>
                        <ul className="mt-3 space-y-2 text-sm text-secondary">
                            {classesNow.length === 0 ? <li>No hay clases en este intervalo.</li> : null}
                            {classesNow.map((c) => (
                                <li key={c.id} className="rounded-lg bg-primary_alt px-3 py-2">
                                    <span className="font-medium text-primary">{c.serviceCategory?.name ?? "Clase"}</span> ·{" "}
                                    {c.teacher?.fullName ?? "Profesor"} · {c.status}
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                        <h2 className="text-sm font-semibold text-primary">Asistencia en curso (clases grupales)</h2>
                        <ul className="mt-3 space-y-2 text-sm text-secondary">
                            {attendanceInProgress.length === 0 ? (
                                <li>No hay clases grupales en este momento.</li>
                            ) : null}
                            {attendanceInProgress.map((row) => (
                                <li key={row.classId} className="flex flex-wrap justify-between gap-2 rounded-lg bg-primary_alt px-3 py-2">
                                    <span className="font-medium text-primary">{row.teacherName}</span>
                                    <span>
                                        Marcados {row.markedSoFar} / {row.totalStudents}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                        <h2 className="text-sm font-semibold text-primary">Actividad reciente</h2>
                        <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto text-sm text-secondary">
                            {activities.length === 0 ? <li className="text-tertiary">Los eventos aparecerán aquí en vivo.</li> : null}
                            {activities.map((a) => (
                                <li key={a.id} className="flex gap-3 border-b border-secondary pb-2">
                                    <time className="shrink-0 text-xs text-quaternary">
                                        {new Date(a.at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                                    </time>
                                    <span>{a.text}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
