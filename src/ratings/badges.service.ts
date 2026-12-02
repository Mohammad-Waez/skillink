import { Injectable } from '@nestjs/common';
import { isPremiumActive } from '../common/utils/premium.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

@Injectable()
export class BadgesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async forUser(userId: number) {
    const [user, cfg, completed, hours, rating] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          untilPremium: true,
          company: { select: { status: true, packageExpiresAt: true } },
        },
      }),
      this.config(),
      this.prisma.agreement.count({
        where: { providerId: userId, status: 'COMPLETED' },
      }),
      this.prisma.hourTransaction.aggregate({
        where: { userId, type: 'TRANSFER', amount: { gt: 0 } },
        _sum: { amount: true },
      }),
      // تقييمات المقدم فقط: اتفاقيات كان فيها مقدماً + الورش
      this.prisma.rating.aggregate({
        where: {
          ratedId: userId,
          OR: [{ agreement: { providerId: userId } }, { workshopId: { not: null } }],
        },
        _avg: { stars: true },
      }),
    ]);

    const hoursEarned = hours._sum.amount ?? 0;
    const avg = rating._avg.stars ? Number(rating._avg.stars.toFixed(2)) : 0;

    return {
      verified: user ? isPremiumActive(user) : false,
      trusted: completed >= cfg.trustedAgreements && avg >= cfg.trustedAvg,
      expert: hoursEarned >= cfg.expertHours && avg >= cfg.expertAvg,
      progress: {
        completedAsProvider: completed,
        hoursEarned,
        providerRatingAverage: avg || null,
      },
    };
  }

  private async config() {
    const [trustedAgreements, trustedAvg, expertHours, expertAvg] = await Promise.all([
      this.settings.getInt('TRUSTED_MIN_AGREEMENTS'),
      this.settings.getNumber('TRUSTED_MIN_AVG'),
      this.settings.getInt('EXPERT_MIN_HOURS'),
      this.settings.getNumber('EXPERT_MIN_AVG'),
    ]);
    return { trustedAgreements, trustedAvg, expertHours, expertAvg };
  }
}