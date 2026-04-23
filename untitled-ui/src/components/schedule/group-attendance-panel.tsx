"use client";

import { useCallback, useMemo, useState } from "react";
import { Checkbox as AriaCheckbox } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { CheckboxBase } from "@/components/base/checkbox/checkbox";
import { ReasonModal } from "@/components/schedule/reason-modal";
import { useAttendanceSession } from "@/hooks/useAttendanceSession";
import type {
    AttendanceRecord,
    AttendanceStatus,
    ClassGroupEnrollment,
    ScheduledClass,
    UserRole,
    UserSummary,
} from "@/types/business";

function statusLabel(s: AttendanceStatus): string {
    switch (s) {
        case "attended":
            return "Asistió";
        case "absent":
            return "No asistió";
        case "cannot_attend":
            return "No puede asistir";
        default:
            return s;
    }
}

function displayStudentLabel(student: UserSummary | undefined): string {
    const name = student?.fullName?.trim();
    if (name) {
        return name;
    }
    const email = student?.email?.trim();
    if (email) {
        return email.length > 36 ? `${email.slice(0, 33)}…` : email;
    }
    return "Estudiante";
}

function displayEnrollmentLabel(e: ClassGroupEnrollment): string {
    return displayStudentLabel(e.student);
}

type ParticipantRow = { studentId: string; label: string };

export interface GroupAttendancePanelProps {
    cls: ScheduledClass;
    canEdit: boolean;
    viewerRole?: UserRole;
    viewerUserId?: string;
}

/**
 * Panel de asistencia para profesor (y admin en otros contextos). Los estudiantes no ven este bloque en el drawer:
 * la asistencia la cierra el profesor; el alumno solo consulta el estado de la clase cuando ya está resuelto.
 * (Se mantiene la lógica de filas por rol estudiante por si en el futuro se habilita confirmación propia.)
 */
