import { z } from "zod";

export const attendanceStatusSchema = z.enum(["attended", "absent", "cannot_attend"]);

export const attendanceUpsertBodySchema = z
    .object({
        studentId: z.string().uuid(),
        status: attendanceStatusSchema,
        notes: z.string().max(2000).nullable().optional(),
    })
    .superRefine((val, ctx) => {
        if (val.status === "cannot_attend") {
            const n = (val.notes ?? "").trim();
            if (n.length < 3) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "La razón es obligatoria (mín. 3 caracteres) cuando no puede asistir",
                    path: ["notes"],
                });
            }
        }
    });
