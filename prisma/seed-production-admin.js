import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const PRODUCTION_HOST =
  'ep-bitter-rice-bild3pvy.c-5.ap-southeast-1.aws.neon.tech';

async function main() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is missing.');
  }

  const parsedUrl = new URL(databaseUrl);

  if (!['postgresql:', 'postgres:'].includes(parsedUrl.protocol)) {
    throw new Error('Invalid PostgreSQL connection URL.');
  }

  if (parsedUrl.hostname !== PRODUCTION_HOST) {
    throw new Error(
      'Safety check failed: this is not the verified Production database.',
    );
  }

  if (process.env.CONFIRM_PRODUCTION_ADMIN_SEED !== 'YES') {
    throw new Error('Set CONFIRM_PRODUCTION_ADMIN_SEED=YES to continue.');
  }

  const fullName = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const mobile = process.env.ADMIN_MOBILE?.trim() || null;
  const password = process.env.ADMIN_PASSWORD;

  if (!fullName || !email || !password) {
    throw new Error('ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD are required.');
  }

  if (password.length < 12) {
    throw new Error('Admin password must be at least 12 characters.');
  }

  if (mobile && !/^01[3-9]\d{8}$/.test(mobile)) {
    throw new Error('Invalid Bangladesh mobile number.');
  }

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl,
      },
    },
  });

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      if (existing.role !== 'ADMIN') {
        throw new Error('This email already belongs to a non-ADMIN account.');
      }

      console.log('An Admin with this email already exists.');
      console.log('No database changes were made.');
      return;
    }

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const admin = await prisma.user.create({
      data: {
        fullName,
        email,
        mobile,
        passwordHash,
        role: 'ADMIN',
        isActive: true,
        mustResetPw: false,
      },
    });

    console.log('Production Admin created successfully.');
    console.log(`Admin email: ${admin.email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Production Admin seed failed:', error.message);
  process.exitCode = 1;
});
