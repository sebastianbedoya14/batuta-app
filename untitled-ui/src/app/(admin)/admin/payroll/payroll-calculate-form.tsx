"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

function defaultRange(): { start: string; end: string } {
    const now = new Date();
    const day = now.getUTCDate();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    if (day <= 15) {
        // Quincena anterior: 16 → fin del mes anterior.
        const prevMonth = month === 0 ? 11 : month - 1;
        const prevYear = month === 0 ? year - 1 : year;
        const lastDay = new Date(Date.UTC(prevYear, prevMonth + 1, 0)).getUTCDate();
        return {
            start: `${prevYear}-${String(prevMonth + 1).padStart(2, "0")}-16`,
            end: `${prevYear}-${String(prevMonth + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
        };
    }
    // Primera quincena del mes en curso.
    return {
        start: `${year}-${String(month + 1).padStart(2, "0")}-01`,
        end: `${year}-${String(month + 1).padStart(2, "0")}-15`,
    };
}

export function PayrollCalculateForm() {
    const router = useRouter();
    const initial = defaultRange();
    const [periodStart, setPeriodStart] = useState(initial.start);
    const [periodEnd, setPeriodEnd] = useState(initial.end);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    const onSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        setSuccess(null);
        setLoading(true);
        try {
            const res = await fetch("/api/payroll/calculate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ periodStart, periodEnd }),
            });
            const json = (await res.json()) as {
                error?: string;
                periodId?: string;
                teacherPayrolls?: { id: string }[];
            };
            if (!res.ok) {
                setError(json.error ?? "No se pudo calcular la nómina");
                return;
            }
            setSuccess(`Período creado con ${json.teacherPayrolls?.length ?? 0} liquidaciones.`);
            router.refresh();
        } catch {
            setError("Error de red");
        } finally {
            setLoading(false);
        }
    };

    return (
        <form
            onSubmit={onSubmit}
            className="flex flex-col gap-3 rounded-xl border border-secondary bg-primary p-4 shadow-xs"
        >
            <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold text-primary">Calcular nuevo período</h2>
                <p className="text-xs text-tertiary">
                    Suma todas las clases con estado <code>completed</code> dentro del rango y crea liquidaciones por
                    profesor con snapshot de la tarifa.
                </p>
            </div>
            <div className="flex flex-wrap gap-3">
                <label className="flex flex-col text-xs font-medium text-secondary">
                    Inicio
                    <input
                        type="date"
                        required
                        value={periodStart}
                        onChange={(e) => setPeriodStart(e.target.value)}
                        className="mt-1 rounded-md border border-secondary bg-primary px-2 py-1 text-sm text-primary"
                    />
                </label>
                <label className="flex flex-col text-xs font-medium text-secondary">
                    Fin
                    <input
                        type="date"
                        required
                        value={periodEnd}
                        onChange={(e) => setPeriodEnd(e.target.value)}
                        className="mt-1 rounded-md border border-secondary bg-primary px-2 py-1 text-sm text-primary"
                    />
                </label>
                <button
                    type="submit"
                    disabled={loading}
                    className="self-end rounded-md bg-brand-solid px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                >
                    {loading ? "Calculando…" : "Calcular"}
                </button>
            </div>
            {error ? <p className="text-sm text-utility-red-700">{error}</p> : null}
            {success ? <p className="text-sm text-utility-green-700">{success}</p> : null}
        </form>
    );
}
