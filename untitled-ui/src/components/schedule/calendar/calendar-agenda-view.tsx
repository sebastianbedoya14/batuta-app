"use client";

import { Plus } from "@untitledui/icons";
import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/base/buttons/button";
import { ScheduleClassList } from "@/components/schedule/schedule-class-list";
import { bucketClassesByLocalDay, localDateKey, startOfDay } from "@/lib/schedule/calendar-buckets";
import { SCHEDULE_AGENDA_DAY_SPAN, SCHEDULE_AGENDA_LOOKBACK_DAYS } from "@/lib/schedule/date-ranges";
import { cx } from "@/utils/cx";
import type { ScheduledClass } from "@/types/business";

function addDays(d: Date, n: number): Date {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
}

export interface CalendarAgendaViewProps {
    anchor: Date;
    classes: ScheduledClass[];
    onOpenClass: (c: ScheduledClass) => void;
    showNewClass?: boolean;
    onNewClassForDay?: (dayStart: Date) => void;
}

export function CalendarAgendaView({
    anchor,
    classes,
    onOpenClass,
    showNewClass = false,
    onNewClassForDay,
}: CalendarAgendaViewProps) {
    const byDay = useMemo(() => bucketClassesByLocalDay(classes), [classes]);
    const dayStarts = useMemo(() => {
        const anchorDay = startOfDay(anchor);
        const first = addDays(anchorDay, -SCHEDULE_AGENDA_LOOKBACK_DAYS);
        const totalDays = SCHEDULE_AGENDA_LOOKBACK_DAYS + SCHEDULE_AGENDA_DAY_SPAN;
        return Array.from({ length: totalDays }, (_, i) => addDays(first, i));
    }, [anchor]);

    const anchorDayScrollRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const anchorKey = localDateKey(startOfDay(anchor));

        if ((byDay.get(anchorKey)?.length ?? 0) > 0) {
            anchorDayScrollRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
            return;
        }

        for (const dayStart of dayStarts) {
            const k = localDateKey(dayStart);
            if ((byDay.get(k)?.length ?? 0) > 0) {
                document.getElementById(`agenda-day-${k}`)?.scrollIntoView({ block: "start", behavior: "auto" });
                return;
            }
        }

        anchorDayScrollRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
    }, [anchor, byDay, dayStarts]);

    return (
        <div className="flex max-h-[min(70vh,720px)] flex-col gap-0 overflow-y-auto rounded-xl border border-secondary bg-primary ring-1 ring-secondary">
            {dayStarts.map((dayStart) => {
                const k = localDateKey(dayStart);
                const dayClasses = byDay.get(k) ?? [];
                const title = dayStart.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "short" });

                const isAnchorDay = k === localDateKey(startOfDay(anchor));

                return (
                    <section
                        key={k}
                        id={`agenda-day-${k}`}
                        ref={isAnchorDay ? anchorDayScrollRef : undefined}
                        className="border-b border-secondary last:border-b-0"
                    >
                        <div
                            className={cx(
                                "sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-secondary bg-primary px-3 py-2",
                                "group/header",
                            )}
                        >
                            <h3 className="text-sm font-semibold capitalize text-primary">{title}</h3>
                            {showNewClass && onNewClassForDay ? (
                                <Button
                                    type="button"
                                    color="secondary"
                                    size="sm"
                                    className="opacity-0 transition-opacity group-hover/header:opacity-100 max-sm:opacity-100"
                                    iconLeading={Plus}
                                    onClick={() => onNewClassForDay(startOfDay(dayStart))}
                                >
                                    Nueva clase
                                </Button>
                            ) : null}
                        </div>
                        <div className="px-3 py-3">
                            <ScheduleClassList
                                classes={dayClasses}
                                emptyLabel="Sin clases este día."
                                onClassClick={onOpenClass}
                            />
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
