"use client";

import {
    buildClassEventAriaLabel,
    getAtHomeModalityAccentClasses,
    getClassEventOpacityClass,
    getClassStatusPrimaryTextClass,
    getClassStatusSecondaryTextClass,
    getClassStatusSurfaceClasses,
    getClassStudentPrimaryLabel,
    hasAtHomeModality,
} from "@/lib/schedule/class-event-visual";
import { cx } from "@/utils/cx";
import type { ScheduledClass } from "@/types/business";

export interface ClassEventChipProps {
    class: ScheduledClass;
    onPress?: () => void;
    compact?: boolean;
}

export function ClassEventChip({ class: cls, onPress, compact }: ClassEventChipProps) {
    const now = new Date();
    const when = new Date(cls.scheduledAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
    const cat = cls.serviceCategory?.name ?? "Clase";

    return (
        <button
            type="button"
            onClick={(e) => {
                e.stopPropagation();
                onPress?.();
            }}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onPress?.();
                }
            }}
            aria-label={buildClassEventAriaLabel(cls)}
            className={cx(
                "flex w-full min-w-0 flex-col items-stretch rounded-md border px-1.5 text-left text-xs transition-[filter,opacity] hover:brightness-[0.98]",
                compact ? "gap-0 py-0" : "gap-0.5 py-0.5",
                getClassStatusSurfaceClasses(cls.status),
                hasAtHomeModality(cls) ? getAtHomeModalityAccentClasses() : null,
                getClassEventOpacityClass(cls, now),
            )}
        >
            <span
                className={cx(
                    "min-w-0 truncate font-semibold",
                    getClassStatusPrimaryTextClass(cls.status),
                    compact && "leading-tight",
                )}
            >
                {getClassStudentPrimaryLabel(cls)}
            </span>
            <span className={cx("min-w-0 truncate", getClassStatusSecondaryTextClass(cls.status), compact && "text-[11px] leading-tight")}>
                {cat}
            </span>
            <span className={cx("min-w-0 truncate text-[11px] leading-tight", getClassStatusSecondaryTextClass(cls.status))}>{when}</span>
        </button>
    );
}
