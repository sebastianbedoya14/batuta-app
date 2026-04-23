"use client";

import { useEffect } from "react";
import { Button } from "@/components/base/buttons/button";
import { EmptyState } from "@/components/application/empty-state/empty-state";

export default function TeacherSegmentError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        console.error("[teacher]", error);
    }, [error]);

    return (
        <div className="flex min-h-[50vh] flex-col items-center justify-center px-4 py-10">
            <EmptyState size="md">
                <EmptyState.Header pattern="none" />
                <EmptyState.Content>
                    <EmptyState.Title>No se pudo cargar esta sección</EmptyState.Title>
                    <EmptyState.Description>
                        Ocurrió un error al mostrar el contenido. Puedes reintentar o volver al inicio.
                    </EmptyState.Description>
                </EmptyState.Content>
                <EmptyState.Footer className="flex-wrap justify-center gap-2">
                    <Button type="button" color="primary" onClick={() => reset()}>
                        Reintentar
                    </Button>
                    <Button href="/teacher/dashboard" color="secondary">
                        Ir al inicio
                    </Button>
                </EmptyState.Footer>
            </EmptyState>
        </div>
    );
}
