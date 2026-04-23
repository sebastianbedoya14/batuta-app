import type { MouseEvent } from "react";
import { classFallsOnLocalDay } from "@/lib/schedule/calendar-buckets";
import type { ScheduledClass } from "@/types/business";

/** Full-day grid (local): 00:00–24:00 for layout and clipping. */
export const LAYOUT_HOUR_START = 0;
export const LAYOUT_HOUR_END = 24;
/** Initial scroll position in day/week views (typical working hours). */
export const DEFAULT_VISIBLE_HOUR_START = 7;
export const DEFAULT_VISIBLE_HOUR_END = 22;
export const LAYOUT_PX_PER_HOUR = 44;
/** Max lanes shown side-by-side; additional concurrent events collapse into "+N más". */
export const LAYOUT_MAX_VISIBLE_LANES = 3;
/** Min legible width per event block (px). Below this, we collapse lanes into "+N más". */
export const MIN_EVENT_WIDTH_PX = 56;

/**
 * Given the available column width for one day (px), returns how many lanes
 * can fit side-by-side before collapsing into a "+N más" pill.
 * Clamped to [1, LAYOUT_MAX_VISIBLE_LANES].
 */
export function computeVisibleLanes(columnWidthPx: number): number {
    if (!Number.isFinite(columnWidthPx) || columnWidthPx <= 0) {
        return LAYOUT_MAX_VISIBLE_LANES;
    }
    const fit = Math.floor(columnWidthPx / MIN_EVENT_WIDTH_PX);
    return Math.max(1, Math.min(LAYOUT_MAX_VISIBLE_LANES, fit));
}

export interface ClippedInterval {
    cls: ScheduledClass;
    top: number;
    height: number;
    startMin: number;
    endMin: number;
}

export function clipClassToGrid(cls: ScheduledClass, dayStart: Date): ClippedInterval | null {
    if (!classFallsOnLocalDay(cls, dayStart)) {
        return null;
    }
    const d = new Date(cls.scheduledAt);
    const startMin = d.getHours() * 60 + d.getMinutes();
    const gridStartMin = LAYOUT_HOUR_START * 60;
    const gridEndMin = LAYOUT_HOUR_END * 60;
    const endMin = startMin + cls.durationMinutes;

    if (endMin <= gridStartMin || startMin >= gridEndMin) {
        return null;
    }

    const clippedStart = Math.max(startMin, gridStartMin);
    const clippedEnd = Math.min(endMin, gridEndMin);
    const top = ((clippedStart - gridStartMin) / 60) * LAYOUT_PX_PER_HOUR;
    const height = Math.max(((clippedEnd - clippedStart) / 60) * LAYOUT_PX_PER_HOUR, 28);
    return { cls, top, height, startMin: clippedStart, endMin: clippedEnd };
}

interface ClusterItem extends ClippedInterval {
    lane: number;
}

/**
 * Greedy first-fit lane assignment within overlap clusters (sweep by start time).
 */
function assignLanesInCluster(cluster: ClippedInterval[]): ClusterItem[] {
    const sorted = [...cluster].sort((a, b) => {
        if (a.startMin !== b.startMin) {
            return a.startMin - b.startMin;
        }
        return b.endMin - a.endMin;
    });

    const active: ClusterItem[] = [];
    const out: ClusterItem[] = [];

    for (const ev of sorted) {
        const stillActive = active.filter((a) => a.endMin > ev.startMin);
        active.length = 0;
        active.push(...stillActive);

        const used = new Set(active.map((a) => a.lane));
        let lane = 0;
        while (used.has(lane)) {
            lane += 1;
        }

        const item: ClusterItem = { ...ev, lane };
        active.push(item);
        out.push(item);
    }

    return out;
}

function buildClusters(intervals: ClippedInterval[]): ClippedInterval[][] {
    const sorted = [...intervals].sort((a, b) => {
        if (a.startMin !== b.startMin) {
            return a.startMin - b.startMin;
        }
        return b.endMin - a.endMin;
    });

    const clusters: ClippedInterval[][] = [];
    let cur: ClippedInterval[] = [];
    let clusterEnd = 0;

    for (const ev of sorted) {
        if (cur.length === 0) {
            cur = [ev];
            clusterEnd = ev.endMin;
            continue;
        }
        if (ev.startMin < clusterEnd) {
            cur.push(ev);
            clusterEnd = Math.max(clusterEnd, ev.endMin);
        } else {
            clusters.push(cur);
            cur = [ev];
            clusterEnd = ev.endMin;
        }
    }
    if (cur.length) {
        clusters.push(cur);
    }
    return clusters;
}

