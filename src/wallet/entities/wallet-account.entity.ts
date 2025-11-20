import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity("wallet_accounts")
export class WalletAccount {
  @PrimaryColumn("uuid") user_id: string;
  @Column("bigint",{ default: 0 }) balance_cents: string;
  @Column("bigint",{ default: 0 }) hold_cents: string;
  @Column({ type: "char", length: 3, default: "MXN" }) currency: string;
  @Column({ type: "timestamptz", default: () => "now()" }) updated_at: Date;
}
