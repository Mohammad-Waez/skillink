import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RequestStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { CreateRequestDto } from './dto/create-request.dto.js';
import { ListRequestsDto } from './dto/list-requests.dto.js';
import { MakeOfferDto } from './dto/make-offer.dto.js';

const userBrief = { select: { id: true, name: true, avatarUrl: true } };

const requestInclude = {
  student: userBrief,
  provider: userBrief,
  skill: {
    select: {
      id: true,
      description: true,
      category: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.RequestInclude;

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async create(studentId: number, dto: CreateRequestDto) {
    await this.assertProfileComplete(studentId);

    const skill = await this.prisma.skillUser.findUnique({
      where: { id: dto.skillId },
      include: {
        user: { select: { role: true, isActive: true } },
        category: { select: { isHidden: true } },
      },
    });
    if (
      !skill ||
      !skill.isActive ||
      skill.kind !== 'OFFER' ||
      skill.user.role !== 'USER' ||
      !skill.user.isActive ||
      skill.category.isHidden
    ) {
      throw new NotFoundException('Skill not found');
    }
    if (skill.userId === studentId) {
      throw new BadRequestException('You cannot request your own skill');
    }

    const open = await this.prisma.request.findFirst({
      where: {
        studentId,
        skillId: skill.id,
        status: { in: ['PENDING', 'OFFERED'] },
      },
      select: { id: true },
    });
    if (open) {
      throw new ConflictException('You already have an open request for this skill');
    }

    const days = await this.settings.getInt('REQUEST_REPLY_DAYS');

    return this.prisma.request.create({
      data: {
        studentId,
        providerId: skill.userId,
        skillId: skill.id,
        description: dto.description,
        expiresAt: new Date(Date.now() + days * DAY_MS),
      },
      include: requestInclude,
    });
  }

  listSent(userId: number, q: ListRequestsDto) {
    return this.list({ studentId: userId }, q);
  }

  listReceived(userId: number, q: ListRequestsDto) {
    return this.list({ providerId: userId }, q);
  }

  async findOne(userId: number, id: number) {
    const req = await this.prisma.request.findUnique({
      where: { id },
      include: { ...requestInclude, agreement: { select: { id: true, status: true } } },
    });
    if (!req || (req.studentId !== userId && req.providerId !== userId)) {
      throw new NotFoundException('Request not found');
    }
    return req;
  }

  // المقدم: يعرض
  async offer(providerId: number, id: number, dto: MakeOfferDto) {
    const req = await this.getForProvider(providerId, id);
    await this.ensureNotExpired(req);

    const days = await this.settings.getInt('REQUEST_REPLY_DAYS');
    await this.transition(id, 'PENDING', {
      status: 'OFFERED',
      offerHours: dto.hours,
      offerDeliveryDays: dto.deliveryDays,
      offerSessionType: dto.sessionType,
      expiresAt: new Date(Date.now() + days * DAY_MS),
    });
    return this.findOne(providerId, id);
  }

  // المقدم: يرفض الطلب
  async rejectRequest(providerId: number, id: number) {
    const req = await this.getForProvider(providerId, id);
    await this.ensureNotExpired(req);
    await this.transition(id, 'PENDING', { status: 'REJECTED' });
    return this.findOne(providerId, id);
  }

  // الطالب: يلغي طلبه قبل رد المقدم
  async cancel(studentId: number, id: number) {
    const req = await this.getForStudent(studentId, id);
    await this.ensureNotExpired(req);
    await this.transition(id, 'PENDING', { status: 'CANCELLED' });
    return this.findOne(studentId, id);
  }

  // الطالب: يرفض العرض
  async declineOffer(studentId: number, id: number) {
    const req = await this.getForStudent(studentId, id);
    await this.ensureNotExpired(req);
    await this.transition(id, 'OFFERED', { status: 'REJECTED' });
    return this.findOne(studentId, id);
  }

  // ---------- helpers ----------

  private async list(owner: Prisma.RequestWhereInput, q: ListRequestsDto) {
    const where: Prisma.RequestWhereInput = { ...owner, status: q.status };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.request.findMany({
        where,
        include: requestInclude,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.request.count({ where }),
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

  private async getForProvider(providerId: number, id: number) {
    const req = await this.prisma.request.findUnique({ where: { id } });
    if (!req || req.providerId !== providerId) {
      throw new NotFoundException('Request not found');
    }
    return req;
  }

  private async getForStudent(studentId: number, id: number) {
    const req = await this.prisma.request.findUnique({ where: { id } });
    if (!req || req.studentId !== studentId) {
      throw new NotFoundException('Request not found');
    }
    return req;
  }

  private async ensureNotExpired(req: {
    id: number;
    status: RequestStatus;
    expiresAt: Date;
  }) {
    const open = req.status === 'PENDING' || req.status === 'OFFERED';
    if (open && req.expiresAt < new Date()) {
      await this.prisma.request.updateMany({
        where: { id: req.id, status: req.status },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException('Request has expired');
    }
  }

  private async transition(
    id: number,
    from: RequestStatus,
    data: Prisma.RequestUpdateManyMutationInput,
  ) {
    const { count } = await this.prisma.request.updateMany({
      where: { id, status: from },
      data,
    });
    if (count === 0) {
      throw new ConflictException(`Action not allowed: request is not ${from}`);
    }
  }

  private async assertProfileComplete(userId: number) {
    const primary = await this.prisma.skillUser.findFirst({
      where: { userId, isPrimary: true, isActive: true },
      select: { id: true },
    });
    if (!primary) {
      throw new ForbiddenException(
        'Complete your profile first: add a skill you offer',
      );
    }
  }

  // تُستدعى من المهمة المجدولة
  async expireDue() {
    const { count } = await this.prisma.request.updateMany({
      where: {
        status: { in: ['PENDING', 'OFFERED'] },
        expiresAt: { lt: new Date() },
      },
      data: { status: 'EXPIRED' },
    });
    return count;
  }


}