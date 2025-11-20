import { IsUUID, IsInt, IsPositive, IsOptional, IsString, Length } from 'class-validator';
export class RefundDto {
  @IsString() operation_id: string;
  @IsUUID() user_id: string;
  @IsInt() @IsPositive() amount_cents: number;
  @IsOptional() @IsUUID() reservation_id?: string;
  @IsOptional() @IsString() reason?: string;
}
