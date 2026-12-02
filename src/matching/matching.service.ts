import { BadRequestException, Injectable } from '@nestjs/common';
import { paginate } from '../common/dto/pagination.dto.js';
import { isPremiumActive } from '../common/utils/premium.util.js';
import { SessionPreference } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MatchQueryDto } from './dto/match-query.dto.js';
import { SearchQueryDto } from './dto/search-query.dto.js';

@Injectable()
export class MatchingService {
  constructor(private readonly prisma: PrismaService) {}

  async suggestions(userId: number, q: MatchQueryDto) {
    const mine = await this.myCategories(userId);
    if (mine.wanted.length === 0) {
      return paginate([], q.page, q.limit);
    }
    return this.find(userId, mine.wanted, mine.offered, q);
  }

  async search(userId: number, q: SearchQueryDto) {
    const category = await this.prisma.category.findUnique({
      where: { id: q.categoryId },
    });
    if (!category || category.isHidden) {
      throw new BadRequestException('Category is not available');
    }
    const mine = await this.myCategories(userId);
    return this.find(userId, [q.categoryId], mine.offered, q);
  }

  private async myCategories(userId: number) {
    const skills = await this.prisma.skillUser.findMany({
      where: { userId, isActive: true },
      select: { kind: true, categoryId: true },
    });
    const ids = (kind: 'OFFER' | 'WANT') => [
      ...new Set(skills.filter((s) => s.kind === kind).map((s) => s.categoryId)),
    ];
    return { offered: ids('OFFER'), wanted: ids('WANT') };
  }

  private async find(
    userId: number,
    categoryIds: number[],
    myOfferedIds: number[],
    q: MatchQueryDto,
  ) {
    const sessionFilter = q.sessionType
      ? {
          sessionPreference: {
            in: ['BOTH', q.sessionType] as SessionPreference[],
          },
        }
      : {};

    const skills = await this.prisma.skillUser.findMany({
      where: {
        kind: 'OFFER',
        isActive: true,
        categoryId: { in: categoryIds },
        category: { isHidden: false },
        user: {
          id: { not: userId },
          role: 'USER',
          isActive: true,
          ...sessionFilter,
        },
      },
      select: {
        id: true,
        description: true,
        category: { select: { id: true, name: true } },
        user: {
          select: {
            id: true,
            name: true,
            avatarUrl: true,
            sessionPreference: true,
            location: true,
            untilPremium: true,
            company: { select: { status: true, packageExpiresAt: true } },
          },
        },
      },
    });

    if (skills.length === 0) return paginate([], q.page, q.limit);

    const providerIds = [...new Set(skills.map((s) => s.user.id))];

    const [mutualRows, ratingRows] = await Promise.all([
      myOfferedIds.length
        ? this.prisma.skillUser.findMany({
            where: {
              userId: { in: providerIds },
              kind: 'WANT',
              isActive: true,
              categoryId: { in: myOfferedIds },
            },
            select: { userId: true },
            distinct: ['userId'],
          })
        : Promise.resolve([] as { userId: number }[]),
      this.prisma.rating.groupBy({
        by: ['ratedId'],
        where: { ratedId: { in: providerIds } },
        _avg: { stars: true },
        _count: { _all: true },
      }),
    ]);

    const mutual = new Set(mutualRows.map((r) => r.userId));
    const ratings = new Map(
      ratingRows.map((r) => [
        r.ratedId,
        { avg: r._avg.stars, count: r._count._all },
      ]),
    );

    const results = skills.map((s) => {
      const rating = ratings.get(s.user.id);
      const avg = rating?.avg != null ? Number(rating.avg.toFixed(2)) : null;
      return {
        skillId: s.id,
        description: s.description,
        category: s.category,
        isMutual: mutual.has(s.user.id),
        isVerified: isPremiumActive(s.user),
        ratingAverage: avg,
        ratingCount: rating?.count ?? 0,
        user: {
          id: s.user.id,
          name: s.user.name,
          avatarUrl: s.user.avatarUrl,
          sessionPreference: s.user.sessionPreference,
          location: s.user.location,
        },
      };
    });

    results.sort(
      (a, b) =>
        Number(b.isMutual) - Number(a.isMutual) ||
        Number(b.isVerified) - Number(a.isVerified) ||
        (b.ratingAverage ?? -1) - (a.ratingAverage ?? -1) ||
        b.ratingCount - a.ratingCount ||
        a.skillId - b.skillId,
    );

    return paginate(results, q.page, q.limit);
  }
}