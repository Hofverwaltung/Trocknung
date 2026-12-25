import { AsyncLocalStorage } from "node:async_hooks";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<PGlite> };

type SchemaName = "public" | "preview";
type Tx = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
};

const als = new AsyncLocalStorage<{ schema: SchemaName; tx?: Tx }>();

function schemaOf(value: string | undefined): SchemaName {
  return value === "preview" ? "preview" : "public";
}

export function runWithSchema<T>(schema: "preview" | "production" | SchemaName, fn: () => Promise<T>): Promise<T> {
  const name: SchemaName = schema === "preview" ? "preview" : "public";
  return als.run({ schema: name }, fn);
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const store = als.getStore();
  const schema = schemaOf(store?.schema);
  if (store?.tx) return (await store.tx.query(text, params)).rows as T[];
  if (databaseUrl !== "") return queryPool(schema, text, params);
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  const db = await localDb();
  return db.transaction(async (tx) => {
    await tx.exec(`set local search_path to ${schema}`);
    return (await tx.query<T>(text, params)).rows;
  });
}

async function queryPool<T>(schema: SchemaName, text: string, params: unknown[]): Promise<T[]> {
  cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
  const client = await cache.dbPool.connect();
  try {
    await client.query("begin");
    await client.query(`set local search_path to ${schema}`);
    await client.query("set local statement_timeout = '15s'");
    const result = await client.query(text, params);
    await client.query("commit");
    return result.rows as T[];
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function withTx<T>(fn: () => Promise<T>): Promise<T> {
  if (als.getStore()?.tx) return fn();
  const schema = schemaOf(als.getStore()?.schema);
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await cache.dbPool.connect();
    const tx: Tx = {
      query: async (text, params = []) => ({ rows: (await client.query(text, params)).rows }),
    };
    try {
      await client.query("begin");
      await client.query(`set local search_path to ${schema}`);
      await client.query("set local statement_timeout = '15s'");
      const result = await als.run({ schema, tx }, fn);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  const db = await localDb();
  return db.transaction(async (pgTx) => {
    await pgTx.exec(`set local search_path to ${schema}`);
    const tx: Tx = {
      query: async (text, params = []) => ({ rows: (await pgTx.query(text, params)).rows }),
    };
    return als.run({ schema, tx }, fn);
  });
}

async function localDb(): Promise<PGlite> {
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function startLocal(): Promise<PGlite> {
  const memory = process.env.NODE_ENV === "production" || Boolean(process.env.VITEST);
  const db = new PGlite(memory ? undefined : ".pglite");
  try {
    await db.exec("create schema if not exists preview");
    const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
    for (const schema of ["public", "preview"] as const) {
      await db.exec(`create table if not exists ${schema}.schema_migrations (name text primary key)`);
      const done = new Set(
        (await db.query<{ name: string }>(`select name from ${schema}.schema_migrations`)).rows.map((row) => row.name),
      );
      for (const file of files.filter((name) => !done.has(name))) {
        const migration = await readFile(`migrations/${file}`, "utf8");
        await db.transaction(async (tx) => {
          await tx.exec(`set local search_path to ${schema}`);
          await tx.exec(migration);
          await tx.query(`insert into ${schema}.schema_migrations (name) values ($1)`, [file]);
        });
      }
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

export async function resetLocalForTests(): Promise<void> {
  const db = cache.dbLocal ? await cache.dbLocal : null;
  cache.dbLocal = undefined;
  if (db) await db.close().catch(() => undefined);
}
