import { IsEnum, IsInt, Max, Min } from 'class-validator';
import { SessionType } from '../../generated/prisma/client.js';

export class MakeOfferDto {
  @IsInt()
  @Min(1)
  @Max(100)
  hours: number;

  @IsInt()
  @Min(1)
  @Max(90)
  deliveryDays: number;

  @IsEnum(SessionType)
  sessionType: SessionType;
}