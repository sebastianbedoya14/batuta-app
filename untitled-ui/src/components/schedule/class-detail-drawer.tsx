"use client";

import { useEffect, useState } from "react";
import { DialogTrigger, Popover, Dialog as AriaDialog } from "react-aria-components";
import { Button } from "@/components/base/buttons/button";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { AdminClassManagementCard } from "@/components/schedule/admin-class-management-card";
import { ClassConfirmationCard } from "@/components/schedule/class-confirmation-card";
import { ClassLifecycleActions } from "@/components/schedule/class-lifecycle-actions";
import { ClassStatusBadge } from "@/components/shared/ClassStatusBadge";
import { GroupAttendancePanel } from "@/components/schedule/group-attendance-panel";
import { postClassTransition } from "@/lib/schedule/class-transition-client";
import { cx } from "@/utils/cx";
import type { ScheduledClass, UserRole } from "@/types/business";

/**
 * Clase no realizada: no corresponde panel de asistencia. El motivo del profesor
 * vive en `cancellationReason` (p. ej. `teacher_cancel` en RPC).
 *
 * - `not_completed`: no hubo clase completada (p. ej. no_show u otros flujos).
 * - `cancelled` + motivo: p. ej. grupal marcada “No dictada” por el profesor.
 * - `pending_resolution` + motivo: p. ej. individual “No dictada” (reprogramación).
 */
function canReviseClosedClassOutcome(cls: ScheduledClass): boolean {
    return ["completed", "cancelled", "pending_resolution", "not_completed"].includes(cls.status);
}

function isClassNotHeldForAttendance(cls: ScheduledClass): boolean {
    if (cls.status === "not_completed") {
        return true;
    }
    const reason = cls.cancellationReason?.trim();
    if (cls.status === "cancelled" && reason) {
        return true;
    }
    if (cls.status === "pending_resolution" && reason) {
        return true;
    }
    return false;
}

export interface ClassDetailDrawerProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    class: ScheduledClass | null;
    allowManagement: boolean;
    onEdit: () => void;
    onDeleted: () => void;
    viewerRole?: UserRole;
    viewerUserId?: string;
    /** Tras transiciones de ciclo de vida o PATCH, mantener el drawer al día. */
    onClassUpdated?: (c: ScheduledClass) => void;
}

