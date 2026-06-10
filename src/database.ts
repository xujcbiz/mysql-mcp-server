import mysql, {
  type FieldPacket,
  type Pool,
  type PoolConnection,
  type PoolOptions,
  type RowDataPacket
} from "mysql2/promise";
import type { AppConfig } from "./config.js";

export type QueryResult = {
  rows: unknown[];
  fields: string[];
  rowCount: number;
  truncated: boolean;
  executionMs: number;
};

export class MySqlReadonlyClient {
  private readonly pool: Pool;
  private readonly queryTimeoutMs: number;
  private readonly defaultMaxRows: number;

  constructor(config: AppConfig["mysql"]) {
    this.queryTimeoutMs = config.queryTimeoutMs;
    this.defaultMaxRows = config.maxRows;

    const poolOptions: PoolOptions = {
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      waitForConnections: true,
      connectionLimit: config.connectionLimit,
      queueLimit: 0,
      connectTimeout: config.connectTimeoutMs,
      multipleStatements: false,
      ssl: config.ssl
        ? {
            rejectUnauthorized: config.sslRejectUnauthorized
          }
        : undefined
    };

    this.pool = mysql.createPool(poolOptions);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async query(sql: string, values: unknown[] = [], maxRows = this.defaultMaxRows): Promise<QueryResult> {
    const startedAt = Date.now();
    const connection = await this.pool.getConnection();

    try {
      await this.beginReadonlyTransaction(connection);
      const [rows, fields] = await connection.query({
        sql,
        values,
        timeout: this.queryTimeoutMs
      });
      await connection.query("ROLLBACK");

      const normalizedRows = normalizeRows(rows);
      const limitedRows = normalizedRows.slice(0, maxRows);

      return {
        rows: limitedRows,
        fields: normalizeFields(fields),
        rowCount: normalizedRows.length,
        truncated: normalizedRows.length > limitedRows.length,
        executionMs: Date.now() - startedAt
      };
    } catch (error) {
      await rollbackQuietly(connection);
      throw error;
    } finally {
      connection.release();
    }
  }

  private async beginReadonlyTransaction(connection: PoolConnection): Promise<void> {
    await connection.query("START TRANSACTION READ ONLY");
  }
}

function normalizeRows(rows: unknown): unknown[] {
  if (Array.isArray(rows)) {
    return rows as RowDataPacket[];
  }
  if (rows && typeof rows === "object") {
    return [rows];
  }
  return [];
}

function normalizeFields(fields: unknown): string[] {
  if (!Array.isArray(fields)) {
    return [];
  }

  return (fields as FieldPacket[]).map((field) => field.name);
}

async function rollbackQuietly(connection: PoolConnection): Promise<void> {
  try {
    await connection.query("ROLLBACK");
  } catch {
    // Keep the original query error.
  }
}
