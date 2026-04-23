"use client";

import { useMemo } from "react";
import { Plus } from "@untitledui/icons";
import { ClassEventChip } from "@/components/schedule/calendar/class-event-chip";
import { bucketClassesByLocalDay, localDateKey, monthGridCells, startOfDay } from "@/lib/schedule/calendar-buckets";
import { cx } from "@/utils/cx";
import type { ScheduledClass } from "@/types/business";

const WEEK_HEADERS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

export interface CalendarMonthGridProps {
    anchorMonth: Date;
    classes: ScheduledClass[];
    onOpenClass: (c: ScheduledClass) => void;
    /** Ir a vista día con esta fecha como ancla. */
    onPickDay: (day: Date) => void;
    maxVisibleChips?: number;
    showNewClass?: boolean;
    /** Fecha local (inicio del día) para precargar nueva clase. */
    onNewClassForDay?: (dayStart: Date) => void;
}

export function CalendarMonthGrid({
    anchorMonth,
    classes,
    onOpenClass,
    onPickDay,
    maxVisibleChips = 3,
    showNewClass = false,
    onNewClassForDay,
}: CalendarMonthGridProps) {
    const byDay = useMemo(() => bucketClassesByLocalDay(classes), [classes]);
    const cells = useMemo(() => monthGridCells(anchorMonth), [anchorMonth]);

    return (
        <div className="flex flex-col gap-1">
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-quaternary">
                {WEEK_HEADERS.map((h) => (
                    <div key={h} className="py-1">
                        {h}
                    </div>
                ))}
            </div>
            <div
                role="grid"
                aria-label="Calendario mensual"
                className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-secondary bg-secondary ring-1 ring-secondary"
            >
                {cells.map(({ date, inMonth }) => {
                    const k = localDateKey(date);
                    const dayClasses = byDay.get(k) ?? [];
                    const visible = dayClasses.slice(0, maxVisibleChips);
                    const rest = Math.max(0, dayClasses.length - visible.length);

                    return (
                        <div
                            key={k}
                            className={cx(
                                "group/cell relative flex min-h-[100px] flex-col gap-1 bg-primary p-1.5 sm:min-h-[120px]",
                                !inMonth && "bg-primary_alt text-tertiary opacity-70",
                            )}
                        >
                            {showNewClass && onNewClassForDay && inMonth ? (
                                <button
                                    type="button"
                                    aria-label={`Nueva clase el ${k}`}
                                    className="absolute inset-0 z-[1] lg:hidden"
                                    onClick={() => onNewClassForDay(startOfDay(date))}
                                />
                            ) : null}
                            <div className="relative z-[2] flex min-h-0 flex-1 flex-col gap-1 pointer-events-none">
                                <div className="flex items-start justify-between gap-1">
                                    <button
                                        type="button"
                                        onClick={() => onPickDay(date)}
                                        className={cx(
                                            "pointer-events-auto self-start rounded-md px-1.5 py-0.5 text-xs font-semibold outline-hidden ring-brand-secondary ring-offset-2 ring-offset-primary focus-visible:ring-2",
                                            inMonth ? "text-primary hover:bg-primary_hover" : "text-tertiary",
                                        )}
                                        aria-label={`Ver día ${k}`}
                                    >
                                        {date.getDate()}
                                    </button>
                                    {showNewClass && onNewClassForDay && inMonth ? (
                                        <button
                                            type="button"
                                            className="hidden rounded-md p-1 text-brand-secondary opacity-0 shadow-xs ring-1 ring-secondary/80 transition-opacity hover:bg-primary_hover group-hover/cell:opacity-100 lg:flex lg:opacity-0 lg:group-hover/cell:opacity-100"
                                            aria-label={`Nueva clase el ${k}`}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onNewClassForDay(startOfDay(date));
                                            }}
                                        >
                                            <Plus className="size-4 stroke-[2px]" />
                                        </button>
                                    ) : null}
                                </div>
                                <div className="flex min-h-0 flex-1 flex-col gap-1">
                                    {visible.map((c) => (
                                        <div key={c.id} className="pointer-events-auto">
                                            <ClassEventChip class={c} compact onPress={() => onOpenClass(c)} />
                                        </div>
                                    ))}
                                    {rest > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => onPickDay(date)}
                                            className="pointer-events-auto text-left text-xs font-medium text-brand-secondary hover:underline"
                                            aria-label={`${rest} eventos más el ${k}`}
                                        >
                                            +{rest} eventos
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
