/** @type {import('next').NextConfig} */
const isExport = process.env.NEXT_EXPORT === "true";
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim();

const nextConfig = {
  reactStrictMode: true,
  ...(isExport
    ? {
        output: "export",
        trailingSlash: true,
        images: {
          unoptimized: true,
        },
        ...(basePath ? { basePath, assetPrefix: basePath } : {}),
      }
    : {}),
};

export default nextConfig;
