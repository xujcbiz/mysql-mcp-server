#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadConfig } from "./config.js";
import { MySqlReadonlyClient, type QueryResult } from "./database.js";
import { quoteIdentifier, validateReadOnlySql } from "./sqlSafety.js";

const config = loadConfig();
const db = new MySqlReadonlyClient(config.mysql);

const server = new McpServer({
  name: "mysql-readonly-mcp",
  version: "1.0.0"
});

server.registerTool(
  "mysql_query",
  {
    title: "MySQL read-only query",
    description:
      "Run a read-only MySQL query. Allowed statements: SELECT, WITH SELECT, SHOW, DESCRIBE/DESC, and safe EXPLAIN.",
    inputSchema: {
      sql: z.string().min(1).describe("Read-only SQL statement to execute."),
      maxRows: z
        .number()
        .int()
        .positive()
        .max(config.mysql.maxRows)
        .optional()
        .describe(`Maximum rows to return, up to ${config.mysql.maxRows}.`)
    }
  },
  async ({ sql, maxRows }) => {
    validateReadOnlySql(sql);
    return toToolResult(await db.query(sql, [], maxRows ?? config.mysql.maxRows));
  }
);

server.registerTool(
  "mysql_list_databases",
  {
    title: "List MySQL databases",
    description: "List databases visible to the configured read-only MySQL user.",
    inputSchema: {
      pattern: z.string().optional().describe("Optional MySQL LIKE pattern.")
    }
  },
  async ({ pattern }) => {
    const sql = pattern ? "SHOW DATABASES LIKE ?" : "SHOW DATABASES";
    return toToolResult(await db.query(sql, pattern ? [pattern] : []));
  }
);

server.registerTool(
  "mysql_list_tables",
  {
    title: "List MySQL tables",
    description: "List tables and views for the current or selected database.",
    inputSchema: {
      database: z.string().optional().describe("Optional database name."),
      pattern: z.string().optional().describe("Optional MySQL LIKE pattern."),
      includeViews: z.boolean().default(true).describe("Whether to include views.")
    }
  },
  async ({ database, pattern, includeViews }) => {
    const fromDatabase = database ? ` FROM ${quoteIdentifier(database)}` : "";
    const sql = `SHOW FULL TABLES${fromDatabase}${pattern ? " LIKE ?" : ""}`;
    const result = await db.query(sql, pattern ? [pattern] : []);

    if (!includeViews) {
      result.rows = result.rows.filter((row) => {
        const values = Object.values(row as Record<string, unknown>);
        return values.some((value) => value === "BASE TABLE");
      });
      result.rowCount = result.rows.length;
      result.truncated = false;
    }

    return toToolResult(result);
  }
);

server.registerTool(
  "mysql_describe_table",
  {
    title: "Describe MySQL table",
    description: "Return column metadata and optional indexes for a table.",
    inputSchema: {
      table: z.string().min(1).describe("Table name."),
      database: z.string().optional().describe("Optional database name."),
      includeIndexes: z.boolean().default(false).describe("Whether to include index metadata.")
    }
  },
  async ({ table, database, includeIndexes }) => {
    const tableRef = database
      ? `${quoteIdentifier(database)}.${quoteIdentifier(table)}`
      : quoteIdentifier(table);

    const columns = await db.query(`SHOW FULL COLUMNS FROM ${tableRef}`);
    const indexes = includeIndexes ? await db.query(`SHOW INDEX FROM ${tableRef}`) : undefined;
    const payload = {
      columns,
      indexes
    };

    return {
      content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload
    };
  }
);

server.registerTool(
  "mysql_connection_info",
  {
    title: "MySQL connection info",
    description: "Return current database, user, effective user, and server version.",
    inputSchema: {}
  },
  async () =>
    toToolResult(
      await db.query(
        "SELECT DATABASE() AS current_database, USER() AS user, CURRENT_USER() AS current_user, VERSION() AS version"
      )
    )
);

function toToolResult(result: QueryResult) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
    structuredContent: result
  };
}

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

process.on("SIGINT", () => {
  void shutdown(0);
});

process.on("SIGTERM", () => {
  void shutdown(0);
});

async function shutdown(exitCode: number): Promise<void> {
  await db.close();
  process.exit(exitCode);
}

main().catch(async (error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  await db.close();
  process.exit(1);
});
