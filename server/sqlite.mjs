import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function database(file = ":memory:") {
  const db = new DatabaseSync(file);
  db.exec(
    readFileSync(new URL("./migrations/0001.sql", import.meta.url), "utf8"),
  );
  return {
    close: () => db.close(),
    prepare(sql) {
      const query = db.prepare(sql);
      return {
        bind(...values) {
          return {
            first: async () => query.get(...values),
            all: async () => ({ results: query.all(...values) }),
            run: async () => ({ meta: query.run(...values) }),
          };
        },
      };
    },
  };
}
