import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type Tx = Prisma.TransactionClient;

export interface SettleTarget {
  id: number;
  studentId: number;
  providerId: number;
  hours: number;
}

@Injectable()
export class HoursService {
  constructor(private readonly prisma: PrismaService) {}

  // قفل الصفوف بترتيب الـ id ثابت لتجنب deadlock
  async lockUsers(tx: Tx, ids: number[]) {
    const sorted = [...new Set(ids)].sort((a, b) => a - b);
    for (const id of sorted) {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id} FOR UPDATE`;
    }
  }

  // حجز ساعات الطالب عند قبول العرض
  async reserve(tx: Tx, userId: number, hours: number, agreementId: number) {
    await this.lockUsers(tx, [userId]);

    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { hoursBalance: true, hoursReserved: true },
    });
    const available = user.hoursBalance - user.hoursReserved;
    if (available < hours) {
      throw new BadRequestException(
        `Insufficient available hours: you need ${hours}, you have ${available}. Buy more hours first.`,
      );
    }

    await tx.user.update({
      where: { id: userId },
      data: { hoursReserved: { increment: hours } },
    });
    await tx.hourTransaction.create({
      data: {
        userId,
        agreementId,
        type: 'RESERVE',
        amount: hours,
        note: 'Hours reserved for agreement',
      },
    });
  }

  // تحرير الحجز: providerShare للمقدم، والباقي يعود للطالب
  async settle(tx: Tx, a: SettleTarget, providerShare: number) {
    if (!Number.isInteger(providerShare) || providerShare < 0 || providerShare > a.hours) {
      throw new BadRequestException('Invalid hours share');
    }

    await this.lockUsers(tx, [a.studentId, a.providerId]);

    await tx.user.update({
      where: { id: a.studentId },
      data: {
        hoursReserved: { decrement: a.hours },
        hoursBalance: { decrement: providerShare },
      },
    });

    if (providerShare > 0) {
      await tx.user.update({
        where: { id: a.providerId },
        data: { hoursBalance: { increment: providerShare } },
      });
      await tx.hourTransaction.createMany({
        data: [
          {
            userId: a.studentId,
            agreementId: a.id,
            type: 'TRANSFER',
            amount: -providerShare,
            note: 'Hours paid to provider',
          },
          {
            userId: a.providerId,
            agreementId: a.id,
            type: 'TRANSFER',
            amount: providerShare,
            note: 'Hours earned',
          },
        ],
      });
    }

    const back = a.hours - providerShare;
    if (back > 0) {
      await tx.hourTransaction.create({
        data: {
          userId: a.studentId,
          agreementId: a.id,
          type: 'REFUND',
          amount: back,
          note: 'Reserved hours released',
        },
      });
    }
  }

  async summary(userId: number) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { hoursBalance: true, hoursReserved: true },
    });
    return {
      total: u.hoursBalance,
      reserved: u.hoursReserved,
      available: u.hoursBalance - u.hoursReserved,
    };
  }

  async transactions(userId: number, page: number, limit: number) {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.hourTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.hourTransaction.count({ where }),
    ]);
    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }
}