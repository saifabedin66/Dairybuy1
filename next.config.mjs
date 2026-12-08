/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the privileged sign-in page outside src/app/admin/layout.tsx so
  // unauthenticated visitors can reach it without passing the Admin guard.
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/admin/login",
          destination: "/admin-login",
        },
      ],
    };
  },
  // Hostinger runs the standard Next.js Node server via `next start`.
  // Do not enable standalone output unless the deployment start command is
  // switched to .next/standalone/server.js and public/static assets are copied.
};

export default nextConfig;
