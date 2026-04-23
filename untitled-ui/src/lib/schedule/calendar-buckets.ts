import type { ScheduledClass } from "@/types/business";

export function startOfDay(d: Date): Date {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}

function addDays(d: Date, n: number): Date {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
}

/** Monday-based week containing `anchor`. */
export function startOfWeekMonday(anchor: Date): Date {
    const sd = startOfDay(anchor);
    const dow = sd.getDay();
    const monOffset = dow === 0 ? -6 : 1 - dow;
    return addDays(sd, monOffset);
}

/** Local calendar key `YYYY-MM-DD` for bucketing. */
export function localDateKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

export function localDateKeyFromIso(iso: string): string {
    return localDateKey(new Date(iso));
}

export function bucketClassesByLocalDay(classes: ScheduledClass[]): Map<string, ScheduledClass[]> {
    const m = new Map<string, ScheduledClass[]>();
    for (const c of classes) {
        const k = localDateKeyFromIso(c.scheduledAt);
        const arr = m.get(k) ?? [];
        arr.push(c);
        m.set(k, arr);
    }
    for (const arr of m.values()) {
        arr.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
    }
    return m;
}

/** 6 rows × 7 cols, Monday-first; `inMonth` flags cells outside anchor month. */
export function monthGridCells(anchorMonth: Date): { date: Date; inMonth: boolean }[] {
    const y = anchorMonth.getFullYear();
    const m = anchorMonth.getMonth();
    const first = new Date(y, m, 1);
    const mon = startOfWeekMonday(first);
    const cells: { date: Date; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
        const d = addDays(mon, i);
        cells.push({ date: d, inMonth: d.getMonth() === m });
    }
    return cells;
}

/** Midnight local starts for Mon–Sun week containing `anchor`. */
export function weekColumnStarts(anchor: Date): Date[] {
    const mon = startOfWeekMonday(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

export function sameLocalDate(a: Date, b: Date): boolean {
    return localDateKey(a) === localDateKey(b);
}

export function classFallsOnLocalDay(c: ScheduledClass, dayStart: Date): boolean {
    return localDateKeyFromIso(c.scheduledAt) === localDateKey(dayStart);
}
