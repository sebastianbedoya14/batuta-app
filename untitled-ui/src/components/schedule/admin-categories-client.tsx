"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { CreateCategoryModal } from "@/components/schedule/create-category-modal";
import { EditCategoryModal } from "@/components/schedule/edit-category-modal";
import { cx } from "@/utils/cx";
import type { ServiceCategory } from "@/types/business";

export function AdminCategoriesClient() {
    const [categories, setCategories] = useState<ServiceCategory[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState<ServiceCategory | null>(null);
    const [editOpen, setEditOpen] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch("/api/service-categories");
            const json = (await res.json()) as { categories?: ServiceCategory[]; error?: string };
            if (!res.ok) {
                setError(json.error ?? "Error al cargar");
                return;
            }
            setCategories(json.categories ?? []);
        } catch {
            setError("Error de red");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const reactivate = async (id: string) => {
        setError(null);
        try {
            const res = await fetch(`/api/service-categories/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isActive: true }),
            });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) {
                setError(json.error ?? "Error al reactivar");
                return;
            }
            await load();
        } catch {
            setError("Error de red");
        }
    };

    const deactivate = async (id: string) => {
        setError(null);
        try {
            const res = await fetch(`/api/service-categories/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isActive: false }),
            });
            const json = (await res.json()) as { error?: string };
            if (!res.ok) {
                setError(json.error ?? "Error al desactivar");
                return;
            }
            await load();
        } catch {
            setError("Error de red");
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-display-xs font-semibold text-primary">Categorías de servicio</h1>
                    <p className="mt-1 text-sm text-tertiary">Crear, editar, reactivar y desactivar categorías (borrado lógico).</p>
                </div>
                <Button color="primary" onClick={() => setCreateOpen(true)}>
                    Crear categoría
                </Button>
            </div>

            {error ? <p className="text-sm text-utility-red-700">{error}</p> : null}

            <section>
                <h2 className="text-md font-semibold text-primary">Listado</h2>
                {loading ? <p className="mt-2 text-sm text-tertiary">Cargando…</p> : null}
                {!loading && categories.length === 0 ? (
                    <p className="mt-2 text-sm text-tertiary">No hay categorías.</p>
                ) : null}
                <ul className="mt-4 flex flex-col gap-2">
                    {categories.map((c) => (
                        <li
                            key={c.id}
                            className={cx(
                                "flex flex-col gap-3 rounded-lg border border-secondary bg-primary px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
                                !c.isActive && "opacity-60",
                            )}
                        >
                            <div>
                                <p className="font-medium text-primary">{c.name}</p>
                                <p className="text-sm text-tertiary">
                                    {c.format === "group" ? "Grupal" : "Individual"} · {c.modality === "at_home" ? "Domicilio" : "Sede"}
                                    {!c.isActive ? " · Inactiva" : ""}
                                </p>
                                <p className="text-xs text-quaternary">
                                    Estudiante: {c.studentPrice} · Profesor: {c.teacherRate}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    color="secondary"
                                    size="sm"
                                    onClick={() => {
                                        setEditing(c);
                                        setEditOpen(true);
                                    }}
                                >
                                    Editar
                                </Button>
                                {c.isActive ? (
                                    <Button type="button" color="secondary" size="sm" onClick={() => void deactivate(c.id)}>
                                        Desactivar
                                    </Button>
                                ) : (
                                    <Button type="button" color="primary" size="sm" onClick={() => void reactivate(c.id)}>
                                        Reactivar
                                    </Button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            <CreateCategoryModal open={createOpen} onOpenChange={setCreateOpen} onCreated={() => void load()} />

            <EditCategoryModal
                open={editOpen}
                onOpenChange={setEditOpen}
                category={editing}
                onSaved={() => void load()}
            />
        </div>
    );
}
