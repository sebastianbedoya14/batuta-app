"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { cx } from "@/utils/cx";

interface PayrollRecordPaymentButtonProps {
    payrollId: string;
    disabled?: boolean;
}

function todayIsoDate(): string {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function PayrollRecordPaymentButton({ payrollId, disabled }: PayrollRecordPaymentButtonProps) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [paidAt, setPaidAt] = useState<string>(todayIsoDate());
    const [paymentMethod, setPaymentMethod] = useState("");
    const [paymentReference, setPaymentReference] = useState("");
    const [notes, setNotes] = useState("");

    useEffect(() => {
        if (!open) {
            setError(null);
            setLoading(false);
            setPaidAt(todayIsoDate());
            setPaymentMethod("");
            setPaymentReference("");
            setNotes("");
        }
    }, [open]);

    const onSubmit = async () => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
            setError("Fecha inválida (esperado YYYY-MM-DD)");
            return;
        }
        setError(null);
        setLoading(true);
        try {
            const body: Record<string, string> = { paidAt };
            if (paymentMethod.trim()) body.paymentMethod = paymentMethod.trim();
            if (paymentReference.trim()) body.paymentReference = paymentReference.trim();
            if (notes.trim()) body.notes = notes.trim();

            const res = await fetch(`/api/payroll/${payrollId}/record-payment`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) {
                setError(json.error ?? "No se pudo registrar el pago");
                setLoading(false);
                return;
            }
            setOpen(false);
            router.refresh();
        } catch {
            setError("Error de red");
            setLoading(false);
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                disabled={disabled}
                className="rounded-md border border-brand-solid bg-brand-solid px-2 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
                Registrar pago
            </button>

            <ModalOverlay
                isOpen={open}
                onOpenChange={setOpen}
                isDismissable={!loading}
                className={(state) =>
                    cx(
                        "fixed inset-0 z-[60] flex min-h-dvh w-full items-end justify-center overflow-y-auto bg-overlay/70 px-4 pt-4 pb-[clamp(16px,8vh,64px)] outline-hidden backdrop-blur-[6px] sm:items-center sm:justify-center sm:p-8",
                        state.isEntering && "duration-200 ease-out animate-in fade-in",
                        state.isExiting && "duration-150 ease-in animate-out fade-out",
                    )
                }
            >
                <Modal
                    className={(state) =>
                        cx(
                            "max-h-full w-full max-w-md align-middle outline-hidden max-sm:overflow-y-auto max-sm:rounded-xl",
                            state.isEntering && "duration-200 ease-out animate-in zoom-in-95",
                            state.isExiting && "duration-150 ease-in animate-out zoom-out-95",
                        )
                    }
                >
                    <Dialog className="max-h-[min(90dvh,720px)] overflow-y-auto rounded-xl bg-primary p-6 shadow-xl ring-1 ring-secondary">
                        <h2 className="text-lg font-semibold text-primary">Registrar pago</h2>
                        <p className="mt-2 text-sm text-secondary">
                            Confirma la fecha en que se efectuó el pago. Opcionalmente agrega método y referencia; estos
                            datos quedarán visibles en el detalle de la liquidación.
                        </p>

                        <div className="mt-4 flex flex-col gap-3">
                            <div>
                                <label className="block text-sm font-medium text-primary" htmlFor="paid-at">
                                    Fecha del pago
                                </label>
                                <input
                                    id="paid-at"
                                    type="date"
                                    value={paidAt}
                                    disabled={loading}
                                    onChange={(e) => setPaidAt(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none focus:border-brand focus:ring-2 ring-focus"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-primary" htmlFor="payment-method">
                                    Método (opcional)
                                </label>
                                <input
                                    id="payment-method"
                                    type="text"
                                    maxLength={50}
                                    value={paymentMethod}
                                    disabled={loading}
                                    onChange={(e) => setPaymentMethod(e.target.value)}
                                    placeholder="Transferencia, efectivo…"
                                    className="mt-1 w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none focus:border-brand focus:ring-2 ring-focus"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-primary" htmlFor="payment-reference">
                                    Referencia (opcional)
                                </label>
                                <input
                                    id="payment-reference"
                                    type="text"
                                    maxLength={120}
                                    value={paymentReference}
                                    disabled={loading}
                                    onChange={(e) => setPaymentReference(e.target.value)}
                                    placeholder="Nº de transacción, comprobante…"
                                    className="mt-1 w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none focus:border-brand focus:ring-2 ring-focus"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-primary" htmlFor="payment-notes">
                                    Notas (opcional)
                                </label>
                                <textarea
                                    id="payment-notes"
                                    rows={3}
                                    maxLength={2000}
                                    value={notes}
                                    disabled={loading}
                                    onChange={(e) => setNotes(e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none focus:border-brand focus:ring-2 ring-focus"
                                />
                            </div>
                        </div>

                        {error ? <p className="mt-3 text-sm text-utility-red-700">{error}</p> : null}

                        <div className="mt-4 flex shrink-0 flex-wrap justify-end gap-2">
                            <Button type="button" color="secondary" isDisabled={loading} onClick={() => setOpen(false)}>
                                Cancelar
                            </Button>
                            <Button
                                type="button"
                                color="primary"
                                isDisabled={loading}
                                isLoading={loading}
                                onClick={() => void onSubmit()}
                            >
                                Registrar pago
                            </Button>
                        </div>
                    </Dialog>
                </Modal>
            </ModalOverlay>
        </>
    );
}
