import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: '/privacy-policy', destination: '/privacy', permanent: true },
      { source: '/tos', destination: '/terms', permanent: true },
      { source: '/cookies', destination: '/cookie-policy', permanent: true },
      { source: '/refund', destination: '/refund-policy', permanent: true },
      { source: '/ai', destination: '/ai-policy', permanent: true },
    ];
  },
};
export default nextConfig;
