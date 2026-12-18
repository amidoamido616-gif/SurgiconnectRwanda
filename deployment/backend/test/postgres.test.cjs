const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PGlite } = require("@electric-sql/pglite");
const pg = require("../dist/postgres");
const { migrate } = require("../dist/migrate");
const { Database } = require("../dist/database");
const { hash } = require("../dist/password");
const { bootstrap } = require("../dist/main");

test("SQLite to PostgreSQL migration, account login and referral lifecycle", async (t) => {
  delete process.env.DATABASE_URL;
  process.env.NODE_ENV = "test";
  process.env.DB_PATH = ":memory:";
  const source = new Database();
  const target = new PGlite();
  t.after(async () => {
    await source.close();
    await target.close();
  });
  const password = "Testing-Only-9845!";
  await source
    .prepare("INSERT INTO users(id,email,password_hash,role) VALUES(?,?,?,?)")
    .run(6, "staff@example.com", await hash(password), "coordinator");
  await source
    .prepare("INSERT INTO users(id,email,password_hash) VALUES(?,?,?)")
    .run(4, "first@example.com", await hash(password));
  await source
    .prepare(
      "INSERT INTO hospitals(id,name,district) VALUES(5,'First Clinic','Huye')",
    )
    .run();
  await source
    .prepare(
      "INSERT INTO requests(id,patient_id,hospital_id,service) VALUES(2,4,5,'Eye')",
    )
    .run();
  await source.prepare("INSERT INTO sessions VALUES('old',6,12345)").run();
  assert.deepEqual(await migrate(target, source.local), {
    users: 2,
    hospitals: 1,
    requests: 1,
  });
  assert.equal((await target.query("SELECT * FROM sessions")).rows.length, 0);
  await assert.rejects(migrate(target, source.local), { code: "42P07" });
  assert.equal((await target.query("SELECT * FROM hospitals")).rows.length, 1);
  t.mock.method(pg, "postgres", () => ({
    query: target.query.bind(target),
    end: async () => {},
  }));
  process.env.DATABASE_URL = "test-double";
  process.env.PORT = "0";
  process.env.HOST = "127.0.0.1";
  const app = await bootstrap();
  t.after(() => app.close());
  const url = await app.getUrl();
  async function call(method, path, status, token, body) {
    const res = await fetch(url + "/api/v1/" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, method + " " + path);
    if (status !== 204) return res.json();
  }
  const admin = (
    await call("POST", "auth/login", 200, null, {
      email: "staff@example.com",
      password,
    })
  ).accessToken;
  const input = { email: "new@example.com", password };
  const person = await call("POST", "auth/register", 201, null, input);
  assert.equal(person.id, 7);
  const patient = (await call("POST", "auth/login", 200, null, input))
    .accessToken;
  const hospital = { name: "Second clinic", district: "Gasabo" };
  const h = await call("POST", "hospitals", 201, admin, hospital);
  assert.equal(h.id, 6);
  await call("POST", "hospitals", 409, admin, {
    ...hospital,
    name: "SECOND CLINIC",
  });
  const request = { service: "General surgery", hospitalId: h.id };
  const row = await call("POST", "requests", 201, patient, request);
  assert.equal(row.id, 3);
  assert.equal(row.patientId, person.id);
  assert.equal(row.hospitalId, h.id);
  assert.ok(row.createdAt);
  await call("POST", "requests", 409, patient, request);
  await call("DELETE", "hospitals/" + h.id, 409, admin);
  await call("PATCH", "requests/3/status", 200, admin, { status: "accepted" });
  assert.equal(
    (await call("GET", "requests/3", 200, patient)).status,
    "accepted",
  );
  await call("POST", "auth/logout", 204, patient);
  await call("GET", "requests", 401, patient);
});
