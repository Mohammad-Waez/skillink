import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { DisputeStatus } from '../../generated/prisma/client.js';

export class ListDisputesDto extends PaginationDto {
  @IsOptional()
  @IsEnum(DisputeStatus)
  status?: DisputeStatus;
}