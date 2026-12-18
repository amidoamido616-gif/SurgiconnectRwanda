import "reflect-metadata";
import { Database } from "./database";
import { hash } from "./password";
import { isEmail } from "class-validator";
async function create() {
  const email = process.env.COORDINATOR_EMAIL?.trim().toLowerCase();
  const password = process.env.COORDINATOR_PASSWORD;
  if (
    !email ||
    !isEmail(email) ||
    email.length > 254 ||
    !password ||
    password.length < 12 ||
    password.length > 128
  )
    throw new Error(
      "Set COORDINATOR_EMAIL and COORDINATOR_PASSWORD (12–128 characters).",
    );
  const db = new Database();
  try {
    const result = await db
      .prepare(
        "INSERT INTO users(email,password_hash,role) VALUES(?,?,'coordinator') ON CONFLICT(email) DO NOTHING",
      )
      .run(email, await hash(password));
    if (!result.changes)
      throw new Error("Email already registered. No account changed.");
    console.log("Coordinator created.");
  } finally {
    await db.close();
  }
}
create().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
