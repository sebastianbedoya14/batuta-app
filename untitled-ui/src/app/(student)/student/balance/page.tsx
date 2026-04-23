import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

type PackageRow = {
    id: string;
    total_classes: number;
    used_classes: number;
    paid_amount: string | number;
    paid_at: string | null;
    expires_at: string | null;
    is_active: boolean;
    created_at: string;
};

type StudentProfileRow = {
    billing_model: "package" | "monthly";
};

function formatMoney(value: string | number): string {
    const n = typeof value === "number" ? value : Number.parseFloat(String(value));
    if (Number.isNaN(n)) {
        return String(value);
    }
    return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(n);
}

function formatDate(iso: string | null): string {
    if (!iso) {
        return "—";
    }
    try {
        return new Date(iso).toLocaleDateString("es", { dateStyle: "medium" });
    } catch {
        return iso;
    }
}

export default async function StudentBalancePage() {
    const profile = await requireRole("student");
    const supabase = await createSupabaseServerClient();

    const [{ data: packages, error: pkgErr }, { data: studentProfile }] = await Promise.all([
        supabase
            .from("class_packages")
            .select("id, total_classes, used_classes, paid_amount, paid_at, expires_at, is_active, created_at")
            .eq("student_id", profile.id)
            .order("created_at", { ascending: false })
            .returns<PackageRow[]>(),
        supabase.from("student_profiles").select("billing_model").eq("id", profile.id).maybeSingle<StudentProfileRow>(),
    ]);

    const billingLabel =
        studentProfile?.billing_model === "monthly" ? "Plan mensual (comercial)" : "Paquete de clases (comercial)";

    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-1">
                <h1 className="text-display-xs font-semibold text-primary">Mi saldo</h1>
                <p className="text-sm text-tertiary">
                    Modelo registrado: <span className="font-medium text-secondary">{billingLabel}</span>. Los paquetes
                    activos aparecen abajo; el consumo automático al cerrar clases se documenta en el plan de sprint cuando
                    esté activo.
                </p>
                {pkgErr ? <p className="text-sm text-utility-red-700">No se pudo cargar: {pkgErr.message}</p> : null}
            </div>

            <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                {!packages || packages.length === 0 ? (
                    <p className="text-sm text-secondary">
                        No hay paquetes registrados a tu nombre. Si compraste clases, pide a administración que cargue el
                        paquete en el sistema.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[32rem] text-left text-sm">
                            <thead>
                                <tr className="border-b border-secondary text-quaternary">
                                    <th className="pb-2 pr-4 font-medium">Estado</th>
                                    <th className="pb-2 pr-4 font-medium">Usadas / Total</th>
                                    <th className="pb-2 pr-4 font-medium">Restantes</th>
                                    <th className="pb-2 pr-4 font-medium">Pagado</th>
                                    <th className="pb-2 font-medium">Vence</th>
                                </tr>
                            </thead>
                            <tbody>
                                {packages.map((p) => {
                                    const remaining = Math.max(0, p.total_classes - p.used_classes);
                                    return (
                                        <tr key={p.id} className="border-b border-secondary last:border-0">
                                            <td className="py-3 pr-4 text-secondary">{p.is_active ? "Activo" : "Inactivo"}</td>
                                            <td className="py-3 pr-4 font-medium text-primary">
                                                {p.used_classes} / {p.total_classes}
                                            </td>
                                            <td className="py-3 pr-4 text-secondary">{remaining}</td>
                                            <td className="py-3 pr-4 text-secondary">{formatMoney(p.paid_amount)}</td>
                                            <td className="py-3 text-secondary">{formatDate(p.expires_at)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <p className="text-sm text-tertiary">
                <Link href="/student/schedule" className="font-medium text-brand-secondary underline">
                    Ir a mis clases
                </Link>
            </p>
        </div>
    );
}
