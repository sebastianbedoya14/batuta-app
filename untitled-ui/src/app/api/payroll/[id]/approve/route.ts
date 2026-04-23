import { NextResponse } from "next/server";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { payrollApproveBodySchema } from "@/lib/validation/payroll";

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

    const parsed = payrollApproveBodySchema.safeParse(body);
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
    if (existing.status !== "pending") {
        return NextResponse.json(
            { error: `La liquidación ya está en estado "${existing.status}"` },
            { status: 409 },
        );
    }

    const update: Record<string, unknown> = {
        status: "approved",
        approved_by: session.userId,
    };
    if (parsed.data.notes !== undefined) {
        update.notes = parsed.data.notes;
    }

    const { error: upErr } = await session.supabase.from("teacher_payroll").update(update).eq("id", payrollId);
    if (upErr) {
        return NextResponse.json({ error: upErr.message }, { status: 500 });
    }

    // Lookup del período para enriquecer la notificación (best-effort).
    const { data: periodRow } = await session.supabase
        .from("payroll_periods")
        .select("period_start, period_end")
        .eq("id", existing.period_id)
        .maybeSingle<PeriodRow>();

    const periodLabel = periodRow ? `${periodRow.period_start} a ${periodRow.period_end}` : "el período";

    // Notificación in-app al profesor: liquidación reconocida, el pago se registra en un paso posterior.
    await session.supabase.from("notifications").insert({
        user_id: existing.teacher_id,
        type: "payroll_approved",
        title: "Tu liquidación fue aprobada",
        body: `Tu liquidación por ${existing.total_classes} clases (${existing.gross_amount}) para ${periodLabel} fue aprobada. El pago se registrará una vez efectuado.`,
        channel: "in_app",
        status: "sent",
        sent_at: new Date().toISOString(),
        metadata: {
            payroll_id: payrollId,
            period_id: existing.period_id,
            gross_amount: existing.gross_amount,
            total_classes: existing.total_classes,
        },
    });

    return NextResponse.json({ payrollId, status: "approved" });
}
