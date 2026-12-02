import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user.js';
import { Prisma } from '../generated/prisma/client.js';
import { HoursService } from '../hours/hours.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { CreateDisputeDto } from './dto/create-dispute.dto.js';
import { DecideDisputeDto } from './dto/decide-dispute.dto.js';
import { ListDisputesDto } from './dto/list-disputes.dto.js';
import { ReplyDisputeDto } from './dto/reply-dispute.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const disputeInclude = {
  agreement: {
    select: {
      id: true,
      studentId: true,
      providerId: true,
      hours: true,
      status: true,
      sessionType: true,
      deliveryDate: true,
      deliveredAt: true,
      request: { select: { description: true } },
      student: { select: { id: true, name: true } },
      provider: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.DisputeInclude;

type DisputeFull = Prisma.DisputeGetPayload<{ include: typeof disputeInclude }>;

@Injectable()
export class DisputesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hours: HoursService,
    private readonly settings: SettingsService,
  ) {}

  // الطالب يعترض على التسليم
  async open(studentId: number, dto: CreateDisputeDto) {
    const agreement = await this.prisma.agreement.findUnique({
      where: { id: dto.agreementId },
    });
    if (!agreement || agreement.studentId !== studentId) {
      throw new NotFoundException('Agreement not found');
    }

    const days = await this.settings.getInt('DISPUTE_REPLY_DAYS');

    const disputeId = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.agreement.updateMany({
        where: { id: agreement.id, status: 'DELIVERED' },
        data: { status: 'DISPUTED' },
      });
      if (count === 0) {
        throw new ConflictException('Only a delivered agreement can be disputed');
      }

      const dispute = await tx.dispute.create({
        data: {
          agreementId: agreement.id,
          reason: dto.reason,
          replyDeadline: new Date(Date.now() + days * DAY_MS),
        },
      });
      return dispute.id;
    });

    return this.findOne({ id: studentId, role: 'USER' }, disputeId);
  }

  // المقدم يرد
  async reply(providerId: number, id: number, dto: ReplyDisputeDto) {
    const dispute = await this.prisma.dispute.findUnique({
      where: { id },
      include: { agreement: { select: { providerId: true } } },
    });
    if (!dispute || dispute.agreement.providerId !== providerId) {
      throw new NotFoundException('Dispute not found');
    }
    if (dispute.status !== 'AWAITING_PROVIDER') {
      throw new ConflictException('This dispute is not waiting for your reply');
    }
    if (dispute.replyDeadline < new Date()) {
      throw new BadRequestException('The reply period has ended');
    }

    const { count } = await this.prisma.dispute.updateMany({
      where: { id, status: 'AWAITING_PROVIDER' },
      data: { providerReply: dto.reply, status: 'OPEN' },
    });
    if (count === 0) {
      throw new ConflictException('This dispute is not waiting for your reply');
    }
    return this.findOne({ id: providerId, role: 'USER' }, id);
  }

  // الأدمن يحسم
  async decide(id: number, dto: DecideDisputeDto) {
    const dispute = await this.prisma.dispute.findUnique({
      where: { id },
      include: { agreement: true },
    });
    if (!dispute) throw new NotFoundException('Dispute not found');

    const total = dispute.agreement.hours;
    const share = this.resolveShare(dto, total);

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const { count } = await tx.dispute.updateMany({
        where: {
          id,
          OR: [
            { status: 'OPEN' },
            { status: 'AWAITING_PROVIDER', replyDeadline: { lte: now } },
          ],
        },
        data: {
          status: 'RESOLVED',
          decision: dto.decision,
          providerHours: share,
          resolvedAt: now,
        },
      });
      if (count === 0) {
        throw new ConflictException(
          'Dispute is not ready for a decision (waiting for the provider reply, or already resolved)',
        );
      }

      const completed = dto.decision !== 'FOR_STUDENT';
      const moved = await tx.agreement.updateMany({
        where: { id: dispute.agreementId, status: 'DISPUTED' },
        data: {
          status: completed ? 'COMPLETED' : 'CANCELLED',
          completedAt: completed ? now : undefined,
        },
      });
      if (moved.count === 0) {
        throw new ConflictException('Agreement is not in dispute');
      }

      await this.hours.settle(tx, dispute.agreement, share);
    });

    return this.findOne({ id: 0, role: 'ADMIN' }, id);
  }

  async listMine(userId: number, q: ListDisputesDto) {
    return this.list(
      {
        status: q.status,
        agreement: { OR: [{ studentId: userId }, { providerId: userId }] },
      },
      q,
      'desc',
    );
  }

  // طابور الأدمن: الأقدم أولاً
  async listAll(q: ListDisputesDto) {
    return this.list({ status: q.status }, q, 'asc');
  }

  async findOne(user: Pick<AuthUser, 'id' | 'role'>, id: number) {
    const d = await this.prisma.dispute.findUnique({
      where: { id },
      include: disputeInclude,
    });
    const isParty =
      !!d && (d.agreement.studentId === user.id || d.agreement.providerId === user.id);
    if (!d || (user.role !== 'ADMIN' && !isParty)) {
      throw new NotFoundException('Dispute not found');
    }
    return this.present(d);
  }

  // ---------- helpers ----------

  private resolveShare(dto: DecideDisputeDto, total: number): number {
    if (dto.decision === 'FOR_PROVIDER') {
      this.assertNoHours(dto);
      return total;
    }
    if (dto.decision === 'FOR_STUDENT') {
      this.assertNoHours(dto);
      return 0;
    }
    if (total < 2) {
      throw new BadRequestException('A 1-hour agreement cannot be split');
    }
    const h = dto.providerHours;
    if (h === undefined || h < 1 || h > total - 1) {
      throw new BadRequestException(
        `providerHours must be a whole number between 1 and ${total - 1}`,
      );
    }
    return h;
  }

  private assertNoHours(dto: DecideDisputeDto) {
    if (dto.providerHours !== undefined) {
      throw new BadRequestException('providerHours is only used with SPLIT');
    }
  }

  private async list(
    where: Prisma.DisputeWhereInput,
    q: ListDisputesDto,
    order: 'asc' | 'desc',
  ) {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dispute.findMany({
        where,
        include: disputeInclude,
        orderBy: { createdAt: order },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.dispute.count({ where }),
    ]);
    return {
      items: rows.map((d) => this.present(d)),
      meta: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
    };
  }

  private present(d: DisputeFull) {
    const readyForDecision =
      d.status === 'OPEN' ||
      (d.status === 'AWAITING_PROVIDER' && d.replyDeadline <= new Date());
    return { ...d, readyForDecision };
  }
}