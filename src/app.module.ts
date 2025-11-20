import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { DataSourceOptions } from "typeorm";
import { SecurityModule } from "./security/security.module";
import { WalletModule } from "./wallet/wallet.module";
import { WalletAccount } from "./wallet/entities/wallet-account.entity";
import { WalletLedger } from "./wallet/entities/wallet-ledger.entity";
import { WalletHold } from "./wallet/entities/wallet-hold.entity";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      useFactory: (): DataSourceOptions => ({
        type: "postgres",
        url: process.env.DATABASE_URL,
        ssl: process.env.PG_SSL === "true" ? { rejectUnauthorized: false } : false,
        entities: [WalletAccount, WalletLedger, WalletHold],
        synchronize: false,
        logging: false,
      }),
    }),
    SecurityModule,
    WalletModule,
  ],
})
export class AppModule {}
