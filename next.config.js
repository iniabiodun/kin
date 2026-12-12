/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  images: {
    unoptimized: true,
  },
  reactStrictMode: true,
  trailingSlash: true,
  // Keep preview screenshots spotless (no bottom-left Next.js badge)
  devIndicators: false,
};

module.exports = nextConfig;
