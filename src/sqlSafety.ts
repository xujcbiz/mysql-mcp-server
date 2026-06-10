import { createRequire } from "node:module";
import type * as NodeSqlParser from "node-sql-parser";

const require = createRequire(import.meta.url);
const { Parser } = require("node-sql-parser") as typeof NodeSqlParser;

const parser = new Parser();

const allowedFirstTokens = new Set([
  "select",
  "with",
  "show",
  "describe",
  "desc",
  "explain"
]);

const mutatingKeywordPattern =
  /\b(insert|update|delete|replace|alter|drop|create|truncate|rename|grant|revoke|call|do|load|lock|unlock|set|reset|purge|kill|analyze|optimize|repair|install|uninstall|handler|prepare|execute|deallocate|begin|start|commit|rollback|savepoint)\b/i;

const unsafeReadPattern =
  /\binto\s+(outfile|dumpfile|@|[a-zA-Z_][a-zA-Z0-9_]*)\b|\bfor\s+update\b|\block\s+in\s+share\s+mode\b/i;

const unsafeFunctionPattern =
  /\b(get_lock|release_lock|release_all_locks|sleep|benchmark)\s*\(/i;

export function validateReadOnlySql(sql: string): void {
  const masked = maskCommentsAndQuotedText(sql);
  const normalized = masked.trim();

  if (normalized.length === 0) {
    throw new Error("SQL must not be empty");
  }

  rejectMultipleStatements(normalized);

  const firstToken = normalized.match(/^[a-zA-Z]+/)?.[0]?.toLowerCase();
  if (!firstToken || !allowedFirstTokens.has(firstToken)) {
    throw new Error(
      "Only SELECT, WITH SELECT, SHOW, DESCRIBE/DESC, and EXPLAIN queries are allowed"
    );
  }

  if (mutatingKeywordPattern.test(normalized)) {
    throw new Error("Mutating or administrative SQL statements are not allowed");
  }

  if (unsafeReadPattern.test(normalized)) {
    throw new Error("SQL clauses with side effects or locks are not allowed");
  }

  if (unsafeFunctionPattern.test(normalized)) {
    throw new Error("SQL functions with side effects or excessive runtime risk are not allowed");
  }

  if (firstToken === "select" || firstToken === "with") {
    validateSelectAst(sql);
  }
}

export function quoteIdentifier(identifier: string): string {
  if (identifier.length === 0 || identifier.length > 256) {
    throw new Error("Identifier length is invalid");
  }
  if (identifier.includes("\0")) {
    throw new Error("Identifier contains an invalid character");
  }
  return `\`${identifier.replace(/`/g, "``")}\``;
}

function rejectMultipleStatements(maskedSql: string): void {
  const withoutTrailingSemicolons = maskedSql.replace(/;\s*$/u, "");
  if (withoutTrailingSemicolons.includes(";")) {
    throw new Error("Multiple SQL statements are not allowed");
  }
}

function validateSelectAst(sql: string): void {
  try {
    const ast = parser.astify(sql, { database: "MySQL" });
    const statement = Array.isArray(ast) ? ast : [ast];

    if (statement.length !== 1) {
      throw new Error("Multiple SQL statements are not allowed");
    }

    const statementType = String(statement[0]?.type ?? "").toLowerCase();
    if (statementType !== "select") {
      throw new Error("Only SELECT statements are allowed");
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("Only SELECT")) {
      throw error;
    }
    throw new Error(`Unable to validate SQL as read-only: ${formatError(error)}`);
  }
}

function maskCommentsAndQuotedText(sql: string): string {
  let output = "";
  let index = 0;

  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];

    if (char === "'" || char === "\"" || char === "`") {
      const quote = char;
      output += " ";
      index += 1;

      while (index < sql.length) {
        const current = sql[index];
        output += " ";

        if (current === "\\" && quote !== "`") {
          index += 2;
          output += index <= sql.length ? " " : "";
          continue;
        }

        if (current === quote) {
          if (sql[index + 1] === quote) {
            index += 2;
            output += " ";
            continue;
          }
          index += 1;
          break;
        }

        index += 1;
      }
      continue;
    }

    if (char === "/" && next === "*") {
      output += "  ";
      index += 2;
      while (index < sql.length && !(sql[index] === "*" && sql[index + 1] === "/")) {
        output += sql[index] === "\n" ? "\n" : " ";
        index += 1;
      }
      if (index < sql.length) {
        output += "  ";
        index += 2;
      }
      continue;
    }

    if (char === "#" || (char === "-" && next === "-" && /\s/u.test(sql[index + 2] ?? ""))) {
      while (index < sql.length && sql[index] !== "\n") {
        output += " ";
        index += 1;
      }
      continue;
    }

    output += char;
    index += 1;
  }

  return output;
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
