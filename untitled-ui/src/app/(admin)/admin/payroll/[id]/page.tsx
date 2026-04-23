import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { PayrollApproveButton } from "../payroll-approve-button";
import { PayrollRecordPaymentButton } from "../payroll-record-payment-button";

type RouteContext = { params: Promise<{ id: string }> };

interface PayrollDetailRow {
    id: string;
    class_id: string | null;
    category_name: string;
    teacher_rate: number;
}

interface PayrollWithRels {
    id: string;
    period_id: string;
    teacher_id: string;
    total_classes: number;
    gross_amount: number;
    status: string;
    notes: string | null;
    created_at: string;
    paid_at: string | null;
    payment_method: string | null;
    payment_reference: string | null;
    teacher: { full_name: string; email: string } | null;
    period: { period_start: string; period_end: string; status: string } | null;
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

export default async function AdminPayrollDetailPage({ params }: RouteContext) {
    const { id } = await params;
    await requireRole("admin");
    const supabase = await createSupabaseServerClient();

    const { data: payroll, error: payrollErr } = await supabase
        .from("teacher_payroll")
        .select(
            "id, period_id, teacher_id, total_classes, gross_amount, status, notes, created_at, paid_at, payment_method, payment_reference, teacher:users!teacher_payroll_teacher_id_fkey(full_name, email), period:payroll_periods(period_start, period_end, status)",
        )
        .eq("id", id)
        .maybeSingle<PayrollWithRels>();

    if (payrollErr) {
        return (
            <div className="text-sm text-utility-red-700">No se pudo cargar la liquidación: {payrollErr.message}</div>
        );
    }
    if (!payroll) {
        notFound();
    }

    const { data: details } = await supabase
        .from("teacher_payroll_detail")
        .select("id, class_id, category_name, teacher_rate")
        .eq("payroll_id", id)
        .order("created_at", { ascending: true })
        .returns<PayrollDetailRow[]>();

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-1">
                <Link href="/admin/payroll" className="text-sm text-brand-secondary underline">
                    ← Volver a Nómina
                </Link>
                <h1 className="text-display-xs font-semibold text-primary">
                    Liquidación de {payroll.teacher?.full_name ?? payroll.teacher_id}
                </h1>
                <p className="text-sm text-tertiary">
                    Período {payroll.period?.period_start} → {payroll.period?.period_end} · Estado:{" "}
                    <span className="font-medium text-primary">{payrollStatusLabel(payroll.status)}</span>
                </p>
            </div>

            <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
                    <div>
                        <dt className="text-quaternary">Clases</dt>
                        <dd className="text-base font-semibold text-primary">{payroll.total_classes}</dd>
                    </div>
                    <div>
                        <dt className="text-quaternary">Monto liquidación</dt>
                        <dd className="text-base font-semibold text-primary">
                            {Number(payroll.gross_amount ?? 0).toFixed(2)}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-quaternary">Email</dt>
                        <dd className="text-base text-primary">{payroll.teacher?.email ?? "—"}</dd>
                    </div>
                    <div className="flex items-end justify-end">
                        {payroll.status === "pending" ? <PayrollApproveButton payrollId={payroll.id} /> : null}
                        {payroll.status === "approved" ? <PayrollRecordPaymentButton payrollId={payroll.id} /> : null}
                    </div>
                </dl>
                {payroll.notes ? <p className="mt-3 text-sm text-secondary">Notas: {payroll.notes}</p> : null}
            </section>

            <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                <h2 className="text-base font-semibold text-primary">Pago</h2>
                {payroll.status === "paid" ? (
                    <dl className="mt-3 grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
                        <div>
                            <dt className="text-quaternary">Fecha de pago</dt>
                            <dd className="text-base font-medium text-primary">
                                {payroll.paid_at ? payroll.paid_at.slice(0, 10) : "—"}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-quaternary">Método</dt>
                            <dd className="text-base text-primary">{payroll.payment_method ?? "—"}</dd>
                        </div>
                        <div>
                            <dt className="text-quaternary">Referencia</dt>
                            <dd className="text-base text-primary">{payroll.payment_reference ?? "—"}</dd>
                        </div>
                    </dl>
                ) : (
                    <p className="mt-2 text-sm text-secondary">
                        {payroll.status === "pending"
                            ? "Primero aprueba la liquidación para habilitar el registro de pago."
                            : "La liquidación está aprobada. Registra el pago cuando se efectúe."}
                    </p>
                )}
            </section>

            <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                <h2 className="text-base font-semibold text-primary">Detalle por clase</h2>
                {(details ?? []).length === 0 ? (
                    <p className="mt-2 text-sm text-secondary">Sin detalle de clases.</p>
                ) : (
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full min-w-[28rem] text-left text-sm">
                            <thead>
                                <tr className="border-b border-secondary text-quaternary">
                                    <th className="pb-2 pr-4 font-medium">Clase</th>
                                    <th className="pb-2 pr-4 font-medium">Categoría</th>
                                    <th className="pb-2 font-medium">Tarifa snapshot</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(details ?? []).map((d) => (
                                    <tr key={d.id} className="border-b border-secondary last:border-0">
                                        <td className="py-3 pr-4 font-mono text-xs text-secondary">
                                            {d.class_id ?? "(clase eliminada)"}
                                        </td>
                                        <td className="py-3 pr-4 text-primary">{d.category_name}</td>
                                        <td className="py-3 font-medium text-primary">
                                            {Number(d.teacher_rate ?? 0).toFixed(2)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
