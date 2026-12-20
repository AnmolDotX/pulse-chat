import * as SQLite from "expo-sqlite";
import { migrateDatabaseIfNeeded } from "./migrations";

const DATABASE_NAME = "pulse.db";

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Singleton SQLite manager. Ensures WAL mode, foreign keys, and schema migrations
 * run exactly once per application lifecycle.
 */
export const DatabaseManager = {
  async initialize(): Promise<SQLite.SQLiteDatabase> {
    if (dbInstance) return dbInstance;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await migrateDatabaseIfNeeded(db);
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
};
