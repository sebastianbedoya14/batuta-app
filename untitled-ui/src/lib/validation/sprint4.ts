import { z } from "zod";

const isoDateTime = z.string().min(1).refine((s) => !Number.isNaN(Date.parse(s)), { message: "Invalid datetime" });

const adminTargetStatusSchema = z.enum([
    "completed",
    "not_completed",
    "pending_resolution",
    "cancelled",
    "scheduled",
]);

const teacherEventPatchSchema = z
    .object({
        scheduledAt: isoDateTime.optional(),
        durationMinutes: z.coerce.number().int().min(15).max(480).optional(),
        location: z.string().max(500).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
        cancellationReason: z.string().trim().min(3).max(500).nullable().optional(),
    })
    .refine((o) => Object.keys(o).length > 0, { message: "Empty patch" });

const adminClosedEventMetaSchema = z
    .object({
        scheduledAt: isoDateTime.optional(),
        durationMinutes: z.coerce.number().int().min(15).max(480).optional(),
        location: z.string().max(500).nullable().optional(),
    })
    .partial();

const classTransitionDiscriminated = z.discriminatedUnion("action", [
    z.object({ action: z.literal("teacher_complete_individual") }),
    z.object({ action: z.literal("teacher_complete_group") }),
    z.object({
        action: z.literal("teacher_cancel"),
        reason: z.string().trim().min(3).max(500),
    }),
    z.object({
        action: z.literal("teacher_patch_event"),
    }),
    z.object({
        action: z.literal("teacher_revise_outcome"),
        outcome: z.enum(["dictada", "no_dictada"]),
        description: z.string().max(2000),
    }),
    z.object({
        action: z.literal("admin_revise_class"),
        outcome: z.enum(["dictada", "no_dictada"]),
        description: z.string().max(2000),
        eventMeta: adminClosedEventMetaSchema.optional(),
    }),
    z.object({
        action: z.literal("admin_set"),
        to: adminTargetStatusSchema,
        reason: z.string().trim().min(3).max(500).optional(),
    }),
]);

export const classTransitionBodySchema = z
    .object({
        /** Optional, only supported for teacher actions (except revise). */
        eventPatch: teacherEventPatchSchema.optional(),
    })
    .and(classTransitionDiscriminated)
    .superRefine((val, ctx) => {
        if (val.action === "admin_set" && val.to === "cancelled") {
            const r = val.reason?.trim() ?? "";
            if (r.length < 3) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "La razón es obligatoria al cancelar (mín. 3 caracteres)",
                    path: ["reason"],
                });
            }
        }

        if (val.action === "admin_set" && val.eventPatch) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "eventPatch no aplica para admin_set",
                path: ["eventPatch"],
            });
        }

        if (val.action === "teacher_patch_event" && !val.eventPatch) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "eventPatch es obligatorio para editar el evento",
                path: ["eventPatch"],
            });
        }

        if (
            (val.action === "teacher_revise_outcome" || val.action === "admin_revise_class") &&
            val.eventPatch
        ) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "eventPatch no aplica para esta acción",
                path: ["eventPatch"],
            });
        }

        if (val.action === "teacher_revise_outcome" && val.outcome === "no_dictada") {
            if (val.description.trim().length < 3) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "El motivo es obligatorio (mín. 3 caracteres)",
                    path: ["description"],
                });
            }
        }

        if (val.action === "admin_revise_class" && val.outcome === "no_dictada") {
            if (val.description.trim().length < 3) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "El motivo es obligatorio (mín. 3 caracteres)",
                    path: ["description"],
                });
            }
        }
    });

export type ClassTransitionBody = z.infer<typeof classTransitionDiscriminated>;
