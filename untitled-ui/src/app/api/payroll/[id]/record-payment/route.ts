import { NextResponse } from "next/server";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { payrollRecordPaymentBodySchema } from "@/lib/validation/payroll";

type RouteContext = { params: Promise<{ id: string }> };

interface PayrollRow {
    id: string;
    teacher_id: string;
    status: string;
    gross_amount: number;
    total_classes: number;
    period_id: string;
}

interface PeriodRow {
    period_start: string;
    period_end: string;
}

export async function PATCH(request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }
    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id: payrollId } = await context.params;

    let body: unknown = {};
    try {
        body = await request.json();
    } catch {
        body = {};
    }

    const parsed = payrollRecordPaymentBodySchema.safeParse(body);
    if (!parsed.success) {
        const msg = parsed.error.issues.map((e) => e.message).join("; ");
        return NextResponse.json({ error: msg || "Validación fallida" }, { status: 400 });
    }

    const { data: existing, error: existErr } = await session.supabase
        .from("teacher_payroll")
        .select("id, teacher_id, status, gross_amount, total_classes, period_id")
        .eq("id", payrollId)
        .maybeSingle<PayrollRow>();

    if (existErr) {
        return NextResponse.json({ error: existErr.message }, { status: 500 });
    }
    if (!existing) {
        return NextResponse.json({ error: "Liquidación no encontrada" }, { status: 404 });
    }
    if (existing.status !== "approved") {
        return NextResponse.json(
            {
                error:
                    existing.status === "pending"
                        ? "Primero aprueba la liquidación antes de registrar el pago"
                        : `La liquidación ya está en estado "${existing.status}"`,
            },
            { status: 409 },
        );
    }

    // `paidAt` es una fecha de negocio (YYYY-MM-DD); la normalizamos a 00:00 UTC
    // para persistir en `timestamptz` sin ambigüedades de zona horaria.
    const paidAtIso = `${parsed.data.paidAt}T00:00:00.000Z`;

    const update: Record<string, unknown> = {
        status: "paid",
        paid_at: paidAtIso,
    };
    if (parsed.data.paymentMethod !== undefined) {
        update.payment_method = parsed.data.paymentMethod;
    }
    if (parsed.data.paymentReference !== undefined) {
        update.payment_reference = parsed.data.paymentReference;
    }
    if (parsed.data.notes !== undefined) {
        update.notes = parsed.data.notes;
    }

    const { error: upErr } = await session.supabase.from("teacher_payroll").update(update).eq("id", payrollId);
    if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
    }

    const { data: periodRow } = await session.supabase
        .from("payroll_periods")
        .select("period_start, period_end")
        .eq("id", existing.period_id)
        .maybeSingle<PeriodRow>();

    const periodLabel = periodRow ? `${periodRow.period_start} a ${periodRow.period_end}` : "el período";

    await session.supabase.from("notifications").insert({
        user_id: existing.teacher_id,
        type: "payroll_paid",
        title: "Tu pago fue registrado",
        body: `Registramos el pago de tu liquidación por ${existing.total_classes} clases (${existing.gross_amount}) para ${periodLabel} con fecha ${parsed.data.paidAt}.`,
        channel: "in_app",
        status: "sent",
        sent_at: new Date().toISOString(),
        metadata: {
            payroll_id: payrollId,
            period_id: existing.period_id,
            gross_amount: existing.gross_amount,
            total_classes: existing.total_classes,
            paid_at: paidAtIso,
            payment_method: parsed.data.paymentMethod ?? null,
            payment_reference: parsed.data.paymentReference ?? null,
        },
    });

    return NextResponse.json({ payrollId, status: "paid", paidAt: paidAtIso });
}
