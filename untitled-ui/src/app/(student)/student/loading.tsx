import { LoadingIndicator } from "@/components/application/loading-indicator/loading-indicator";

export default function StudentSegmentLoading() {
    return (
        <div className="flex min-h-[40vh] items-center justify-center py-12">
            <LoadingIndicator type="line-spinner" size="md" label="Cargando…" />
        </div>
    );
}
