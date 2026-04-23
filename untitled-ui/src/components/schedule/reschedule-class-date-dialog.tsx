"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { minDatetimeLocalValue, isDatetimeLocalInFuture, patchScheduledClass, rescheduleDatetimePatchPayload } from "@/lib/schedule/reschedule-class-patch";
import { toDatetimeLocalValue } from "@/lib/schedule/date-ranges";
import { scheduleClassPatchFormSchema } from "@/lib/validation/sprint2";
import { cx } from "@/utils/cx";
import type { ScheduledClass } from "@/types/business";

export interface RescheduleClassDateDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    cls: ScheduledClass | null;
    onSaved: (c: ScheduledClass) => void;
}

export function RescheduleClassDateDialog({ open, onOpenChange, cls, onSaved }: RescheduleClassDateDialogProps) {
    const [scheduledAtLocal, setScheduledAtLocal] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    useEffect(() => {
        if (open && cls) {
            setScheduledAtLocal(toDatetimeLocalValue(cls.scheduledAt));
            setErr(null);
        }
    }, [open, cls]);

    if (!cls) {
        return null;
    }

    const minLocal = minDatetimeLocalValue();

    const handleSubmit = async () => {
        setErr(null);
        if (!isDatetimeLocalInFuture(scheduledAtLocal)) {
            setErr("Elige una fecha y hora futuras.");
            return;
        }
        const raw = rescheduleDatetimePatchPayload(scheduledAtLocal);
        const parsed = scheduleClassPatchFormSchema.safeParse(raw);
        if (!parsed.success) {
            setErr(parsed.error.issues.map((i) => i.message).join("; "));
            return;
        }
        setSubmitting(true);
        try {
            const res = await patchScheduledClass(cls.id, parsed.data);
            if (!res.success) {
                setErr(res.error);
                return;
            }
            onSaved(res.class);
            onOpenChange(false);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <ModalOverlay
            isOpen={open}
            onOpenChange={onOpenChange}
            isDismissable
            className={(state) =>
                cx(
                    "fixed inset-0 z-[70] flex min-h-dvh w-full items-end justify-center overflow-y-auto bg-overlay/70 px-4 pt-4 pb-[clamp(16px,8vh,64px)] outline-hidden backdrop-blur-[6px] sm:items-center sm:justify-center sm:p-8",
                    state.isEntering && "duration-300 ease-out animate-in fade-in",
                    state.isExiting && "duration-200 ease-in animate-out fade-out",
                )
            }
        >
            <Modal
                className={(state) =>
                    cx(
                        "max-h-full w-full max-w-md align-middle outline-hidden max-sm:overflow-y-auto max-sm:rounded-xl",
                        state.isEntering && "duration-300 ease-out animate-in zoom-in-95",
                        state.isExiting && "duration-200 ease-in animate-out zoom-out-95",
                    )
                }
            >
                <Dialog className="flex w-full flex-col items-stretch rounded-xl bg-primary p-6 shadow-xl ring-1 ring-secondary outline-hidden">
                    <h2 className="text-lg font-semibold text-primary">Nueva fecha de la clase</h2>
                    <p className="mt-1 text-sm text-tertiary">
                        Profesor, categoría, duración, estudiantes y demás datos se conservan; solo cambia el inicio.
                    </p>
                    <div className="mt-4">
                        <label htmlFor="reschedule-class-datetime" className="mb-1 block text-sm font-medium text-primary">
                            Inicio
                        </label>
                        <input
                            id="reschedule-class-datetime"
                            type="datetime-local"
                            required
                            value={scheduledAtLocal}
                            min={minLocal}
                            onChange={(e) => setScheduledAtLocal(e.target.value)}
                            className="w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none ring-focus ring-offset-2 ring-offset-primary focus:border-brand focus:ring-2"
                        />
                    </div>
                    {err ? <p className="mt-3 text-sm text-utility-red-700">{err}</p> : null}
                    <div className="mt-6 flex justify-end gap-2">
                        <Button type="button" color="secondary" isDisabled={submitting} onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="button" color="primary" isLoading={submitting} onClick={() => void handleSubmit()}>
                            Guardar fecha
                        </Button>
                    </div>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
