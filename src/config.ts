export type AppConfig = {
  mysql: {
    host: string;
    port: number;
    user: string;
    password: string;
    database?: string;
    ssl: boolean;
    sslRejectUnauthorized: boolean;
    connectionLimit: number;
    connectTimeoutMs: number;
    queryTimeoutMs: number;
    maxRows: number;
  };
};

function readString(name: string, fallback?: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    if (fallback !== undefined) {
      return fallback;
    }
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function readOptionalString(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || value === "" ? undefined : value;
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return fallback;
  }

  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }

  return value;
}

function readBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") {
    return fallback;
  }

  if (/^(1|true|yes|on)$/i.test(raw)) {
    return true;
  }
  if (/^(0|false|no|off)$/i.test(raw)) {
    return false;
  }

  throw new Error(`${name} must be a boolean value`);
}

export function loadConfig(): AppConfig {
  return {
    mysql: {
      host: readString("MYSQL_HOST", "127.0.0.1"),
      port: readNumber("MYSQL_PORT", 3306),
      user: readString("MYSQL_USER"),
      password: readString("MYSQL_PASSWORD"),
      database: readOptionalString("MYSQL_DATABASE"),
      ssl: readBoolean("MYSQL_SSL", false),
      sslRejectUnauthorized: readBoolean("MYSQL_SSL_REJECT_UNAUTHORIZED", true),
      connectionLimit: readNumber("MYSQL_CONNECTION_LIMIT", 5),
      connectTimeoutMs: readNumber("MYSQL_CONNECT_TIMEOUT_MS", 10000),
      queryTimeoutMs: readNumber("MYSQL_QUERY_TIMEOUT_MS", 30000),
      maxRows: readNumber("MYSQL_MAX_ROWS", 500)
    }
  };
}
