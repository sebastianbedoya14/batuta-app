"use client";

import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { toDatetimeLocalValue } from "@/lib/schedule/date-ranges";
import { scheduleClassFormSchema } from "@/lib/validation/sprint2";
import { cx } from "@/utils/cx";
import type { ServiceCategory, UserSummary } from "@/types/business";

export interface NewClassModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onCreated: () => void;
    /** Al abrir, precarga el campo Inicio (p. ej. slot del calendario o medianoche del día). */
    initialScheduledAt?: Date | null;
    initialDurationMinutes?: number;
}

interface FormValues {
    teacherId: string;
    serviceCategoryId: string;
    scheduledAtLocal: string;
    durationMinutes: number;
    location: string;
    notes: string;
    isGroup: boolean;
    studentId: string;
    classType: "regular" | "makeup";
    maxStudents: string;
    enrolledStudentIds: string[];
}

export function NewClassModal({
    open,
    onOpenChange,
    onCreated,
    initialScheduledAt,
    initialDurationMinutes,
}: NewClassModalProps) {
    const [teachers, setTeachers] = useState<UserSummary[]>([]);
    const [students, setStudents] = useState<UserSummary[]>([]);
    const [categories, setCategories] = useState<ServiceCategory[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    const form = useForm<FormValues>({
        defaultValues: {
            teacherId: "",
            serviceCategoryId: "",
            scheduledAtLocal: toDatetimeLocalValue(new Date()),
            durationMinutes: 60,
            location: "",
            notes: "",
            isGroup: false,
            studentId: "",
            classType: "regular",
            maxStudents: "",
            enrolledStudentIds: [],
        },
    });

    const { register, handleSubmit, watch, setValue, reset, control } = form;
    const isGroup = watch("isGroup");

    useEffect(() => {
        if (!open) {
            return;
        }

        let cancelled = false;
        setLoadError(null);

        async function load() {
            try {
                const [tRes, sRes, cRes] = await Promise.all([
                    fetch("/api/users?role=teacher"),
                    fetch("/api/users?role=student"),
                    fetch("/api/service-categories"),
                ]);

                if (!tRes.ok || !sRes.ok || !cRes.ok) {
                    throw new Error("No se pudieron cargar los datos");
                }

                const [tJson, sJson, cJson] = await Promise.all([
                    tRes.json() as Promise<{ users: UserSummary[] }>,
                    sRes.json() as Promise<{ users: UserSummary[] }>,
                    cRes.json() as Promise<{ categories: ServiceCategory[] }>,
                ]);

                if (!cancelled) {
                    setTeachers(tJson.users);
                    setStudents(sJson.users);
                    setCategories(cJson.categories.filter((c) => c.isActive));
                }
            } catch (e) {
                if (!cancelled) {
                    setLoadError(e instanceof Error ? e.message : "Error al cargar");
                }
            }
        }

        void load();
        return () => {
            cancelled = true;
        };
    }, [open]);

    useEffect(() => {
        if (!open) {
            setSubmitError(null);
            reset({
                teacherId: "",
                serviceCategoryId: "",
                scheduledAtLocal: toDatetimeLocalValue(new Date()),
                durationMinutes: 60,
                location: "",
                notes: "",
                isGroup: false,
                studentId: "",
                classType: "regular",
                maxStudents: "",
                enrolledStudentIds: [],
            });
        }
    }, [open, reset]);

    useEffect(() => {
        if (!open) {
            return;
        }
        setValue("scheduledAtLocal", toDatetimeLocalValue(initialScheduledAt ?? new Date()));
        setValue("durationMinutes", initialDurationMinutes ?? 60);
    }, [open, initialScheduledAt, initialDurationMinutes, setValue]);

    const toggleEnrollment = (studentId: string, checked: boolean) => {
        const cur = form.getValues("enrolledStudentIds");
        if (checked) {
            setValue("enrolledStudentIds", [...new Set([...cur, studentId])], { shouldValidate: true });
        } else {
            setValue(
                "enrolledStudentIds",
                cur.filter((id) => id !== studentId),
                { shouldValidate: true },
            );
        }
    };

    const onSubmit = handleSubmit(async (data) => {
        setSubmitError(null);
        const maxStudentsNum = data.maxStudents.trim() === "" ? null : Number(data.maxStudents);
        const raw = {
            teacherId: data.teacherId,
            studentId: data.isGroup ? null : data.studentId || null,
            serviceCategoryId: data.serviceCategoryId,
            scheduledAtLocal: data.scheduledAtLocal,
            durationMinutes: data.durationMinutes,
            location: data.location.trim() || null,
            notes: data.notes.trim() || null,
            isGroup: data.isGroup,
            classType: data.classType,
            parentClassId: null,
            maxStudents: maxStudentsNum !== null && !Number.isNaN(maxStudentsNum) ? maxStudentsNum : null,
            enrolledStudentIds: data.isGroup ? data.enrolledStudentIds : undefined,
        };

        const parsed = scheduleClassFormSchema.safeParse(raw);
        if (!parsed.success) {
            setSubmitError(parsed.error.issues.map((i) => i.message).join("; "));
            return;
        }

        const body = parsed.data;
        setSubmitting(true);
        try {
            const res = await fetch("/api/classes/schedule", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) {
                setSubmitError(json.error ?? "Error al crear");
                return;
            }
            onCreated();
            onOpenChange(false);
        } catch {
            setSubmitError("Error de red");
        } finally {
            setSubmitting(false);
        }
    });

    if (!open) {
        return null;
    }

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
                    <h2 className="text-lg font-semibold text-primary">Nueva clase</h2>
                    <p className="mt-1 text-sm text-tertiary">Completa los datos. La categoría debe coincidir con el tipo individual o grupal.</p>

                    {loadError && <p className="mt-3 text-sm text-utility-red-700">{loadError}</p>}
                    {submitError && <p className="mt-3 text-sm text-utility-red-700">{submitError}</p>}

                    <form onSubmit={onSubmit} className="mt-4 flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1">
                        <NativeSelect
                            label="Profesor"
                            required
                            options={[
                                { label: "Seleccionar…", value: "" },
                                ...teachers.map((t) => ({ label: t.fullName, value: t.id })),
                            ]}
                            {...register("teacherId", { required: true })}
                        />

                        <NativeSelect
                            label="Categoría"
                            required
                            options={[
                                { label: "Seleccionar…", value: "" },
                                ...categories.map((c) => ({
                                    label: `${c.name} (${c.format === "group" ? "grupal" : "individual"})`,
                                    value: c.id,
                                })),
                            ]}
                            {...register("serviceCategoryId", { required: true })}
                        />

                        <Controller
                            name="scheduledAtLocal"
                            control={control}
                            rules={{ required: true }}
                            render={({ field }) => (
                                <Input
                                    label="Inicio"
                                    type="datetime-local"
                                    isRequired
                                    value={field.value}
                                    onChange={field.onChange}
                                    onBlur={field.onBlur}
                                    name={field.name}
                                    ref={field.ref}
                                />
                            )}
                        />

                        <Controller
                            name="durationMinutes"
                            control={control}
                            rules={{ required: true, min: 15, max: 480 }}
                            render={({ field }) => (
                                <Input
                                    label="Duración (minutos)"
                                    type="number"
                                    isRequired
                                    value={Number.isFinite(field.value) ? String(field.value) : ""}
                                    onChange={(v) => field.onChange(v === "" ? 0 : Number(v))}
                                    onBlur={field.onBlur}
                                    name={field.name}
                                    ref={field.ref}
                                />
                            )}
                        />

                        <NativeSelect
                            label="Tipo de clase"
                            options={[
                                { label: "Regular", value: "regular" },
                                { label: "Reposición", value: "makeup" },
                            ]}
                            {...register("classType")}
                        />

                        <Controller
                            name="location"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    label="Ubicación (opcional)"
                                    placeholder="Sede / domicilio"
                                    value={field.value}
                                    onChange={field.onChange}
                                    onBlur={field.onBlur}
                                    name={field.name}
                                    ref={field.ref}
                                />
                            )}
                        />
                        <Controller
                            name="notes"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    label="Notas (opcional)"
                                    value={field.value}
                                    onChange={field.onChange}
                                    onBlur={field.onBlur}
                                    name={field.name}
                                    ref={field.ref}
                                />
                            )}
                        />

                        <div className="flex items-center gap-2">
                            <Checkbox
                                isSelected={isGroup}
                                onChange={(v) => {
                                    if (typeof v === "boolean") {
                                        setValue("isGroup", v);
                                    }
                                }}
                                label="Clase grupal"
                            />
                        </div>

                        {isGroup ? (
                            <>
                                <Controller
                                    name="maxStudents"
                                    control={control}
                                    render={({ field }) => (
                                        <Input
                                            label="Máximo de estudiantes (opcional)"
                                            type="number"
                                            hint="Solo referencia; las inscripciones definen quién asiste."
                                            value={field.value}
                                            onChange={field.onChange}
                                            onBlur={field.onBlur}
                                            name={field.name}
                                            ref={field.ref}
                                        />
                                    )}
                                />
                                <fieldset className="rounded-lg border border-secondary p-3">
                                    <legend className="px-1 text-sm font-medium text-secondary">Estudiantes inscritos</legend>
                                    <div className="mt-2 flex max-h-40 flex-col gap-2 overflow-y-auto">
                                        {students.map((s) => (
                                            <Checkbox
                                                key={s.id}
                                                isSelected={watch("enrolledStudentIds").includes(s.id)}
                                                onChange={(v) => {
                                                    if (typeof v === "boolean") {
                                                        toggleEnrollment(s.id, v);
                                                    }
                                                }}
                                                label={s.fullName}
                                            />
                                        ))}
                                    </div>
                                </fieldset>
                            </>
                        ) : (
                            <NativeSelect
                                label="Estudiante"
                                required
                                options={[
                                    { label: "Seleccionar…", value: "" },
                                    ...students.map((s) => ({ label: s.fullName, value: s.id })),
                                ]}
                                {...register("studentId", { required: !isGroup })}
                            />
                        )}

                        <div className="sticky bottom-0 mt-2 flex justify-end gap-2 border-t border-secondary bg-primary pt-3">
                            <Button type="button" color="secondary" onClick={() => onOpenChange(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" color="primary" isDisabled={submitting || !!loadError}>
                                {submitting ? "Guardando…" : "Crear clase"}
                            </Button>
                        </div>
                    </form>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
