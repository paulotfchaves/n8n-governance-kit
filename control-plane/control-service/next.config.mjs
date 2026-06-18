/** @type {import('next').NextConfig} */
const nextConfig = {
  // pg e modulo node — externaliza pra nao tentar bundlar no server.
  experimental: { serverComponentsExternalPackages: ['pg'] },
};
export default nextConfig;
