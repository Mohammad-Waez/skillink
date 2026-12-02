import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { HoursService } from '../hours/hours.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { BuyHoursDto } from './dto/buy-hours.dto.js';
import { ListPaymentsDto } from './dto/list-payments.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly hours: HoursService,
  ) {}

  async buyPremium(userId: number) {
    const [price, days] = await Promise.all([
      this.settings.get('PREMIUM_PRICE'),
      this.settings.getInt('PREMIUM_DAYS'),
    ]);

    return this.prisma.$transaction(async (tx) => {
      await this.hours.lockUsers(tx, [userId]);

      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { untilPremium: true },
      });

      const now = new Date();
      const base =
        user.untilPremium && user.untilPremium > now ? user.untilPremium : now;
      const untilPremium = new Date(base.getTime() + days * DAY_MS);

      await tx.user.update({ where: { id: userId }, data: { untilPremium } });
      const payment = await tx.payment.create({
        data: {
          userId,
          type: 'SUBSCRIPTION',
          amount: new Prisma.Decimal(price),
        },
      });

      return { payment, untilPremium };
    });
  }

  async buyHours(userId: number, dto: BuyHoursDto) {
    const unit = new Prisma.Decimal(await this.settings.get('HOUR_PRICE'));
    const amount = unit.mul(dto.hours);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { hoursBalance: { increment: dto.hours } },
        select: { hoursBalance: true, hoursReserved: true },
      });

      await tx.hourTransaction.create({
        data: {
          userId,
          type: 'PURCHASE',
          amount: dto.hours,
          note: 'Purchased hours (simulated payment)',
        },
      });

      const payment = await tx.payment.create({
        data: { userId, type: 'HOURS', amount },
      });

      return {
        payment,
        hours: {
          total: user.hoursBalance,
          reserved: user.hoursReserved,
          available: user.hoursBalance - user.hoursReserved,
        },
      };
    });
  }

  async listMine(userId: number, q: ListPaymentsDto) {
    const where: Prisma.PaymentWhereInput = { userId, type: q.type };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.payment.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
    };
  }

  async prices() {
    const [premium, hour, premiumDays] = await Promise.all([
      this.settings.get('PREMIUM_PRICE'),
      this.settings.get('HOUR_PRICE'),
      this.settings.getInt('PREMIUM_DAYS'),
    ]);
    return { premiumPrice: premium, hourPrice: hour, premiumDays };
  }
}