import { NextResponse } from "next/server";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { mapServiceCategoryFromDb } from "@/lib/mappers/schedule";
import { serviceCategoryPatchSchema } from "@/lib/validation/sprint2";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    const { id } = await context.params;

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = serviceCategoryPatchSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten().formErrors.join(", ") }, { status: 400 });
    }

    const { data: currentCat, error: curErr } = await session.supabase
        .from("service_categories")
        .select("id, format")
        .eq("id", id)
        .maybeSingle();

    if (curErr || !currentCat) {
        const status = curErr?.code === "PGRST116" ? 404 : 500;
        return NextResponse.json({ error: curErr?.message ?? "No encontrada" }, { status });
    }

    const b = parsed.data;
    if (b.format !== undefined && b.format !== currentCat.format) {
        const nowIso = new Date().toISOString();
        if (b.format === "group" && currentCat.format === "individual") {
            const { count, error: cErr } = await session.supabase
                .from("scheduled_classes")
                .select("*", { count: "exact", head: true })
                .eq("service_category_id", id)
                .eq("is_group", false)
                .gte("scheduled_at", nowIso);

            if (cErr) {
                return NextResponse.json({ error: cErr.message }, { status: 500 });
            }
            if ((count ?? 0) > 0) {
                return NextResponse.json(
                    {
                        error:
                            "No se puede cambiar la categoría a grupal: hay clases individuales futuras que la usan. Reasigna o cancela esas clases primero.",
                    },
                    { status: 409 },
                );
            }
        }

        if (b.format === "individual" && currentCat.format === "group") {
            const { count, error: cErr } = await session.supabase
                .from("scheduled_classes")
                .select("*", { count: "exact", head: true })
                .eq("service_category_id", id)
                .eq("is_group", true)
                .gte("scheduled_at", nowIso);

            if (cErr) {
                return NextResponse.json({ error: cErr.message }, { status: 500 });
            }
            if ((count ?? 0) > 0) {
                return NextResponse.json(
                    {
                        error:
                            "No se puede cambiar la categoría a individual: hay clases grupales futuras que la usan. Reasigna o cancela esas clases primero.",
                    },
                    { status: 409 },
                );
            }
        }
    }

    const patch: Record<string, string | number | boolean | null> = {};
    if (b.name !== undefined) patch.name = b.name;
    if (b.format !== undefined) patch.format = b.format;
    if (b.modality !== undefined) patch.modality = b.modality;
    if (b.discipline !== undefined) patch.discipline = b.discipline;
    if (b.studentPrice !== undefined) patch.student_price = b.studentPrice;
    if (b.teacherRate !== undefined) patch.teacher_rate = b.teacherRate;
    if (b.isActive !== undefined) patch.is_active = b.isActive;

    const { data, error } = await session.supabase.from("service_categories").update(patch).eq("id", id).select("*").single();

    if (error) {
        const status = error.code === "PGRST116" ? 404 : 500;
        return NextResponse.json({ error: error.message }, { status });
    }

    const category = mapServiceCategoryFromDb(data as Parameters<typeof mapServiceCategoryFromDb>[0]);
    return NextResponse.json({ success: true, category });
}
