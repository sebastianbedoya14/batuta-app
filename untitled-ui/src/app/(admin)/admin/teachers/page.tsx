import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";

type TeacherRow = {
    id: string;
    email: string;
    full_name: string;
    is_active: boolean;
};

export default async function AdminTeachersPage() {
    await requireRole("admin");
    const supabase = await createSupabaseServerClient();

    const { data: teachers, error } = await supabase
        .from("users")
        .select("id, email, full_name, is_active")
        .eq("role", "teacher")
        .order("full_name", { ascending: true })
        .returns<TeacherRow[]>();

    return (
        <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-1">
                <h1 className="text-display-xs font-semibold text-primary">Profesores</h1>
                <p className="text-sm text-tertiary">
                    Usuarios con rol profesor. Para asignar clases y horarios usa la{" "}
                    <Link href="/admin/schedule" className="font-medium text-brand-secondary underline">
                        agenda
                    </Link>
                    .
                </p>
                {error ? <p className="text-sm text-utility-red-700">No se pudo cargar la lista: {error.message}</p> : null}
            </div>

            <section className="rounded-xl border border-secondary bg-primary p-4 shadow-xs">
                {teachers && teachers.length === 0 ? (
                    <p className="text-sm text-secondary">No hay profesores registrados en la tabla de usuarios.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[28rem] text-left text-sm">
                            <thead>
                                <tr className="border-b border-secondary text-quaternary">
                                    <th className="pb-2 pr-4 font-medium">Nombre</th>
                                    <th className="pb-2 pr-4 font-medium">Correo</th>
                                    <th className="pb-2 font-medium">Estado</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(teachers ?? []).map((t) => (
                                    <tr key={t.id} className="border-b border-secondary last:border-0">
                                        <td className="py-3 pr-4 font-medium text-primary">{t.full_name}</td>
                                        <td className="py-3 pr-4 text-secondary">{t.email}</td>
                                        <td className="py-3 text-secondary">{t.is_active ? "Activo" : "Inactivo"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
