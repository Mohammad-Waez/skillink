import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const settings: Record<string, string> = {
  WELCOME_GIFT_HOURS: '2',
  REQUEST_REPLY_DAYS: '3',
  AUTO_CONFIRM_DAYS: '3',
  DISPUTE_REPLY_DAYS: '3',
  PREMIUM_DAYS: '30',
  PREMIUM_PRICE: '10',
  HOUR_PRICE: '2',
  COMPANY_PACKAGE_PRICE: '100',
  COMPANY_MAX_EMPLOYEES: '10',
  COMPANY_MONTHLY_HOURS: '2',
  WORKSHOP_COMMISSION_PERCENT: '10',
  WORKSHOP_WITHDRAW_HOURS_BEFORE: '24',
  TRUSTED_MIN_AGREEMENTS: '5',
  TRUSTED_MIN_AVG: '4',
  EXPERT_MIN_HOURS: '20',
  EXPERT_MIN_AVG: '4.5',
};

const categories = ['لغات', 'تصميم', 'طبخ', 'عزف', 'برمجة', 'خياطة'];

async function main() {
  for (const [key, value] of Object.entries(settings)) {
    await prisma.setting.upsert({
      where: { key },
      update: {},
      create: { key, value },
    });
  }

  for (const name of categories) {
    await prisma.category.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  await prisma.user.upsert({
    where: { email: 'admin@skillink.com' },
    update: {},
    create: {
      name: 'Admin',
      email: 'admin@skillink.com',
      phone: '0000000000',
      passwordHash: await bcrypt.hash('Admin@12345', 10),
      role: 'ADMIN',
    },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());