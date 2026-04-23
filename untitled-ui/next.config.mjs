/** @type {import('next').NextConfig} */
const nextConfig = {
    devIndicators: {
        position: "top-left",
    },
    experimental: {
        optimizePackageImports: ["@untitledui/icons"],
    },
};

export default nextConfig;
