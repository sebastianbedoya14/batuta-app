"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Tabs } from "@/components/application/tabs/tabs";
import { CalendarAgendaView } from "@/components/schedule/calendar/calendar-agenda-view";
import { CalendarDayTimeline } from "@/components/schedule/calendar/calendar-day-timeline";
import { CalendarMonthGrid } from "@/components/schedule/calendar/calendar-month-grid";
import { CalendarWeekGrid } from "@/components/schedule/calendar/calendar-week-grid";
import { ClassDetailDrawer } from "@/components/schedule/class-detail-drawer";
import { EditClassModal } from "@/components/schedule/edit-class-modal";
import { NewClassModal } from "@/components/schedule/new-class-modal";
import { useOptionalRealtimeSession } from "@/contexts/realtime-session-context";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { useRealtimeClasses } from "@/hooks/useRealtimeClasses";
import { startOfDay } from "@/lib/schedule/calendar-buckets";
import { formatScheduleHeading, getScheduleRange, shiftAnchor, type ScheduleView } from "@/lib/schedule/date-ranges";
import { cx } from "@/utils/cx";
import type { ScheduledClass, UserRole } from "@/types/business";

interface ScheduleAgendaClientProps {
    title: string;
    description?: string;
    showNewClass?: boolean;
    /** Admin: editar/eliminar clases en estado programada desde el calendario */
    allowClassManagement?: boolean;
    /** Datos iniciales desde el servidor (misma semana que `initialScheduleRange`). */
    initialClasses?: ScheduledClass[];
    initialScheduleRange?: { fromIso: string; toIso: string };
    initialAnchorIso?: string;
    viewerRole: UserRole;
    viewerUserId: string;
}

export function ScheduleAgendaClient({
    title,
    description,
    showNewClass = false,
    allowClassManagement = false,
    initialClasses,
    initialScheduleRange,
    initialAnchorIso,
    viewerRole,
    viewerUserId,
}: ScheduleAgendaClientProps) {
    const isDesktop = useBreakpoint("md");
    const [view, setView] = useState<ScheduleView>("week");
    const [anchor, setAnchor] = useState(() => new Date(initialAnchorIso ?? Date.now()));
    const [classes, setClasses] = useState<ScheduledClass[]>(() => initialClasses ?? []);
    const [loading, setLoading] = useState(() => !initialClasses);
    const [error, setError] = useState<string | null>(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [newClassPreset, setNewClassPreset] = useState<{ at: Date; duration?: number } | null>(null);
    const [selected, setSelected] = useState<ScheduledClass | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [editOpen, setEditOpen] = useState(false);

    useEffect(() => {
        if (!isDesktop) {
            setView((v) => (v === "month" || v === "week" ? "day" : v));
        }
    }, [isDesktop]);

    const { fromIso, toIso } = useMemo(() => getScheduleRange(anchor, view), [anchor, view]);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        const range = getScheduleRange(anchor, view);
        try {
            const res = await fetch(
                `/api/schedule?from=${encodeURIComponent(range.fromIso)}&to=${encodeURIComponent(range.toIso)}`,
            );
            const json = (await res.json()) as { classes?: ScheduledClass[]; error?: string };
            if (!res.ok) {
                setError(json.error ?? "Error al cargar agenda");
                setClasses([]);
                return;
            }
            setClasses(json.classes ?? []);
        } catch {
            setError("Error de red");
            setClasses([]);
        } finally {
            setLoading(false);
        }
    }, [anchor, view]);

    const realtimeSession = useOptionalRealtimeSession();
    const didHydrateFromServer = useRef(false);

    useRealtimeClasses({
        role: viewerRole,
        userId: viewerUserId,
        fromIso,
        toIso,
        setClasses,
        setChannelStatus: realtimeSession?.setChannelStatus,
        pushToast: realtimeSession?.pushToast,
        enabled: !!viewerUserId,
    });

    useEffect(() => {
        const matchesInitialSeed =
            initialClasses &&
            initialScheduleRange &&
            initialScheduleRange.fromIso === fromIso &&
            initialScheduleRange.toIso === toIso;

        if (!didHydrateFromServer.current && matchesInitialSeed) {
            didHydrateFromServer.current = true;
            setClasses(initialClasses);
            setLoading(false);
            return;
        }

        void load();
    }, [anchor, view, load, initialClasses, initialScheduleRange, fromIso, toIso]);

    const heading = formatScheduleHeading(anchor, view);

    const openClass = (c: ScheduledClass) => {
        setSelected(c);
        setDrawerOpen(true);
    };

    const handlePickDay = (day: Date) => {
        setAnchor(startOfDay(day));
        setView("day");
    };

    const requestNewClass = useCallback((at: Date, durationMinutes?: number) => {
        setNewClassPreset({ at, duration: durationMinutes });
        setModalOpen(true);
    }, []);

    const handleNewClassModalOpenChange = useCallback((openState: boolean) => {
        setModalOpen(openState);
        if (!openState) {
            setNewClassPreset(null);
        }
    }, []);

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-display-xs font-semibold text-primary">{title}</h1>
                    {description ? <p className="mt-1 text-sm text-tertiary">{description}</p> : null}
                </div>
                {showNewClass ? (
                    <Button
                        color="primary"
                        onClick={() => {
                            setNewClassPreset(null);
                            setModalOpen(true);
                        }}
                    >
                        Nueva clase
                    </Button>
                ) : null}
            </div>

            <div className="flex flex-col gap-3">
                <Tabs
                    selectedKey={view}
                    onSelectionChange={(key) => {
                        if (key === "day" || key === "week" || key === "month" || key === "agenda") {
                            setView(key);
                        }
                    }}
                    className="gap-4"
                >
                    <Tabs.List type="button-border" size="sm" fullWidth className="max-w-2xl">
                        <Tabs.Item id="day">Día</Tabs.Item>
                        <Tabs.Item id="week">Semana</Tabs.Item>
                        <Tabs.Item id="month">Mes</Tabs.Item>
                        <Tabs.Item id="agenda">Agenda</Tabs.Item>
                    </Tabs.List>
                </Tabs>
            </div>

            <AgendaPanel
                heading={heading}
                onPrev={() => setAnchor((a) => shiftAnchor(a, view, -1))}
                onNext={() => setAnchor((a) => shiftAnchor(a, view, 1))}
                loading={loading}
                error={error}
                realtimeStatus={realtimeSession?.channelStatus}
                view={view}
                anchor={anchor}
                classes={classes}
                onOpenClass={openClass}
                onPickDay={handlePickDay}
                showNewClass={showNewClass}
                onSlotCreate={showNewClass ? (d) => requestNewClass(d, 30) : undefined}
                onNewClassForDay={showNewClass ? (d) => requestNewClass(d, 60) : undefined}
            />

            {showNewClass ? (
                <NewClassModal
                    open={modalOpen}
                    onOpenChange={handleNewClassModalOpenChange}
                    onCreated={() => void load()}
                    initialScheduledAt={newClassPreset?.at ?? null}
                    initialDurationMinutes={newClassPreset?.duration}
                />
            ) : null}

            <ClassDetailDrawer
                open={drawerOpen}
                onOpenChange={setDrawerOpen}
                class={selected}
                allowManagement={allowClassManagement}
                viewerRole={viewerRole}
                viewerUserId={viewerUserId}
                onEdit={() => {
                    setDrawerOpen(false);
                    setEditOpen(true);
                }}
                onDeleted={() => void load()}
                onClassUpdated={(c) => {
                    setSelected(c);
                    setClasses((prev) => prev.map((x) => (x.id === c.id ? c : x)));
                }}
            />

            <EditClassModal
                open={editOpen}
                onOpenChange={setEditOpen}
                class={selected}
                onSaved={() => void load()}
            />
        </div>
    );
}

