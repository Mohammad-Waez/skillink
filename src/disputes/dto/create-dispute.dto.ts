import { Transform } from 'class-transformer';
import { IsInt, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDisputeDto {
  @IsInt()
  agreementId: number;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  reason: string;
}