export type DayLayoutRow =
    | {
          kind: "event";
          cls: ScheduledClass;
          top: number;
          height: number;
          laneIndex: number;
          lanesVisible: number;
      }
    | {
          kind: "overflow";
          classes: ScheduledClass[];
          top: number;
          height: number;
          laneIndex: number;
          lanesVisible: number;
      };

/**
 * Layout all events for one day column: lanes + optional overflow pill when
 * more lanes coexist than `maxVisibleLanes` allows.
 *
 * When collapsing is needed, the last visible slot (lane = maxVisibleLanes - 1)
 * is taken by a "+N más" pill, and all events whose lane >= that index are
 * moved into the pill (does NOT paint over a real event).
 */
export function layoutDayColumn(
    classes: ScheduledClass[],
    dayStart: Date,
    maxVisibleLanes: number = LAYOUT_MAX_VISIBLE_LANES,
): DayLayoutRow[] {
    const maxLanes = Math.max(1, Math.min(LAYOUT_MAX_VISIBLE_LANES, Math.floor(maxVisibleLanes)));

    const intervals = classes.map((c) => clipClassToGrid(c, dayStart)).filter((x): x is ClippedInterval => x !== null);

    if (intervals.length === 0) {
        return [];
    }

    const clusters = buildClusters(intervals);
    const rows: DayLayoutRow[] = [];

    for (const cluster of clusters) {
        const assigned = assignLanesInCluster(cluster);
        const maxLane = assigned.reduce((m, a) => Math.max(m, a.lane), 0);
        const lanesInCluster = maxLane + 1;

        if (lanesInCluster <= maxLanes) {
            for (const a of assigned) {
                rows.push({
                    kind: "event",
                    cls: a.cls,
                    top: a.top,
                    height: a.height,
                    laneIndex: a.lane,
                    lanesVisible: lanesInCluster,
                });
            }
            continue;
        }

        const pillLaneIndex = maxLanes - 1;
        const visible = assigned.filter((a) => a.lane < pillLaneIndex);
        const hidden = assigned.filter((a) => a.lane >= pillLaneIndex);

        for (const a of visible) {
            rows.push({
                kind: "event",
                cls: a.cls,
                top: a.top,
                height: a.height,
                laneIndex: a.lane,
                lanesVisible: maxLanes,
            });
        }

        if (hidden.length > 0) {
            const top = Math.min(...hidden.map((h) => h.top));
            const bottom = Math.max(...hidden.map((h) => h.top + h.height));
            rows.push({
                kind: "overflow",
                classes: hidden.map((h) => h.cls),
                top,
                height: Math.max(bottom - top, 28),
                laneIndex: pillLaneIndex,
                lanesVisible: maxLanes,
            });
        }
    }

    return rows;
}

/** Minutos desde medianoche (local) del inicio de un slot de 30 min, a partir de un click en la franja horaria. */
export function slotStartMinutesFromTimelineClick(
    e: MouseEvent<HTMLElement>,
    opts: { hourStart: number; hourEnd: number; pxPerHour: number },
): number | null {
    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const height = (opts.hourEnd - opts.hourStart) * opts.pxPerHour;
    if (y < 0 || y > height) {
        return null;
    }
    const minuteFloat = (y / opts.pxPerHour) * 60 + opts.hourStart * 60;
    const slot = Math.floor(minuteFloat / 30) * 30;
    const gridStart = opts.hourStart * 60;
    const gridEnd = opts.hourEnd * 60;
    if (slot < gridStart || slot >= gridEnd) {
        return null;
    }
    return slot;
}

export function applySlotMinutesToDay(dayStart: Date, minutesFromMidnight: number): Date {
    const d = new Date(dayStart);
    d.setHours(0, 0, 0, 0);
    const h = Math.floor(minutesFromMidnight / 60);
    const m = minutesFromMidnight % 60;
    d.setHours(h, m, 0, 0);
    return d;
}
