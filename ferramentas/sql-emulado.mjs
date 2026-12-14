// SQL emulado para testes: imita o ctx.sql do Fabric num SQLite em memória.
// As tabelas são geradas pelo MESMO código que o "rayfin up" usa (rayfin/data -> configuração do banco),
// então nomes de tabela e colunas são os reais. Traduz só o T-SQL que o crud.ts usa.
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

export async function criarSqlEmulado(raiz) {
  const dab = await import(pathToFileURL(path.join(raiz, "node_modules/@microsoft/rayfin-tools-common/dist/services/data/node/dab-config.js")).href);
  const r = await dab.generateDabConfig({ projectRoot: raiz, dialect: "mssql", log: () => {} });
  if (!r.entities.length) throw new Error("Nenhuma tabela encontrada em rayfin/data (o rayfin up diria: No entity classes found).");
  const config = JSON.parse(readFileSync(r.configPath, "utf8"));

  const db = new DatabaseSync(":memory:");
  db.function("LOWER", { deterministic: true }, (s) => (s == null ? null : String(s).toLowerCase()));
  const tabelas = new Set();
  for (const ent of Object.values(config.entities)) {
    const tabela = typeof ent.source === "string" ? ent.source : ent.source.object;
    const cols = Object.entries(ent["x-schema"].fields).map(([nome, f]) => {
      const t = String(f.dbType).toUpperCase();
      const tam = /^N?VARCHAR\((\d+)\)$/.exec(t);
      const tipo = t === "INT" || t === "BIT" ? "INTEGER" : t.startsWith("DECIMAL") ? "REAL" : "TEXT";
      const limite = tam ? ` CHECK ([${nome}] IS NULL OR length([${nome}]) <= ${tam[1]})` : "";
      return `[${nome}] ${tipo}${f.nullable ? "" : " NOT NULL"}${nome === "id" ? " PRIMARY KEY" : ""}${limite}`;
    });
    db.exec(`CREATE TABLE [${tabela}] (${cols.join(", ")})`);
    tabelas.add(tabela);
  }

  const traduzir = (sql) =>
    sql.replace(/\[dbo\]\./g, "").replace(/OFFSET (\d+) ROWS FETCH NEXT (\d+) ROWS ONLY/g, "LIMIT $2 OFFSET $1");
  const valores = (p = {}) =>
    Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "boolean" ? (v ? 1 : 0) : v === undefined ? null : v]));

  return {
    tabelas: [...tabelas],
    // permissões geradas a partir das classes (@authenticated), por entidade: o que vale na API de dados
    permissoes: Object.fromEntries(Object.entries(config.entities).map(([nome, e]) => [nome, { tabela: typeof e.source === "string" ? e.source : e.source.object, permissoes: e.permissions }])),
    async query(sql, params) {
      if (/FROM sys\.tables/i.test(sql)) {
        const nome = params?.nome;
        return { columns: [{ name: "esquema" }, { name: "tabela" }], rows: tabelas.has(nome) ? [["dbo", nome]] : [] };
      }
      const st = db.prepare(traduzir(sql));
      const linhas = st.all(valores(params));
      const columns = st.columns().map((c) => ({ name: c.name }));
      return { columns, rows: linhas.map((l) => columns.map((c) => l[c.name])) };
    },
    async execute(sql, params) {
      const r = db.prepare(traduzir(sql)).run(valores(params));
      return { rowsAffected: Number(r.changes) };
    },
  };
}
