import { NotFoundClient } from "./not-found-client";

type NotFoundProps = {
    params: Promise<Record<string, string | string[] | undefined>>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NotFound({ params, searchParams }: NotFoundProps) {
    await params;
    await searchParams;
    return <NotFoundClient />;
}
