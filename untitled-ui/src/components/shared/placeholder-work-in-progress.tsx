"use client";

import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/application/empty-state/empty-state";

interface PlaceholderWorkInProgressProps {
    title: string;
    description: string;
    actionHref: string;
    actionLabel: string;
}

/** Pantalla mínima “en construcción” para rutas ya enlazadas en el menú. */
export function PlaceholderWorkInProgress({ title, description, actionHref, actionLabel }: PlaceholderWorkInProgressProps) {
    return (
        <div className="flex min-h-[50vh] flex-col items-center justify-center px-4 py-10">
            <EmptyState size="md">
                <EmptyState.Header pattern="none" />
                <EmptyState.Content>
                    <EmptyState.Title>{title}</EmptyState.Title>
                    <EmptyState.Description>{description}</EmptyState.Description>
                </EmptyState.Content>
                <EmptyState.Footer>
                    <Button href={actionHref} color="primary">
                        {actionLabel}
                    </Button>
                </EmptyState.Footer>
            </EmptyState>
        </div>
    );
}
