import { z } from "zod";

const isoDate = z
    .string()
    .min(1)
    .refine((s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)), {
        message: "Fecha inválida (esperado YYYY-MM-DD)",
    });

export const payrollCalculateBodySchema = z
    .object({
        periodStart: isoDate,
        periodEnd: isoDate,
    })
    .superRefine((val, ctx) => {
        if (Date.parse(val.periodEnd) < Date.parse(val.periodStart)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "periodEnd debe ser posterior o igual a periodStart",
                path: ["periodEnd"],
            });
        }
    });

export type PayrollCalculateBody = z.infer<typeof payrollCalculateBodySchema>;

export const payrollApproveBodySchema = z
    .object({
        notes: z.string().trim().max(2000).optional(),
    })
    .partial();

export type PayrollApproveBody = z.infer<typeof payrollApproveBodySchema>;

export const payrollRecordPaymentBodySchema = z.object({
    paidAt: isoDate,
    paymentMethod: z.string().trim().max(50).optional(),
    paymentReference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(2000).optional(),
});

export type PayrollRecordPaymentBody = z.infer<typeof payrollRecordPaymentBodySchema>;
