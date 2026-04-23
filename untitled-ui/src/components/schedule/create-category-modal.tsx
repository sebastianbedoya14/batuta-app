"use client";

import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { serviceCategoryCreateFormSchema } from "@/lib/validation/sprint2";
import { cx } from "@/utils/cx";
import type { z } from "zod";

type CreateForm = z.infer<typeof serviceCategoryCreateFormSchema>;

const CREATE_DEFAULTS: CreateForm = {
    name: "",
    format: "individual",
    modality: "in_studio",
    discipline: "",
    studentPrice: 0,
    teacherRate: 0,
};

export interface CreateCategoryModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCreated: () => void;
}

export function CreateCategoryModal({ open, onOpenChange, onCreated }: CreateCategoryModalProps) {
    const form = useForm<CreateForm>({
        resolver: zodResolver(serviceCategoryCreateFormSchema),
        defaultValues: CREATE_DEFAULTS,
    });

    useEffect(() => {
        if (!open) {
            return;
        }
        form.reset(CREATE_DEFAULTS);
        form.clearErrors();
    }, [open, form]);

    const onSubmit = form.handleSubmit(async (data) => {
        form.clearErrors();
        try {
            const res = await fetch("/api/service-categories", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...data,
                    discipline: data.discipline?.trim() ? data.discipline.trim() : null,
                }),
            });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) {
                form.setError("root", { message: json.error ?? "Error al crear" });
                return;
            }
            form.reset(CREATE_DEFAULTS);
            onCreated();
            onOpenChange(false);
        } catch {
            form.setError("root", { message: "Error de red" });
        }
    });

    if (!open) {
        return null;
    }

    const rootErr = form.formState.errors.root?.message;

    return (
        <ModalOverlay
            isOpen={open}
            onOpenChange={onOpenChange}
            isDismissable
            className={(state) =>
                cx(
                    "fixed inset-0 z-50 flex min-h-dvh w-full items-end justify-center overflow-y-auto bg-overlay/70 px-4 pt-4 pb-[clamp(16px,8vh,64px)] outline-hidden backdrop-blur-[6px] sm:items-center sm:justify-center sm:p-8",
                    state.isEntering && "duration-300 ease-out animate-in fade-in",
                    state.isExiting && "duration-200 ease-in animate-out fade-out",
                )
            }
        >
            <Modal
                className={(state) =>
                    cx(
                        "max-h-full w-full max-w-lg align-middle outline-hidden max-sm:overflow-y-auto max-sm:rounded-xl",
                        state.isEntering && "duration-300 ease-out animate-in zoom-in-95",
                        state.isExiting && "duration-200 ease-in animate-out zoom-out-95",
                    )
                }
            >
                <Dialog className="flex w-full flex-col rounded-xl bg-primary p-6 shadow-xl ring-1 ring-secondary outline-hidden">
                    <h2 className="text-lg font-semibold text-primary">Nueva categoría</h2>
                    <p className="mt-1 text-sm text-tertiary">Completa los datos para crear una categoría de servicio.</p>

                    {rootErr ? <p className="mt-3 text-sm text-utility-red-700">{rootErr}</p> : null}

                    <form onSubmit={onSubmit} className="mt-4 flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Controller
                                name="name"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Input
                                        label="Nombre"
                                        isRequired
                                        value={field.value}
                                        onChange={field.onChange}
                                        onBlur={field.onBlur}
                                        name={field.name}
                                        ref={field.ref}
                                        isInvalid={!!fieldState.error}
                                        hint={fieldState.error?.message}
                                    />
                                )}
                            />
                            <NativeSelect
                                label="Formato"
                                options={[
                                    { label: "Individual", value: "individual" },
                                    { label: "Grupal", value: "group" },
                                ]}
                                {...form.register("format")}
                            />
                            <NativeSelect
                                label="Modalidad"
                                options={[
                                    { label: "En sede", value: "in_studio" },
                                    { label: "A domicilio", value: "at_home" },
                                ]}
                                {...form.register("modality")}
                            />
                            <Controller
                                name="discipline"
                                control={form.control}
                                render={({ field }) => (
                                    <Input
                                        label="Disciplina (opcional)"
                                        value={field.value ?? ""}
                                        onChange={field.onChange}
                                        onBlur={field.onBlur}
                                        name={field.name}
                                        ref={field.ref}
                                    />
                                )}
                            />
                            <Controller
                                name="studentPrice"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Input
                                        label="Precio estudiante"
                                        type="number"
                                        isRequired
                                        value={Number.isFinite(field.value) ? String(field.value) : ""}
                                        onChange={(v) => field.onChange(v === "" ? 0 : Number(v))}
                                        onBlur={field.onBlur}
                                        name={field.name}
                                        ref={field.ref}
                                        isInvalid={!!fieldState.error}
                                        hint={fieldState.error?.message}
                                    />
                                )}
                            />
                            <Controller
                                name="teacherRate"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Input
                                        label="Tarifa profesor"
                                        type="number"
                                        isRequired
                                        value={Number.isFinite(field.value) ? String(field.value) : ""}
                                        onChange={(v) => field.onChange(v === "" ? 0 : Number(v))}
                                        onBlur={field.onBlur}
                                        name={field.name}
                                        ref={field.ref}
                                        isInvalid={!!fieldState.error}
                                        hint={fieldState.error?.message}
                                    />
                                )}
                            />
                        </div>

                        <div className="sticky bottom-0 mt-2 flex justify-end gap-2 border-t border-secondary bg-primary pt-3">
                            <Button type="button" color="secondary" onClick={() => onOpenChange(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" color="primary" isDisabled={form.formState.isSubmitting}>
                                {form.formState.isSubmitting ? "Guardando…" : "Crear categoría"}
                            </Button>
                        </div>
                    </form>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
