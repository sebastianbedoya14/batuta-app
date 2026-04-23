export type ScheduleView = "day" | "week" | "month" | "agenda";

/** Días cargados hacia adelante desde el ancla (mismo valor en getScheduleRange y vista Agenda). */
export const SCHEDULE_AGENDA_DAY_SPAN = 60;
/** Días hacia atrás desde el ancla para incluir clases recientes en Agenda y en el fetch. */
export const SCHEDULE_AGENDA_LOOKBACK_DAYS = 14;

function startOfDay(d: Date): Date {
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
function startOfWeekMonday(anchor: Date): Date {
    const sd = startOfDay(anchor);
    const dow = sd.getDay();
    const monOffset = dow === 0 ? -6 : 1 - dow;
    return addDays(sd, monOffset);
}

export function getScheduleRange(anchor: Date, view: ScheduleView): { fromIso: string; toIso: string } {
    if (view === "day") {
        const from = startOfDay(anchor);
        const to = addDays(from, 1);
        return { fromIso: from.toISOString(), toIso: to.toISOString() };
    }

    if (view === "week") {
        const mon = startOfWeekMonday(anchor);
        const nextMon = addDays(mon, 7);
        return { fromIso: mon.toISOString(), toIso: nextMon.toISOString() };
    }

    if (view === "agenda") {
        const anchorDay = startOfDay(anchor);
        const from = addDays(anchorDay, -SCHEDULE_AGENDA_LOOKBACK_DAYS);
        const to = addDays(anchorDay, SCHEDULE_AGENDA_DAY_SPAN);
        return { fromIso: from.toISOString(), toIso: to.toISOString() };
    }

    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1, 0, 0, 0, 0);
    return { fromIso: monthStart.toISOString(), toIso: monthEnd.toISOString() };
}

export function shiftAnchor(anchor: Date, view: ScheduleView, direction: -1 | 1): Date {
    const x = new Date(anchor);
    if (view === "day" || view === "agenda") {
        x.setDate(x.getDate() + direction);
        return x;
    }
    if (view === "week") {
        x.setDate(x.getDate() + direction * 7);
        return x;
    }
    x.setMonth(x.getMonth() + direction);
    return x;
}

/** Week view + range for a server render (default client agenda on first paint). */
export function getServerWeekScheduleSeed(now: Date = new Date()): {
    anchorIso: string;
    view: ScheduleView;
    fromIso: string;
    toIso: string;
} {
    const view: ScheduleView = "week";
    const range = getScheduleRange(now, view);
    return { anchorIso: now.toISOString(), view, ...range };
}

export function formatScheduleHeading(anchor: Date, view: ScheduleView): string {
    const opts: Intl.DateTimeFormatOptions =
        view === "month"
            ? { month: "long", year: "numeric" }
            : view === "week"
              ? { day: "numeric", month: "short", year: "numeric" }
              : view === "agenda"
                ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
                : { weekday: "long", day: "numeric", month: "long", year: "numeric" };

    if (view === "week") {
        const from = startOfWeekMonday(anchor);
        const to = addDays(from, 6);
        return `${from.toLocaleDateString("es", { day: "numeric", month: "short" })} – ${to.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" })}`;
    }

    if (view === "agenda") {
        const fromLabel = anchor.toLocaleDateString("es", opts);
        return `Agenda · desde ${fromLabel}`;
    }

    return anchor.toLocaleDateString("es", opts);
}

export function toDatetimeLocalValue(isoOrDate: string | Date): string {
    const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
