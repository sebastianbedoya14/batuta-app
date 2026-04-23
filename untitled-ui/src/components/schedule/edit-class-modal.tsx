"use client";

import { useCallback, useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { toDatetimeLocalValue } from "@/lib/schedule/date-ranges";
import { scheduleClassPatchFormSchema } from "@/lib/validation/sprint2";
import { cx } from "@/utils/cx";
import type { ScheduledClass, ServiceCategory, UserSummary } from "@/types/business";

export interface EditClassModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    class: ScheduledClass | null;
    onSaved: () => void;
}

interface FormValues {
    teacherId: string;
    serviceCategoryId: string;
    scheduledAtLocal: string;
    durationMinutes: number;
    location: string;
    notes: string;
    classType: "regular" | "makeup";
    maxStudents: string;
    studentId: string;
}

export function EditClassModal({ open, onOpenChange, class: initialClass, onSaved }: EditClassModalProps) {
    const [localClass, setLocalClass] = useState<ScheduledClass | null>(null);
    const [teachers, setTeachers] = useState<UserSummary[]>([]);
    const [students, setStudents] = useState<UserSummary[]>([]);
    const [categories, setCategories] = useState<ServiceCategory[]>([]);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [addStudentId, setAddStudentId] = useState("");
    const [enrollBusy, setEnrollBusy] = useState(false);

    const form = useForm<FormValues>({
        defaultValues: {
            teacherId: "",
            serviceCategoryId: "",
            scheduledAtLocal: toDatetimeLocalValue(new Date()),
            durationMinutes: 60,
            location: "",
            notes: "",
            classType: "regular",
            maxStudents: "",
            studentId: "",
        },
    });

    const { register, handleSubmit, reset, control } = form;

    const isGroup = localClass?.isGroup ?? false;

    const resetFromClass = useCallback(
        (c: ScheduledClass) => {
            reset({
                teacherId: c.teacherId,
                serviceCategoryId: c.serviceCategoryId,
                scheduledAtLocal: toDatetimeLocalValue(c.scheduledAt),
                durationMinutes: c.durationMinutes,
                location: c.location ?? "",
                notes: c.notes ?? "",
                classType: c.classType,
                maxStudents: c.maxStudents != null ? String(c.maxStudents) : "",
                studentId: c.studentId ?? "",
            });
        },
        [reset],
    );

    useEffect(() => {
        if (!open || !initialClass) {
            return;
        }

        const snapshot = initialClass;
        setLocalClass(snapshot);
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
                    setCategories(cJson.categories);
                    resetFromClass(snapshot);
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
    }, [open, initialClass, resetFromClass]);

    const activeEnrollments = (localClass?.enrollments ?? []).filter((e) => e.isActive);
    const enrolledIds = new Set(activeEnrollments.map((e) => e.studentId));
    const categoryOptions = categories.filter(
        (c) => c.format === (isGroup ? "group" : "individual") || c.id === localClass?.serviceCategoryId,
    );

    const refreshClassFromResponse = (c: ScheduledClass) => {
        setLocalClass(c);
        resetFromClass(c);
    };

    const addEnrollment = async () => {
        if (!localClass || !addStudentId) {
            return;
        }
        setEnrollBusy(true);
        setSubmitError(null);
        try {
            const res = await fetch(`/api/classes/${localClass.id}/enrollments`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ studentId: addStudentId }),
            });
            const json = (await res.json()) as { error?: string; class?: ScheduledClass };
            if (!res.ok || !json.class) {
                setSubmitError(json.error ?? "Error al inscribir");
                return;
            }
            refreshClassFromResponse(json.class);
            setAddStudentId("");
            onSaved();
        } catch {
            setSubmitError("Error de red");
        } finally {
            setEnrollBusy(false);
        }
    };

    const removeEnrollment = async (studentId: string) => {
        if (!localClass) {
            return;
        }
        setEnrollBusy(true);
        setSubmitError(null);
        try {
            const res = await fetch(`/api/classes/${localClass.id}/enrollments/${studentId}`, { method: "DELETE" });
            const json = (await res.json()) as { error?: string; class?: ScheduledClass };
            if (!res.ok || !json.class) {
                setSubmitError(json.error ?? "Error al quitar inscripción");
                return;
            }
            refreshClassFromResponse(json.class);
            onSaved();
        } catch {
            setSubmitError("Error de red");
        } finally {
            setEnrollBusy(false);
        }
    };

    const onSubmit = handleSubmit(async (data) => {
        if (!localClass) {
            return;
        }
        setSubmitError(null);
        const maxStudentsNum = data.maxStudents.trim() === "" ? null : Number(data.maxStudents);
        const raw = {
            teacherId: data.teacherId,
            studentId: isGroup ? null : data.studentId || null,
            serviceCategoryId: data.serviceCategoryId,
            scheduledAtLocal: data.scheduledAtLocal,
            durationMinutes: data.durationMinutes,
            location: data.location.trim() || null,
            notes: data.notes.trim() || null,
            classType: data.classType,
            parentClassId: localClass.parentClassId,
            maxStudents: maxStudentsNum !== null && !Number.isNaN(maxStudentsNum) ? maxStudentsNum : null,
        };

        const parsed = scheduleClassPatchFormSchema.safeParse(raw);
        if (!parsed.success) {
            setSubmitError(parsed.error.issues.map((i) => i.message).join("; "));
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch(`/api/classes/${localClass.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(parsed.data),
            });
            const json = (await res.json()) as { error?: string; class?: ScheduledClass };
            if (!res.ok || !json.class) {
                setSubmitError(json.error ?? "Error al guardar");
                return;
            }
            refreshClassFromResponse(json.class);
            onSaved();
            onOpenChange(false);
        } catch {
            setSubmitError("Error de red");
        } finally {
            setSubmitting(false);
        }
    });

    if (!open || !localClass) {
        return null;
    }

    const addOptions = students.filter((s) => !enrolledIds.has(s.id));

    return (
        <ModalOverlay
            isOpen={open}
            onOpenChange={onOpenChange}
            isDismissable
            className={(state) =>
                cx(
                    "fixed inset-0 z-[60] flex min-h-dvh w-full items-end justify-center overflow-y-auto bg-overlay/70 px-4 pt-4 pb-[clamp(16px,8vh,64px)] outline-hidden backdrop-blur-[6px] sm:items-center sm:justify-center sm:p-8",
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
                    <h2 className="text-lg font-semibold text-primary">Editar clase</h2>
                    <p className="mt-1 text-sm text-tertiary">
                        {isGroup ? "Clase grupal" : "Clase individual"} — no se puede cambiar el tipo aquí.
                    </p>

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
                                ...categoryOptions.map((c) => ({
                                    label: `${c.name}${c.isActive ? "" : " (inactiva)"} (${c.format === "group" ? "grupal" : "individual"})`,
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

                        {isGroup ? (
                            <>
                                <Controller
                                    name="maxStudents"
                                    control={control}
                                    render={({ field }) => (
                                        <Input
                                            label="Máximo de estudiantes (opcional)"
                                            type="number"
                                            value={field.value}
                                            onChange={field.onChange}
                                            onBlur={field.onBlur}
                                            name={field.name}
                                            ref={field.ref}
                                        />
                                    )}
                                />
                                <div className="rounded-lg border border-secondary p-3">
                                    <p className="text-sm font-medium text-secondary">Inscripciones</p>
                                    <ul className="mt-2 flex flex-col gap-2">
                                        {activeEnrollments.length === 0 ? (
                                            <li className="text-sm text-tertiary">Sin estudiantes inscritos.</li>
                                        ) : (
                                            activeEnrollments.map((e) => (
                                                <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
                                                    <span>{e.student?.fullName ?? e.studentId}</span>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        color="secondary"
                                                        isDisabled={enrollBusy}
                                                        onClick={() => void removeEnrollment(e.studentId)}
                                                    >
                                                        Quitar
                                                    </Button>
                                                </li>
                                            ))
                                        )}
                                    </ul>
                                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                                        <div className="min-w-0 flex-1">
                                            <NativeSelect
                                                label="Añadir estudiante"
                                                options={[
                                                    { label: "Seleccionar…", value: "" },
                                                    ...addOptions.map((s) => ({ label: s.fullName, value: s.id })),
                                                ]}
                                                value={addStudentId}
                                                onChange={(e) => setAddStudentId(e.target.value)}
                                            />
                                        </div>
                                        <Button
                                            type="button"
                                            color="secondary"
                                            isDisabled={enrollBusy || !addStudentId}
                                            onClick={() => void addEnrollment()}
                                        >
                                            Añadir
                                        </Button>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <NativeSelect
                                label="Estudiante"
                                required
                                options={[
                                    { label: "Seleccionar…", value: "" },
                                    ...students.map((s) => ({ label: s.fullName, value: s.id })),
                                ]}
                                {...register("studentId", { required: true })}
                            />
                        )}

                        <div className="sticky bottom-0 mt-2 flex justify-end gap-2 border-t border-secondary bg-primary pt-3">
                            <Button type="button" color="secondary" onClick={() => onOpenChange(false)}>
                                Cancelar
                            </Button>
                            <Button type="submit" color="primary" isDisabled={submitting || !!loadError}>
                                {submitting ? "Guardando…" : "Guardar cambios"}
                            </Button>
                        </div>
                    </form>
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
