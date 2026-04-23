"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check } from "@untitledui/icons";
import { Checkbox as AriaCheckbox } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { CheckboxBase } from "@/components/base/checkbox/checkbox";
import { useOptionalRealtimeSession } from "@/contexts/realtime-session-context";
import { useAttendanceSession } from "@/hooks/useAttendanceSession";
import {
    buildClassAttendanceParticipants,
    initialAttendanceSelection,
    postClassAttendance,
} from "@/lib/schedule/class-attendance-flow";
import { postClassTransition } from "@/lib/schedule/class-transition-client";
import { toDatetimeLocalValue } from "@/lib/schedule/date-ranges";
import { cx } from "@/utils/cx";
import type { AttendanceRecord, AttendanceStatus, ScheduledClass } from "@/types/business";

type TransitionOk = { success: true } | { success: false; error: string };

type Decision = "dictada" | "no_dictada";

export type ClassConfirmationFlow = "confirm" | "post_close";
export type ClassConfirmationActor = "teacher" | "admin";

export interface ClassConfirmationCardProps {
    cls: ScheduledClass;
    onCancel: () => void;
    onConfirmed: (cls: ScheduledClass) => void;
    /** `confirm`: clase programada. `post_close`: resultado cerrado (vista solo lectura por defecto; edición inline con “Editar”). */
    flow?: ClassConfirmationFlow;
    actor?: ClassConfirmationActor;
}

function classLabel(cls: ScheduledClass): string {
    return cls.serviceCategory?.name?.trim() || "Clase";
}

function initialDecisionFromClass(cls: ScheduledClass): Decision {
    if (cls.status === "completed") {
        return "dictada";
    }
    return "no_dictada";
}

function initialDescriptionFromClass(cls: ScheduledClass, decision: Decision): string {
    if (decision === "dictada") {
        return cls.notes?.trim() ? cls.notes : "";
    }
    return cls.cancellationReason?.trim() ? cls.cancellationReason : "";
}

function stableAttendanceKey(att: Record<string, boolean>): string {
    return JSON.stringify(
        Object.entries(att)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => [k, v]),
    );
}

