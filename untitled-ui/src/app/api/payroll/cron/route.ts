import { NextResponse } from "next/server";
import { createSupabaseServiceRoleClient } from "@/lib/db/supabase-admin";
import { calculateForPeriod } from "@/lib/business/payroll-calculator";

interface InsertedPeriod {
    id: string;
}

interface InsertedPayroll {
    id: string;
}

/**
 * Calcula el período correspondiente al día actual (UTC):
 * - Día 1 → segunda quincena del mes anterior: [16, último día].
 * - Día 16 → primera quincena del mes actual: [01, 15].
 * - Otros días → null (no se ejecuta).
 *
 * Devuelve fechas en formato YYYY-MM-DD.
 */
function resolvePeriod(now: Date): { periodStart: string; periodEnd: string } | null {
    const day = now.getUTCDate();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const pad = (n: number) => String(n).padStart(2, "0");

    if (day === 1) {
        const prevMonth = month === 0 ? 11 : month - 1;
        const prevYear = month === 0 ? year - 1 : year;
        const lastDay = new Date(Date.UTC(prevYear, prevMonth + 1, 0)).getUTCDate();
        return {
            periodStart: `${prevYear}-${pad(prevMonth + 1)}-16`,
            periodEnd: `${prevYear}-${pad(prevMonth + 1)}-${pad(lastDay)}`,
        };
    }
    if (day === 16) {
        return {
            periodStart: `${year}-${pad(month + 1)}-01`,
            periodEnd: `${year}-${pad(month + 1)}-15`,
        };
    }
    return null;
}

async function runCron(): Promise<NextResponse> {
    const period = resolvePeriod(new Date());
    if (!period) {
        return NextResponse.json({ skipped: true, reason: "Hoy no es día 1 ni 16" });
    }

    const supabase = createSupabaseServiceRoleClient();

    const { data: existing, error: existErr } = await supabase
        .from("payroll_periods")
        .select("id")
        .eq("period_start", period.periodStart)
        .eq("period_end", period.periodEnd)
        .maybeSingle();

    if (existErr) {
        return NextResponse.json({ error: existErr.message }, { status: 500 });
    }
    if (existing) {
        return NextResponse.json({
            skipped: true,
            reason: "Ya existe nómina para ese período",
            periodId: (existing as { id: string }).id,
        });
    }

    const periodStartIso = `${period.periodStart}T00:00:00.000Z`;
    const periodEndIso = `${period.periodEnd}T23:59:59.999Z`;

    const result = await calculateForPeriod({ supabase, periodStartIso, periodEndIso });
    if ("error" in result) {
        return NextResponse.json({ error: result.error }, { status: 500 });
    }

    const { data: periodRow, error: periodErr } = await supabase
        .from("payroll_periods")
        .insert({
            period_start: period.periodStart,
            period_end: period.periodEnd,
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

    const inserted: InsertedPayroll[] = [];
    for (const draft of result.drafts) {
        const { data: payrollRow, error: payrollErr } = await supabase
            .from("teacher_payroll")
            .insert({
                period_id: periodRow.id,
                teacher_id: draft.teacherId,
                total_classes: draft.totalClasses,
                gross_amount: draft.grossAmount,
                status: "pending",
            })
            .select("id")
            .single<InsertedPayroll>();
        if (payrollErr || !payrollRow) {
            return NextResponse.json(
                { error: payrollErr?.message || "No se pudo crear la liquidación", periodId: periodRow.id },
                { status: 500 },
            );
        }
        if (draft.details.length > 0) {
            const { error: detailErr } = await supabase.from("teacher_payroll_detail").insert(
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
                        periodId: periodRow.id,
                        payrollId: payrollRow.id,
                    },
                    { status: 500 },
                );
            }
        }
        inserted.push(payrollRow);
    }

    // Notificar a todos los admins sobre el cálculo automático.
    const { data: admins } = await supabase.from("users").select("id").eq("role", "admin").eq("is_active", true);
    if (admins && admins.length > 0) {
        const sentAt = new Date().toISOString();
        await supabase.from("notifications").insert(
            (admins as { id: string }[]).map((a) => ({
                user_id: a.id,
                type: "payroll_calculated_for_admin",
                title: "Nómina calculada automáticamente",
                body: `Se generaron ${inserted.length} liquidaciones para el período ${period.periodStart} a ${period.periodEnd}.`,
                channel: "in_app",
                status: "sent",
                sent_at: sentAt,
                metadata: {
                    period_id: periodRow.id,
                    period_start: period.periodStart,
                    period_end: period.periodEnd,
                    source: "cron",
                },
            })),
        );
    }

    return NextResponse.json({
        ok: true,
        periodId: periodRow.id,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        liquidations: inserted.length,
    });
}

function isAuthorized(request: Request): boolean {
    const expected = process.env.CRON_SECRET;
    if (!expected) {
        return false;
    }
    const auth = request.headers.get("authorization");
    if (auth === `Bearer ${expected}`) {
        return true;
    }
    const headerSecret = request.headers.get("x-cron-secret");
    return headerSecret === expected;
}

export async function GET(request: Request) {
    if (!isAuthorized(request)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    return runCron();
}

export async function POST(request: Request) {
    if (!isAuthorized(request)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    return runCron();
}
