import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository, DataSource } from "typeorm";
import { WalletAccount } from "./entities/wallet-account.entity";
import { WalletLedger } from "./entities/wallet-ledger.entity";
import { WalletHold } from "./entities/wallet-hold.entity";

@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(WalletAccount) private accounts: Repository<WalletAccount>,
    @InjectRepository(WalletLedger) private ledger: Repository<WalletLedger>,
    @InjectRepository(WalletHold) private holds: Repository<WalletHold>,
    private dataSource: DataSource
  ) {}

  async getAccount(user_id: string) {
    let acc = await this.accounts.findOne({ where: { user_id } });
    if (!acc) {
      acc = this.accounts.create({ user_id, balance_cents: "0", hold_cents: "0", currency: "MXN" });
      await this.accounts.save(acc);
    }
    return acc;
  }

  async seedAccount(user_id: string, balance_cents: number, currency = "MXN") {
    const acc = await this.getAccount(user_id);
    acc.balance_cents = String(balance_cents);
    acc.currency = currency;
    return this.accounts.save(acc);
  }

  async listLedger(user_id: string, limit = 50) {
    return this.ledger.find({
      where: { user_id },
      order: { created_at: "DESC" },
      take: limit,
    });
  }

  async hold(operation_id: string, user_id: string, amount: number, currency: string, reservation_id?: string) {
    const existing = await this.ledger.findOne({ where: { operation_id } });
    if (existing) return existing;

    return this.dataSource.transaction(async (m) => {
      let acc = await m.findOne(WalletAccount, { where: { user_id }, lock: { mode: "pessimistic_write" } });
      if (!acc) {
        acc = m.create(WalletAccount, { user_id, balance_cents: "0", hold_cents: "0", currency });
      } else if (acc.currency !== currency) {
        throw new BadRequestException("Currency mismatch for account");
      }

      const balance = BigInt(acc.balance_cents || "0");
      const holds = BigInt(acc.hold_cents || "0");
      if (balance - holds < BigInt(amount)) throw new BadRequestException("Insufficient available balance");

      acc.hold_cents = String(holds + BigInt(amount));
      await m.save(acc);

      const hold = m.create(WalletHold, {
        operation_id,
        user_id,
        amount_cents: String(amount), // interpretado como "restante"
        currency,
        reservation_id,
      });
      await m.save(hold);

      const entry = m.create(WalletLedger, {
        user_id,
        operation_id,
        type: "HOLD",
        amount_cents: String(-amount),
        currency,
        related_reservation: reservation_id,
      });
      await m.save(entry);
      return entry;
    });
  }

  async capture(operation_id: string, user_id: string, hold_operation_id: string, amount: number, reservation_id?: string) {
    const existing = await this.ledger.findOne({ where: { operation_id } });
    if (existing) return existing;

    return this.dataSource.transaction(async (m) => {
      const hold = await m.findOne(WalletHold, {
        where: { operation_id: hold_operation_id },
        lock: { mode: "pessimistic_write" },
      });
      if (!hold) throw new NotFoundException("Hold not found");
      if (hold.is_released) throw new BadRequestException("Hold already released");

      const remaining = BigInt(hold.amount_cents || "0");
      const captureAmt = BigInt(amount);
      if (remaining < captureAmt) throw new BadRequestException("Capture exceeds hold");

      const acc = await m.findOne(WalletAccount, { where: { user_id }, lock: { mode: "pessimistic_write" } });
      if (!acc) throw new NotFoundException("Account not found");
      if (acc.currency !== hold.currency) throw new BadRequestException("Currency mismatch for account");

      // Ajusta cuentas
      acc.hold_cents = String(BigInt(acc.hold_cents || "0") - captureAmt);
      acc.balance_cents = String(BigInt(acc.balance_cents || "0") - captureAmt);
      await m.save(acc);

      // Actualiza restante del hold
      const newRemaining = remaining - captureAmt;
      hold.amount_cents = String(newRemaining);
      if (newRemaining === 0n) {
        hold.is_released = true;
        hold.released_at = new Date();
      }
      await m.save(hold);

      const entry = m.create(WalletLedger, {
        user_id,
        operation_id,
        type: "CAPTURE",
        amount_cents: String(-amount),
        currency: acc.currency,
        related_reservation: reservation_id,
      });
      await m.save(entry);
      return entry;
    });
  }

  async release(operation_id: string, user_id: string, hold_operation_id: string, reason?: string) {
    const existing = await this.ledger.findOne({ where: { operation_id } });
    if (existing) return existing;

    return this.dataSource.transaction(async (m) => {
      const hold = await m.findOne(WalletHold, {
        where: { operation_id: hold_operation_id },
        lock: { mode: "pessimistic_write" },
      });
      if (!hold) throw new NotFoundException("Hold not found");

      const acc = await m.findOne(WalletAccount, { where: { user_id }, lock: { mode: "pessimistic_write" } });
      if (!acc) throw new NotFoundException("Account not found");
      if (acc.currency !== hold.currency) throw new BadRequestException("Currency mismatch for account");

      if (!hold.is_released) {
        const remaining = BigInt(hold.amount_cents || "0");
        if (remaining > 0n) {
          acc.hold_cents = String(BigInt(acc.hold_cents || "0") - remaining);
          await m.save(acc);
        }
        hold.is_released = true;
        hold.released_at = new Date();
        await m.save(hold);

        const entry = m.create(WalletLedger, {
          user_id,
          operation_id,
          type: "RELEASE",
          amount_cents: String(remaining), // positivo: “regresa a disponible”
          currency: hold.currency,
          related_reservation: hold.reservation_id || null,
          metadata: { reason },
        });
        await m.save(entry);
        return entry;
      }

      // Idempotencia “blanda”: si ya estaba liberado, regresa un asiento existente con ese op_id si lo hay
      return await this.ledger.findOne({ where: { operation_id } });
    });
  }

  async refund(operation_id: string, user_id: string, amount: number, reservation_id?: string, reason?: string) {
    const existing = await this.ledger.findOne({ where: { operation_id } });
    if (existing) return existing;

    return this.dataSource.transaction(async (m) => {
      const acc = await m.findOne(WalletAccount, { where: { user_id }, lock: { mode: "pessimistic_write" } });
      if (!acc) throw new NotFoundException("Account not found");

      acc.balance_cents = String(BigInt(acc.balance_cents) + BigInt(amount));
      await m.save(acc);

      const entry = m.create(WalletLedger, {
        user_id,
        operation_id,
        type: "REFUND",
        amount_cents: String(amount),
        currency: acc.currency,
        related_reservation: reservation_id,
        metadata: { reason },
      });
      await m.save(entry);
      return entry;
    });
  }

  async transferFromHold(
    reservation_id: string,
    passenger_id: string,
    driver_id: string,
    amount_cents: number
  ) {
    return this.dataSource.transaction(async (m) => {
      // 1. Buscar el hold por reservation_id
      const hold = await m.findOne(WalletHold, {
        where: { reservation_id, is_released: false },
        lock: { mode: "pessimistic_write" }
      });

      if (!hold) {
        throw new NotFoundException('Hold no encontrado para esta reservación');
      }

      // 2. Verificar que el hold pertenece al pasajero correcto
      if (hold.user_id !== passenger_id) {
        throw new BadRequestException('El hold no pertenece a este pasajero');
      }

      // 3. Verificar que el monto coincide
      const holdAmount = BigInt(hold.amount_cents || "0");
      const transferAmount = BigInt(amount_cents);
      
      if (holdAmount < transferAmount) {
        throw new BadRequestException('Monto insuficiente en el hold');
      }

      // 4. Obtener o crear cuenta del conductor
      let driverAccount = await m.findOne(WalletAccount, { 
        where: { user_id: driver_id } 
      });
      
      if (!driverAccount) {
        driverAccount = m.create(WalletAccount, {
          user_id: driver_id,
          balance_cents: "0",
          hold_cents: "0",
          currency: "MXN"
        });
        await m.save(driverAccount);
      }

      // 5. Obtener cuenta del pasajero
      const passengerAccount = await m.findOne(WalletAccount, {
        where: { user_id: passenger_id },
        lock: { mode: "pessimistic_write" }
      });

      if (!passengerAccount) {
        throw new NotFoundException('Cuenta del pasajero no encontrada');
      }

      // 6. Actualizar montos
      // Reducir hold del pasajero
      passengerAccount.hold_cents = String(BigInt(passengerAccount.hold_cents || "0") - transferAmount);
      await m.save(passengerAccount);

      // Aumentar balance del conductor
      driverAccount.balance_cents = String(BigInt(driverAccount.balance_cents || "0") + transferAmount);
      await m.save(driverAccount);

      // 7. Actualizar el hold (marcar como liberado si se usó todo)
      const newHoldAmount = holdAmount - transferAmount;
      hold.amount_cents = String(newHoldAmount);
      
      if (newHoldAmount === 0n) {
        hold.is_released = true;
        hold.released_at = new Date();
      }
      await m.save(hold);

      // 8. Registrar en el ledger
      const operationId = `transfer-${reservation_id}-${Date.now()}`;
      
      // Entrada para el pasajero (débito)
      const passengerEntry = m.create(WalletLedger, {
        user_id: passenger_id,
        operation_id: `${operationId}-passenger`,
        type: "TRANSFER_OUT",
        amount_cents: String(-transferAmount),
        currency: "MXN",
        related_reservation: reservation_id,
        metadata: { to_driver: driver_id }
      });
      await m.save(passengerEntry);

      // Entrada para el conductor (crédito)
      const driverEntry = m.create(WalletLedger, {
        user_id: driver_id,
        operation_id: `${operationId}-driver`,
        type: "TRANSFER_IN",
        amount_cents: String(transferAmount),
        currency: "MXN",
        related_reservation: reservation_id,
        metadata: { from_passenger: passenger_id }
      });
      await m.save(driverEntry);

      return {
        success: true,
        passenger_new_balance: passengerAccount.balance_cents,
        passenger_new_hold: passengerAccount.hold_cents,
        driver_new_balance: driverAccount.balance_cents,
        amount_transferred: String(transferAmount)
      };
    });
  }

  async completeTrip(
    reservation_id: string,
    passenger_id: string,
    driver_id: string,
    amount_cents: number
  ) {
    return this.dataSource.transaction(async (m) => {
      console.log(`🚗 Procesando finalización de viaje:`, {
        reservation_id,
        passenger_id,
        driver_id,
        amount_cents
      });

      // 1. Buscar TODOS los holds para esta reservación (puede haber múltiples)
      const holds = await m.find(WalletHold, {
        where: { 
          reservation_id, 
          user_id: passenger_id,
          is_released: false 
        },
        lock: { mode: "pessimistic_write" }
      });

      if (!holds || holds.length === 0) {
        throw new NotFoundException('No se encontraron fondos retenidos para esta reservación');
      }

      // 2. Calcular el total de fondos retenidos
      const totalHeld = holds.reduce((sum, hold) => {
        return sum + BigInt(hold.amount_cents || "0");
      }, 0n);

      const transferAmount = BigInt(amount_cents);
      
      if (totalHeld < transferAmount) {
        throw new BadRequestException(`Fondos insuficientes. Retenido: ${totalHeld}, Requerido: ${transferAmount}`);
      }

      // 3. Obtener o crear cuenta del conductor
      let driverAccount = await m.findOne(WalletAccount, { 
        where: { user_id: driver_id } 
      });
      
      if (!driverAccount) {
        driverAccount = m.create(WalletAccount, {
          user_id: driver_id,
          balance_cents: "0",
          hold_cents: "0",
          currency: "MXN"
        });
        await m.save(driverAccount);
        console.log(`✅ Cuenta creada para conductor: ${driver_id}`);
      }

      // 4. Obtener cuenta del pasajero
      const passengerAccount = await m.findOne(WalletAccount, {
        where: { user_id: passenger_id },
        lock: { mode: "pessimistic_write" }
      });

      if (!passengerAccount) {
        throw new NotFoundException('Cuenta del pasajero no encontrada');
      }

      // 5. Procesar cada hold hasta completar el monto requerido
      let remainingAmount = transferAmount;
      
      for (const hold of holds) {
        if (remainingAmount === 0n) break;

        const holdAmount = BigInt(hold.amount_cents || "0");
        const amountToTransfer = holdAmount <= remainingAmount ? holdAmount : remainingAmount;

        // Actualizar hold
        hold.amount_cents = String(holdAmount - amountToTransfer);
        if (hold.amount_cents === "0") {
          hold.is_released = true;
          hold.released_at = new Date();
        }
        await m.save(hold);

        // Actualizar cuentas: restar del balance y del hold del pasajero, y sumar al balance del conductor
        passengerAccount.balance_cents = String(BigInt(passengerAccount.balance_cents || "0") - amountToTransfer);
        passengerAccount.hold_cents = String(BigInt(passengerAccount.hold_cents || "0") - amountToTransfer);
        driverAccount.balance_cents = String(BigInt(driverAccount.balance_cents || "0") + amountToTransfer);

        remainingAmount -= amountToTransfer;
      }

      // 6. Guardar cambios en las cuentas
      await m.save(passengerAccount);
      await m.save(driverAccount);

      // 7. Registrar en el ledger
      const operationId = `trip-complete-${reservation_id}-${Date.now()}`;
      
      // Entrada para el pasajero (débito - pago del viaje)
      const passengerEntry = m.create(WalletLedger, {
        user_id: passenger_id,
        operation_id: `${operationId}-passenger`,
        type: "TRIP_PAYMENT",
        amount_cents: String(-transferAmount),
        currency: "MXN",
        related_reservation: reservation_id,
        metadata: { 
          to_driver: driver_id,
          trip_completed: true
        }
      });
      await m.save(passengerEntry);

      // Entrada para el conductor (crédito - ganancia del viaje)
      const driverEntry = m.create(WalletLedger, {
        user_id: driver_id,
        operation_id: `${operationId}-driver`,
        type: "TRIP_EARNINGS",
        amount_cents: String(transferAmount),
        currency: "MXN",
        related_reservation: reservation_id,
        metadata: { 
          from_passenger: passenger_id,
          trip_completed: true
        }
      });
      await m.save(driverEntry);

      console.log(`✅ Viaje completado exitosamente:`, {
        reservation_id,
        amount_transferred: String(transferAmount),
        passenger_new_balance: passengerAccount.balance_cents,
        passenger_new_hold: passengerAccount.hold_cents,
        driver_new_balance: driverAccount.balance_cents
      });

      return {
        success: true,
        reservation_id,
        amount_transferred: String(transferAmount),
        passenger: {
          user_id: passenger_id,
          new_balance: passengerAccount.balance_cents,
          new_hold: passengerAccount.hold_cents
        },
        driver: {
          user_id: driver_id,
          new_balance: driverAccount.balance_cents,
          new_hold: driverAccount.hold_cents
        }
      };
    });
  }

  // ==============================
  // MÉTODO WITHDRAW CORREGIDO
  // ==============================
  async withdraw(
    operation_id: string,
    user_id: string,
    amount_cents: number,
    reason?: string
  ) {
    const existing = await this.ledger.findOne({ where: { operation_id } });
    if (existing) return existing;

    return this.dataSource.transaction(async (m) => {
      // Obtener cuenta del conductor
      const acc = await m.findOne(WalletAccount, { 
        where: { user_id }, 
        lock: { mode: "pessimistic_write" } 
      });
      
      if (!acc) {
        throw new NotFoundException('Cuenta no encontrada');
      }

      const balance = BigInt(acc.balance_cents || "0");
      const withdrawAmount = BigInt(amount_cents);

      // Verificar que tenga saldo suficiente
      if (balance < withdrawAmount) {
        throw new BadRequestException('Saldo insuficiente para el retiro');
      }

      // Verificar que el monto sea positivo
      if (withdrawAmount <= 0n) {
        throw new BadRequestException('El monto del retiro debe ser mayor a cero');
      }

      // Actualizar saldo del conductor
      acc.balance_cents = String(balance - withdrawAmount);
      await m.save(acc);

      // Registrar en el ledger
      const entry = m.create(WalletLedger, {
        user_id,
        operation_id,
        type: "WITHDRAW",
        amount_cents: String(-amount_cents), // Negativo porque es retiro
        currency: acc.currency,
        metadata: { 
          reason: reason || "Retiro de ganancias",
          withdraw_type: "driver_payout"
        }
      });
      await m.save(entry);

      console.log(`✅ Retiro exitoso:`, {
        user_id,
        amount_cents: String(withdrawAmount),
        new_balance: acc.balance_cents
      });

      return {
        success: true,
        user_id,
        amount_withdrawn: String(withdrawAmount),
        new_balance: acc.balance_cents,
        new_hold: acc.hold_cents,
        operation_id
      };
    });
  }

  // ==============================
  // MÉTODO EXTRA: obtener holds
  // ==============================
  async getHoldsByReservation(reservation_id: string) {
    return this.holds.find({
      where: { reservation_id },
      order: { created_at: "ASC" }
    });
  }
}