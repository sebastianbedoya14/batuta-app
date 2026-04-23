import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

interface PayrollWithRels {
    id: string;
    period_id: string;
    total_classes: number;
    gross_amount: number;
    status: string;
    notes: string | null;
    created_at: string;
    paid_at: string | null;
    payment_method: string | null;
    payment_reference: string | null;
    period: { period_start: string; period_end: string; status: string } | null;
    details: { id: string; class_id: string | null; category_name: string; teacher_rate: number }[];
}

function statusBadge(status: string): string {
    switch (status) {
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

function statusLabel(status: string): string {
    switch (status) {
        case "pending":
            return "Pendiente de aprobación";
        case "approved":
            return "Aprobada · pago pendiente";
        case "paid":
            return "Pagado";
        default:
            return status;
    }
}

export default async function TeacherPayrollPage() {
    const profile = await requireRole("teacher");
    const supabase = await createSupabaseServerClient();

    const { data: payrolls, error } = await supabase
        .from("teacher_payroll")
        .select(
            "id, period_id, total_classes, gross_amount, status, notes, created_at, paid_at, payment_method, payment_reference, period:payroll_periods(period_start, period_end, status), details:teacher_payroll_detail(id, class_id, category_name, teacher_rate)",
        )
        .eq("teacher_id", profile.id)
        .order("created_at", { ascending: false })
        .limit(24)
        .returns<PayrollWithRels[]>();

    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-1">
                <h1 className="text-display-xs font-semibold text-primary">Mis liquidaciones</h1>
                <p className="text-sm text-tertiary">
                    Historial de tus liquidaciones quincenales con el detalle de clases dictadas y la tarifa aplicada.
                    El estado indica si la liquidación fue aprobada y si el pago ya fue registrado.
                </p>
                {error ? (
                    <p className="text-sm text-utility-red-700">
                        No se pudieron cargar tus liquidaciones: {error.message}
                    </p>
                ) : null}
            </div>

            {(payrolls ?? []).length === 0 ? (
                <p className="text-sm text-secondary">
                    Aún no tienes liquidaciones. Aparecerán aquí cuando administración cierre un período.
                </p>
            ) : null}

            {(payrolls ?? []).map((p) => {
                const periodLabel = p.period ? `${p.period.period_start} → ${p.period.period_end}` : p.period_id;
                return (
                    <article
                        key={p.id}
                        className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4 shadow-xs"
                    >
                        <header className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <h2 className="text-base font-semibold text-primary">{periodLabel}</h2>
                                <span
                                    className={`rounded-md px-2 py-0.5 text-xs font-medium ${statusBadge(p.status)}`}
                                >
                                    {statusLabel(p.status)}
                                </span>
                            </div>
                            <div className="text-sm text-tertiary">
                                {p.total_classes} clases ·{" "}
                                <span className="font-semibold text-primary">
                                    {Number(p.gross_amount ?? 0).toFixed(2)}
                                </span>
                            </div>
                        </header>

                        {p.status === "paid" && p.paid_at ? (
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-utility-green-50 px-3 py-2 text-sm text-utility-green-700">
                                <span className="font-medium">Pago registrado el {p.paid_at.slice(0, 10)}</span>
                                {p.payment_method ? <span>· Método: {p.payment_method}</span> : null}
                                {p.payment_reference ? <span>· Ref: {p.payment_reference}</span> : null}
                            </div>
                        ) : null}

                        {p.details.length === 0 ? (
                            <p className="text-sm text-secondary">Sin detalle de clases.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[28rem] text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-secondary text-quaternary">
                                            <th className="pb-2 pr-4 font-medium">Categoría</th>
                                            <th className="pb-2 pr-4 font-medium">Clase</th>
                                            <th className="pb-2 font-medium">Tarifa snapshot</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {p.details.map((d) => (
                                            <tr key={d.id} className="border-b border-secondary last:border-0">
                                                <td className="py-3 pr-4 text-primary">{d.category_name}</td>
                                                <td className="py-3 pr-4 font-mono text-xs text-secondary">
                                                    {d.class_id ?? "(clase eliminada)"}
                                                </td>
                                                <td className="py-3 font-medium text-primary">
                                                    {Number(d.teacher_rate ?? 0).toFixed(2)}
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
        </div>
    );
}
