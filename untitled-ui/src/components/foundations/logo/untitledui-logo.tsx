"use client";

import type { HTMLAttributes } from "react";
import { cx } from "@/utils/cx";

/** Marca visible en shell por rol (sidebar / header móvil). */
export const UntitledLogo = (props: HTMLAttributes<HTMLDivElement>) => {
    const { className, ...rest } = props;
    return (
        <div {...rest} className={cx("flex w-max items-center justify-start", className)}>
            <span className="select-none text-lg font-semibold leading-6 tracking-tight text-fg-primary">Batuta</span>
        </div>
    );
};
