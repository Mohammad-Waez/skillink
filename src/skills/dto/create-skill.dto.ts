import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsString, MaxLength, MinLength } from 'class-validator';
import { SkillKind } from '../../generated/prisma/client.js';

export class CreateSkillDto {
  @IsInt()
  categoryId: number;

  @IsEnum(SkillKind)
  kind: SkillKind;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  description: string;
}