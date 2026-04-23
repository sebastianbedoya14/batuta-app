import { NextResponse } from "next/server";
import { fetchScheduledClassById } from "@/lib/api/fetch-scheduled-class";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { isValidAdminTransition } from "@/lib/schedule/lifecycle";
import { classTransitionBodySchema } from "@/lib/validation/sprint4";
import type { ClassStatus } from "@/types/business";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    const { id: classId } = await context.params;

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = classTransitionBodySchema.safeParse(body);
    if (!parsed.success) {
        const msg = parsed.error.issues.map((e) => e.message).join("; ");
        return NextResponse.json({ error: msg || "Validación fallida" }, { status: 400 });
    }

    const { class: cls, error: loadErr } = await fetchScheduledClassById(session.supabase, classId);
    if (loadErr) {
        return NextResponse.json({ error: loadErr }, { status: 500 });
    }
    if (!cls) {
        return NextResponse.json({ error: "No encontrada" }, { status: 404 });
    }

    const action = parsed.data.action;

    if (
        action === "teacher_complete_individual" ||
        action === "teacher_complete_group" ||
        action === "teacher_cancel" ||
        action === "teacher_patch_event" ||
        action === "teacher_revise_outcome"
    ) {
        if (session.profile.role !== "teacher" || cls.teacherId !== session.userId) {
            return NextResponse.json({ error: "No autorizado" }, { status: 403 });
        }

        if (parsed.data.eventPatch) {
            const p = parsed.data.eventPatch;
            const { error: patchErr } = await session.supabase.rpc("teacher_patch_scheduled_class_event", {
                p_class_id: classId,
                p_scheduled_at: p.scheduledAt ?? null,
                p_duration_minutes: p.durationMinutes ?? null,
                p_location: p.location ?? null,
                p_notes: p.notes ?? null,
                p_cancellation_reason: p.cancellationReason ?? null,
            });
            if (patchErr) {
                const msg = patchErr.message || "No se pudo editar el evento";
                if (msg.includes("invalid_status") || msg.includes("P0001")) {
                    return NextResponse.json({ error: "La clase no permite editarse en este estado" }, { status: 409 });
                }
                if (msg.includes("not_found")) {
                    return NextResponse.json({ error: "No encontrada" }, { status: 404 });
                }
                if (msg.includes("forbidden")) {
                    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
                }
                return NextResponse.json({ error: msg }, { status: 500 });
            }
        }

        if (action === "teacher_patch_event") {
            // Only patch; no lifecycle transition.
        } else if (action === "teacher_revise_outcome") {
            const { error: revErr } = await session.supabase.rpc("teacher_revise_closed_class_outcome", {
                p_class_id: classId,
                p_outcome: parsed.data.outcome,
                p_description: parsed.data.description,
            });
            if (revErr) {
                const msg = revErr.message || "No se pudo guardar los cambios";
                if (msg.includes("reason_required")) {
                    return NextResponse.json({ error: "Indica el motivo (mín. 3 caracteres)" }, { status: 400 });
                }
                if (msg.includes("invalid_status") || msg.includes("invalid_outcome") || msg.includes("P0001")) {
                    return NextResponse.json({ error: "La clase no permite esta edición en su estado actual" }, { status: 409 });
                }
                if (msg.includes("not_found")) {
                    return NextResponse.json({ error: "No encontrada" }, { status: 404 });
                }
                if (msg.includes("forbidden")) {
                    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
                }
                return NextResponse.json({ error: msg }, { status: 500 });
            }
        } else {
            const rpcAction =
                action === "teacher_complete_individual"
                    ? "teacher_complete_individual"
                    : action === "teacher_complete_group"
                      ? "teacher_complete_group"
                      : "teacher_cancel";
            const rpcReason = action === "teacher_cancel" ? parsed.data.reason : null;

            const { error: rpcErr } = await session.supabase.rpc("transition_scheduled_class_by_teacher", {
                p_class_id: classId,
                p_action: rpcAction,
                p_reason: rpcAction === "teacher_cancel" ? rpcReason : "",
            });

            if (rpcErr) {
                const msg = rpcErr.message || "No se pudo actualizar la clase";
                if (msg.includes("invalid_status") || msg.includes("P0001")) {
                    return NextResponse.json({ error: "Estado de la clase no permite esta acción" }, { status: 409 });
                }
                if (msg.includes("reason_required")) {
                    return NextResponse.json({ error: "Indica el motivo (mín. 3 caracteres)" }, { status: 400 });
                }
                if (msg.includes("group_not_allowed")) {
                    return NextResponse.json({ error: "Solo aplica a clases individuales" }, { status: 400 });
                }
                if (msg.includes("group_required")) {
                    return NextResponse.json({ error: "Solo aplica a clases grupales" }, { status: 400 });
                }
                return NextResponse.json({ error: msg }, { status: 500 });
            }
        }
    } else if (action === "admin_revise_class") {
        if (!requireAdmin(session)) {
            return NextResponse.json({ error: "No autorizado" }, { status: 403 });
        }

        if (!["completed", "cancelled", "pending_resolution", "not_completed"].includes(cls.status)) {
            return NextResponse.json({ error: "La clase no permite esta edición en su estado actual" }, { status: 409 });
        }

        const desc = parsed.data.description.trim();
        const meta = parsed.data.eventMeta ?? {};
        const update: Record<string, unknown> = {};

        if (parsed.data.outcome === "dictada") {
            update.status = "completed";
            update.notes = desc.length > 0 ? desc : null;
            update.cancellation_reason = null;
            update.cancelled_by = null;
            update.cancelled_at = null;
        } else if (cls.isGroup) {
            update.status = "cancelled";
            update.cancellation_reason = desc;
            update.cancelled_by = session.userId;
            update.cancelled_at = new Date().toISOString();
        } else {
            update.status = "pending_resolution";
            update.cancellation_reason = desc;
            update.cancelled_by = session.userId;
            update.cancelled_at = new Date().toISOString();
        }

        if (meta.scheduledAt !== undefined) {
            update.scheduled_at = meta.scheduledAt;
        }
        if (meta.durationMinutes !== undefined) {
            update.duration_minutes = meta.durationMinutes;
        }
        if (meta.location !== undefined) {
            update.location = meta.location;
        }

        // A7 — limpieza de attendance_records al pasar a "no dictada".
        // Nota: esta secuencia delete + update no es atómica estricta (no hay BEGIN/COMMIT
        // server-side desde supabase-js). Si el update fallara después del delete, las
        // filas de asistencia ya estarían eliminadas; el outcome final queda inconsistente
        // pero un retry del admin re-ejecuta ambos pasos de forma idempotente.
        if (parsed.data.outcome === "no_dictada") {
            const { error: delErr } = await session.supabase
                .from("attendance_records")
                .delete()
                .eq("class_id", classId);
            if (delErr) {
                return NextResponse.json({ error: delErr.message }, { status: 500 });
            }
        }

        const { error: upErr } = await session.supabase.from("scheduled_classes").update(update).eq("id", classId);

        if (upErr) {
            return NextResponse.json({ error: upErr.message }, { status: 500 });
        }
    } else if (action === "admin_set") {
        if (!requireAdmin(session)) {
            return NextResponse.json({ error: "No autorizado" }, { status: 403 });
        }

        const to = parsed.data.to as ClassStatus;
        if (!isValidAdminTransition(cls.status, to)) {
            return NextResponse.json(
                { error: `Transición no permitida de "${cls.status}" a "${to}"` },
                { status: 409 },
            );
        }

        const update: Record<string, unknown> = { status: to };

        if (to === "cancelled") {
            update.cancelled_by = session.userId;
            update.cancelled_at = new Date().toISOString();
            update.cancellation_reason = parsed.data.reason?.trim() ?? null;
        } else if (to === "scheduled" && cls.status === "pending_resolution") {
            update.cancelled_by = null;
            update.cancelled_at = null;
            update.cancellation_reason = null;
        } else if ((to === "scheduled" || to === "pending_resolution") && cls.status === "cancelled") {
            update.cancelled_by = null;
            update.cancelled_at = null;
            update.cancellation_reason = null;
        }

        const { error: upErr } = await session.supabase.from("scheduled_classes").update(update).eq("id", classId);

        if (upErr) {
            return NextResponse.json({ error: upErr.message }, { status: 500 });
        }
    }

    const { class: nextClass, error: fetchErr } = await fetchScheduledClassById(session.supabase, classId);
    if (fetchErr || !nextClass) {
        return NextResponse.json({ error: fetchErr ?? "Actualizado pero no se pudo leer la clase" }, { status: 500 });
    }

    return NextResponse.json({ class: nextClass });
}
