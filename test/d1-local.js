// D1 imitado com o SQLite do Node (node:sqlite), só para testes e para o servidor local. Aplica as migrações reais.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const MIGRACOES = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");

class Stmt {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...p) { return new Stmt(this.db, this.sql, p); }
  async first() { return this.db.prepare(this.sql).get(...this.params) ?? null; }
  async all() { return { success: true, results: this.db.prepare(this.sql).all(...this.params), meta: {} }; }
  async run() { return this.executar(); }
  executar() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(r.changes) } };
  }
}
export function criarBanco() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  for (const f of readdirSync(MIGRACOES).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(join(MIGRACOES, f), "utf8"));
  return {
    raw: db,
    prepare: sql => new Stmt(db, sql),
    async batch(stmts) {   // tudo ou nada, como no D1
      db.exec("BEGIN");
      try { const out = stmts.map(s => s.executar()); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    }
  };
}
