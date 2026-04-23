"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/db/supabase";
import { mapAttendanceRecordFromDb } from "@/lib/mappers/attendance";
import type { AttendanceRecord } from "@/types/business";

type AttendanceRow = Parameters<typeof mapAttendanceRecordFromDb>[0];

function mergeAttendanceRecords(prev: AttendanceRecord[], row: AttendanceRecord): AttendanceRecord[] {
    const ix = prev.findIndex((r) => r.id === row.id);
    if (ix >= 0) {
        const next = [...prev];
        next[ix] = row;
        return next;
    }
    const byStudent = prev.findIndex((r) => r.studentId === row.studentId);
    if (byStudent >= 0) {
        const next = [...prev];
        next[byStudent] = row;
        return next;
    }
    return [...prev, row].sort((a, b) => b.markedAt.localeCompare(a.markedAt));
}

export function useAttendanceSession(classId: string | null, enabled = true) {
    const [records, setRecords] = useState<AttendanceRecord[]>([]);
    /** True while the initial fetch (or a refetch) is in flight; starts true when a class is bound so consumers never read empty records as “final”. */
    const [loading, setLoading] = useState(() => Boolean(enabled && classId));
    /** Unique per hook instance so two components (e.g. panel + admin card) never share one subscribed channel name. */
    const channelInstanceRef = useRef<string | null>(null);
    if (channelInstanceRef.current === null) {
        channelInstanceRef.current =
            typeof crypto !== "undefined" && "randomUUID" in crypto
                ? crypto.randomUUID()
                : `i-${Math.random().toString(36).slice(2, 11)}`;
    }

    const load = useCallback(async () => {
        if (!classId) {
            setRecords([]);
            return;
        }
        setLoading(true);
        try {
            const res = await fetch(`/api/classes/${classId}/attendance`);
            const json = (await res.json()) as { records?: AttendanceRecord[]; error?: string };
            if (!res.ok) {
                setRecords([]);
                return;
            }
            setRecords(json.records ?? []);
        } catch {
            setRecords([]);
        } finally {
            setLoading(false);
        }
    }, [classId]);

    useEffect(() => {
        void load();
    }, [load]);

    useEffect(() => {
        if (!enabled || !classId) {
            return;
        }

        const channelName = `attendance-${classId}-${channelInstanceRef.current}`;

        const supabase = createSupabaseBrowserClient();
        const channel = supabase
            .channel(channelName)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "attendance_records",
                    filter: `class_id=eq.${classId}`,
                },
                (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
                    const eventType = payload.eventType;
                    if (eventType === "DELETE") {
                        const oldRow = payload.old as { id?: string; student_id?: string } | null;
                        const rid = oldRow?.id;
                        if (typeof rid === "string") {
                            setRecords((prev) => prev.filter((r) => r.id !== rid));
                        }
                        return;
                    }
                    const raw = payload.new as AttendanceRow | null;
                    if (!raw || typeof raw.id !== "string") {
                        return;
                    }
                    try {
                        const mapped = mapAttendanceRecordFromDb(raw);
                        setRecords((prev) => mergeAttendanceRecords(prev, mapped));
                    } catch {
                        void load();
                    }
                },
            )
            .subscribe();

        return () => {
            void supabase.removeChannel(channel);
        };
    }, [classId, enabled, load]);

    return { records, setRecords, loading, reload: load };
}
