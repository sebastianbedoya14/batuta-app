"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/db/supabase";
import { mergeScheduledClassesRealtime, scheduledClassInFetchRange } from "@/lib/realtime/merge-scheduled-classes";
import { parseScheduledClassRealtimePayload, type ScheduledClassRealtimeEvent } from "@/lib/realtime/parse-scheduled-class-payload";
import type { RealtimeChannelStatus } from "@/contexts/realtime-session-context";
import type { ScheduledClass } from "@/types/business";
import type { UserRole } from "@/types/business";

// Tope defensivo para el filtro `id=in.(...)` en Realtime del estudiante.
// Por encima de este número de inscripciones activas se cae a refetch.
const STUDENT_GROUP_FILTER_MAX = 100;

function notifyClassActivity(
    prev: ScheduledClass[],
    event: ScheduledClassRealtimeEvent,
    pushToast?: (m: string) => void,
): void {
    if (!pushToast || event.eventType === "DELETE") {
        return;
    }
    const prevRow = prev.find((c) => c.id === event.record.id);
    const next = event.record;
    if (next.status === "pending_resolution" && prevRow?.status !== "pending_resolution") {
        const reason = next.cancellationReason?.trim();
        pushToast(reason ? `Clase requiere resolución: ${reason}` : "Clase requiere resolución.");
    }
    if (next.status === "completed" && prevRow?.status !== "completed") {
        const label = prevRow?.serviceCategory?.name ?? next.serviceCategory?.name ?? "Clase";
        pushToast(`${label}: clase completada.`);
    }
    if (next.status === "cancelled" && prevRow?.status !== "cancelled") {
        const reason = next.cancellationReason?.trim();
        pushToast(reason ? `Clase cancelada: ${reason}` : "Una clase fue cancelada.");
    }
    if (next.status === "not_completed" && prevRow?.status !== "not_completed") {
        pushToast("Una clase quedó como no completada.");
    }
}

export interface UseRealtimeClassesOptions {
    role: UserRole;
    userId: string;
    fromIso: string;
    toIso: string;
    setClasses: React.Dispatch<React.SetStateAction<ScheduledClass[]>>;
    setChannelStatus?: (s: RealtimeChannelStatus) => void;
    pushToast?: (message: string) => void;
    enabled?: boolean;
}