export function GroupAttendancePanel({ cls, canEdit, viewerRole, viewerUserId }: GroupAttendancePanelProps) {
    const attendanceSessionEnabled = viewerRole !== "student";
    const { records, reload } = useAttendanceSession(cls.id, attendanceSessionEnabled);
    const [pendingStudentId, setPendingStudentId] = useState<string | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [reasonStudentId, setReasonStudentId] = useState<string | null>(null);

    const byStudentId = useMemo(() => {
        const m = new Map<string, AttendanceRecord>();
        for (const r of records) {
            m.set(r.studentId, r);
        }
        return m;
    }, [records]);

    const participants: ParticipantRow[] = useMemo(() => {
        if (cls.isGroup) {
            const active = (cls.enrollments ?? []).filter((e) => e.isActive);
            const filtered =
                viewerRole === "student" && viewerUserId
                    ? active.filter((e) => e.studentId === viewerUserId)
                    : active;
            return filtered.map((e) => ({
                studentId: e.studentId,
                label: displayEnrollmentLabel(e),
            }));
        }
        if (!cls.studentId) {
            return [];
        }
        return [
            {
                studentId: cls.studentId,
                label: displayStudentLabel(cls.student ?? undefined),
            },
        ];
    }, [cls, viewerRole, viewerUserId]);

    const intentsForRow = useMemo((): readonly AttendanceStatus[] => {
        return cls.isGroup ? (["attended", "absent"] as const) : (["attended", "cannot_attend"] as const);
    }, [cls.isGroup]);

    const setStatus = useCallback(
        async (studentId: string, status: AttendanceStatus, notes?: string | null) => {
            setErr(null);
            setPendingStudentId(studentId);
            try {
                const res = await fetch(`/api/classes/${cls.id}/attendance`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        studentId,
                        status,
                        notes: notes ?? null,
                    }),
                });
                const json = (await res.json()) as { error?: string; notifyAdmin?: boolean };
                if (!res.ok) {
                    setErr(json.error ?? "No se pudo guardar");
                    await reload();
                    return;
                }
                await reload();
            } catch {
                setErr("Error de red");
                await reload();
            } finally {
                setPendingStudentId(null);
            }
        },
        [cls.id, reload],
    );

    /** Sin fila en BD: UI asume asistió (referente). */
    const isAttendedInUi = useCallback(
        (row: AttendanceRecord | undefined): boolean => {
            if (!row) {
                return true;
            }
            if (row.status === "absent") {
                return false;
            }
            return row.status === "attended";
        },
        [],
    );

    if (viewerRole === "student") {
        return null;
    }

    if (participants.length === 0) {
        return <p className="text-sm text-tertiary">No hay participantes para registrar asistencia.</p>;
    }

    if (cls.isGroup) {
        return (
            <div className="mt-4">
                <div className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                    <h3 className="text-sm font-semibold text-primary">Estudiantes que asistieron</h3>
                    <p className="mt-1 text-xs text-tertiary">
                        Marca o desmarca cada alumno. Los cambios se sincronizan en tiempo real con el monitor del admin.
                    </p>
                    {err ? <p className="mt-2 text-sm text-utility-red-700">{err}</p> : null}
                    <ul className="mt-4 flex flex-col divide-y divide-secondary rounded-lg border border-secondary bg-primary_alt">
                        {participants.map((p) => {
                            const row = byStudentId.get(p.studentId);
                            const attended = isAttendedInUi(row);
                            const busy = pendingStudentId === p.studentId;
                            return (
                                <li key={p.studentId} className="flex items-center justify-between gap-3 px-3 py-3.5 first:rounded-t-lg last:rounded-b-lg">
                                    <div className="min-w-0 flex-1">
                                        <span className="text-sm font-medium text-primary">{p.label}</span>
                                        {row?.status === "cannot_attend" && row.notes ? (
                                            <p className="mt-1 text-xs text-utility-orange-800">Motivo: {row.notes}</p>
                                        ) : null}
                                    </div>
                                    <AriaCheckbox
                                        isSelected={attended}
                                        isDisabled={!canEdit || pendingStudentId !== null}
                                        onChange={(selected) => {
                                            void setStatus(p.studentId, selected ? "attended" : "absent", null);
                                        }}
                                        className="flex shrink-0 cursor-pointer items-center justify-center rounded-md p-2 outline-hidden ring-focus ring-offset-2 ring-offset-primary data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
                                        aria-label={attended ? `Marcar ausente a ${p.label}` : `Marcar asistente a ${p.label}`}
                                    >
                                        {({ isSelected, isIndeterminate, isDisabled, isFocusVisible }) => (
                                            <CheckboxBase
                                                size="md"
                                                isSelected={isSelected}
                                                isIndeterminate={isIndeterminate}
                                                isDisabled={isDisabled}
                                                isFocusVisible={isFocusVisible}
                                                className={busy ? "opacity-60" : undefined}
                                            />
                                        )}
                                    </AriaCheckbox>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </div>
        );
    }

    return (
        <div className="mt-4">
            <h3 className="text-sm font-semibold text-primary">Asistencia</h3>
            <p className="mt-1 text-xs text-tertiary">Los cambios se sincronizan en tiempo real con el monitor del admin.</p>
            {err ? <p className="mt-2 text-sm text-utility-red-700">{err}</p> : null}
            <ul className="mt-3 flex flex-col gap-2">
                {participants.map((p) => {
                    const row = byStudentId.get(p.studentId);
                    const current: AttendanceStatus | null = row?.status ?? null;
                    return (
                        <li
                            key={p.studentId}
                            className="flex flex-col gap-2 rounded-lg border border-secondary bg-primary_alt px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                        >
                            <div className="min-w-0">
                                <span className="text-sm font-medium text-primary">{p.label}</span>
                                {row?.status === "cannot_attend" && row.notes ? (
                                    <p className="mt-1 text-xs text-utility-orange-800">Motivo: {row.notes}</p>
                                ) : null}
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {intentsForRow.map((st) => (
                                    <Button
                                        key={st}
                                        type="button"
                                        size="sm"
                                        color={current === st ? "primary" : "secondary"}
                                        isDisabled={!canEdit || pendingStudentId !== null}
                                        isLoading={pendingStudentId === p.studentId}
                                        onClick={() => {
                                            if (st === "cannot_attend") {
                                                setReasonStudentId(p.studentId);
                                                return;
                                            }
                                            void setStatus(p.studentId, st, null);
                                        }}
                                    >
                                        {statusLabel(st)}
                                    </Button>
                                ))}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <ReasonModal
                open={reasonStudentId !== null}
                onOpenChange={(o) => {
                    if (!o) {
                        setReasonStudentId(null);
                    }
                }}
                title="No puede asistir"
                description="Indica el motivo. Se notificará a administración en clases individuales."
                confirmLabel="Registrar"
                isLoading={pendingStudentId !== null}
                onConfirm={async (reason) => {
                    if (!reasonStudentId) {
                        return;
                    }
                    const sid = reasonStudentId;
                    setReasonStudentId(null);
                    await setStatus(sid, "cannot_attend", reason);
                }}
            />
        </div>
    );
}
