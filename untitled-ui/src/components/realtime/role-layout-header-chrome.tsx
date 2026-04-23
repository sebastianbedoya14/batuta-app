"use client";

import { useOptionalRealtimeSession } from "@/contexts/realtime-session-context";
import { cx } from "@/utils/cx";

function connectionLabel(status: string): string {
    switch (status) {
        case "subscribed":
            return "Tiempo real: conectado";
        case "connecting":
        case "reconnecting":
            return "Tiempo real: reconectando…";
        case "error":
            return "Tiempo real: error";
        default:
            return "Tiempo real: inactivo";
    }
}

function connectionDotClass(status: string): string {
    switch (status) {
        case "subscribed":
            return "bg-utility-green-500";
        case "connecting":
        case "reconnecting":
            return "bg-utility-orange-400";
        case "error":
            return "bg-utility-red-500";
        default:
            return "bg-quaternary";
    }
}

export function RoleLayoutHeaderChrome() {
    const session = useOptionalRealtimeSession();

    if (!session) {
        return null;
    }

    const { channelStatus, toasts, dismissToast } = session;

    return (
        <>
            <div className="flex items-center gap-2" title={connectionLabel(channelStatus)}>
                <span className={cx("size-2 shrink-0 rounded-full", connectionDotClass(channelStatus))} aria-hidden />
                <span className="hidden text-xs text-tertiary sm:inline">{connectionLabel(channelStatus)}</span>
            </div>

            <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
                {toasts.map((t) => (
                    <div
                        key={t.id}
                        className="pointer-events-auto rounded-lg border border-secondary bg-primary px-4 py-3 text-sm text-primary shadow-lg ring-1 ring-secondary"
                    >
                        <div className="flex items-start justify-between gap-3">
                            <p>{t.message}</p>
                            <button
                                type="button"
                                className="shrink-0 text-tertiary hover:text-secondary"
                                onClick={() => dismissToast(t.id)}
                                aria-label="Cerrar aviso"
                            >
                                ×
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </>
    );
}
