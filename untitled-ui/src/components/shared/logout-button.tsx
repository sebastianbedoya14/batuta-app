"use client";

import { useState } from "react";
import { LogOut01 } from "@untitledui/icons";
import { useRouter } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { createSupabaseBrowserClient } from "@/lib/db/supabase";
import { cx } from "@/utils/cx";

export function LogoutButton({ className }: { className?: string }) {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);

    const onLogout = async () => {
        setIsLoading(true);
        const supabase = createSupabaseBrowserClient();
        await supabase.auth.signOut();
        router.push("/login");
        router.refresh();
        setIsLoading(false);
    };

    return (
        <Button
            color="secondary"
            size="sm"
            className={cx(className)}
            iconLeading={LogOut01}
            isLoading={isLoading}
            onClick={onLogout}
        >
            Cerrar sesión
        </Button>
    );
}
