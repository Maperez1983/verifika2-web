import pg from "pg";
import { createContactOutbox, createPostgresContactOutboxStore } from "../crm-contact-outbox.js";

const { Pool } = pg;
const [action, databaseUrl, endpoint = ""] = process.argv.slice(2);
const pool = new Pool({ connectionString: databaseUrl, ssl: false });
const store = createPostgresContactOutboxStore(pool);
const outbox = createContactOutbox({ store, endpoint, retryBaseSeconds: 1 });

try {
  let result;
  if (action === "retry") result = await outbox.retryDue(25);
  else if (action === "alert") result = await outbox.alertDeadLetters(async () => {}, 100);
  else throw new Error(`unknown action: ${action}`);
  process.stdout.write(`${JSON.stringify(result)}\n`);
} finally {
  await pool.end();
}
