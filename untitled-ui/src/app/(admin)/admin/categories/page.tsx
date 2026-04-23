import { AdminCategoriesClient } from "@/components/schedule/admin-categories-client";

type AdminCategoriesPageProps = {
    params: Promise<Record<string, string | string[] | undefined>>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AdminCategoriesPage({ params, searchParams }: AdminCategoriesPageProps) {
    await params;
    await searchParams;
    return <AdminCategoriesClient />;
}
