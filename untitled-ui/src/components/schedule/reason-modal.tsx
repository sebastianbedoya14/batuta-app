"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { cx } from "@/utils/cx";

export interface ReasonModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: string;
    confirmLabel?: string;
    isLoading?: boolean;
    onConfirm: (reason: string) => void | Promise<void>;
}

export function ReasonModal({
    open,
    onOpenChange,
    title,
    description,
    confirmLabel = "Confirmar",
    isLoading = false,
    onConfirm,
}: ReasonModalProps) {
    const [text, setText] = useState("");
    const [localErr, setLocalErr] = useState<string | null>(null);

    useEffect(() => {
        if (!open) {
            setText("");
            setLocalErr(null);
        }
    }, [open]);

    const handleSubmit = async () => {
        const t = text.trim();
        if (t.length < 3) {
            setLocalErr("Escribe al menos 3 caracteres.");
            return;
        }
        if (t.length > 500) {
            setLocalErr("Máximo 500 caracteres.");
            return;
        }
        setLocalErr(null);
        await onConfirm(t);
    };

    return (
        <ModalOverlay
            isOpen={open}
            onOpenChange={onOpenChange}
            isDismissable={!isLoading}
            className={(state) =>
                cx(
                    "fixed inset-0 z-[60] flex items-center justify-center bg-overlay/70 p-4 outline-hidden backdrop-blur-[6px]",
                    state.isEntering && "duration-200 ease-out animate-in fade-in",
                    state.isExiting && "duration-150 ease-in animate-out fade-out",
                )
            }
        >
            <Modal
                className={(state) =>
                    cx(
                        "w-full max-w-md outline-hidden",
                        state.isEntering && "duration-200 ease-out animate-in zoom-in-95",
                        state.isExiting && "duration-150 ease-in animate-out zoom-out-95",
                    )
                }
            >
                <Dialog className="rounded-xl bg-primary p-6 shadow-xl ring-1 ring-secondary">
                    <h2 className="text-lg font-semibold text-primary">{title}</h2>
                    {description ? <p className="mt-2 text-sm text-secondary">{description}</p> : null}
                    <label className="mt-4 block text-sm font-medium text-primary" htmlFor="reason-text">
                        Motivo
                    </label>
                    <textarea
                        id="reason-text"
                        className="mt-1 w-full rounded-lg border border-secondary bg-primary px-3 py-2 text-sm text-primary outline-none ring-focus ring-offset-2 ring-offset-primary focus:border-brand focus:ring-2"
                        rows={4}
                        maxLength={500}
                        value={text}
                        disabled={isLoading}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Describe brevemente el motivo…"
                    />
                    <p className="mt-1 text-xs text-quaternary">{text.trim().length}/500</p>
                    {localErr ? <p className="mt-2 text-sm text-utility-red-700">{localErr}</p> : null}
                    <div className="mt-4 flex justify-end gap-2">
                        <Button type="button" color="secondary" isDisabled={isLoading} onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="button" color="primary" isDisabled={isLoading} isLoading={isLoading} onClick={() => void handleSubmit()}>
                            {confirmLabel}
                        </Button>
                    </div>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