export function ClassDetailDrawer({
    open,
    onOpenChange,
    class: cls,
    allowManagement,
    onEdit,
    onDeleted,
    viewerRole,
    viewerUserId,
    onClassUpdated,
}: ClassDetailDrawerProps) {
    const [adminManagementMode, setAdminManagementMode] = useState(false);
    const [reopenBusy, setReopenBusy] = useState(false);
    const [reopenErr, setReopenErr] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteErr, setDeleteErr] = useState<string | null>(null);

    const canDeleteClass = allowManagement && cls?.status === "scheduled";
    const canEditClassFields =
        allowManagement &&
        viewerRole === "admin" &&
        !!cls &&
        (cls.status === "scheduled" || cls.status === "pending_resolution");

    const showAdminManagementEntry =
        allowManagement &&
        viewerRole === "admin" &&
        !!cls &&
        (cls.status === "scheduled" || cls.status === "pending_resolution");

    const canAdminReopenCancelled = allowManagement && viewerRole === "admin" && cls?.status === "cancelled";

    const showAttendanceSection =
        !!cls && (cls.isGroup ? cls.serviceCategory?.format === "group" : Boolean(cls.studentId));

    const canUseAttendanceEditor =
        !!cls &&
        !!viewerRole &&
        viewerUserId !== undefined &&
        (viewerRole === "admin" ||
            (viewerRole === "teacher" && cls.teacherId === viewerUserId) ||
            (viewerRole === "student" &&
                (cls.isGroup
                    ? (cls.enrollments ?? []).some((e) => e.isActive && e.studentId === viewerUserId)
                    : cls.studentId === viewerUserId)));

    const canEditAttendanceBase = Boolean(showAttendanceSection && canUseAttendanceEditor);
    /** Solo profesor: admin gestiona con “Gestionar clase”; estudiante no ve asistencia aquí (solo el estado de la clase tras cierre del profesor). */
    const canEditAttendance = canEditAttendanceBase;

    /**
     * Nuevo flujo "Confirmar clase" para profesores cuando la clase está programada.
     * Reemplaza el panel de asistencia y las acciones de ciclo de vida por una UX
     * unificada (Dictada / No dictada + descripción + footer Cancelar/Confirmar).
     */
    const showTeacherConfirmation =
        !!cls &&
        viewerRole === "teacher" &&
        viewerUserId !== undefined &&
        cls.teacherId === viewerUserId &&
        cls.status === "scheduled";

    const showPostCloseOutcomeEdit =
        !!cls &&
        canReviseClosedClassOutcome(cls) &&
        ((viewerRole === "teacher" && viewerUserId !== undefined && cls.teacherId === viewerUserId) ||
            (allowManagement && viewerRole === "admin"));

    const postCloseOutcomeActor =
        allowManagement && viewerRole === "admin" ? ("admin" as const) : ("teacher" as const);

    useEffect(() => {
        if (!open) {
            setAdminManagementMode(false);
            setReopenErr(null);
            setDeleteErr(null);
        }
    }, [open]);

    useEffect(() => {
        setAdminManagementMode(false);
        setReopenErr(null);
    }, [cls?.id]);

    const handleDelete = async () => {
        if (!cls) {
            return;
        }
        setDeleting(true);
        setDeleteErr(null);
        try {
            const res = await fetch(`/api/classes/${cls.id}`, { method: "DELETE" });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) {
                setDeleteErr(json.error ?? "No se pudo eliminar");
                return;
            }
            onOpenChange(false);
            onDeleted();
        } catch {
            setDeleteErr("Error de red");
        } finally {
            setDeleting(false);
        }
    };

    const handleReopenCancelled = async () => {
        if (!cls) {
            return;
        }
        setReopenBusy(true);
        setReopenErr(null);
        const r = await postClassTransition(cls.id, { action: "admin_set", to: "scheduled" });
        setReopenBusy(false);
        if (!r.success) {
            setReopenErr(r.error);
            return;
        }
        if (r.class) {
            (onClassUpdated ?? ((_c: ScheduledClass) => {}))(r.class);
        }
    };

    if (!open || !cls) {
        return null;
    }

    const showStaticNotHeldReason = isClassNotHeldForAttendance(cls) && !showPostCloseOutcomeEdit;

    const when = new Date(cls.scheduledAt).toLocaleString("es", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });

    const noopClass = (_c: ScheduledClass) => {
        /* parent may omit; lifecycle still runs server-side */
    };

    return (
        <ModalOverlay
            isOpen={open}
            onOpenChange={(v) => {
                setDeleteErr(null);
                onOpenChange(v);
            }}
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
                        "max-h-full w-full max-w-md align-middle outline-hidden max-sm:overflow-y-auto max-sm:rounded-xl",
                        state.isEntering && "duration-300 ease-out animate-in zoom-in-95",
                        state.isExiting && "duration-200 ease-in animate-out zoom-out-95",
                    )
                }
            >
                <Dialog className="flex w-full flex-col items-stretch rounded-xl bg-primary p-6 shadow-xl ring-1 ring-secondary outline-hidden">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-semibold text-primary">Detalle de clase</h2>
                            <p className="mt-1 text-sm text-tertiary">{when}</p>
                        </div>
                        <ClassStatusBadge status={cls.status} />
                    </div>

                    <dl className="mt-4 w-full space-y-2 text-sm">
                        <div>
                            <dt className="flex w-full text-quaternary">Categoría</dt>
                            <dd className="font-medium text-primary">{cls.serviceCategory?.name ?? "—"}</dd>
                        </div>
                        <div>
                            <dt className="flex w-full text-quaternary">Profesor</dt>
                            <dd className="font-medium text-primary">{cls.teacher?.fullName ?? "—"}</dd>
                        </div>
                        <div>
                            <dt className="flex w-full text-quaternary">{cls.isGroup ? "Grupo" : "Estudiante"}</dt>
                            <dd className="font-medium text-primary">
                                {cls.isGroup
                                    ? `${cls.enrollments?.filter((e) => e.isActive).length ?? 0} inscritos`
                                    : (cls.student?.fullName ?? "—")}
                            </dd>
                        </div>
                        <div>
                            <dt className="flex w-full text-quaternary">Duración</dt>
                            <dd className="text-secondary">{cls.durationMinutes} min</dd>
                        </div>
                        {cls.location ? (
                            <div>
                                <dt className="flex w-full text-quaternary">Ubicación</dt>
                                <dd className="text-secondary">{cls.location}</dd>
                            </div>
                        ) : null}
                        {cls.notes ? (
                            <div>
                                <dt className="flex w-full text-quaternary">Notas</dt>
                                <dd className="text-secondary">{cls.notes}</dd>
                            </div>
                        ) : null}
                    </dl>

                    {showTeacherConfirmation ? (
                        <ClassConfirmationCard
                            cls={cls}
                            onCancel={() => onOpenChange(false)}
                            onConfirmed={onClassUpdated ?? noopClass}
                        />
                    ) : (
                        <>
                            {canAdminReopenCancelled ? (
                                <div className="mt-4 rounded-xl border border-secondary bg-primary_alt p-4 shadow-xs">
                                    <h3 className="text-sm font-semibold text-primary">Clase cancelada</h3>
                                    <p className="mt-1 text-sm text-secondary">
                                        Puedes volver a marcarla como programada para editarla o reprogramarla (p. ej. nueva
                                        fecha).
                                    </p>
                                    {reopenErr ? <p className="mt-2 text-sm text-utility-red-700">{reopenErr}</p> : null}
                                    <Button
                                        type="button"
                                        className="mt-3"
                                        color="primary"
                                        isDisabled={reopenBusy}
                                        isLoading={reopenBusy}
                                        onClick={() => void handleReopenCancelled()}
                                    >
                                        Reabrir como programada
                                    </Button>
                                </div>
                            ) : null}

                            {showStaticNotHeldReason ? (
                                <div className="mt-4 rounded-xl border border-secondary bg-primary_alt p-4 shadow-xs">
                                    <h3 className="text-sm font-semibold text-primary">Motivo por el que no se dictó</h3>
                                    <p className="mt-2 whitespace-pre-wrap text-sm text-secondary">
                                        {cls.cancellationReason?.trim() || "No se registró motivo."}
                                    </p>
                                </div>
                            ) : null}

                            {showPostCloseOutcomeEdit ? (
                                <ClassConfirmationCard
                                    cls={cls}
                                    flow="post_close"
                                    actor={postCloseOutcomeActor}
                                    onCancel={() => onOpenChange(false)}
                                    onConfirmed={onClassUpdated ?? noopClass}
                                />
                            ) : null}

                            {showAttendanceSection &&
                            !isClassNotHeldForAttendance(cls) &&
                            viewerRole === "teacher" &&
                            !showPostCloseOutcomeEdit ? (
                                <GroupAttendancePanel
                                    cls={cls}
                                    canEdit={canEditAttendance}
                                    viewerRole={viewerRole}
                                    viewerUserId={viewerUserId}
                                />
                            ) : null}

                            {showAdminManagementEntry ? (
                                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-secondary pt-4">
                                    {!adminManagementMode ? (
                                        <Button type="button" color="primary" onClick={() => setAdminManagementMode(true)}>
                                            Gestionar clase
                                        </Button>
                                    ) : (
                                        <Button type="button" color="secondary" onClick={() => setAdminManagementMode(false)}>
                                            Salir de gestión
                                        </Button>
                                    )}
                                </div>
                            ) : null}

                            {adminManagementMode && showAdminManagementEntry ? (
                                <AdminClassManagementCard cls={cls} onClassUpdated={onClassUpdated ?? noopClass} />
                            ) : null}

                            {viewerRole && viewerUserId ? (
                                <ClassLifecycleActions
                                    cls={cls}
                                    viewerRole={viewerRole}
                                    viewerUserId={viewerUserId}
                                    onClassUpdated={onClassUpdated ?? noopClass}
                                />
                            ) : null}
                        </>
                    )}

                    {!showTeacherConfirmation && (canEditClassFields || canDeleteClass) ? (
                        <div className="mt-6 flex flex-col gap-3 border-t border-secondary pt-4">
                            {canEditClassFields ? (
                                <Button type="button" color="secondary" onClick={onEdit}>
                                    Editar datos
                                </Button>
                            ) : null}
                            {canDeleteClass ? (
                                <DialogTrigger>
                                    <Button type="button" color="primary-destructive">
                                        Eliminar clase
                                    </Button>
                                    <Popover
                                        placement="top"
                                        offset={8}
                                        className={({ isEntering, isExiting }) =>
                                            cx(
                                                "z-[60] max-w-sm rounded-xl border border-secondary bg-primary p-4 shadow-xl ring-1 ring-secondary outline-hidden",
                                                isEntering && "duration-150 ease-out animate-in fade-in zoom-in-95",
                                                isExiting && "duration-100 ease-in animate-out fade-out zoom-out-95",
                                            )
                                        }
                                    >
                                        <AriaDialog className="outline-hidden">
                                            <p className="text-sm text-secondary">¿Eliminar esta clase de forma permanente?</p>
                                            {deleteErr ? <p className="mt-2 text-sm text-utility-red-700">{deleteErr}</p> : null}
                                            <div className="mt-3 flex justify-end gap-2">
                                                <Button slot="close" type="button" color="secondary" size="sm">
                                                    Cancelar
                                                </Button>
                                                <Button
                                                    type="button"
                                                    color="primary-destructive"
                                                    size="sm"
                                                    isDisabled={deleting}
                                                    onClick={() => void handleDelete()}
                                                >
                                                    {deleting ? "Eliminando…" : "Sí, eliminar"}
                                                </Button>
                                            </div>
                                        </AriaDialog>
                                    </Popover>
                                </DialogTrigger>
                            ) : null}
                        </div>
                    ) : null}

                    {!showTeacherConfirmation && !showPostCloseOutcomeEdit ? (
                        <div className="mt-4 flex justify-end">
                            <Button type="button" color="secondary" onClick={() => onOpenChange(false)}>
                                Cerrar
                            </Button>
                        </div>
                    ) : null}
                </Dialog>
            </Modal>
        </ModalOverlay>
    );
}
