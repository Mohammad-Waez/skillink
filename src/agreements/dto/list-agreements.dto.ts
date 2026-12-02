import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { AgreementStatus } from '../../generated/prisma/client.js';

export class ListAgreementsDto extends PaginationDto {
  @IsOptional()
  @IsEnum(AgreementStatus)
  status?: AgreementStatus;
}