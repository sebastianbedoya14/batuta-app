import { NextResponse } from "next/server";
import { getRouteSession, requireAdmin } from "@/lib/api/route-session";
import { mapServiceCategoryFromDb } from "@/lib/mappers/schedule";
import { serviceCategoryCreateSchema as serviceCategoryCreateBodySchema } from "@/lib/validation/sprint2";
import type { ServiceCategory } from "@/types/business";

export async function GET() {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    const { data, error } = await session.supabase
        .from("service_categories")
        .select("*")
        .order("name", { ascending: true });

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const categories: ServiceCategory[] = (data ?? []).map((row) =>
        mapServiceCategoryFromDb(
            row as Parameters<typeof mapServiceCategoryFromDb>[0],
        ),
    );

    return NextResponse.json({ categories });
}

export async function POST(request: Request) {
    const session = await getRouteSession();
    if ("error" in session) {
        return NextResponse.json({ error: session.error }, { status: session.status });
    }

    if (!requireAdmin(session)) {
        return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
    }

    const parsed = serviceCategoryCreateBodySchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten().formErrors.join(", ") }, { status: 400 });
    }

    const b = parsed.data;
    const { data, error } = await session.supabase
        .from("service_categories")
        .insert({
            name: b.name,
            format: b.format,
            modality: b.modality,
            discipline: b.discipline ?? null,
            student_price: b.studentPrice,
            teacher_rate: b.teacherRate,
            is_active: true,
        })
        .select("*")
        .single();

    if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const category = mapServiceCategoryFromDb(data as Parameters<typeof mapServiceCategoryFromDb>[0]);
    return NextResponse.json({ success: true, category }, { status: 201 });
}
