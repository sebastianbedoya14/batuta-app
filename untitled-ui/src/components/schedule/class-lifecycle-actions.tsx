"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { ReasonModal } from "@/components/schedule/reason-modal";
import type { ScheduledClass, UserRole } from "@/types/business";

export interface ClassLifecycleActionsProps {
    cls: ScheduledClass;
    viewerRole: UserRole;
    viewerUserId: string;
    onClassUpdated: (c: ScheduledClass) => void;
}

export function ClassLifecycleActions({ cls, viewerRole, viewerUserId, onClassUpdated }: ClassLifecycleActionsProps) {
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [teacherCancelOpen, setTeacherCancelOpen] = useState(false);

    const postTransition = useCallback(
        async (body: Record<string, unknown>): Promise<boolean> => {
            setErr(null);
            setLoading(true);
            try {
                const res = await fetch(`/api/classes/${cls.id}/transition`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(body),
                });
                const json = (await res.json()) as { class?: ScheduledClass; error?: string };
                if (!res.ok) {
                    setErr(json.error ?? "No se pudo actualizar");
                    return false;
                }
                if (json.class) {
                    onClassUpdated(json.class);
                }
                return true;
            } catch {
                setErr("Error de red");
                return false;
            } finally {
                setLoading(false);
            }
        },
        [cls.id, onClassUpdated],
    );

    if (viewerRole === "teacher" && cls.teacherId === viewerUserId && cls.status === "scheduled") {
        return (
            <>
                <div className="mt-4 border-t border-secondary pt-4">
                    <h3 className="text-sm font-semibold text-primary">Acciones del profesor</h3>
                    {err ? <p className="mt-2 text-sm text-utility-red-700">{err}</p> : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                        {!cls.isGroup ? (
                            <>
                                <Button
                                    type="button"
                                    size="sm"
                                    color="primary"
                                    isDisabled={loading}
                                    isLoading={loading}
                                    onClick={() => void postTransition({ action: "teacher_complete_individual" })}
                                >
                                    Marcar completada
                                </Button>
                                <Button type="button" size="sm" color="secondary" isDisabled={loading} onClick={() => setTeacherCancelOpen(true)}>
                                    No pude dar la clase
                                </Button>
                            </>
                        ) : (
                            <Button type="button" size="sm" color="secondary" isDisabled={loading} onClick={() => setTeacherCancelOpen(true)}>
                                Cancelar clase grupal
                            </Button>
                        )}
                    </div>
                </div>
                <ReasonModal
                    open={teacherCancelOpen}
                    onOpenChange={setTeacherCancelOpen}
                    title={cls.isGroup ? "Cancelar clase grupal" : "Registrar incidencia"}
                    description="Indica el motivo. La administración será notificada."
                    confirmLabel="Enviar"
                    isLoading={loading}
                    onConfirm={async (reason) => {
                        const ok = await postTransition({ action: "teacher_cancel", reason });
                        if (ok) {
                            setTeacherCancelOpen(false);
                        }
                    }}
                />
            </>
        );
    }

    return null;
}
