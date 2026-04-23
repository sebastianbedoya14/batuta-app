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

export interface ClassEventBlockProps {
    class: ScheduledClass;
    onPress?: () => void;
    style?: React.CSSProperties;
}

export function ClassEventBlock({ class: cls, onPress, style }: ClassEventBlockProps) {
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
            style={style}
            className={cx(
                "absolute z-10 overflow-hidden rounded-md border px-2 py-1 text-left text-xs shadow-xs transition-[filter,opacity] hover:brightness-[0.98]",
                getClassStatusSurfaceClasses(cls.status),
                hasAtHomeModality(cls) ? getAtHomeModalityAccentClasses() : null,
                getClassEventOpacityClass(cls, now),
            )}
        >
            <div className="min-w-0">
                <p className={cx("truncate font-semibold", getClassStatusPrimaryTextClass(cls.status))}>
                    {getClassStudentPrimaryLabel(cls)}
                </p>
                <p className={cx("truncate", getClassStatusSecondaryTextClass(cls.status))}>{cat}</p>
                <p className={cx("truncate text-[11px] leading-tight", getClassStatusSecondaryTextClass(cls.status))}>{when}</p>
            </div>
        </button>
    );
}
