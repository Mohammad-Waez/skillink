import { IsEnum, IsInt, Min, ValidateIf } from 'class-validator';
import { DisputeDecision } from '../../generated/prisma/client.js';

export class DecideDisputeDto {
  @IsEnum(DisputeDecision)
  decision: DisputeDecision;

  @ValidateIf((o: DecideDisputeDto) => o.decision === 'SPLIT')
  @IsInt()
  @Min(1)
  providerHours?: number;
}