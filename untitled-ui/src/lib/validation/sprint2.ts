import { z } from "zod";

const isoDateTime = z.string().min(1).refine((s) => !Number.isNaN(Date.parse(s)), { message: "Invalid datetime" });

export const scheduleRangeQuerySchema = z
    .object({
        from: isoDateTime,
        to: isoDateTime,
    })
    .refine((q) => new Date(q.from).getTime() <= new Date(q.to).getTime(), {
        message: "from debe ser anterior o igual a to",
        path: ["from"],
    });

export const usersListQuerySchema = z.object({
    role: z.enum(["admin", "teacher", "student"]).optional(),
});

/** Formulario (react-hook-form + valueAsNumber). */
export const serviceCategoryCreateFormSchema = z.object({
    name: z.string().trim().min(1).max(200),
    format: z.enum(["individual", "group"]),
    modality: z.enum(["in_studio", "at_home"]),
    discipline: z.string().trim().max(200).optional().nullable(),
    studentPrice: z.number().nonnegative().max(99999999.99),
    teacherRate: z.number().nonnegative().max(99999999.99),
});

/** Admin edit form — mismos campos que creación + activa/inactiva. */
export const serviceCategoryEditFormSchema = serviceCategoryCreateFormSchema.extend({
    isActive: z.boolean(),
});

export type ServiceCategoryEditForm = z.infer<typeof serviceCategoryEditFormSchema>;

/** API JSON (cuerpos sin tipar). */
export const serviceCategoryCreateSchema = z.object({
    name: z.string().trim().min(1).max(200),
    format: z.enum(["individual", "group"]),
    modality: z.enum(["in_studio", "at_home"]),
    discipline: z.string().trim().max(200).optional().nullable(),
    studentPrice: z.coerce.number().nonnegative().max(99999999.99),
    teacherRate: z.coerce.number().nonnegative().max(99999999.99),
});

export const serviceCategoryPatchSchema = z
    .object({
        name: z.string().trim().min(1).max(200).optional(),
        format: z.enum(["individual", "group"]).optional(),
        modality: z.enum(["in_studio", "at_home"]).optional(),
        discipline: z.string().trim().max(200).nullable().optional(),
        studentPrice: z.coerce.number().nonnegative().max(99999999.99).optional(),
        teacherRate: z.coerce.number().nonnegative().max(99999999.99).optional(),
        isActive: z.boolean().optional(),
    })
    .refine((o) => Object.keys(o).length > 0, { message: "Empty patch" });

export const scheduleClassBodySchema = z
    .object({
        teacherId: z.string().uuid(),
        studentId: z.string().uuid().optional().nullable(),
        serviceCategoryId: z.string().uuid(),
        scheduledAt: isoDateTime,
        durationMinutes: z.coerce.number().int().min(15).max(480).optional(),
        location: z.string().max(500).optional().nullable(),
        notes: z.string().max(2000).optional().nullable(),
        isGroup: z.boolean().optional(),
        classType: z.enum(["regular", "makeup"]).optional(),
        parentClassId: z.string().uuid().optional().nullable(),
        maxStudents: z.coerce.number().int().min(1).max(100).optional().nullable(),
        enrolledStudentIds: z.array(z.string().uuid()).optional(),
    })
    .superRefine((data, ctx) => {
        const isGroup = data.isGroup === true;
        if (isGroup) {
            if (data.studentId) {
                ctx.addIssue({ code: "custom", message: "Grupal: studentId debe omitirse", path: ["studentId"] });
            }
            const ids = data.enrolledStudentIds ?? [];
            if (ids.length < 1) {
                ctx.addIssue({
                    code: "custom",
                    message: "Grupal: enrolledStudentIds requiere al menos un estudiante",
                    path: ["enrolledStudentIds"],
                });
            }
        } else {
            if (!data.studentId) {
                ctx.addIssue({ code: "custom", message: "Individual: studentId es obligatorio", path: ["studentId"] });
            }
            if (data.enrolledStudentIds && data.enrolledStudentIds.length > 0) {
                ctx.addIssue({
                    code: "custom",
                    message: "Individual: no usar enrolledStudentIds",
                    path: ["enrolledStudentIds"],
                });
            }
        }
    });

export type ScheduleClassBody = z.infer<typeof scheduleClassBodySchema>;

/** Partial update (admin, only while class is `scheduled`). No `isGroup` — cannot flip individual/group via API. */
export const scheduleClassPatchSchema = z
    .object({
        teacherId: z.string().uuid().optional(),
        studentId: z.string().uuid().nullable().optional(),
        serviceCategoryId: z.string().uuid().optional(),
        scheduledAt: isoDateTime.optional(),
        durationMinutes: z.coerce.number().int().min(15).max(480).optional(),
        location: z.string().max(500).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
        classType: z.enum(["regular", "makeup"]).optional(),
        parentClassId: z.string().uuid().nullable().optional(),
        maxStudents: z.coerce.number().int().min(1).max(100).nullable().optional(),
    })
    .refine((o) => Object.keys(o).length > 0, { message: "Empty patch" });

export type ScheduleClassPatch = z.infer<typeof scheduleClassPatchSchema>;

export const classEnrollmentBodySchema = z.object({
    studentId: z.string().uuid(),
});

/** Form sends `datetime-local`; normalizes to ISO before validating `scheduleClassBodySchema`. */
export const scheduleClassFormSchema = z.preprocess((raw) => {
    if (typeof raw !== "object" || raw === null) {
        return raw;
    }
    const o = { ...(raw as Record<string, unknown>) };
    const local = o.scheduledAtLocal;
    delete o.scheduledAtLocal;
    if (typeof local === "string" && local.length > 0) {
        const d = new Date(local);
        if (!Number.isNaN(d.getTime())) {
            o.scheduledAt = d.toISOString();
        }
    }
    return o;
}, scheduleClassBodySchema);

/** Edit form: same datetime-local preprocess as create, then partial patch validation. */
export const scheduleClassPatchFormSchema = z.preprocess((raw) => {
    if (typeof raw !== "object" || raw === null) {
        return raw;
    }
    const o = { ...(raw as Record<string, unknown>) };
    const local = o.scheduledAtLocal;
    delete o.scheduledAtLocal;
    if (typeof local === "string" && local.length > 0) {
        const d = new Date(local);
        if (!Number.isNaN(d.getTime())) {
            o.scheduledAt = d.toISOString();
        }
    }
    return o;
}, scheduleClassPatchSchema);
