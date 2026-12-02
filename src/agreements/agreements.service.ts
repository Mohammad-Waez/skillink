import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, AgreementStatus } from '../generated/prisma/client.js';
import { HoursService, Tx } from '../hours/hours.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ListAgreementsDto } from './dto/list-agreements.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const partySelect = {
  id: true,
  name: true,
  avatarUrl: true,
  phone: true,
  location: true,
} satisfies Prisma.UserSelect;

const agreementInclude = {
  student: { select: partySelect },
  provider: { select: partySelect },
  request: {
    select: {
      description: true,
      skill: {
        select: { id: true, category: { select: { id: true, name: true } } },
      },
    },
  },
  dispute: { select: { id: true, status: true } },
} satisfies Prisma.AgreementInclude;

type AgreementFull = Prisma.AgreementGetPayload<{ include: typeof agreementInclude }>;

@Injectable()
export class AgreementsService {

  private readonly logger = new Logger(AgreementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hours: HoursService,
    private readonly settings: SettingsService,
  ) {}

  // الطالب يقبل العرض: ينشئ الاتفاقية ويحجز ساعاته
  async accept(studentId: number, requestId: number) {
    const req = await this.prisma.request.findUnique({ where: { id: requestId } });
    if (!req || req.studentId !== studentId) {
      throw new NotFoundException('Request not found');
    }
    if (req.status !== 'OFFERED') {
      throw new ConflictException('There is no open offer on this request');
    }
    if (req.expiresAt < new Date()) {
      await this.prisma.request.updateMany({
        where: { id: req.id, status: 'OFFERED' },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException('Offer has expired');
    }

    const provider = await this.prisma.user.findUnique({
      where: { id: req.providerId },
      select: { isActive: true },
    });
    if (!provider?.isActive) {
      throw new BadRequestException('Provider account is not available');
    }

    const hours = req.offerHours!;
    const days = req.offerDeliveryDays!;
    const sessionType = req.offerSessionType!;

    const agreementId = await this.prisma.$transaction(async (tx) => {
      // يمنع القبول المزدوج لنفس العرض
      const { count } = await tx.request.updateMany({
        where: { id: requestId, status: 'OFFERED', expiresAt: { gt: new Date() } },
        data: { status: 'ACCEPTED' },
      });
      if (count === 0) {
        throw new ConflictException('Offer is no longer available');
      }

      const agreement = await tx.agreement.create({
        data: {
          requestId,
          studentId: req.studentId,
          providerId: req.providerId,
          hours,
          sessionType,
          deliveryDate: new Date(Date.now() + days * DAY_MS),
        },
      });

      // قفل صف الطالب + التحقق من المتاح + الحجز
      await this.hours.reserve(tx, studentId, hours, agreement.id);
      return agreement.id;
    });

    return this.findOne(studentId, agreementId);
  }

  // المقدم: تم التسليم
  async deliver(providerId: number, id: number) {
    const a = await this.getParty(id, providerId, 'provider');
    const days = await this.settings.getInt('AUTO_CONFIRM_DAYS');

    await this.moveStatus(this.prisma, a.id, 'ACTIVE', {
      status: 'DELIVERED',
      deliveredAt: new Date(),
      autoConfirmAt: new Date(Date.now() + days * DAY_MS),
    });
    return this.findOne(providerId, id);
  }

  // الطالب: تأكيد الاستلام
  async confirm(studentId: number, id: number) {
    const a = await this.getParty(id, studentId, 'student');

    await this.prisma.$transaction(async (tx) => {
      await this.moveStatus(tx, a.id, 'DELIVERED', {
        status: 'COMPLETED',
        completedAt: new Date(),
      });
      await this.hours.settle(tx, a, a.hours);
    });
    return this.findOne(studentId, id);
  }

  // إلغاء: المقدم قبل التسليم، أو الطالب بعد انتهاء الموعد
  async cancel(userId: number, id: number) {
    const a = await this.prisma.agreement.findUnique({ where: { id } });
    if (!a || (a.studentId !== userId && a.providerId !== userId)) {
      throw new NotFoundException('Agreement not found');
    }

    if (a.studentId === userId && a.deliveryDate > new Date()) {
      throw new BadRequestException(
        'You can cancel only after the delivery date has passed',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await this.moveStatus(tx, a.id, 'ACTIVE', { status: 'CANCELLED' });
      await this.hours.settle(tx, a, 0);
    });
    return this.findOne(userId, id);
  }

  async list(userId: number, q: ListAgreementsDto) {
    const where: Prisma.AgreementWhereInput = {
      OR: [{ studentId: userId }, { providerId: userId }],
      status: q.status,
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.agreement.findMany({
        where,
        include: agreementInclude,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.agreement.count({ where }),
    ]);
    return {
      items: rows.map((a) => this.present(userId, a)),
      meta: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.ceil(total / q.limit),
      },
    };
  }

  async findOne(userId: number, id: number) {
    const a = await this.prisma.agreement.findUnique({
      where: { id },
      include: agreementInclude,
    });
    if (!a || (a.studentId !== userId && a.providerId !== userId)) {
      throw new NotFoundException('Agreement not found');
    }
    return this.present(userId, a);
  }

  // ---------- helpers ----------

  private async getParty(id: number, userId: number, side: 'student' | 'provider') {
    const a = await this.prisma.agreement.findUnique({ where: { id } });
    const ownerId = side === 'student' ? a?.studentId : a?.providerId;
    if (!a || ownerId !== userId) {
      throw new NotFoundException('Agreement not found');
    }
    return a;
  }

  private async moveStatus(
    db: Tx | PrismaService,
    id: number,
    from: AgreementStatus,
    data: Prisma.AgreementUpdateManyMutationInput,
  ) {
    const { count } = await db.agreement.updateMany({
      where: { id, status: from },
      data,
    });
    if (count === 0) {
      throw new ConflictException(
        `Action not allowed: agreement is not ${from}`,
      );
    }
  }

  // رقم هاتف الطرف الآخر ومكانه يظهران بعد الاتفاقية فقط
  private present(userId: number, a: AgreementFull) {
    const showContact = a.status !== 'CANCELLED';
    const shape = (u: AgreementFull['student']) => {
      const { phone, location, ...rest } = u;
      return showContact && u.id !== userId ? { ...rest, phone, location } : rest;
    };
    return { ...a, student: shape(a.student), provider: shape(a.provider) };
  }


    // تُستدعى من المهمة المجدولة: تأكيد استلام تلقائي بعد انتهاء المهلة
  async autoConfirmDue() {
    const due = await this.prisma.agreement.findMany({
      where: { status: 'DELIVERED', autoConfirmAt: { lte: new Date() } },
    });

    let confirmed = 0;
    for (const a of due) {
      try {
        await this.prisma.$transaction(async (tx) => {
          await this.moveStatus(tx, a.id, 'DELIVERED', {
            status: 'COMPLETED',
            completedAt: new Date(),
          });
          await this.hours.settle(tx, a, a.hours);
        });
        confirmed++;
      } catch (e) {
        // Conflict = الطالب أكد أو اعترض في نفس اللحظة، وهذا طبيعي
        if (!(e instanceof ConflictException)) {
          this.logger.error(`Auto-confirm failed for agreement ${a.id}`, e as Error);
        }
      }
    }
    return confirmed;
  }
}