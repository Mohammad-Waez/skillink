import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateRatingDto } from './dto/create-rating.dto.js';
import { ListRatingsDto } from './dto/list-ratings.dto.js';

@Injectable()
export class RatingsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(raterId: number, dto: CreateRatingDto) {
    const a = await this.prisma.agreement.findUnique({
      where: { id: dto.agreementId },
    });
    if (!a || (a.studentId !== raterId && a.providerId !== raterId)) {
      throw new NotFoundException('Agreement not found');
    }
    if (a.status !== 'COMPLETED') {
      throw new BadRequestException('Only completed agreements can be rated');
    }

    const exists = await this.prisma.rating.findUnique({
      where: { agreementId_raterId: { agreementId: a.id, raterId } },
      select: { id: true },
    });
    if (exists) {
      throw new ConflictException('You already rated this agreement');
    }

    const ratedId = a.studentId === raterId ? a.providerId : a.studentId;

    return this.prisma.rating.create({
      data: {
        agreementId: a.id,
        raterId,
        ratedId,
        stars: dto.stars,
        comment: dto.comment,
      },
    });
  }

  async forAgreement(userId: number, agreementId: number) {
    const a = await this.prisma.agreement.findUnique({ where: { id: agreementId } });
    if (!a || (a.studentId !== userId && a.providerId !== userId)) {
      throw new NotFoundException('Agreement not found');
    }
    const ratings = await this.prisma.rating.findMany({ where: { agreementId } });
    return {
      mine: ratings.find((r) => r.raterId === userId) ?? null,
      theirs: ratings.find((r) => r.raterId !== userId) ?? null,
      canRate: a.status === 'COMPLETED' && !ratings.some((r) => r.raterId === userId),
    };
  }

  async listForUser(userId: number, q: ListRatingsDto) {
    const where = { ratedId: userId };
    const [items, total, agg] = await this.prisma.$transaction([
      this.prisma.rating.findMany({
        where,
        select: {
          id: true,
          stars: true,
          comment: true,
          createdAt: true,
          agreementId: true,
          workshopId: true,
          rater: { select: { id: true, name: true, avatarUrl: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.rating.count({ where }),
      this.prisma.rating.aggregate({ where, _avg: { stars: true } }),
    ]);
    return {
      average: agg._avg.stars ? Number(agg._avg.stars.toFixed(2)) : null,
      items,
      meta: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
    };
  }
}