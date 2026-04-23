/**
 * True when `activeUrl` equals `href` or is a nested segment under `href`.
 * Root `"/"` only matches exactly so it is not active for every path.
 */
export function isNavHrefActive(href: string | undefined, activeUrl?: string): boolean {
    if (!activeUrl || !href) return false;
    if (href === activeUrl) return true;
    if (href !== "/" && activeUrl.startsWith(href + "/")) return true;
    return false;
}
