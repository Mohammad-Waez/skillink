import { Transform } from 'class-transformer';
import { IsString, MaxLength } from 'class-validator';

export class UpdateSettingDto {
  @Transform(({ value }) => (typeof value === 'number' ? String(value) : value))
  @IsString()
  @MaxLength(20)
  value: string;
}