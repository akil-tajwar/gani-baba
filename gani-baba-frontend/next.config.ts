import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    dangerouslyAllowLocalIP: true,
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '4000',
        pathname: '/uploads/**',
      },
      {
        protocol: 'https',
        hostname: 'ganibaba.com',
        port: '', // Changed from '4000' to match the URL without a port
        pathname: '/uploads/**',
      },
    ],
  },
}

export default nextConfig
