import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expandHome } from "../expandHome.js";

const keyOf = (question: string) => createHash("sha256").update(question).digest("hex");

/**
 * Remembers AI explanations by the whole question: the service, the model and
 * everything that was sent. Two projects on the same port, or two models, do
 * not get each other's answers. Creates the database on first use.
 */
export class AiExplanationCache {
  private db: Database.Database;

  constructor(dbPath: string) {
    const resolved = expandHome(dbPath);
    mkdirSync(path.dirname(resolved), { recursive: true });
    this.db = new Database(resolved);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ai_answers (
        question TEXT PRIMARY KEY,
        explanation TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    `);
  }

  get(question: string): string | null {
    const row = this.db
      .prepare("SELECT explanation FROM ai_answers WHERE question = ?")
      .get(keyOf(question)) as { explanation: string } | undefined;
    return row?.explanation ?? null;
  }

  set(question: string, explanation: string): void {
    this.db
      .prepare(
        "INSERT OR REPLACE INTO ai_answers (question, explanation, created_at) VALUES (?, ?, ?)",
      )
      .run(keyOf(question), explanation, new Date().toISOString());
  }

  close(): void {
    this.db.close();
  }
}
