// src/wallet/wallet.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WalletAccount } from './entities/wallet-account.entity';
import { WalletLedger } from './entities/wallet-ledger.entity';
import { WalletHold } from './entities/wallet-hold.entity';
import { WalletService } from './wallet.service';
import { HealthController, WalletController } from './wallet.controller';
import { SecurityModule } from '../security/security.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([WalletAccount, WalletLedger, WalletHold]),
    SecurityModule,
  ],
  providers: [WalletService],
  controllers: [HealthController, WalletController],
  exports: [WalletService],
})
export class WalletModule {}
