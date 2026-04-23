"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check } from "@untitledui/icons";
import { useOptionalRealtimeSession } from "@/contexts/realtime-session-context";
import { Checkbox as AriaCheckbox } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { CheckboxBase } from "@/components/base/checkbox/checkbox";
import { ReasonModal } from "@/components/schedule/reason-modal";
import { RescheduleClassDateDialog } from "@/components/schedule/reschedule-class-date-dialog";
import { useAttendanceSession } from "@/hooks/useAttendanceSession";
import {
    buildClassAttendanceParticipants,
    initialAttendanceSelection,
    postClassAttendance,
} from "@/lib/schedule/class-attendance-flow";
import { postClassTransition } from "@/lib/schedule/class-transition-client";
import { cx } from "@/utils/cx";
import type { AttendanceStatus, ScheduledClass } from "@/types/business";

type Decision = "dictada" | "no_dictada";
type NoDictadaBranch = "reprogramar" | "cancelada" | null;

function classLabel(cls: ScheduledClass): string {
    return cls.serviceCategory?.name?.trim() || "Clase";
}

export interface AdminClassManagementCardProps {
    cls: ScheduledClass;
    onClassUpdated: (c: ScheduledClass) => void;
}

export function AdminClassManagementCard({ cls, onClassUpdated }: AdminClassManagementCardProps) {
    const { records, reload } = useAttendanceSession(cls.id, true);
    const realtime = useOptionalRealtimeSession();
    const participants = useMemo(() => buildClassAttendanceParticipants(cls), [cls]);

    const [decision, setDecision] = useState<Decision | null>(null);
    const [noDictadaBranch, setNoDictadaBranch] = useState<NoDictadaBranch>(null);
    const [notes, setNotes] = useState("");
    const [attendance, setAttendance] = useState<Record<string, boolean>>(() =>
        initialAttendanceSelection(participants, records),
    );
    const [submitting, setSubmitting] = useState(false);
    const [submitErr, setSubmitErr] = useState<string | null>(null);
    const [cancelModalOpen, setCancelModalOpen] = useState(false);
    const [rescheduleOpen, setRescheduleOpen] = useState(false);
    const [rescheduleCls, setRescheduleCls] = useState<ScheduledClass | null>(null);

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

    const applyTransition = useCallback(
        async (body: Record<string, unknown>): Promise<ScheduledClass | null> => {
            const r = await postClassTransition(cls.id, body);
            if (!r.success) {
                setSubmitErr(r.error);
                return null;
            }
            if (r.class) {
                onClassUpdated(r.class);
                return r.class;
            }
            return null;
        },
        [cls.id, onClassUpdated],
    );

    const trimmedNotes = notes.trim();
    const showGroupAttendance = decision === "dictada" && cls.isGroup;

    const handleDictadaSubmit = async () => {
        setSubmitErr(null);
        const notesPayload = trimmedNotes.length > 0 ? trimmedNotes : null;

        setSubmitting(true);
        try {
            if (cls.isGroup) {
                const failures: string[] = [];
                await Promise.all(
                    participants.map(async (p) => {
                        const status: AttendanceStatus = attendance[p.studentId] ? "attended" : "absent";
                        const res = await postClassAttendance(cls.id, p.studentId, status, notesPayload);
                        if (!res.success) {
                            failures.push(`${p.label}: ${res.error}`);
                        }
                    }),
                );
                await reload();
                if (failures.length > 0) {
                    setSubmitErr(
                        `No se pudo guardar la asistencia para: ${failures.join(" — ")}. Revisa el estado e inténtalo de nuevo.`,
                    );
                    return;
                }
                const next = await applyTransition({ action: "admin_set", to: "completed" });
                if (!next) {
                    setSubmitErr("No se pudo marcar la clase como completada tras guardar la asistencia.");
                    return;
                }
                const attended = participants.filter((p) => attendance[p.studentId]).length;
                const absent = participants.length - attended;
                realtime?.pushToast(`${classLabel(cls)} cerrada (admin): ${attended} asistieron, ${absent} ausentes.`);
                return;
            }

            const studentId = cls.studentId;
            if (studentId) {
                const att = await postClassAttendance(cls.id, studentId, "attended", notesPayload);
                if (!att.success) {
                    setSubmitErr(att.error);
                    return;
                }
            }
            const next = await applyTransition({ action: "admin_set", to: "completed" });
            if (!next) {
                return;
            }
            realtime?.pushToast(`${classLabel(cls)} cerrada (admin): registrada como dictada.`);
        } catch {
            setSubmitErr("Error inesperado al confirmar.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleStartReschedule = async () => {
        setSubmitErr(null);
        setSubmitting(true);
        try {
            let next: ScheduledClass = cls;
            if (cls.status === "scheduled") {
                const updated = await applyTransition({ action: "admin_set", to: "pending_resolution" });
                if (!updated) {
                    return;
                }
                next = updated;
            }
            setRescheduleCls(next);
            setRescheduleOpen(true);
        } finally {
            setSubmitting(false);
        }
    };

    const onRescheduleSaved = (c: ScheduledClass) => {
        onClassUpdated(c);
        setRescheduleOpen(false);
        setRescheduleCls(null);
        setDecision(null);
        setNoDictadaBranch(null);
        setNotes("");
    };

    return (
        <div className="mt-4 border-t border-secondary pt-4">
            <h3 className="text-sm font-semibold text-primary">Gestionar resultado</h3>
            <p className="mt-1 text-xs text-tertiary">Dictada o no dictada. Solo administración.</p>

            <div className="mt-3 grid grid-cols-2 gap-3">
                <DecisionTile
                    label="Dictada"
                    tone="success"
                    selected={decision === "dictada"}
                    disabled={submitting}
                    onClick={() => {
                        setDecision("dictada");
                        setNoDictadaBranch(null);
                    }}
                />
                <DecisionTile
                    label="No dictada"
                    tone="danger"
                    selected={decision === "no_dictada"}
                    disabled={submitting}
                    onClick={() => {
                        setDecision("no_dictada");
                        setNoDictadaBranch(null);
                    }}
                />
            </div>

            {decision === "dictada" ? (
                <div className="mt-4 flex flex-col gap-4">
                    {showGroupAttendance ? (
                        <div className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                            <h4 className="text-sm font-semibold text-primary">Estudiantes que asistieron</h4>
                            <p className="mt-1 text-xs text-tertiary">
                                Marca a los estudiantes que asistieron. Los cambios se guardan al confirmar.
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
                                                    onChange={(sel) =>
                                                        setAttendance((prev) => ({ ...prev, [p.studentId]: sel }))
                                                    }
                                                    className="flex shrink-0 cursor-pointer items-center justify-center rounded-md p-2 outline-hidden ring-focus ring-offset-2 ring-offset-primary data-[focus-visible]:outline-2 data-[focus-visible]:outline-offset-2 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
                                                    aria-label={
                                                        checked
                                                            ? `Marcar ausente a ${p.label}`
                                                            : `Marcar asistente a ${p.label}`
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
                    <div>
                        <label htmlFor="admin-class-notes-dictada" className="mb-1 block text-sm font-medium text-primary">
                            Notas (opcional)
                        </label>
                        <textarea
                            id="admin-class-notes-dictada"
                            rows={3}
                            maxLength={500}
                            value={notes}
                            disabled={submitting}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Observaciones sobre la sesión"
                            className="w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none ring-focus ring-offset-2 ring-offset-primary focus:border-brand focus:ring-2 disabled:opacity-60"
                        />
                    </div>
                    <Button type="button" color="primary" isLoading={submitting} onClick={() => void handleDictadaSubmit()}>
                        Confirmar clase dictada
                    </Button>
                </div>
            ) : null}

            {decision === "no_dictada" ? (
                <div className="mt-4 flex flex-col gap-3">
                    <p className="text-xs text-tertiary">Elige qué ocurre con la clase no dictada.</p>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            size="sm"
                            color={noDictadaBranch === "reprogramar" ? "primary" : "secondary"}
                            isDisabled={submitting}
                            onClick={() => setNoDictadaBranch("reprogramar")}
                        >
                            Reprogramar
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            color={noDictadaBranch === "cancelada" ? "primary-destructive" : "secondary"}
                            isDisabled={submitting}
                            onClick={() => setNoDictadaBranch("cancelada")}
                        >
                            Cancelada (sin reembolso)
                        </Button>
                    </div>
                    {noDictadaBranch === "reprogramar" ? (
                        <div className="rounded-lg border border-secondary bg-primary_alt p-3">
                            <p className="text-sm text-secondary">
                                Se abrirá el calendario para elegir una nueva fecha. El resto de datos del evento se conservan.
                            </p>
                            <Button
                                type="button"
                                className="mt-3"
                                color="primary"
                                isLoading={submitting}
                                onClick={() => void handleStartReschedule()}
                            >
                                Elegir nueva fecha
                            </Button>
                        </div>
                    ) : null}
                    {noDictadaBranch === "cancelada" ? (
                        <div className="rounded-lg border border-utility-red-200 bg-primary_alt p-3">
                            <p className="text-sm font-medium text-primary">Cancelación administrativa</p>
                            <p className="mt-2 text-sm text-secondary">
                                En este paso no se reprograma la clase. El pago ya realizado no tendrá reembolso. Más adelante
                                puedes reabrir la clase desde el detalle si necesitas corregir o reprogramar.
                            </p>
                            <Button
                                type="button"
                                className="mt-3"
                                color="primary-destructive"
                                isDisabled={submitting}
                                onClick={() => setCancelModalOpen(true)}
                            >
                                Registrar cancelación
                            </Button>
                        </div>
                    ) : null}
                </div>
            ) : null}

            {submitErr ? <p className="mt-2 text-sm text-utility-red-700">{submitErr}</p> : null}

            <ReasonModal
                open={cancelModalOpen}
                onOpenChange={setCancelModalOpen}
                title="Cancelar clase (sin reembolso)"
                description="Indica el motivo. El pago ya cobrado no se reembolsa. Podrás reabrir la clase más adelante si hace falta."
                confirmLabel="Confirmar cancelación"
                isLoading={submitting}
                onConfirm={async (reason) => {
                    setSubmitting(true);
                    setSubmitErr(null);
                    try {
                        const next = await applyTransition({ action: "admin_set", to: "cancelled", reason });
                        if (next) {
                            setCancelModalOpen(false);
                            setDecision(null);
                            setNoDictadaBranch(null);
                        }
                    } finally {
                        setSubmitting(false);
                    }
                }}
            />

            <RescheduleClassDateDialog
                open={rescheduleOpen}
                onOpenChange={(o) => {
                    setRescheduleOpen(o);
                    if (!o) {
                        setRescheduleCls(null);
                    }
                }}
                cls={rescheduleCls ?? cls}
                onSaved={onRescheduleSaved}
            />
        </div>
    );
}

interface DecisionTileProps {
    label: string;
    tone: "success" | "danger";
    selected: boolean;
    disabled: boolean;
    onClick: () => void;
}

function DecisionTile({ label, tone, selected, disabled, onClick }: DecisionTileProps) {
    const toneSelected =
        tone === "success"
            ? "border-utility-green-600 bg-utility-green-50 text-utility-green-700"
            : "border-utility-red-600 bg-utility-red-50 text-utility-red-700";
    const toneIdle =
        tone === "success"
            ? "border-secondary bg-utility-green-50/40 text-secondary hover:border-utility-green-200 hover:text-utility-green-700"
            : "border-secondary bg-utility-red-50/40 text-secondary hover:border-utility-red-200 hover:text-utility-red-700";

    return (
        <button
            type="button"
            disabled={disabled}
            aria-pressed={selected}
            onClick={onClick}
            className={cx(
                "flex flex-col items-center justify-center gap-2 rounded-xl border-2 px-3 py-5 text-sm font-semibold transition outline-hidden ring-focus ring-offset-2 ring-offset-primary focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60",
                selected ? toneSelected : toneIdle,
            )}
        >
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
        </button>
    );
}
