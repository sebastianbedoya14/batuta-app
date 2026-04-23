"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from "react-aria-components";
import { ClassEventBlock } from "@/components/schedule/calendar/class-event-block";
import { ScheduleClassListCloseOnSelect } from "@/components/schedule/calendar/schedule-class-list-close-on-select";
import { localDateKey, weekColumnStarts } from "@/lib/schedule/calendar-buckets";
import {
    applySlotMinutesToDay,
    computeVisibleLanes,
    DEFAULT_VISIBLE_HOUR_START,
    LAYOUT_HOUR_END,
    LAYOUT_HOUR_START,
    LAYOUT_PX_PER_HOUR,
    layoutDayColumn,
    slotStartMinutesFromTimelineClick,
} from "@/lib/schedule/event-layout";
import { cx } from "@/utils/cx";
import type { ScheduledClass } from "@/types/business";

const WEEK_HEADERS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"] as const;

const LANE_PAD = 2;

export interface CalendarWeekGridProps {
    anchor: Date;
    classes: ScheduledClass[];
    onOpenClass: (c: ScheduledClass) => void;
    showNewClass?: boolean;
    onSlotCreate?: (startLocal: Date) => void;
}

export function CalendarWeekGrid({ anchor, classes, onOpenClass, showNewClass = false, onSlotCreate }: CalendarWeekGridProps) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const firstColRef = useRef<HTMLDivElement>(null);
    const [dayColumnWidth, setDayColumnWidth] = useState<number | null>(null);
    const columns = useMemo(() => weekColumnStarts(anchor), [anchor]);
    const totalHeight = (LAYOUT_HOUR_END - LAYOUT_HOUR_START) * LAYOUT_PX_PER_HOUR;

    useEffect(() => {
        const el = firstColRef.current;
        if (!el || typeof ResizeObserver === "undefined") {
            if (el) setDayColumnWidth(el.getBoundingClientRect().width);
            return;
        }
        const ro = new ResizeObserver((entries) => {
            for (const entry of entries) {
                setDayColumnWidth(entry.contentRect.width);
            }
        });
        ro.observe(el);
        setDayColumnWidth(el.getBoundingClientRect().width);
        return () => ro.disconnect();
    }, []);

    const maxVisibleLanes = useMemo(() => computeVisibleLanes(dayColumnWidth ?? 0), [dayColumnWidth]);

    const rowsByCol = useMemo(() => {
        return columns.map((dayStart) => layoutDayColumn(classes, dayStart, maxVisibleLanes));
    }, [classes, columns, maxVisibleLanes]);

    useEffect(() => {
        const el = scrollRef.current;
        if (!el) {
            return;
        }
        let minTop: number | null = null;
        for (const col of rowsByCol) {
            for (const r of col) {
                if (r.kind === "event") {
                    minTop = minTop === null ? r.top : Math.min(minTop, r.top);
                }
            }
        }
        if (minTop != null) {
            el.scrollTop = Math.max(0, minTop - LAYOUT_PX_PER_HOUR);
        } else {
            el.scrollTop = DEFAULT_VISIBLE_HOUR_START * LAYOUT_PX_PER_HOUR;
        }
    }, [anchor, rowsByCol]);

    return (
        <div className="overflow-x-auto">
            <div className="min-w-[720px] overflow-hidden rounded-xl border border-secondary bg-secondary ring-1 ring-secondary">
                <div className="grid grid-cols-[48px_repeat(7,minmax(0,1fr))] gap-px bg-secondary">
                    <div className="bg-primary_alt" />
                    {columns.map((d, i) => (
                        <div key={localDateKey(d)} className="bg-primary_alt py-2 text-center text-xs font-medium text-secondary">
                            {WEEK_HEADERS[i]}
                            <div className="text-quaternary">{d.getDate()}</div>
                        </div>
                    ))}
                </div>
                <div
                    ref={scrollRef}
                    className="max-h-[min(70vh,660px)] overflow-y-auto overflow-x-hidden border-t border-secondary"
                >
                    <div
                        className="grid min-h-0 min-w-[720px] grid-cols-[48px_repeat(7,minmax(0,1fr))] gap-px bg-secondary"
                        style={{ minHeight: totalHeight }}
                    >
                        <div className="border-r border-secondary bg-primary_alt text-right text-xs text-quaternary">
                            {Array.from({ length: LAYOUT_HOUR_END - LAYOUT_HOUR_START }, (_, h) => (
                                <div key={LAYOUT_HOUR_START + h} style={{ height: LAYOUT_PX_PER_HOUR }} className="border-b border-secondary pr-1 pt-0.5">
                                    {String(LAYOUT_HOUR_START + h).padStart(2, "0")}:00
                                </div>
                            ))}
                        </div>

                        {columns.map((d, colIdx) => (
                            <div
                                key={`col-${localDateKey(d)}`}
                                ref={colIdx === 0 ? firstColRef : undefined}
                                className="relative border-r border-secondary bg-primary last:border-r-0"
                            >
                                <div className="pointer-events-none absolute inset-0 flex flex-col">
                                    {Array.from({ length: LAYOUT_HOUR_END - LAYOUT_HOUR_START }, (_, h) => (
                                        <div key={h} style={{ height: LAYOUT_PX_PER_HOUR }} className="border-b border-secondary/50" />
                                    ))}
                                </div>
                                <div className="relative" style={{ height: totalHeight }}>
                                    {showNewClass && onSlotCreate ? (
                                        <button
                                            type="button"
                                            aria-label="Crear clase en este horario"
                                            className="absolute inset-0 z-[1] cursor-default bg-transparent"
                                            onClick={(e) => {
                                                const slot = slotStartMinutesFromTimelineClick(e, {
                                                    hourStart: LAYOUT_HOUR_START,
                                                    hourEnd: LAYOUT_HOUR_END,
                                                    pxPerHour: LAYOUT_PX_PER_HOUR,
                                                });
                                                if (slot == null) {
                                                    return;
                                                }
                                                onSlotCreate(applySlotMinutesToDay(d, slot));
                                            }}
                                        />
                                    ) : null}
                                    {rowsByCol[colIdx]?.map((row, idx) => {
                                        if (row.kind === "event") {
                                            return (
                                                <ClassEventBlock
                                                    key={`${row.cls.id}-${colIdx}-${idx}`}
                                                    class={row.cls}
                                                    onPress={() => onOpenClass(row.cls)}
                                                    style={{
                                                        top: row.top,
                                                        height: row.height,
                                                        left: `calc(${row.laneIndex} * 100% / ${row.lanesVisible} + ${LANE_PAD}px)`,
                                                        width: `calc(100% / ${row.lanesVisible} - ${LANE_PAD * 2}px)`,
                                                    }}
                                                />
                                            );
                                        }
                                        return (
                                            <DialogTrigger key={`ov-${colIdx}-${row.top}-${idx}`}>
                                                <AriaButton
                                                    aria-label={`Abrir lista de ${row.classes.length} eventos solapados`}
                                                    className={cx(
                                                        "absolute z-20 overflow-hidden rounded-md border border-brand-secondary bg-primary_alt px-1 py-0.5 text-center text-xs font-semibold text-brand-secondary shadow-xs outline-hidden hover:bg-primary_hover",
                                                    )}
                                                    style={{
                                                        top: row.top,
                                                        height: row.height,
                                                        left: `calc(${row.lanesVisible - 1} * 100% / ${row.lanesVisible} + ${LANE_PAD}px)`,
                                                        width: `calc(100% / ${row.lanesVisible} - ${LANE_PAD * 2}px)`,
                                                    }}
                                                >
                                                    +{row.classes.length} eventos
                                                </AriaButton>
                                                <Popover
                                                    placement="bottom start"
                                                    offset={4}
                                                    className={({ isEntering, isExiting }) =>
                                                        cx(
                                                            "max-w-sm rounded-lg bg-primary p-3 shadow-lg ring-1 ring-secondary outline-hidden",
                                                            isEntering && "duration-150 ease-out animate-in fade-in zoom-in-95",
                                                            isExiting && "duration-100 ease-in animate-out fade-out zoom-out-95",
                                                        )
                                                    }
                                                >
                                                    <Dialog className="outline-hidden">
                                                        <p className="mb-2 text-xs font-medium text-secondary">Clases solapadas</p>
                                                        <ScheduleClassListCloseOnSelect classes={row.classes} onOpenClass={onOpenClass} />
                                                    </Dialog>
                                                </Popover>
                                            </DialogTrigger>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
