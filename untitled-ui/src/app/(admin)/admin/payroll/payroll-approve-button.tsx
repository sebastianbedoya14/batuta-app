"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface PayrollApproveButtonProps {
    payrollId: string;
    disabled?: boolean;
}

export function PayrollApproveButton({ payrollId, disabled }: PayrollApproveButtonProps) {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const onClick = async () => {
        setError(null);
        setLoading(true);
        try {
            const res = await fetch(`/api/payroll/${payrollId}/approve`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({}),
            });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) {
                setError(json.error ?? "No se pudo aprobar");
                return;
            }
            router.refresh();
        } catch {
            setError("Error de red");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="flex flex-col items-end gap-1">
            <button
                type="button"
                onClick={onClick}
                disabled={disabled || loading}
                className="rounded-md border border-brand-solid px-2 py-1 text-xs font-medium text-brand-secondary disabled:opacity-50"
            >
                {loading ? "Aprobando…" : "Aprobar liquidación"}
            </button>
            {error ? <p className="text-xs text-utility-red-700">{error}</p> : null}
        </div>
    );
}
