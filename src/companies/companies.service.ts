import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CompanyStatus, Prisma } from '../generated/prisma/client.js';
import { Tx } from '../hours/hours.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ListCompaniesDto } from './dto/list-companies.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  // ---------- الشركة ----------

  async getMine(ownerId: number) {
    const company = await this.getByOwner(ownerId);
    const [employees, maxEmployees, monthlyHours, packagePrice] = await Promise.all([
      this.prisma.user.findMany({
        where: { companyId: company.id },
        select: { id: true, name: true, email: true, isActive: true },
        orderBy: { id: 'asc' },
      }),
      this.settings.getInt('COMPANY_MAX_EMPLOYEES'),
      this.settings.getInt('COMPANY_MONTHLY_HOURS'),
      this.settings.get('COMPANY_PACKAGE_PRICE'),
    ]);

    return {
      id: company.id,
      name: company.name,
      status: company.status,
      package: {
        active: this.packageActive(company),
        expiresAt: company.packageExpiresAt,
        price: packagePrice,
      },
      maxEmployees,
      monthlyHoursPerEmployee: monthlyHours,
      employeesCount: employees.length,
      employees,
    };
  }

  async payPackage(ownerId: number) {
    const company = await this.getByOwner(ownerId);
    if (company.status !== 'APPROVED') {
      throw new BadRequestException('Company is not approved yet');
    }

    const [price, days, monthly] = await Promise.all([
      this.settings.get('COMPANY_PACKAGE_PRICE'),
      this.settings.getInt('PREMIUM_DAYS'),
      this.settings.getInt('COMPANY_MONTHLY_HOURS'),
    ]);

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM companies WHERE id = ${company.id} FOR UPDATE`;
      const fresh = await tx.company.findUniqueOrThrow({ where: { id: company.id } });

      const now = new Date();
      const base =
        fresh.packageExpiresAt && fresh.packageExpiresAt > now
          ? fresh.packageExpiresAt
          : now;
      const packageExpiresAt = new Date(base.getTime() + days * DAY_MS);

      const cutoff = new Date(now.getTime() - days * DAY_MS);
      const grantDue = !fresh.lastGrantAt || fresh.lastGrantAt <= cutoff;

      await tx.company.update({
        where: { id: company.id },
        data: { packageExpiresAt, ...(grantDue ? { lastGrantAt: now } : {}) },
      });

      const payment = await tx.payment.create({
        data: {
          userId: ownerId,
          type: 'COMPANY_PACKAGE',
          amount: new Prisma.Decimal(price),
        },
      });

      const employeesGranted = grantDue
        ? await this.grantToEmployees(tx, company.id, monthly)
        : 0;

      return { payment, packageExpiresAt, employeesGranted };
    });
  }

  async addEmployee(ownerId: number, email: string) {
    const company = await this.getByOwner(ownerId);
    if (company.status !== 'APPROVED') {
      throw new BadRequestException('Company is not approved yet');
    }
    if (!this.packageActive(company)) {
      throw new BadRequestException('Pay for the package before adding employees');
    }

    const [max, monthly, days] = await Promise.all([
      this.settings.getInt('COMPANY_MAX_EMPLOYEES'),
      this.settings.getInt('COMPANY_MONTHLY_HOURS'),
      this.settings.getInt('PREMIUM_DAYS'),
    ]);

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM companies WHERE id = ${company.id} FOR UPDATE`;

      const count = await tx.user.count({ where: { companyId: company.id } });
      if (count >= max) {
        throw new ConflictException(`Employee limit reached (${max})`);
      }

      const user = await tx.user.findUnique({ where: { email } });
      if (!user || user.role !== 'USER') {
        throw new NotFoundException('No registered user with this email');
      }
      if (!user.isActive) {
        throw new BadRequestException('This account is disabled');
      }
      if (user.companyId) {
        throw new ConflictException(
          user.companyId === company.id
            ? 'This user is already your employee'
            : 'This user is linked to another company',
        );
      }

      const { count: linked } = await tx.user.updateMany({
        where: { id: user.id, companyId: null },
        data: { companyId: company.id },
      });
      if (linked === 0) {
        throw new ConflictException('This user is linked to another company');
      }

      // منحة الشهر للموظف الجديد إن لم يستلم منحة خلال آخر 30 يوماً
      let granted = 0;
      const since = new Date(Date.now() - days * DAY_MS);
      const recent = await tx.hourTransaction.findFirst({
        where: { userId: user.id, type: 'MONTHLY_GRANT', createdAt: { gt: since } },
        select: { id: true },
      });
      if (!recent && monthly > 0) {
        await tx.user.update({
          where: { id: user.id },
          data: { hoursBalance: { increment: monthly } },
        });
        await tx.hourTransaction.create({
          data: {
            userId: user.id,
            type: 'MONTHLY_GRANT',
            amount: monthly,
            note: 'Company package monthly hours',
          },
        });
        granted = monthly;
      }

      return { id: user.id, name: user.name, email: user.email, hoursGranted: granted };
    });
  }

  async removeEmployee(ownerId: number, userId: number) {
    const company = await this.getByOwner(ownerId);
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, companyId: company.id },
      data: { companyId: null },
    });
    if (count === 0) throw new NotFoundException('Employee not found');
    return { message: 'Employee removed. Earned hours are kept.' };
  }

  // ---------- الأدمن ----------

  async listAll(q: ListCompaniesDto) {
    const where: Prisma.CompanyWhereInput = { status: q.status };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.company.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true, email: true, phone: true } },
          _count: { select: { employees: true } },
        },
        orderBy: { createdAt: 'asc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.company.count({ where }),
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

  approve(id: number) {
    return this.review(id, 'APPROVED');
  }

  reject(id: number) {
    return this.review(id, 'REJECTED');
  }

  private async review(id: number, status: CompanyStatus) {
    const { count } = await this.prisma.company.updateMany({
      where: { id, status: 'PENDING' },
      data: { status },
    });
    if (count === 0) {
      const exists = await this.prisma.company.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Company not found');
      throw new ConflictException('Only a pending company can be reviewed');
    }
    return this.prisma.company.findUniqueOrThrow({ where: { id } });
  }

  // ---------- المهمة المجدولة (تُستدعى في الخطوة 12) ----------

  async grantDueMonthlyHours() {
    const [days, monthly] = await Promise.all([
      this.settings.getInt('PREMIUM_DAYS'),
      this.settings.getInt('COMPANY_MONTHLY_HOURS'),
    ]);
    const now = new Date();
    const cutoff = new Date(now.getTime() - days * DAY_MS);
    const dueWhere: Prisma.CompanyWhereInput = {
      status: 'APPROVED',
      packageExpiresAt: { gt: now },
      OR: [{ lastGrantAt: null }, { lastGrantAt: { lte: cutoff } }],
    };

    const due = await this.prisma.company.findMany({
      where: dueWhere,
      select: { id: true },
    });

    let companies = 0;
    for (const { id } of due) {
      try {
        const done = await this.prisma.$transaction(async (tx) => {
          // يمنع المنح المكرر لو اشتغلت المهمة مرتين
          const { count } = await tx.company.updateMany({
            where: { id, ...dueWhere },
            data: { lastGrantAt: new Date() },
          });
          if (count === 0) return false;
          await this.grantToEmployees(tx, id, monthly);
          return true;
        });
        if (done) companies++;
      } catch (e) {
        this.logger.error(`Monthly grant failed for company ${id}`, e as Error);
      }
    }
    return companies;
  }

  // ---------- helpers ----------

  private async grantToEmployees(tx: Tx, companyId: number, hours: number) {
    if (hours <= 0) return 0;
    const employees = await tx.user.findMany({
      where: { companyId, isActive: true },
      select: { id: true },
    });
    if (employees.length === 0) return 0;

    const ids = employees.map((e) => e.id);
    await tx.user.updateMany({
      where: { id: { in: ids } },
      data: { hoursBalance: { increment: hours } },
    });
    await tx.hourTransaction.createMany({
      data: ids.map((userId) => ({
        userId,
        type: 'MONTHLY_GRANT' as const,
        amount: hours,
        note: 'Company package monthly hours',
      })),
    });
    return ids.length;
  }

  private packageActive(c: { packageExpiresAt: Date | null }) {
    return !!c.packageExpiresAt && c.packageExpiresAt > new Date();
  }

  private async getByOwner(ownerId: number) {
    const company = await this.prisma.company.findUnique({ where: { ownerId } });
    if (!company) throw new NotFoundException('Company not found');
    return company;
  }
}