/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 纯前端应用，导出为静态站点，方便部署到 Vercel / Netlify / GitHub Pages 等免费静态托管
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
