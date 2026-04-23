"use client";

import { Badge } from "@/components/base/badges/badges";
import { badgeTypes, type BadgeColors } from "@/components/base/badges/badge-types";
import type { ClassStatus } from "@/types/business";

const STATUS_CONFIG: Record<ClassStatus, { label: string; color: BadgeColors; title?: string }> = {
    scheduled: { label: "Programada", color: "gray" },
    completed: { label: "Dictada", color: "success", title: "Clase completada (dictada)" },
    cancelled: { label: "Cancelada", color: "error", title: "Clase cancelada (p. ej. no dictada en grupal)" },
    not_completed: { label: "No completada", color: "gray", title: "Clase no completada" },
    pending_resolution: {
        label: "En resolución · reprogramar",
        color: "warning",
        title: "Pendiente de resolución o reprogramación",
    },
};

interface ClassStatusBadgeProps {
    status: ClassStatus;
    size?: "sm" | "md" | "lg";
}

export function ClassStatusBadge({ status, size = "sm" }: ClassStatusBadgeProps) {
    const cfg = STATUS_CONFIG[status];
    return (
        <span className="inline-flex" title={cfg.title}>
            <Badge type={badgeTypes.badgeColor} color={cfg.color} size={size}>
                {cfg.label}
            </Badge>
        </span>
    );
}