function AgendaPanel({
    heading,
    onPrev,
    onNext,
    loading,
    error,
    realtimeStatus,
    view,
    anchor,
    classes,
    onOpenClass,
    onPickDay,
    showNewClass,
    onSlotCreate,
    onNewClassForDay,
}: {
    heading: string;
    onPrev: () => void;
    onNext: () => void;
    loading: boolean;
    error: string | null;
    realtimeStatus?: string;
    view: ScheduleView;
    anchor: Date;
    classes: ScheduledClass[];
    onOpenClass: (c: ScheduledClass) => void;
    onPickDay: (d: Date) => void;
    showNewClass: boolean;
    onSlotCreate?: (startLocal: Date) => void;
    onNewClassForDay?: (dayStart: Date) => void;
}) {
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <Button color="secondary" size="sm" iconLeading={ChevronLeft} aria-label="Periodo anterior" onClick={onPrev} />
                    <Button color="secondary" size="sm" iconLeading={ChevronRight} aria-label="Periodo siguiente" onClick={onNext} />
                </div>
                <p className="text-sm font-medium text-secondary">{heading}</p>
            </div>

            {loading ? <p className="text-sm text-tertiary">Cargando…</p> : null}
            {!loading && realtimeStatus === "connecting" ? (
                <p className="text-xs text-utility-orange-700">Estableciendo tiempo real…</p>
            ) : null}
            {error ? <p className={cx("text-sm text-utility-red-700")}>{error}</p> : null}

            {!loading && !error ? (
                <>
                    {view === "month" ? (
                        <CalendarMonthGrid
                            anchorMonth={anchor}
                            classes={classes}
                            onOpenClass={onOpenClass}
                            onPickDay={onPickDay}
                            showNewClass={showNewClass}
                            onNewClassForDay={onNewClassForDay}
                        />
                    ) : null}
                    {view === "week" ? (
                        <CalendarWeekGrid
                            anchor={anchor}
                            classes={classes}
                            onOpenClass={onOpenClass}
                            showNewClass={showNewClass}
                            onSlotCreate={onSlotCreate}
                        />
                    ) : null}
                    {view === "day" ? (
                        <CalendarDayTimeline
                            anchor={anchor}
                            classes={classes}
                            onOpenClass={onOpenClass}
                            showNewClass={showNewClass}
                            onSlotCreate={onSlotCreate}
                        />
                    ) : null}
                    {view === "agenda" ? (
                        <CalendarAgendaView
                            anchor={anchor}
                            classes={classes}
                            onOpenClass={onOpenClass}
                            showNewClass={showNewClass}
                            onNewClassForDay={onNewClassForDay}
                        />
                    ) : null}
                </>
            ) : null}
        </div>
    );
}
