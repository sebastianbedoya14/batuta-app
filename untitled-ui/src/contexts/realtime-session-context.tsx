"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { UserRole } from "@/types/business";

export type RealtimeChannelStatus = "idle" | "connecting" | "subscribed" | "reconnecting" | "error";

export type RealtimeToastItem = { id: string; message: string };

type RealtimeSessionContextValue = {
    userId: string;
    role: UserRole;
    channelStatus: RealtimeChannelStatus;
    setChannelStatus: (s: RealtimeChannelStatus) => void;
    toasts: RealtimeToastItem[];
    pushToast: (message: string) => void;
    dismissToast: (id: string) => void;
};

const RealtimeSessionContext = createContext<RealtimeSessionContextValue | null>(null);

export function RealtimeSessionProvider({
    userId,
    role,
    children,
}: {
    userId: string;
    role: UserRole;
    children: ReactNode;
}) {
    const [channelStatus, setChannelStatus] = useState<RealtimeChannelStatus>("idle");
    const [toasts, setToasts] = useState<RealtimeToastItem[]>([]);

    const dismissToast = useCallback((id: string) => {
        setToasts((t) => t.filter((x) => x.id !== id));
    }, []);

    const pushToast = useCallback((message: string) => {
        const id = crypto.randomUUID();
        setToasts((t) => [...t.slice(-4), { id, message }]);
        setTimeout(() => {
            dismissToast(id);
        }, 6500);
    }, [dismissToast]);

    const value = useMemo(
        () => ({
            userId,
            role,
            channelStatus,
            setChannelStatus,
            toasts,
            pushToast,
            dismissToast,
        }),
        [userId, role, channelStatus, toasts, pushToast, dismissToast],
    );

    return <RealtimeSessionContext.Provider value={value}>{children}</RealtimeSessionContext.Provider>;
}

export function useRealtimeSession(): RealtimeSessionContextValue {
    const ctx = useContext(RealtimeSessionContext);
    if (!ctx) {
        throw new Error("useRealtimeSession must be used within RealtimeSessionProvider");
    }
    return ctx;
}

export function useOptionalRealtimeSession(): RealtimeSessionContextValue | null {
    return useContext(RealtimeSessionContext);
}