export function useRealtimeClasses({
    role,
    userId,
    fromIso,
    toIso,
    setClasses,
    setChannelStatus,
    pushToast,
    enabled = true,
}: UseRealtimeClassesOptions) {
    const setChannelStatusRef = useRef(setChannelStatus);
    setChannelStatusRef.current = setChannelStatus;
    const pushToastRef = useRef(pushToast);
    pushToastRef.current = pushToast;

    // Lista de class_id derivada de las inscripciones grupales activas del estudiante.
    // Se usa para suscribirse a UPDATE de scheduled_classes en clases grupales (donde
    // student_id es NULL y el filtro por student_id no aplica). Solo aplica a role=student.
    const [studentGroupClassIds, setStudentGroupClassIds] = useState<string[]>([]);

    const enrichClassRow = useCallback(
        async (classId: string) => {
            try {
                const res = await fetch(`/api/classes/${classId}`);
                const json = (await res.json()) as { class?: ScheduledClass; error?: string };
                if (!res.ok || !json.class) {
                    return;
                }
                const c = json.class;
                setClasses((prev) => {
                    const ix = prev.findIndex((x) => x.id === c.id);
                    if (ix < 0) {
                        if (!scheduledClassInFetchRange(c, fromIso, toIso)) {
                            return prev;
                        }
                        return [...prev, c].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
                    }
                    const next = [...prev];
                    next[ix] = c;
                    return next.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
                });
            } catch {
                /* ignore */
            }
        },
        [fromIso, toIso, setClasses],
    );

    const handleClassesPayload = useCallback(
        (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
            const parsed = parseScheduledClassRealtimePayload(payload);
            if (!parsed) {
                return;
            }
            setClasses((prev) => {
                notifyClassActivity(prev, parsed, pushToastRef.current);
                return mergeScheduledClassesRealtime(prev, parsed, fromIso, toIso);
            });
            if (parsed.eventType !== "DELETE") {
                void enrichClassRow(parsed.record.id);
            }
        },
        [enrichClassRow, fromIso, toIso, setClasses],
    );

    // Tracker independiente: mantiene `studentGroupClassIds` y reacciona a INSERT/DELETE
    // de class_group_enrollments para refrescar la lista y enriquecer la clase afectada.
    useEffect(() => {
        if (!enabled || !userId || role !== "student") {
            setStudentGroupClassIds((prev) => (prev.length === 0 ? prev : []));
            return;
        }

        const supabase = createSupabaseBrowserClient();
        let cancelled = false;

        async function loadIds() {
            const { data, error } = await supabase
                .from("class_group_enrollments")
                .select("class_id")
                .eq("student_id", userId)
                .eq("is_active", true);
            if (cancelled || error) {
                return;
            }
            const ids = ((data ?? []) as { class_id: string }[])
                .map((r) => r.class_id)
                .filter((v): v is string => typeof v === "string")
                .sort();
            setStudentGroupClassIds((prev) => {
                if (prev.length === ids.length && prev.every((v, i) => v === ids[i])) {
                    return prev;
                }
                return ids;
            });
        }

        void loadIds();

        const channel = supabase
            .channel(`student-enrollments-tracker-${userId}`)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "class_group_enrollments",
                    filter: `student_id=eq.${userId}`,
                },
                (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
                    const classId =
                        (payload.new as { class_id?: string } | null)?.class_id ??
                        (payload.old as { class_id?: string } | null)?.class_id;
                    if (typeof classId === "string") {
                        void enrichClassRow(classId);
                    }
                    void loadIds();
                },
            )
            .subscribe();

        return () => {
            cancelled = true;
            void supabase.removeChannel(channel);
        };
    }, [enabled, userId, role, enrichClassRow]);

    useEffect(() => {
        if (!enabled || !userId) {
            return;
        }

        const supabase = createSupabaseBrowserClient();
        const groupCount = role === "student" ? studentGroupClassIds.length : 0;
        const groupFilterFits = groupCount > 0 && groupCount <= STUDENT_GROUP_FILTER_MAX;

        const channelName =
            role === "student"
                ? `classes-student-${userId}-${fromIso}-${toIso}-g${groupCount}`
                : `classes-${role}-${userId}-${fromIso}-${toIso}`;

        setChannelStatusRef.current?.("connecting");

        let channel = supabase.channel(channelName);

        if (role === "admin") {
            channel = channel.on(
                "postgres_changes",
                { event: "*", schema: "public", table: "scheduled_classes" },
                (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => handleClassesPayload(payload),
            );
            channel = channel.on(
                "postgres_changes",
                { event: "INSERT", schema: "public", table: "attendance_records" },
                (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
                    const classId = (payload.new as { class_id?: string } | null)?.class_id;
                    if (typeof classId !== "string") {
                        return;
                    }
                    // Solo emitimos toast si la clase pertenece al rango/clases visibles del admin.
                    // Usamos setClasses como puente para inspeccionar el estado actual sin
                    // duplicar fuentes de verdad ni añadir refs paralelas.
                    setClasses((prev) => {
                        const cls = prev.find((c) => c.id === classId);
                        if (cls) {
                            const label = cls.serviceCategory?.name?.trim() || "Clase";
                            pushToastRef.current?.(`${label}: asistencia registrada.`);
                        }
                        return prev;
                    });
                },
            );
        } else if (role === "teacher") {
            channel = channel.on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "scheduled_classes",
                    filter: `teacher_id=eq.${userId}`,
                },
                (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => handleClassesPayload(payload),
            );
        } else if (role === "student") {
            // Clases individuales del estudiante (student_id apunta al usuario).
            channel = channel.on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "scheduled_classes",
                    filter: `student_id=eq.${userId}`,
                },
                (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => handleClassesPayload(payload),
            );

            // Clases grupales: filtrar por la lista de class_id en los que está inscrito.
            // El filtro `id=in.(uuid1,uuid2,...)` requiere recrear la suscripción cuando
            // cambia la lista (lo gestiona la dependencia studentGroupClassIds del effect).
            if (groupFilterFits) {
                channel = channel.on(
                    "postgres_changes",
                    {
                        event: "*",
                        schema: "public",
                        table: "scheduled_classes",
                        filter: `id=in.(${studentGroupClassIds.join(",")})`,
                    },
                    (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => handleClassesPayload(payload),
                );
            } else if (groupCount > STUDENT_GROUP_FILTER_MAX) {
                // Fallback defensivo: hidratar las clases inscritas con un fetch directo.
                // En este escenario no se reciben UPDATE en vivo de las grupales, pero sí
                // se mantiene un estado coherente al cambiar el rango y al cambiar la lista
                // de inscripciones (el tracker recarga vía enrichClassRow).
                for (const id of studentGroupClassIds) {
                    void enrichClassRow(id);
                }
            }
        }

        channel.subscribe((status: string, err?: Error) => {
            if (status === "SUBSCRIBED") {
                setChannelStatusRef.current?.("subscribed");
            } else if (status === "TIMED_OUT") {
                setChannelStatusRef.current?.("reconnecting");
            } else if (status === "CHANNEL_ERROR") {
                setChannelStatusRef.current?.("error");
            } else if (status === "CLOSED") {
                setChannelStatusRef.current?.("idle");
            }
            if (err) {
                setChannelStatusRef.current?.("error");
            }
        });

        return () => {
            void supabase.removeChannel(channel);
            setChannelStatusRef.current?.("idle");
        };
    }, [
        role,
        userId,
        fromIso,
        toIso,
        handleClassesPayload,
        enrichClassRow,
        enabled,
        studentGroupClassIds,
    ]);
}
