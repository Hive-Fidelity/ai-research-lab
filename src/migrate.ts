import { closePool, sql } from "./db.js";
import { migrationStatements } from "./schema.js";

async function main() {
  for (const statement of migrationStatements) {
    await sql(statement);
  }
  console.log(`Applied ${migrationStatements.length} migration statements.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
