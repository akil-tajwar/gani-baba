import type { NextConfig } from 'next'

// Set at build time; in production this is the public site URL
const siteUrl = process.env.NEXT_PUBLIC_API_BASE_URL
  ? new URL(process.env.NEXT_PUBLIC_API_BASE_URL)
  : null

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  images: {
    dangerouslyAllowLocalIP: true,
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '4000',
        pathname: '/uploads/**', // product images served by the backend
      },
      ...(siteUrl
        ? [
            {
              protocol: siteUrl.protocol.replace(':', '') as 'http' | 'https',
              hostname: siteUrl.hostname,
              port: siteUrl.port,
              pathname: '/uploads/**',
            },
          ]
        : []),
    ],
  },
}

export default nextConfig
