"use client";

import { useContext } from "react";
import { OverlayTriggerStateContext } from "react-aria-components";
import { ScheduleClassList } from "@/components/schedule/schedule-class-list";
import type { ScheduledClass } from "@/types/business";

interface ScheduleClassListCloseOnSelectProps {
    classes: ScheduledClass[];
    onOpenClass: (c: ScheduledClass) => void;
}

/** Closes the parent RAC `DialogTrigger` popover before opening class detail. */
export function ScheduleClassListCloseOnSelect({ classes, onOpenClass }: ScheduleClassListCloseOnSelectProps) {
    const overlayState = useContext(OverlayTriggerStateContext);
    const handleClassClick = (c: ScheduledClass) => {
        overlayState?.close();
        onOpenClass(c);
    };
    return <ScheduleClassList classes={classes} onClassClick={handleClassClick} />;
}
