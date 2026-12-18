const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { bootstrap } = require("../dist/main");
let app, url, dir, admin, patient, other, hid, id;
const credentials = {
  email: "admin@example.com",
  password: "Fictional-Strong-123!",
};
const person = { ...credentials, email: "patient@example.com" };
const hospital = { name: "Kigali Demo Clinic", district: "Gasabo" };
const call = async (method, path, status, token, body) => {
  const res = await fetch(url + "/api/v1/" + path, {
    method,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  assert.equal(
    res.status,
    status,
    method + " " + path + " returned " + res.status,
  );
  if (status === 204) assert.equal(text, "");
  return text ? JSON.parse(text) : null;
};
function provision({ email, password }, expectedError) {
  const result = spawnSync(process.execPath, ["dist/admin.js"], {
    encoding: "utf8",
    env: {
      ...process.env,
      COORDINATOR_EMAIL: email,
      COORDINATOR_PASSWORD: password,
    },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, expectedError ? 1 : 0, result.stderr);
  if (expectedError) assert.match(result.stderr, expectedError);
  else assert.match(result.stdout, /Coordinator created/);
}
before(async () => {
  delete process.env.DATABASE_URL;
  process.env.NODE_ENV = "test";
  dir = mkdtempSync(join(tmpdir(), "surgi-"));
  process.env.DB_PATH = join(dir, "test.sqlite3");
  process.env.PORT = "0";
  process.env.HOST = "127.0.0.1";
  provision(credentials);
  app = await bootstrap();
  url = await app.getUrl();
});
after(async () => {
  await app?.close();
  if (dir) rmSync(dir, { recursive: true, force: true });
});
test("OpenAPI covers all operations and Swagger UI assets load", async () => {
  for (const path of [
    "/docs",
    "/docs/swagger-ui-init.js",
    "/docs/swagger-ui-bundle.js",
    "/docs/swagger-ui.css",
  ]) {
    const res = await fetch(url + path);
    assert.equal(res.status, 200);
    await res.text();
  }
  const spec = await (await fetch(url + "/docs-json")).json();
  const init = await (await fetch(url + "/docs/swagger-ui-init.js")).text();
  assert.match(init, /"tryItOutEnabled"\s*:\s*true/);
  for (const resource of ["hospitals", "requests"]) {
    const path = "/api/v1/" + resource;
    const collection = spec.paths[path];
    const item = spec.paths[path + "/{id}"];
    assert.ok(collection.get.responses[200]);
    assert.match(collection.post.summary, /^Create /);
    assert.match(item.get.summary, /^Read /);
    assert.match(item.put.summary, /^Update /);
    assert.match(item.delete.summary, /^Delete /);
    assert.ok(item.delete.responses[204]);
  }
  let n = 0;
  for (const [path, methods] of Object.entries(spec.paths))
    for (const [method, op] of Object.entries(methods)) {
      n++;
      assert.ok(op.summary);
      assert.ok(op.responses[400]);
      if (path.includes("{id}"))
        assert.ok(
          op.parameters.some((p) => p.in === "path" && p.name === "id"),
        );
      if (
        ![
          "/api/v1/health",
          "/api/v1/auth/register",
          "/api/v1/auth/login",
        ].includes(path)
      )
        assert.ok(op.security?.length);
      if (["post", "put", "patch"].includes(method) && !path.endsWith("logout"))
        assert.ok(op.requestBody);
    }
  assert.equal(n, 15);
  assert.deepEqual(await call("GET", "health", 200), { status: "ok" });
});
test("Registration, validation, hashing and authentication", async () => {
  await call("GET", "requests", 401);
  await call("POST", "auth/register", 400, null, {
    ...person,
    role: "coordinator",
  });
  await call("POST", "auth/register", 400, null, {
    email: "invalid",
    password: "short",
  });
  const account = await call("POST", "auth/register", 201, null, person);
  assert.equal(account.role, "patient");
  assert.ok(!account.password_hash);
  await call("POST", "auth/register", 409, null, {
    ...person,
    email: person.email.toUpperCase(),
  });
  await call("POST", "auth/login", 401, null, {
    ...person,
    password: "not-the-password",
  });
  const second = { ...person, email: "other@example.com" };
  await call("POST", "auth/register", 201, null, second);
  [admin, patient, other] = await Promise.all(
    [credentials, person, second].map(
      async (input) =>
        (await call("POST", "auth/login", 200, null, input)).accessToken,
    ),
  );
  const db = new DatabaseSync(process.env.DB_PATH);
  try {
    const hashes = db
      .prepare("SELECT password_hash FROM users")
      .all()
      .map((r) => r.password_hash);
    assert.equal(new Set(hashes).size, 3);
    assert.ok(!hashes.includes(person.password));
    assert.ok(
      !db.prepare("SELECT digest FROM sessions WHERE digest=?").get(patient),
    );
  } finally {
    db.close();
  }
});
test("Coordinator hospital CRUD, role checks and SQL parameters", async () => {
  await call("POST", "hospitals", 403, patient, hospital);
  hid = (await call("POST", "hospitals", 201, admin, hospital)).id;
  await call("POST", "hospitals", 409, admin, hospital);
  await call("GET", "hospitals/0", 400, patient);
  await call("GET", "hospitals/not-a-number", 400, patient);
  const name = "Example'); DROP TABLE hospitals; --";
  await call("PUT", "hospitals/" + hid, 200, admin, { ...hospital, name });
  assert.equal(
    (await call("GET", "hospitals/" + hid, 200, patient)).name,
    name,
  );
  await call("PUT", "hospitals/" + hid, 200, admin, hospital);
  assert.equal((await call("GET", "hospitals", 200, patient)).length, 1);
  const temp = await call("POST", "hospitals", 201, admin, {
    ...hospital,
    name: "Temporary",
  });
  await call("DELETE", "hospitals/" + temp.id, 204, admin);
  await call("GET", "hospitals/" + temp.id, 404, patient);
});
test("Referral CRUD, foreign keys, ownership isolation and duplicates", async () => {
  const input = { hospitalId: hid, service: "General surgery" };
  await call("POST", "requests", 404, patient, { ...input, hospitalId: 999 });
  await call("POST", "requests", 400, patient, { ...input, patientId: 3 });
  await call("POST", "requests", 403, admin, input);
  id = (await call("POST", "requests", 201, patient, input)).id;
  await call("POST", "requests", 409, patient, input);
  await call("DELETE", "hospitals/" + hid, 409, admin);
  assert.deepEqual(await call("GET", "requests", 200, other), []);
  await call("GET", "requests/" + id, 404, other);
  await call("PUT", "requests/" + id, 404, other, input);
  await call("DELETE", "requests/" + id, 404, other);
  const updated = await call("PUT", "requests/" + id, 200, patient, {
    ...input,
    service: "Orthopaedics",
  });
  assert.equal(updated.service, "Orthopaedics");
  await call("DELETE", "requests/" + id, 204, patient);
  await call("GET", "requests/" + id, 404, patient);
  id = (await call("POST", "requests", 201, patient, input)).id;
});
test("Only coordinators can decide, decisions are final", async () => {
  const path = "requests/" + id + "/status";
  await call("PATCH", path, 403, patient, { status: "accepted" });
  await call("PATCH", path, 400, admin, { status: "unknown" });
  await call("PATCH", path, 200, admin, { status: "accepted" });
  assert.equal(
    (await call("GET", "requests/" + id, 200, patient)).status,
    "accepted",
  );
  await call("PATCH", path, 409, admin, { status: "declined" });
  await call("DELETE", "requests/" + id, 409, patient);
});
test("Sign out revokes the session, expired sessions fail", async () => {
  await call("POST", "auth/logout", 204, patient);
  await call("GET", "requests", 401, patient);
  const db = new DatabaseSync(process.env.DB_PATH);
  db.exec("UPDATE sessions SET expires=0");
  db.close();
  await call("GET", "requests", 401, admin);
});
test("Too many login requests are throttled", async () => {
  for (let i = 0; i < 8; i++) await call("POST", "auth/login", 400, null, {});
  await call("POST", "auth/login", 429, null, {});
});
test("A second coordinator can be added without overwriting existing accounts", async () => {
  await app.close();
  app = await bootstrap();
  url = await app.getUrl();
  const staff = {
    email: "second-coordinator@example.com",
    password: "Training-Only-82719!",
  };
  provision({ ...staff, email: "invalid" }, /Set COORDINATOR_EMAIL/);
  provision({ ...staff, password: "short" }, /Set COORDINATOR_EMAIL/);
  provision(staff);
  provision(
    {
      ...staff,
      email: staff.email.toUpperCase(),
      password: "Different-password!",
    },
    /Email already registered/,
  );
  provision({ ...staff, email: person.email }, /Email already registered/);
  const login = await call("POST", "auth/login", 200, null, staff);
  assert.equal(login.role, "coordinator");
  admin = login.accessToken;
  const owner = await call("POST", "auth/login", 200, null, person);
  assert.equal(owner.role, "patient");
  patient = owner.accessToken;
  assert.equal(
    (await call("GET", "requests/" + id, 200, admin)).status,
    "accepted",
  );
  assert.equal(
    (await call("GET", "hospitals/" + hid, 200, admin)).name,
    hospital.name,
  );
});
test("Every protected operation rejects a missing bearer token", async () => {
  const spec = await (await fetch(url + "/docs-json")).json();
  let checked = 0;
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      if (!op.security?.length) continue;
      await call(
        method.toUpperCase(),
        path.slice("/api/v1/".length).replace("{id}", "1"),
        401,
      );
      checked++;
    }
  }
  assert.equal(checked, 12);
});
test("Hospital input validation and coordinator-only changes", async () => {
  const path = "hospitals/" + hid;
  const res = await fetch(url + "/api/v1/hospitals", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + admin,
    },
    body: '"name":"CHUB"}',
  });
  assert.equal(res.status, 400);
  await call("POST", "hospitals", 400, admin, { ...hospital, name: "  " });
  await call("PUT", path, 403, patient, hospital);
  await call("DELETE", path, 403, patient);
  await call("PUT", "hospitals/99999", 404, admin, hospital);
  await call("DELETE", "hospitals/99999", 404, admin);
});
test("Second coordinator reviews a new referral and patient sees the decline", async () => {
  const clinic = await call("POST", "hospitals", 201, admin, {
    name: "CHUB",
    district: "Huye",
  });
  const input = { hospitalId: clinic.id, service: "General surgery" };
  const row = await call("POST", "requests", 201, patient, input);
  assert.equal(row.status, "pending");
  const path = "requests/" + row.id;
  await call("PUT", path, 403, admin, input);
  await call("DELETE", path, 403, admin);
  const queue = await call("GET", "requests", 200, admin);
  assert.ok(queue.some((r) => r.id === row.id && r.status === "pending"));
  await call("PATCH", path + "/status", 200, admin, { status: "declined" });
  assert.equal((await call("GET", path, 200, patient)).status, "declined");
  await call("PUT", path, 409, patient, input);
  await call("DELETE", path, 409, patient);
  await call("PATCH", path + "/status", 409, admin, { status: "accepted" });
  await call("POST", "auth/logout", 204, admin);
  await call("GET", "hospitals", 401, admin);
  await call("GET", "hospitals", 200, patient);
});
