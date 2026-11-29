import { AppDataSource } from "../config/dataSource.js";
import { Component } from "../entities/Component.js";
import { AuditLog } from "../entities/AuditLog.js";
import { StockTransaction } from "../entities/StockTransaction.js";
import type { StockAction } from "../entities/StockTransaction.js";
import {
  Between,
  LessThanOrEqual,
  MoreThanOrEqual,
  type FindOptionsWhere,
} from "typeorm";

export interface HistoryPage<T> {
  records: T[];
  total: number;
}

export interface TransactionFilters {
  componentId?: string;
  actionType?: StockAction;
  from?: Date;
  to?: Date;
}

export interface TransactionComponentOption {
  id: string;
  name: string;
  isArchived: boolean;
}

export interface HistoryReader {
  listTransactions(
    limit: number,
    offset: number,
    filters?: TransactionFilters,
  ): Promise<HistoryPage<StockTransaction>>;
  listTransactionComponents(): Promise<TransactionComponentOption[]>;
  listAuditLogs(limit: number, offset: number): Promise<HistoryPage<AuditLog>>;
}

function transactionWhere(
  filters: TransactionFilters,
): FindOptionsWhere<StockTransaction> {
  const where: FindOptionsWhere<StockTransaction> = {};
  if (filters.componentId) where.componentId = filters.componentId;
  if (filters.actionType) where.actionType = filters.actionType;
  if (filters.from && filters.to) {
    where.createdAt = Between(filters.from, filters.to);
  } else if (filters.from) {
    where.createdAt = MoreThanOrEqual(filters.from);
  } else if (filters.to) {
    where.createdAt = LessThanOrEqual(filters.to);
  }
  return where;
}

export const historyReader: HistoryReader = {
  async listTransactions(limit, offset, filters = {}) {
    const [records, total] = await AppDataSource.getRepository(
      StockTransaction,
    ).findAndCount({
      select: {
        id: true,
        componentId: true,
        componentName: true,
        userId: true,
        username: true,
        actionType: true,
        previousQuantity: true,
        newQuantity: true,
        quantityChange: true,
        comment: true,
        createdAt: true,
      },
      where: transactionWhere(filters),
      order: { createdAt: "DESC", id: "DESC" },
      take: limit,
      skip: offset,
    });
    return { records, total };
  },

  async listTransactionComponents() {
    const components = await AppDataSource.getRepository(StockTransaction)
      .createQueryBuilder("transaction")
      .innerJoin(
        Component,
        "component",
        "component.id = transaction.componentId",
      )
      .select("transaction.componentId", "id")
      .addSelect("transaction.componentName", "name")
      .addSelect("NOT component.isActive", "isArchived")
      .distinctOn(["transaction.componentId"])
      .orderBy("transaction.componentId", "ASC")
      .addOrderBy("transaction.createdAt", "DESC")
      .addOrderBy("transaction.id", "DESC")
      .getRawMany<TransactionComponentOption>();

    return components.sort(
      (left, right) =>
        left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
    );
  },

  async listAuditLogs(limit, offset) {
    const [records, total] = await AppDataSource.getRepository(
      AuditLog,
    ).findAndCount({
      order: { createdAt: "DESC", id: "DESC" },
      take: limit,
      skip: offset,
    });
    return { records, total };
  },
};
