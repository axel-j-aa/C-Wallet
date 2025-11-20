import { Entity, PrimaryGeneratedColumn, Column, Index } from "typeorm";

@Entity("wallet_ledger")
export class WalletLedger {
  @PrimaryGeneratedColumn("uuid") id: string;
  @Column("uuid") user_id: string;

  @Index("ux_wallet_ledger_operation", { unique: true })
  @Column("text") operation_id: string;

  @Column("text") type: string;
  @Column("bigint") amount_cents: string;
  @Column({ type: "char", length: 3, default: "MXN" }) currency: string;
  @Column("uuid", { nullable: true }) related_reservation?: string | null;
  @Column({ type: "jsonb", default: {} }) metadata: Record<string, any>;
  @Column({ type: "timestamptz", default: () => "now()" }) created_at: Date;
}
