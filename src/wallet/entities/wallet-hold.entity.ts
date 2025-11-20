import { Entity, PrimaryGeneratedColumn, Column, Index } from "typeorm";

@Entity("wallet_holds")
export class WalletHold {
  @PrimaryGeneratedColumn("uuid") id: string;

  @Index("ux_wallet_holds_operation", { unique: true })
  @Column("text") operation_id: string;

  @Column("uuid") user_id: string;
  @Column("bigint") amount_cents: string; // restante
  @Column({ type: "char", length: 3, default: "MXN" }) currency: string;
  @Column("uuid", { nullable: true }) reservation_id?: string | null;

  @Column({ type: "boolean", default: false }) is_released: boolean;
  @Column({ type: "timestamptz", default: () => "now()" }) created_at: Date;
  @Column({ type: "timestamptz", nullable: true }) released_at?: Date | null;
}
