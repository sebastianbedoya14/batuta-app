import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { PayrollCalculateForm } from "./payroll-calculate-form";
import { PayrollApproveButton } from "./payroll-approve-button";
import { PayrollRecordPaymentButton } from "./payroll-record-payment-button";

interface PeriodRow {
    id: string;
    period_start: string;
    period_end: string;
    status: string;
    created_at: string;
}

interface PayrollRowWithTeacher {
    id: string;
    period_id: string;
    teacher_id: string;
    total_classes: number;
    gross_amount: number;
    status: string;
    teacher: { full_name: string; email: string } | null;
}

function statusBadge(status: string): string {
    switch (status) {
        case "open":
            return "bg-utility-blue-50 text-utility-blue-700";
        case "closed":
            return "bg-utility-gray-100 text-utility-gray-700";
        case "approved":
            return "bg-utility-green-50 text-utility-green-700";
        case "paid":
            return "bg-utility-green-100 text-utility-green-700";
        case "pending":
            return "bg-utility-yellow-50 text-utility-yellow-700";
        default:
            return "bg-utility-gray-100 text-utility-gray-700";
    }
}

function payrollStatusLabel(status: string): string {
    switch (status) {
        case "pending":
            return "Pendiente de aprobación";
        case "approved":
            return "Aprobada · pago pendiente";
        case "paid":
            return "Pagada";
        default:
            return status;
    }
}

export default async function AdminPayrollPage() {
    await requireRole("admin");
    const supabase = await createSupabaseServerClient();

    const { data: periods, error: periodsErr } = await supabase
        .from("payroll_periods")
        .select("id, period_start, period_end, status, created_at")
        .order("period_start", { ascending: false })
        .limit(24)
        .returns<PeriodRow[]>();

    const { data: payrolls, error: payrollsErr } = await supabase
        .from("teacher_payroll")
        .select(
            "id, period_id, teacher_id, total_classes, gross_amount, status, teacher:users!teacher_payroll_teacher_id_fkey(full_name, email)",
        )
        .order("teacher_id", { ascending: true })
        .returns<PayrollRowWithTeacher[]>();

    const byPeriod = new Map<string, PayrollRowWithTeacher[]>();
    for (const p of payrolls ?? []) {
        const list = byPeriod.get(p.period_id) ?? [];
        list.push(p);
        byPeriod.set(p.period_id, list);
    }

    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-1">
                <h1 className="text-display-xs font-semibold text-primary">Nómina</h1>
                <p className="text-sm text-tertiary">
                    Liquidaciones quincenales por profesor. La generación es manual o automática vía cron en los días 1
                    y 16 de cada mes.
                </p>
                {periodsErr ? (
                    <p className="text-sm text-utility-red-700">No se pudieron cargar períodos: {periodsErr.message}</p>
                ) : null}
                {payrollsErr ? (
                    <p className="text-sm text-utility-red-700">
                        No se pudieron cargar liquidaciones: {payrollsErr.message}
                    </p>
                ) : null}
            </div>

            <PayrollCalculateForm />

            <section className="flex flex-col gap-6">
                {(periods ?? []).length === 0 ? (
                    <p className="text-sm text-secondary">Aún no hay períodos calculados.</p>
                ) : null}
                {(periods ?? []).map((period) => {
                    const rows = byPeriod.get(period.id) ?? [];
                    const sumBy = (st: string) =>
                        rows.filter((r) => r.status === st).reduce((acc, r) => acc + Number(r.gross_amount ?? 0), 0);
                    const totalPending = sumBy("pending");
                    const totalApproved = sumBy("approved");
                    const totalPaid = sumBy("paid");
                    return (
                        <article
                            key={period.id}
                            className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4 shadow-xs"
                        >
                            <header className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2">
                                    <h2 className="text-base font-semibold text-primary">
                                        {period.period_start} → {period.period_end}
                                    </h2>
                                    <span
                                        className={`rounded-md px-2 py-0.5 text-xs font-medium ${statusBadge(period.status)}`}
                                    >
                                        {period.status}
                                    </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-tertiary">
                                    <span>{rows.length} profesores</span>
                                    <span>
                                        Por aprobar{" "}
                                        <span className="font-semibold text-primary">{totalPending.toFixed(2)}</span>
                                    </span>
                                    <span>
                                        Por pagar{" "}
                                        <span className="font-semibold text-primary">{totalApproved.toFixed(2)}</span>
                                    </span>
                                    <span>
                                        Pagado{" "}
                                        <span className="font-semibold text-primary">{totalPaid.toFixed(2)}</span>
                                    </span>
                                </div>
                            </header>

                            {rows.length === 0 ? (
                                <p className="text-sm text-secondary">Sin liquidaciones para este período.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[36rem] text-left text-sm">
                                        <thead>
                                            <tr className="border-b border-secondary text-quaternary">
                                                <th className="pb-2 pr-4 font-medium">Profesor</th>
                                                <th className="pb-2 pr-4 font-medium">Clases</th>
                                                <th className="pb-2 pr-4 font-medium">Monto liquidación</th>
                                                <th className="pb-2 pr-4 font-medium">Estado</th>
                                                <th className="pb-2 font-medium" />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map((r) => (
                                                <tr key={r.id} className="border-b border-secondary last:border-0">
                                                    <td className="py-3 pr-4">
                                                        <div className="font-medium text-primary">
                                                            {r.teacher?.full_name ?? r.teacher_id}
                                                        </div>
                                                        <div className="text-xs text-tertiary">
                                                            {r.teacher?.email ?? ""}
                                                        </div>
                                                    </td>
                                                    <td className="py-3 pr-4 text-secondary">{r.total_classes}</td>
                                                    <td className="py-3 pr-4 font-medium text-primary">
                                                        {Number(r.gross_amount ?? 0).toFixed(2)}
                                                    </td>
                                                    <td className="py-3 pr-4">
                                                        <span
                                                            className={`rounded-md px-2 py-0.5 text-xs font-medium ${statusBadge(r.status)}`}
                                                        >
                                                            {payrollStatusLabel(r.status)}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            <Link
                                                                href={`/admin/payroll/${r.id}`}
                                                                className="text-xs font-medium text-brand-secondary underline"
                                                            >
                                                                Ver detalle
                                                            </Link>
                                                            {r.status === "pending" ? (
                                                                <PayrollApproveButton payrollId={r.id} />
                                                            ) : null}
                                                            {r.status === "approved" ? (
                                                                <PayrollRecordPaymentButton payrollId={r.id} />
                                                            ) : null}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </article>
                    );
                })}
            </section>
        </div>
    );
}
