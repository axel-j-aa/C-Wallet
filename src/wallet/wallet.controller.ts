import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { WalletService } from './wallet.service';
import { HoldDto } from './dto/hold.dto';
import { CaptureDto } from './dto/capture.dto';
import { RefundDto } from './dto/refund.dto';
import { JwtGuard } from '../security/tokens.guard';


// =====================================
// WALLET CONTROLLER PRINCIPAL (prefijo /wallet)
// =====================================
@Controller('wallet')
@UseGuards(JwtGuard)
export class WalletController {
  constructor(private readonly svc: WalletService) {}

  // ---- EXISTENTES ----
  @Get('accounts/:userId')
  getAcc(@Param('userId') userId: string) {
    return this.svc.getAccount(userId);
  }

  @Get('ledger/:userId')
  getLedger(@Param('userId') userId: string, @Query('limit') limit?: string) {
    const n = Number(limit);
    const safe = Number.isFinite(n) ? Math.min(Math.max(1, Math.trunc(n)), 200) : 50;
    return this.svc.listLedger(userId, safe);
  }

  @Post('hold')
  hold(@Body() dto: HoldDto) {
    return this.svc.hold(
      dto.operation_id,
      dto.user_id,
      dto.amount_cents,
      dto.currency,
      dto.reservation_id,
    );
  }

  @Post('capture')
  cap(@Body() dto: CaptureDto) {
    return this.svc.capture(
      dto.operation_id,
      dto.user_id,
      dto.hold_operation_id,
      dto.amount_cents,
      dto.reservation_id,
    );
  }

  @Post('refund')
  ref(@Body() dto: RefundDto) {
    return this.svc.refund(
      dto.operation_id,
      dto.user_id,
      dto.amount_cents,
      dto.reservation_id,
      dto.reason,
    );
  }

  @Post('release')
  release(@Body() dto: { 
    operation_id: string; 
    user_id: string; 
    hold_operation_id: string; 
    reason?: string 
  }) {
    return this.svc.release(
      dto.operation_id,
      dto.user_id,
      dto.hold_operation_id,
      dto.reason,
    );
  }

  // =====================================
  // 🔥 NUEVO: FIN DE VIAJE
  // =====================================
  @Post('complete-trip')
  async completeTrip(@Body() dto: {
    reservation_id: string;
    passenger_id: string;
    driver_id: string;
    amount_cents: number;
  }) {
    return this.svc.completeTrip(
      dto.reservation_id,
      dto.passenger_id,
      dto.driver_id,
      dto.amount_cents
    );
  }

  // =====================================
  // 🔥 DEBUG: obtener holds por reservación
  // =====================================
  @Get('holds-by-reservation/:reservation_id')
  async getHoldsByReservation(@Param('reservation_id') reservation_id: string) {
    return this.svc.getHoldsByReservation(reservation_id);
  }

  // =====================================
  // 🔥 transfer-from-hold (YA EXISTÍA)
  // =====================================
  @Post('transfer-from-hold')
  async transferFromHold(@Body() dto: {
    reservation_id: string;
    passenger_id: string;
    driver_id: string;
    amount_cents: number;
  }) {
    return this.svc.transferFromHold(
      dto.reservation_id,
      dto.passenger_id,
      dto.driver_id,
      dto.amount_cents
    );
  }

  // =====================================
  // 🔥 release-hold (YA EXISTÍA)
  // =====================================
  @Post('release-hold')
  releaseHold(@Body() dto: { 
    operation_id: string; 
    user_id: string; 
    hold_operation_id: string; 
    reason?: string;
    reservation_id?: string;
  }) {
    return this.svc.release(
      dto.operation_id,
      dto.user_id,
      dto.hold_operation_id,
      dto.reason
    );
  }

// En wallet.controller.ts - AGREGA ESTO en el WalletController
@Post('withdraw')
async withdraw(@Body() dto: {
  operation_id: string;
  user_id: string;
  amount_cents: number;
  reason?: string;
}) {
  return this.svc.withdraw(
    dto.operation_id,
    dto.user_id,
    dto.amount_cents,
    dto.reason
  );
}

}


// =====================================
// HEALTH CONTROLLER (sin cambios)
// =====================================
@Controller()
export class HealthController {
  svc: any;

  @Get('health')
  health() {
    return { ok: true, service: 'wallet' };
  }
}
