import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateSkillDto } from './dto/create-skill.dto.js';
import { UpdateSkillDto } from './dto/update-skill.dto.js';

@Injectable()
export class SkillsService {
  constructor(private readonly prisma: PrismaService) {}

  listMine(userId: number) {
    return this.prisma.skillUser.findMany({
      where: { userId, isActive: true },
      include: { category: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(userId: number, dto: CreateSkillDto) {
    await this.assertCategoryUsable(dto.categoryId);

    return this.prisma.$transaction(async (tx) => {
      const dup = await tx.skillUser.findFirst({
        where: { userId, categoryId: dto.categoryId, kind: dto.kind, isActive: true },
      });
      if (dup) throw new ConflictException('You already added this skill');

      let isPrimary = false;
      if (dto.kind === 'OFFER') {
        const primary = await tx.skillUser.findFirst({
          where: { userId, isPrimary: true, isActive: true },
        });
        isPrimary = !primary;
      }

      return tx.skillUser.create({
        data: {
          userId,
          categoryId: dto.categoryId,
          kind: dto.kind,
          description: dto.description,
          isPrimary,
        },
        include: { category: { select: { id: true, name: true } } },
      });
    });
  }

  async update(userId: number, id: number, dto: UpdateSkillDto) {
    const skill = await this.findOwned(userId, id);

    if (dto.categoryId !== undefined && dto.categoryId !== skill.categoryId) {
      await this.assertCategoryUsable(dto.categoryId);
      const dup = await this.prisma.skillUser.findFirst({
        where: {
          userId,
          categoryId: dto.categoryId,
          kind: skill.kind,
          isActive: true,
          id: { not: id },
        },
      });
      if (dup) throw new ConflictException('You already added this skill');
    }

    return this.prisma.skillUser.update({
      where: { id },
      data: { categoryId: dto.categoryId, description: dto.description },
      include: { category: { select: { id: true, name: true } } },
    });
  }

  async remove(userId: number, id: number) {
    const skill = await this.findOwned(userId, id);

    await this.prisma.$transaction(async (tx) => {
      if (!skill.isPrimary) {
        await tx.skillUser.update({ where: { id }, data: { isActive: false } });
        return;
      }

      const next = await tx.skillUser.findFirst({
        where: { userId, kind: 'OFFER', isActive: true, id: { not: id } },
        orderBy: { createdAt: 'asc' },
      });
      if (!next) {
        throw new BadRequestException(
          'Primary skill cannot be deleted until you add another skill you offer',
        );
      }
      await tx.skillUser.update({
        where: { id },
        data: { isActive: false, isPrimary: false },
      });
      await tx.skillUser.update({ where: { id: next.id }, data: { isPrimary: true } });
    });

    return { message: 'Skill removed' };
  }

  private async findOwned(userId: number, id: number) {
    const skill = await this.prisma.skillUser.findUnique({ where: { id } });
    if (!skill || skill.userId !== userId || !skill.isActive) {
      throw new NotFoundException('Skill not found');
    }
    return skill;
  }

  private async assertCategoryUsable(categoryId: number) {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
    });
    if (!category || category.isHidden) {
      throw new BadRequestException('Category is not available');
    }
  }
}