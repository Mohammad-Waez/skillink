import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { CompanyStatus } from '../../generated/prisma/client.js';

export class ListCompaniesDto extends PaginationDto {
  @IsOptional()
  @IsEnum(CompanyStatus)
  status?: CompanyStatus;
}