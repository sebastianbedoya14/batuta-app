"use client";

import { useState } from "react";
import { AlertCircle, Lock01, Mail01 } from "@untitledui/icons";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { createSupabaseBrowserClient } from "@/lib/db/supabase";
import type { UserRole } from "@/types/business";

const ROLE_DASHBOARD_PATH: Record<UserRole, string> = {
    admin: "/admin/dashboard",
    teacher: "/teacher/dashboard",
    student: "/student/dashboard",
};

export function LoginClient() {
    const router = useRouter();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError(null);
        setIsLoading(true);

        const supabase = createSupabaseBrowserClient();
        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (signInError) {
            setError("Credenciales inválidas. Verifica tu correo y contraseña.");
            setIsLoading(false);
            return;
        }

        const userId = signInData.user?.id;
        if (!userId) {
            setError("No fue posible identificar tu usuario autenticado. Intenta nuevamente.");
            setIsLoading(false);
            return;
        }

        const { data: profileData, error: profileError } = await supabase
            .from("users")
            .select("role, is_active")
            .eq("id", userId)
            .single();

        const profile = profileData as { role: UserRole; is_active: boolean } | null;

        if (profileError || !profile) {
            setError("Tu cuenta no tiene perfil en el sistema. Contacta al administrador.");
            setIsLoading(false);
            return;
        }

        if (!profile.is_active) {
            setError("Tu cuenta está inactiva. Contacta al administrador.");
            setIsLoading(false);
            return;
        }

        if (!(profile.role in ROLE_DASHBOARD_PATH)) {
            setError("Tu cuenta tiene un rol inválido. Contacta al administrador.");
            setIsLoading(false);
            return;
        }

        router.replace(ROLE_DASHBOARD_PATH[profile.role]);
        router.refresh();
        setIsLoading(false);
    };

    return (
        <div className="flex min-h-dvh items-center justify-center bg-secondary px-4">
            <div className="w-full max-w-md rounded-2xl border border-secondary bg-primary p-8 shadow-sm">
                <div className="mb-6">
                    <h1 className="text-2xl font-semibold tracking-tight text-primary">Batuta</h1>
                    <p className="mt-1 text-sm text-tertiary">Inicia sesión para continuar</p>
                </div>

                <form className="space-y-4" onSubmit={onSubmit}>
                    <Input label="Correo" type="email" icon={Mail01} value={email} onChange={setEmail} isRequired />
                    <Input label="Contraseña" type="password" icon={Lock01} value={password} onChange={setPassword} isRequired />

                    {error && (
                        <div className="flex items-center gap-2 rounded-lg border border-error_subtle bg-error-primary p-3 text-sm text-error-primary">
                            <AlertCircle className="size-4" />
                            <span>{error}</span>
                        </div>
                    )}

                    <Button type="submit" size="md" className="w-full" isLoading={isLoading}>
                        Entrar
                    </Button>
                </form>
            </div>
        </div>
    );
}
