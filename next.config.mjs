/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 纯前端应用，导出为静态站点，方便部署到 Vercel / Netlify / GitHub Pages 等免费静态托管
  output: "export",
  images: { unoptimized: true },
  // GitHub Pages 项目页挂在 /<仓库名>/ 子路径下；本地开发时不设，保持根路径
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
};

export default nextConfig;
