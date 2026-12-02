import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { PaymentType } from '../../generated/prisma/client.js';

export class ListPaymentsDto extends PaginationDto {
  @IsOptional()
  @IsEnum(PaymentType)
  type?: PaymentType;
}
