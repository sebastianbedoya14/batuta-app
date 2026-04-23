"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button as AriaButton, Dialog, DialogTrigger, Popover } from "react-aria-components";
import { ClassEventBlock } from "@/components/schedule/calendar/class-event-block";
import { ScheduleClassListCloseOnSelect } from "@/components/schedule/calendar/schedule-class-list-close-on-select";
import { startOfDay } from "@/lib/schedule/calendar-buckets";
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

const LANE_PAD = 2;

export interface CalendarDayTimelineProps {
    anchor: Date;
    classes: ScheduledClass[];
    onOpenClass: (c: ScheduledClass) => void;
    showNewClass?: boolean;
    onSlotCreate?: (startLocal: Date) => void;
}

export function CalendarDayTimeline({ anchor, classes, onOpenClass, showNewClass = false, onSlotCreate }: CalendarDayTimelineProps) {
    const scrollRef = useRef<HTMLDivElement>(null);
    const columnRef = useRef<HTMLDivElement>(null);
    const [dayColumnWidth, setDayColumnWidth] = useState<number | null>(null);
    const dayStart = useMemo(() => startOfDay(anchor), [anchor]);
    const totalHeight = (LAYOUT_HOUR_END - LAYOUT_HOUR_START) * LAYOUT_PX_PER_HOUR;

    useEffect(() => {
        const el = columnRef.current;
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

    const rows = useMemo(() => layoutDayColumn(classes, dayStart, maxVisibleLanes), [classes, dayStart, maxVisibleLanes]);

    useEffect(() => {
        const el = scrollRef.current;
        if (!el) {
            return;
        }
        let minTop: number | null = null;
        for (const r of rows) {
            if (r.kind === "event") {
                minTop = minTop === null ? r.top : Math.min(minTop, r.top);
            }
        }
        if (minTop != null) {
            el.scrollTop = Math.max(0, minTop - LAYOUT_PX_PER_HOUR);
        } else {
            el.scrollTop = DEFAULT_VISIBLE_HOUR_START * LAYOUT_PX_PER_HOUR;
        }
    }, [anchor, rows]);

    return (
        <div className="overflow-hidden rounded-xl border border-secondary bg-secondary ring-1 ring-secondary">
            <div ref={scrollRef} className="max-h-[min(70vh,660px)] overflow-y-auto overflow-x-hidden">
                <div
                    className="grid min-h-0 min-w-0 grid-cols-[48px_1fr] gap-px bg-secondary"
                    style={{ minHeight: totalHeight }}
                >
                    <div className="border-r border-secondary bg-primary_alt text-right text-xs text-quaternary">
                        {Array.from({ length: LAYOUT_HOUR_END - LAYOUT_HOUR_START }, (_, h) => (
                            <div key={LAYOUT_HOUR_START + h} style={{ height: LAYOUT_PX_PER_HOUR }} className="border-b border-secondary pr-1 pt-0.5">
                                {String(LAYOUT_HOUR_START + h).padStart(2, "0")}:00
                            </div>
                        ))}
                    </div>
                    <div ref={columnRef} className="relative bg-primary">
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
                                        onSlotCreate(applySlotMinutesToDay(dayStart, slot));
                                    }}
                                />
                            ) : null}
                            {rows.map((row, idx) => {
                                if (row.kind === "event") {
                                    return (
                                        <ClassEventBlock
                                            key={`${row.cls.id}-${idx}`}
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
                                    <DialogTrigger key={`ov-${row.top}-${idx}`}>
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
                </div>
            </div>
        </div>
    );
}
