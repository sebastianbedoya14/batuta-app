"use client";

import type { HTMLAttributes } from "react";
import { cx } from "@/utils/cx";

/** Marca compacta (login, variantes de sidebar demo). */
export const UntitledLogoMinimal = ({ className, ...props }: HTMLAttributes<HTMLSpanElement>) => {
    return (
        <span
            role="img"
            aria-label="Batuta"
            {...props}
            className={cx(
                "inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-solid text-sm font-bold text-white",
                className,
            )}
        >
            <span className="leading-none">B</span>
        </span>
    );
};
