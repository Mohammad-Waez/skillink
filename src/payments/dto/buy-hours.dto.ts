import { IsInt, Max, Min } from 'class-validator';

export class BuyHoursDto {
  @IsInt()
  @Min(1)
  @Max(100)
  hours: number;
}