function formatClassDateTime(iso: string): string {
    try {
        return new Date(iso).toLocaleString("es", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return iso;
    }
}

function attendanceRowLabel(studentId: string, attended: boolean, records: AttendanceRecord[]): string {
    const r = records.find((x) => x.studentId === studentId);
    if (r?.status === "cannot_attend") {
        return "No puede asistir";
    }
    return attended ? "Asistió" : "No asistió";
}

export function ClassConfirmationCard({
    cls,
    onCancel,
    onConfirmed,
    flow = "confirm",
    actor = "teacher",
}: ClassConfirmationCardProps) {
    const isConfirm = flow === "confirm";
    const isPostClose = flow === "post_close";
    const [postCloseMode, setPostCloseMode] = useState<"view" | "edit">("view");
    const isPostCloseView = isPostClose && postCloseMode === "view";
    const isPostCloseEdit = isPostClose && postCloseMode === "edit";

    const { records, reload, loading: attendanceLoading } = useAttendanceSession(cls.id, true);
    const realtime = useOptionalRealtimeSession();

    useEffect(() => {
        if (!isPostClose) {
            return;
        }
        setPostCloseMode("view");
        // Reset solo cuando cambia la clase mostrada o se sale del flujo post-cierre.
        // Importante: NO resetear por `cls.updatedAt` para no expulsar al usuario del
        // modo edición al recibir un UPDATE realtime de la misma clase. Los reset
        // explícitos viven en `handleCancelPostCloseEdit` y al final de `handleSubmitEdit`.
    }, [isPostClose, cls.id]);

    const submitTransition = useCallback(
        async (body: Record<string, unknown>): Promise<TransitionOk> => {
            const r = await postClassTransition(cls.id, body);
            if (!r.success) {
                return { success: false, error: r.error };
            }
            if (r.class) {
                onConfirmed(r.class);
            }
            return { success: true };
        },
        [cls.id, onConfirmed],
    );

    const participants = useMemo(() => buildClassAttendanceParticipants(cls), [cls]);

    const [decision, setDecision] = useState<Decision | null>(() =>
        isConfirm ? null : initialDecisionFromClass(cls),
    );
    const [description, setDescription] = useState(() =>
        isConfirm ? "" : initialDescriptionFromClass(cls, initialDecisionFromClass(cls)),
    );

    const [scheduledAtLocal, setScheduledAtLocal] = useState(() => toDatetimeLocalValue(cls.scheduledAt));
    const [durationMinutes, setDurationMinutes] = useState(() => cls.durationMinutes);
    const [location, setLocation] = useState(() => cls.location ?? "");

    const [attendance, setAttendance] = useState<Record<string, boolean>>(() =>
        initialAttendanceSelection(participants, records),
    );
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [validationError, setValidationError] = useState<string | null>(null);

    const editBaseline = useRef<{
        clsId: string;
        decision: Decision;
        description: string;
        attendanceKey: string;
        scheduledAtLocal: string;
        durationMinutes: number;
        location: string;
    } | null>(null);
    const editBaselineKey = useRef<string | null>(null);

    useEffect(() => {
        setAttendance((prev) => {
            const fresh = initialAttendanceSelection(participants, records);
            const merged: Record<string, boolean> = { ...fresh, ...prev };
            for (const p of participants) {
                if (!(p.studentId in merged)) {
                    merged[p.studentId] = fresh[p.studentId];
                }
            }
            const allowed = new Set(participants.map((p) => p.studentId));
            return Object.fromEntries(Object.entries(merged).filter(([k]) => allowed.has(k)));
        });
    }, [participants, records]);

    useEffect(() => {
        if (isConfirm) {
            editBaseline.current = null;
            editBaselineKey.current = null;
            return;
        }
        if (!isPostCloseEdit) {
            editBaseline.current = null;
            editBaselineKey.current = null;
            return;
        }
        editBaseline.current = null;
        editBaselineKey.current = null;
        const d0 = initialDecisionFromClass(cls);
        setDecision(d0);
        setDescription(initialDescriptionFromClass(cls, d0));
        setScheduledAtLocal(toDatetimeLocalValue(cls.scheduledAt));
        setDurationMinutes(cls.durationMinutes);
        setLocation(cls.location ?? "");
    }, [
        isConfirm,
        isPostCloseEdit,
        cls.id,
        cls.updatedAt,
        cls.status,
        cls.scheduledAt,
        cls.durationMinutes,
        cls.location,
        cls.notes,
        cls.cancellationReason,
    ]);

    useEffect(() => {
        if (!isPostCloseEdit || attendanceLoading) {
            return;
        }
        const key = `${cls.id}:${cls.updatedAt ?? ""}`;
        if (editBaselineKey.current === key) {
            return;
        }
        editBaselineKey.current = key;
        const d0 = initialDecisionFromClass(cls);
        editBaseline.current = {
            clsId: cls.id,
            decision: d0,
            description: initialDescriptionFromClass(cls, d0),
            attendanceKey: stableAttendanceKey(initialAttendanceSelection(participants, records)),
            scheduledAtLocal: toDatetimeLocalValue(cls.scheduledAt),
            durationMinutes: cls.durationMinutes,
            location: cls.location ?? "",
        };
    }, [
        isPostCloseEdit,
        attendanceLoading,
        cls.id,
        cls.updatedAt,
        cls.status,
        cls.scheduledAt,
        cls.durationMinutes,
        cls.location,
        cls.notes,
        cls.cancellationReason,
        participants,
        records,
    ]);

    const trimmedDescription = description.trim();
    const cancellationRequiresReason = decision === "no_dictada";
    const reasonInvalid = cancellationRequiresReason && trimmedDescription.length < 3;

    const showAttendance = decision === "dictada" && cls.isGroup;
    const showAdminEventMeta = isPostCloseEdit && actor === "admin" && decision !== null;

    // Si el alumno (clase individual) registró previamente `cannot_attend`, no se puede
    // confirmar como "Dictada" — solo "No dictada" o resolución administrativa.
    const individualCannotAttend = useMemo(() => {
        if (cls.isGroup || !cls.studentId) {
            return false;
        }
        const r = records.find((x) => x.studentId === cls.studentId);
        return r?.status === "cannot_attend";
    }, [cls.isGroup, cls.studentId, records]);
    const dictadaDisabledReason = individualCannotAttend
        ? "El estudiante registró que no podía asistir; solo puede confirmarse como No dictada o resolverse por administración."
        : null;

    useEffect(() => {
        if (individualCannotAttend && decision === "dictada") {
            setDecision("no_dictada");
        }
    }, [individualCannotAttend, decision]);

    const viewDecision = initialDecisionFromClass(cls);
    const viewDescription = initialDescriptionFromClass(cls, viewDecision);
    const viewAttendance = useMemo(
        () => initialAttendanceSelection(participants, records),
        [participants, records],
    );
    const showViewAttendance =
        isPostCloseView && viewDecision === "dictada" && (cls.isGroup || (!cls.isGroup && participants.length > 0));

    const descriptionLabel =
        decision === "no_dictada" ? "Motivo (No dictada)" : "¿Qué se vio en clase? (Dictada)";
    const descriptionPlaceholder =
        decision === "no_dictada"
            ? "Escribe el motivo (mín. 3 caracteres)"
            : "Opcional: detalles de lo visto en clase";
    const descriptionMaxLen = decision === "no_dictada" ? 500 : 2000;

    const dirtyEdit = useMemo(() => {
        if (!isPostCloseEdit || !decision || !editBaseline.current) {
            return false;
        }
        const b = editBaseline.current;
        if (decision !== b.decision) {
            return true;
        }
        if (trimmedDescription !== b.description.trim()) {
            return true;
        }
        if (stableAttendanceKey(attendance) !== b.attendanceKey) {
            return true;
        }
        if (actor === "admin") {
            if (scheduledAtLocal !== b.scheduledAtLocal) {
                return true;
            }
            if (durationMinutes !== b.durationMinutes) {
                return true;
            }
            if ((location.trim() || "") !== (b.location.trim() || "")) {
                return true;
            }
        }
        return false;
    }, [
        actor,
        attendance,
        decision,
        durationMinutes,
        isPostCloseEdit,
        location,
        scheduledAtLocal,
        trimmedDescription,
    ]);

    const canSubmitConfirm = decision !== null && !submitting && !reasonInvalid;
    const canSubmitEdit =
        isPostCloseEdit &&
        decision !== null &&
        !submitting &&
        !reasonInvalid &&
        dirtyEdit &&
        editBaseline.current !== null;
    const canSubmit = isPostCloseEdit ? canSubmitEdit : canSubmitConfirm;

    const handleCancelPostCloseEdit = () => {
        setSubmitError(null);
        setValidationError(null);
        const d0 = initialDecisionFromClass(cls);
        setDecision(d0);
        setDescription(initialDescriptionFromClass(cls, d0));
        setScheduledAtLocal(toDatetimeLocalValue(cls.scheduledAt));
        setDurationMinutes(cls.durationMinutes);
        setLocation(cls.location ?? "");
        setAttendance(() => initialAttendanceSelection(participants, records));
        editBaseline.current = null;
        editBaselineKey.current = null;
        setPostCloseMode("view");
    };

    const handleEnterPostCloseEdit = () => {
        setSubmitError(null);
        setValidationError(null);
        setPostCloseMode("edit");
    };

    const handleSubmitConfirm = async () => {
        setSubmitError(null);
        setValidationError(null);

        if (decision === null) {
            setValidationError("Selecciona si la clase fue dictada o no dictada.");
            return;
        }

        if (decision === "dictada" && individualCannotAttend) {
            setValidationError(
                dictadaDisabledReason ??
                    "El estudiante registró que no podía asistir; selecciona No dictada o solicita resolución administrativa.",
            );
            return;
        }

        if (decision === "no_dictada" && trimmedDescription.length < 3) {
            setValidationError("Escribe el motivo de cancelación (mín. 3 caracteres).");
            return;
        }

        setSubmitting(true);
        try {
            if (decision === "no_dictada") {
                const ok = await submitTransition({ action: "teacher_cancel", reason: trimmedDescription });
                if (!ok.success) {
                    setSubmitError(ok.error);
                    return;
                }
                onCancel();
                return;
            }

            const classNotesPayload = trimmedDescription.length > 0 ? trimmedDescription : null;
            const eventPatch: Record<string, unknown> = {};
            if ((cls.notes ?? null) !== classNotesPayload) {
                eventPatch.notes = classNotesPayload;
            }
            const eventPatchPayload = Object.keys(eventPatch).length > 0 ? eventPatch : undefined;

            if (cls.isGroup) {
                const failures: string[] = [];
                await Promise.all(
                    participants.map(async (p) => {
                        const status: AttendanceStatus = attendance[p.studentId] ? "attended" : "absent";
                        const res = await postClassAttendance(cls.id, p.studentId, status, null);
                        if (!res.success) {
                            failures.push(`${p.label}: ${res.error}`);
                        }
                    }),
                );
                await reload();
                if (failures.length > 0) {
                    setSubmitError(`No se pudo guardar la asistencia para: ${failures.join(" — ")}`);
                    return;
                }
                const completeOk = await submitTransition({ action: "teacher_complete_group", eventPatch: eventPatchPayload });
                if (!completeOk.success) {
                    setSubmitError(completeOk.error);
                    return;
                }
                const attended = participants.filter((p) => attendance[p.studentId]).length;
                const absent = participants.length - attended;
                realtime?.pushToast(`${classLabel(cls)} cerrada: ${attended} asistieron, ${absent} ausentes.`);
                onCancel();
                return;
            }

            const studentId = cls.studentId;
            if (studentId) {
                const att = await postClassAttendance(cls.id, studentId, "attended", null);
                if (!att.success) {
                    setSubmitError(att.error);
                    return;
                }
            }
            const ok = await submitTransition({ action: "teacher_complete_individual", eventPatch: eventPatchPayload });
            if (!ok.success) {
                setSubmitError(ok.error);
                return;
            }
            realtime?.pushToast(`${classLabel(cls)} cerrada: registrada como dictada.`);
            onCancel();
        } catch {
            setSubmitError("Error inesperado al confirmar la clase.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSubmitEdit = async () => {
        setSubmitError(null);
        setValidationError(null);

        if (decision === null) {
            setValidationError("Selecciona Dictada o No dictada.");
            return;
        }

        if (decision === "dictada" && individualCannotAttend) {
            setValidationError(
                dictadaDisabledReason ??
                    "El estudiante registró que no podía asistir; selecciona No dictada o solicita resolución administrativa.",
            );
            return;
        }

        if (decision === "no_dictada" && trimmedDescription.length < 3) {
            setValidationError("El motivo es obligatorio (mín. 3 caracteres).");
            return;
        }

        if (!dirtyEdit) {
            setValidationError("No hay cambios para guardar.");
            return;
        }

        setSubmitting(true);
        try {
            if (decision === "dictada" && cls.isGroup) {
                const failures: string[] = [];
                await Promise.all(
                    participants.map(async (p) => {
                        const status: AttendanceStatus = attendance[p.studentId] ? "attended" : "absent";
                        const res = await postClassAttendance(cls.id, p.studentId, status, null);
                        if (!res.success) {
                            failures.push(`${p.label}: ${res.error}`);
                        }
                    }),
                );
                await reload();
                if (failures.length > 0) {
                    setSubmitError(`No se pudo guardar la asistencia para: ${failures.join(" — ")}`);
                    return;
                }
            } else if (decision === "dictada" && !cls.isGroup && cls.studentId) {
                const att = await postClassAttendance(cls.id, cls.studentId, "attended", null);
                if (!att.success) {
                    setSubmitError(att.error);
                    return;
                }
            }

            if (actor === "teacher") {
                const ok = await submitTransition({
                    action: "teacher_revise_outcome",
                    outcome: decision,
                    description,
                });
                if (!ok.success) {
                    setSubmitError(ok.error);
                    return;
                }
            } else {
                const scheduledAtIso =
                    scheduledAtLocal.trim().length > 0 ? new Date(scheduledAtLocal).toISOString() : cls.scheduledAt;
                const eventMeta: Record<string, unknown> = {};
                if (scheduledAtIso !== cls.scheduledAt) {
                    eventMeta.scheduledAt = scheduledAtIso;
                }
                if (Number.isFinite(durationMinutes) && durationMinutes !== cls.durationMinutes) {
                    eventMeta.durationMinutes = durationMinutes;
                }
                const nextLocation = location.trim().length > 0 ? location.trim() : null;
                if ((cls.location ?? null) !== nextLocation) {
                    eventMeta.location = nextLocation;
                }
                const ok = await submitTransition({
                    action: "admin_revise_class",
                    outcome: decision,
                    description,
                    eventMeta: Object.keys(eventMeta).length > 0 ? eventMeta : undefined,
                });
                if (!ok.success) {
                    setSubmitError(ok.error);
                    return;
                }
            }

            realtime?.pushToast(`${classLabel(cls)}: cambios guardados.`);
            setPostCloseMode("view");
        } catch {
            setSubmitError("Error inesperado al guardar.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSubmit = async () => {
        if (isPostCloseEdit) {
            await handleSubmitEdit();
        } else {
            await handleSubmitConfirm();
        }
    };

    const viewDescriptionLabel =
        viewDecision === "no_dictada" ? "Motivo (No dictada)" : "¿Qué se vio en clase? (Dictada)";
    const viewDescriptionText =
        viewDescription.trim().length > 0
            ? viewDescription
            : viewDecision === "no_dictada"
              ? "—"
              : "Sin detalles (opcional).";

    if (isPostCloseView) {
        return (
            <div className="mt-4 flex w-full flex-col gap-4 border-t border-secondary pt-4">
                <div>
                    <h3 className="text-sm font-semibold text-primary">Resultado de la clase</h3>
                    <p className="mt-1 text-xs text-tertiary">
                        Estado, asistencia (si aplica) y descripción. Pulsa Editar para modificarlo.
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                        <DecisionTile
                            label="Dictada"
                            tone="success"
                            selected={viewDecision === "dictada"}
                            readOnly
                        />
                        <DecisionTile
                            label="No dictada"
                            tone="danger"
                            selected={viewDecision === "no_dictada"}
                            readOnly
                        />
                    </div>
                </div>

                {actor === "admin" ? (
                    <div className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                        <h4 className="text-sm font-semibold text-primary">Detalles del evento</h4>
                        <p className="mt-1 text-xs text-tertiary">Solo lectura: fecha, duración y lugar.</p>
                        <dl className="mt-4 space-y-2 text-sm">
                            <div>
                                <dt className="text-quaternary">Fecha y hora</dt>
                                <dd className="font-medium text-primary">{formatClassDateTime(cls.scheduledAt)}</dd>
                            </div>
                            <div>
                                <dt className="text-quaternary">Duración</dt>
                                <dd className="text-secondary">{cls.durationMinutes} min</dd>
                            </div>
                            <div>
                                <dt className="text-quaternary">Lugar</dt>
                                <dd className="text-secondary">{cls.location?.trim() ? cls.location : "—"}</dd>
                            </div>
                        </dl>
                    </div>
                ) : null}

                {showViewAttendance ? (
                    <div className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                        <h4 className="text-sm font-semibold text-primary">Asistencia</h4>
                        <p className="mt-1 text-xs text-tertiary">Registro actual (solo lectura).</p>
                        {cls.isGroup ? (
                            participants.length === 0 ? (
                                <p className="mt-3 text-sm text-tertiary">No hay estudiantes inscritos.</p>
                            ) : (
                                <ul className="mt-3 flex flex-col divide-y divide-secondary rounded-lg border border-secondary bg-primary_alt">
                                    {participants.map((p) => {
                                        const attended = viewAttendance[p.studentId] ?? true;
                                        return (
                                            <li
                                                key={p.studentId}
                                                className="flex items-center justify-between gap-3 px-3 py-3.5 first:rounded-t-lg last:rounded-b-lg"
                                            >
                                                <span className="min-w-0 flex-1 text-sm font-medium text-primary">
                                                    {p.label}
                                                </span>
                                                <span className="shrink-0 text-sm text-secondary">
                                                    {attendanceRowLabel(p.studentId, attended, records)}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )
                        ) : (
                            <p className="mt-3 text-sm text-secondary">
                                {participants[0]?.label ?? "Estudiante"}:{" "}
                                {attendanceRowLabel(
                                    participants[0]!.studentId,
                                    viewAttendance[participants[0]!.studentId] ?? true,
                                    records,
                                )}
                            </p>
                        )}
                    </div>
                ) : null}

                <div>
                    <h4 className="mb-1 text-sm font-medium text-primary">{viewDescriptionLabel}</h4>
                    <p className="whitespace-pre-wrap rounded-lg border border-secondary bg-primary_alt px-3 py-2 text-sm text-secondary">
                        {viewDescriptionText}
                    </p>
                </div>

                <div className="mt-2 flex justify-end">
                    <Button type="button" color="primary" onClick={handleEnterPostCloseEdit}>
                        Editar
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="mt-4 flex w-full flex-col gap-4 border-t border-secondary pt-4">
            <div>
                <h3 className="text-sm font-semibold text-primary">
                    {isPostCloseEdit ? "Editar clase" : "Confirmación de la clase"}
                </h3>
                <p className="mt-1 text-xs text-tertiary">
                    {isPostCloseEdit
                        ? "Actualiza el resultado, la asistencia (si aplica) y la descripción. Guarda cuando termines."
                        : "¿La clase se realizó? Selecciona una opción y confirma."}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                    <DecisionTile
                        label="Dictada"
                        tone="success"
                        selected={decision === "dictada"}
                        disabled={submitting || individualCannotAttend}
                        title={dictadaDisabledReason ?? undefined}
                        onClick={() => setDecision("dictada")}
                    />
                    <DecisionTile
                        label="No dictada"
                        tone="danger"
                        selected={decision === "no_dictada"}
                        disabled={submitting}
                        onClick={() => setDecision("no_dictada")}
                    />
                </div>
                {individualCannotAttend ? (
                    <p className="mt-2 text-xs text-utility-red-700">{dictadaDisabledReason}</p>
                ) : null}
            </div>

            {showAdminEventMeta ? (
                <div className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                    <h4 className="text-sm font-semibold text-primary">Detalles del evento</h4>
                    <p className="mt-1 text-xs text-tertiary">Solo administración: fecha, duración y lugar.</p>
                    <div className="mt-4 grid grid-cols-1 gap-3">
                        <div>
                            <label className="mb-1 block text-xs font-medium text-secondary">Fecha y hora</label>
                            <input
                                type="datetime-local"
                                value={scheduledAtLocal}
                                disabled={submitting}
                                onChange={(e) => setScheduledAtLocal(e.target.value)}
                                className="w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none ring-focus ring-offset-2 ring-offset-primary focus:border-brand focus:ring-2 disabled:opacity-60"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="mb-1 block text-xs font-medium text-secondary">Duración (min)</label>
                                <input
                                    type="number"
                                    min={15}
                                    max={480}
                                    step={15}
                                    value={durationMinutes}
                                    disabled={submitting}
                                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                                    className="w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none ring-focus ring-offset-2 ring-offset-primary focus:border-brand focus:ring-2 disabled:opacity-60"
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium text-secondary">Lugar</label>
                                <input
                                    type="text"
                                    maxLength={500}
                                    value={location}
                                    disabled={submitting}
                                    onChange={(e) => setLocation(e.target.value)}
                                    placeholder="Opcional"
                                    className="w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none ring-focus ring-offset-2 ring-offset-primary focus:border-brand focus:ring-2 disabled:opacity-60"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            ) : null}

            {showAttendance ? (
                <div className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                    <h4 className="text-sm font-semibold text-primary">Asistencia</h4>
                    <p className="mt-1 text-xs text-tertiary">
                        Marca a los estudiantes que asistieron. Los cambios se guardan al pulsar “Guardar cambios”.
                    </p>
                    {participants.length === 0 ? (
                        <p className="mt-3 text-sm text-tertiary">No hay estudiantes inscritos.</p>
                    ) : (
                        <ul className="mt-3 flex flex-col divide-y divide-secondary rounded-lg border border-secondary bg-primary_alt">
                            {participants.map((p) => {
                                const checked = attendance[p.studentId] ?? true;
                                return (
                                    <li
                                        key={p.studentId}
                                        className="flex items-center justify-between gap-3 px-3 py-3.5 first:rounded-t-lg last:rounded-b-lg"
                                    >
                                        <span className="min-w-0 flex-1 text-sm font-medium text-primary">{p.label}</span>
                                        <AriaCheckbox
                                            isSelected={checked}
                                            isDisabled={submitting}
                                            onChange={(sel) => setAttendance((prev) => ({ ...prev, [p.studentId]: sel }))}
                                            className="flex shrink-0 cursor-pointer items-center justify-center rounded-md p-2 outline-hidden ring-focus ring-offset-2 ring-offset-primary data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
                                            aria-label={
                                                checked ? `Marcar ausente a ${p.label}` : `Marcar asistente a ${p.label}`
                                            }
                                        >
                                            {({ isSelected, isIndeterminate, isDisabled, isFocusVisible }) => (
                                                <CheckboxBase
                                                    size="md"
                                                    isSelected={isSelected}
                                                    isIndeterminate={isIndeterminate}
                                                    isDisabled={isDisabled}
                                                    isFocusVisible={isFocusVisible}
                                                />
                                            )}
                                        </AriaCheckbox>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            ) : null}

            {decision !== null ? (
                <div>
                    <label htmlFor="class-confirmation-notes" className="mb-1 block text-sm font-medium text-primary">
                        {descriptionLabel}
                        {decision === "no_dictada" ? <span className="text-utility-red-700"> *</span> : null}
                    </label>
                    <textarea
                        id="class-confirmation-notes"
                        rows={4}
                        maxLength={descriptionMaxLen}
                        value={description}
                        disabled={submitting}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder={descriptionPlaceholder}
                        className={cx(
                            "w-full rounded-lg border bg-primary px-3 py-2 text-sm text-primary outline-none ring-focus ring-offset-2 ring-offset-primary focus:border-brand focus:ring-2 disabled:opacity-60",
                            reasonInvalid && validationError ? "border-utility-red-500" : "border-secondary",
                        )}
                        aria-invalid={reasonInvalid && Boolean(validationError)}
                        aria-required={decision === "no_dictada"}
                    />
                    <div className="mt-1 flex items-center justify-between text-xs text-quaternary">
                        <span>{decision === "no_dictada" ? "Obligatorio" : "Opcional"}</span>
                        <span>
                            {trimmedDescription.length}/{descriptionMaxLen}
                        </span>
                    </div>
                </div>
            ) : null}

            {validationError ? <p className="text-sm text-utility-red-700">{validationError}</p> : null}
            {submitError ? <p className="text-sm text-utility-red-700">{submitError}</p> : null}

            <div className="mt-2 flex items-center justify-between gap-2">
                <Button
                    type="button"
                    color="secondary"
                    isDisabled={submitting}
                    onClick={isPostCloseEdit ? handleCancelPostCloseEdit : onCancel}
                >
                    {isPostCloseEdit ? "Cancelar edición" : "Cancelar"}
                </Button>
                <Button
                    type="button"
                    color="primary"
                    isDisabled={!canSubmit}
                    isLoading={submitting}
                    onClick={() => void handleSubmit()}
                >
                    {isPostCloseEdit ? "Guardar cambios" : "Confirmar"}
                </Button>
            </div>
        </div>
    );
}

interface DecisionTileProps {
    label: string;
    tone: "success" | "danger";
    selected: boolean;
    /** Solo modo interactivo (no usar junto con `readOnly`). */
    disabled?: boolean;
    readOnly?: boolean;
    /** Tooltip nativo (p. ej. razón de deshabilitado). */
    title?: string;
    onClick?: () => void;
}

function DecisionTile({ label, tone, selected, disabled = false, readOnly, title, onClick }: DecisionTileProps) {
    const toneSelected =
        tone === "success"
            ? "border-utility-green-600 bg-utility-green-50 text-utility-green-700"
            : "border-utility-red-600 bg-utility-red-50 text-utility-red-700";
    const toneIdle =
        tone === "success"
            ? "border-secondary bg-utility-green-50/40 text-secondary hover:border-utility-green-200 hover:text-utility-green-700"
            : "border-secondary bg-utility-red-50/40 text-secondary hover:border-utility-red-200 hover:text-utility-red-700";
    const toneIdleReadOnly =
        tone === "success"
            ? "border-secondary bg-utility-green-50/25 text-tertiary"
            : "border-secondary bg-utility-red-50/25 text-tertiary";

    const shellClass = cx(
        "flex flex-col items-center justify-center gap-2 rounded-xl border-2 px-3 py-5 text-sm font-semibold outline-hidden ring-focus ring-offset-2 ring-offset-primary",
        readOnly
            ? selected
                ? toneSelected
                : toneIdleReadOnly
            : cx(
                  "transition focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60",
                  selected ? toneSelected : toneIdle,
              ),
    );

    const inner = (
        <>
            <span
                className={cx(
                    "flex size-7 items-center justify-center rounded-full border-2",
                    selected
                        ? tone === "success"
                            ? "border-utility-green-700 bg-utility-green-100 text-utility-green-700"
                            : "border-utility-red-700 bg-utility-red-100 text-utility-red-700"
                        : "border-current text-current opacity-70",
                )}
            >
                <Check className="size-4" aria-hidden />
            </span>
            <span>{label}</span>
        </>
    );

    if (readOnly) {
        return (
            <div className={shellClass} aria-current={selected ? "true" : undefined}>
                {inner}
            </div>
        );
    }

    return (
        <button
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            title={title}
            aria-disabled={disabled || undefined}
            onClick={onClick}
            className={shellClass}
        >
            {inner}
        </button>
    );
}
