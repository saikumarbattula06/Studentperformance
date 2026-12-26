import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: [
    '@prisma/client',
    'bcryptjs',
    'jszip',
    'mammoth',
    'multer',
    'pdf-parse',
    'pdfkit',
  ],
};

export default nextConfig;
