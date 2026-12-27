import * as SQLite from "expo-sqlite";
import { migrateDatabaseIfNeeded } from "./migrations";

const DATABASE_NAME = "pulse.db";

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let txQueue: Promise<unknown> = Promise.resolve();

/**
 * Singleton SQLite manager. Ensures WAL mode, foreign keys, schema migrations,
 * and serialized write transactions across concurrent async callers.
 */
export const DatabaseManager = {
  async initialize(): Promise<SQLite.SQLiteDatabase> {
    if (dbInstance) return dbInstance;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await migrateDatabaseIfNeeded(db);
      await db.execAsync(
        `CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );`
      );
      dbInstance = db;
      return db;
    })();

    try {
      return await initPromise;
    } catch (error) {
      initPromise = null;
      throw error;
    }
  },

  async getDatabase(): Promise<SQLite.SQLiteDatabase> {
    if (dbInstance) return dbInstance;
    return this.initialize();
  },

  async getSetting(key: string): Promise<string | null> {
    const db = await this.getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = ? LIMIT 1",
      [key]
    );
    return row?.value ?? null;
  },

  async setSetting(key: string, value: string): Promise<void> {
    const db = await this.getDatabase();
    await db.runAsync(
      "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      [key, value]
    );
  },

  /**
   * Serializes SQLite transactions so concurrent async operations (e.g.
   * incoming ACK + READ_RECEIPT + SYNC_RESPONSE) never hit
   * "cannot start a transaction within a transaction".
   */
  runInTransaction<T>(
    fn: (db: SQLite.SQLiteDatabase) => Promise<T>
  ): Promise<T> {
    const run = txQueue.then(async () => {
      const db = await this.getDatabase();
      let result!: T;
      await db.withTransactionAsync(async () => {
        result = await fn(db);
      });
      return result;
    });

    txQueue = run.then(
      () => undefined,
      () => undefined
    );

    return run;
  },
};
