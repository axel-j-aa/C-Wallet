import { IsUUID, IsInt, IsPositive, IsOptional, IsString, Length } from 'class-validator';
export class HoldDto {
  @IsString() operation_id: string;
  @IsUUID() user_id: string;
  @IsInt() @IsPositive() amount_cents: number;
  @IsString() @Length(3,3) currency: string;
  @IsOptional() @IsUUID() reservation_id?: string;
}
