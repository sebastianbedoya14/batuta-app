import { NextResponse } from "next/server";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { calculateForPeriod } from "@/lib/business/payroll-calculator";
import { payrollCalculateBodySchema } from "@/lib/validation/payroll";

interface InsertedPeriod {
    id: string;
}

interface InsertedPayroll {
    id: string;
    teacher_id: string;
    total_classes: number;
    gross_amount: number;
}

export async function POST(request: Request) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }
    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = payrollCalculateBodySchema.safeParse(body);
    if (!parsed.success) {
        const msg = parsed.error.issues.map((e) => e.message).join("; ");
        return NextResponse.json({ error: msg || "Validación fallida" }, { status: 400 });
    }

    const { periodStart, periodEnd } = parsed.data;

    // Idempotencia: rechazar 409 si ya existe un período para ese rango exacto.
    const { data: existing, error: existErr } = await session.supabase
        .from("payroll_periods")
        .select("id")
        .eq("period_start", periodStart)
        .eq("period_end", periodEnd)
        .maybeSingle();

    if (existErr) {
        return NextResponse.json({ error: existErr.message }, { status: 500 });
    }
    if (existing) {
        return NextResponse.json(
            { error: "Ya existe una nómina para ese período", periodId: (existing as { id: string }).id },
            { status: 409 },
        );
    }

    // El rango se interpreta como [periodStart 00:00 UTC, periodEnd 23:59:59.999 UTC].
    const periodStartIso = `${periodStart}T00:00:00.000Z`;
    const periodEndIso = `${periodEnd}T23:59:59.999Z`;

    const result = await calculateForPeriod({
        supabase: session.supabase,
        periodStartIso,
        periodEndIso,
    });
    if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: 500 });
    }

    const { data: periodRow, error: periodErr } = await session.supabase
        .from("payroll_periods")
        .insert({
            period_start: periodStart,
            period_end: periodEnd,
            status: "open",
        })
        .select("id")
        .single<InsertedPeriod>();

    if (periodErr || !periodRow) {
        return NextResponse.json(
            { error: periodErr?.message || "No se pudo crear el período" },
            { status: 500 },
        );
    }

    const periodId = periodRow.id;
    const inserted: InsertedPayroll[] = [];

    for (const draft of result.drafts) {
        const { data: payrollRow, error: payrollErr } = await session.supabase
            .from("teacher_payroll")
            .insert({
                period_id: periodId,
                teacher_id: draft.teacherId,
                total_classes: draft.totalClasses,
                gross_amount: draft.grossAmount,
                status: "pending",
            })
            .select("id, teacher_id, total_classes, gross_amount")
            .single<InsertedPayroll>();

        if (payrollErr || !payrollRow) {
            return NextResponse.json(
                {
                    error: payrollErr?.message || "No se pudo crear la liquidación",
                    partialPeriodId: periodId,
                },
                { status: 500 },
            );
        }

        if (draft.details.length > 0) {
            const { error: detailErr } = await session.supabase.from("teacher_payroll_detail").insert(
                draft.details.map((d) => ({
                    payroll_id: payrollRow.id,
                    class_id: d.classId,
                    category_name: d.categoryName,
                    teacher_rate: d.teacherRate,
                })),
            );
            if (detailErr) {
                return NextResponse.json(
                    {
                        error: detailErr.message,
                        partialPeriodId: periodId,
                        partialPayrollId: payrollRow.id,
                    },
                    { status: 500 },
                );
            }
        }

        inserted.push(payrollRow);
    }

    // Notificación in-app al admin que disparó el cálculo (B6).
    await session.supabase.from("notifications").insert({
        user_id: session.userId,
        type: "payroll_calculated",
        title: "Nómina calculada",
        body: `Se generaron ${inserted.length} liquidaciones para el período ${periodStart} a ${periodEnd}.`,
        channel: "in_app",
        status: "sent",
        sent_at: new Date().toISOString(),
        metadata: { period_id: periodId, period_start: periodStart, period_end: periodEnd },
    });

    return NextResponse.json({
        periodId,
        periodStart,
        periodEnd,
        teacherPayrolls: inserted,
    });
}
