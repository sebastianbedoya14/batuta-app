import { LoginClient } from "./login-client";

type LoginPageProps = {
    params: Promise<Record<string, string | string[] | undefined>>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LoginPage({ params, searchParams }: LoginPageProps) {
    await params;
    await searchParams;
    return <LoginClient />;
}
