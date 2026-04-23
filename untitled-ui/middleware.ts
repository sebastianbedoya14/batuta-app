import { createServerClient } from "@supabase/ssr";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { ROLE_DASHBOARD_PATH, ROLE_ROOT_PATH, getRequiredRoleFromPath } from "@/lib/auth/roles";
import type { UserRole } from "@/types/business";

const PUBLIC_PATHS = new Set(["/login"]);

function createLoginRedirect(request: NextRequest) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
}

function createDashboardRedirect(request: NextRequest, role: UserRole) {
    const url = request.nextUrl.clone();
    url.pathname = ROLE_DASHBOARD_PATH[role];
    return NextResponse.redirect(url);
}

export async function middleware(request: NextRequest) {
    let response = NextResponse.next({
        request,
    });

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
                    response = NextResponse.next({ request });
                    cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
                },
            },
        },
    );

    const {
        data: { user },
    } = await supabase.auth.getUser();

    const pathname = request.nextUrl.pathname;
    const isPublicPath = PUBLIC_PATHS.has(pathname);
    const requestedRole = getRequiredRoleFromPath(pathname);

    if (!user) {
        if (isPublicPath) {
            return response;
        }

        if (requestedRole || pathname === "/") {
            return createLoginRedirect(request);
        }

        return response;
    }

    const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single<{ role: UserRole }>();
    if (!profile) {
        if (isPublicPath) {
            return response;
        }

        return createLoginRedirect(request);
    }

    if (isPublicPath || pathname === "/") {
        return createDashboardRedirect(request, profile.role);
    }

    if (!requestedRole) {
        return response;
    }

    if (requestedRole !== profile.role) {
        return createDashboardRedirect(request, profile.role);
    }

    if (pathname === ROLE_ROOT_PATH[profile.role]) {
        return createDashboardRedirect(request, profile.role);
    }

    return response;
}

export const config = {
    matcher: ["/((?!_next/static|_next/image|favicon.ico|api/public).*)"],
};
