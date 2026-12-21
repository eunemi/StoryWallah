// Disposable Linux test harness. All credentials and users are synthetic.
// Use on an isolated development host with the documented Docker images already cached.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import http from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

if (
  process.platform !== "linux" ||
  process.getuid() === 0 ||
  fs.readdirSync(".").some((f) => f.startsWith(".env") && f !== ".env.example")
)
  throw Error("Use a non-root Linux checkout without runtime env files");
if (!fs.existsSync(".next/BUILD_ID"))
  throw Error("Run the production build first");
process.umask(0o077);
const tmp = fs.mkdtempSync("/tmp/storywallah-local-");
const random = () => randomBytes(32).toString("hex");
const secret = random(),
  dbpass = random(),
  password = "Sw9" + random().slice(0, 20);
const enc = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function token(role) {
  const payload =
    enc({ alg: "HS256", typ: "JWT" }) +
    "." +
    enc({ role, iss: "supabase", exp: Math.floor(Date.now() / 1000) + 3600 });
  return (
    payload +
    "." +
    createHmac("sha256", secret).update(payload).digest("base64url")
  );
}
const anon = token("anon"),
  service = token("service_role");
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  LANG: "C.UTF-8",
  PGPORT: "27451",
  PGUSER: "postgres",
  PGDATABASE: "postgres",
  PGHOST: tmp,
  SITE_URL: "http://127.0.0.1:3210",
  SUPABASE_URL: "http://127.0.0.1:27452",
  SUPABASE_SERVICE_ROLE_KEY: service,
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + random(),
  AUTH_SECRET: random(),
  AUTH_GOOGLE_ENABLED: "true",
  TELEGRAM_WORKER_SECRET: random(),
  HEALTH_CHECK_SECRET: random(),
  SW_TEST_INBOX: tmp + "/mail",
  SW_CART_STATE: tmp + "/customer",
  SW_MEDIA_STATE: tmp + "/owner",
  SW_AUDIT_AXE: "1",
  ...(process.env.CHROMIUM_PATH
    ? { CHROMIUM_PATH: process.env.CHROMIUM_PATH }
    : {}),
};
const uri =
  "postgres://postgres:" + dbpass + "@127.0.0.1:27451/postgres?sslmode=disable";
const loop = "127.0.0.1",
  prefix = "sw-test-" + process.pid;
const run = (cmd, args, input) =>
  execFileSync(cmd, args, { input, env, stdio: ["pipe", "pipe", "pipe"] });
const sql = (q) => run("psql", ["-Xqv", "ON_ERROR_STOP=1"], q);
const containers = [];
function container(name, image, settings) {
  const file = tmp + "/" + name + ".env";
  fs.writeFileSync(
    file,
    Object.entries(settings)
      .map(([k, v]) => k + "=" + v)
      .join("\n"),
  );
  containers.push(
    run("docker", [
      "run",
      "--pull=never",
      "-d",
      "--network",
      "host",
      "--name",
      prefix + "-" + name,
      "--env-file",
      file,
      image,
    ])
      .toString()
      .trim(),
  );
}
const smtp = net.createServer((client) => {
  client.write("220 local.test ESMTP\r\n");
  let rest = "",
    body = "",
    data = false;
  client.on("error", () => {});
  client.on("data", (buf) => {
    const lines = (rest + buf).split("\r\n");
    rest = lines.pop();
    for (const line of lines) {
      if (data && line !== ".") {
        body += line + "\n";
        continue;
      }
      if (data) {
        fs.writeFileSync(
          env.SW_TEST_INBOX,
          body
            .replace(/=\n/g, "")
            .replace(/=([A-F0-9]{2})/g, (_, v) =>
              String.fromCharCode(parseInt(v, 16)),
            ),
        );
        data = false;
      }
      if (line === "DATA") {
        data = true;
        body = "";
        client.write("354 send\r\n");
      } else if (line === "QUIT") client.end("221 bye\r\n");
      else client.write("250 OK\r\n");
    }
  });
});
const gateway = http.createServer((req, res) => {
  const name = req.url.split("/")[1],
    port = new Map([
      ["auth", 27453],
      ["rest", 27454],
      ["storage", 27456],
    ]).get(name);
  if (!port || !req.url.startsWith("/" + name + "/v1/"))
    return res.writeHead(404).end();
  const headers = { ...req.headers };
  if (
    !headers.authorization ||
    headers.authorization === "Bearer " + env.SUPABASE_PUBLISHABLE_KEY
  )
    headers.authorization = "Bearer " + anon;
  if (req.method === "OPTIONS")
    return res
      .writeHead(204, {
        "access-control-allow-origin": env.SITE_URL,
        "access-control-allow-headers":
          headers["access-control-request-headers"] || "*",
        "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,HEAD",
      })
      .end();
  const upstream = http.request(
    {
      hostname: loop,
      port,
      method: req.method,
      path: req.url.slice(name.length + 4),
      headers,
    },
    (result) => {
      res.writeHead(result.statusCode, {
        ...result.headers,
        "access-control-allow-origin": env.SITE_URL,
      });
      result.pipe(res);
    },
  );
  upstream.on("error", () => res.writeHead(502).end());
  req.pipe(upstream);
});
async function listen(server, port) {
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(port, loop, resolve),
  );
}
async function ready(url) {
  for (let n = 0; n < 60; n++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1200) });
      await res.body?.cancel();
      if (res.status < 500) return;
    } catch {}
    await wait(300);
  }
  throw Error("Local service failed to start");
}
let next,
  started = false;
const db = tmp + "/db";
async function execute(args) {
  const job = spawn(process.execPath, args, { env, stdio: "inherit" });
  if ((await new Promise((resolve) => job.once("exit", resolve))) !== 0)
    throw Error("Test command failed");
}
let step = "port check";
try {
  for (const port of [3210, 27451, 27452, 27453, 27454, 27455, 27456]) {
    step = "loopback port check " + port;
    const probe = net.createServer();
    await listen(probe, port);
    probe.close();
  }
  step = "initialize disposable database";
  fs.writeFileSync(tmp + "/password", dbpass);
  run("initdb", [
    "-U",
    "postgres",
    "--pwfile=" + tmp + "/password",
    "-A",
    "scram-sha-256",
    "--auth-local=trust",
    "-E",
    "UTF8",
    "-D",
    db,
  ]);
  run("pg_ctl", [
    "-D",
    db,
    "-o",
    "-h 127.0.0.1 -k " + tmp + " -p 27451",
    "-l",
    tmp + "/pglog",
    "start",
  ]);
  started = true;
  sql(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth; create schema storage; create schema extensions;
 create extension pgcrypto with schema extensions;
 create function auth.uid() returns uuid language sql stable as $$
 select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
 grant usage on schema auth to anon,authenticated,service_role;
 alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
 alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
 alter role postgres set search_path=public,storage,extensions;`);
  step = "start local Auth and Storage";
  await listen(smtp, 27455);
  await listen(gateway, 27452);
  container("auth", "supabase/gotrue:v2.199.0", {
    GOTRUE_API_HOST: loop,
    GOTRUE_API_PORT: 27453,
    API_EXTERNAL_URL: env.SUPABASE_URL + "/auth/v1",
    GOTRUE_SITE_URL: env.SITE_URL,
    GOTRUE_URI_ALLOW_LIST: env.SITE_URL + "/**",
    GOTRUE_DB_DRIVER: "postgres",
    GOTRUE_DB_DATABASE_URL: uri + "&search_path=auth",
    GOTRUE_JWT_SECRET: secret,
    GOTRUE_JWT_ADMIN_ROLES: "service_role",
    GOTRUE_JWT_AUD: "authenticated",
    GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated",
    GOTRUE_EXTERNAL_EMAIL_ENABLED: true,
    // Synthetic client. The browser test intercepts the Google redirect locally.
    GOTRUE_EXTERNAL_GOOGLE_ENABLED: true,
    GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID:
      "storywallah-test.apps.googleusercontent.com",
    GOTRUE_EXTERNAL_GOOGLE_SECRET: random(),
    GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI: env.SUPABASE_URL + "/auth/v1/callback",
    GOTRUE_SMTP_HOST: loop,
    GOTRUE_SMTP_PORT: 27455,
    GOTRUE_SMTP_ADMIN_EMAIL: "test@local.test",
    GOTRUE_SMTP_MAX_FREQUENCY: "1s",
    GOTRUE_MAILER_URLPATHS_CONFIRMATION: "/auth/v1/verify",
    GOTRUE_MAILER_URLPATHS_RECOVERY: "/auth/v1/verify",
    GOTRUE_RATE_LIMIT_EMAIL_SENT: 100,
  });
  container("storage", "supabase/storage-api:v1.37.8", {
    ANON_KEY: anon,
    SERVICE_KEY: service,
    POSTGREST_URL: "http://127.0.0.1:27454",
    PGRST_JWT_SECRET: secret,
    AUTH_JWT_SECRET: secret,
    DATABASE_URL: uri,
    TENANT_ID: "stub",
    REGION: "local",
    GLOBAL_S3_BUCKET: "local",
    STORAGE_BACKEND: "file",
    FILE_STORAGE_BACKEND_PATH: "/tmp/uploads",
    FILE_SIZE_LIMIT: 100000000,
    PORT: 27456,
    HOST: loop,
    IS_MULTITENANT: false,
  });
  await ready(env.SUPABASE_URL + "/auth/v1/health");
  await ready(env.SUPABASE_URL + "/storage/v1/status");
  step = "migrations and fixtures";
  sql(
    "grant usage on schema storage to anon,authenticated,service_role;grant all on all tables in schema storage to service_role;grant select,insert,delete,update on storage.objects to authenticated,anon;",
  );
  for (const file of [
    ...fs
      .readdirSync("supabase/migrations")
      .filter((n) => n.endsWith(".sql"))
      .sort()
      .map((f) => path.join("supabase/migrations", f)),
    "supabase/seeds/development.sql",
    "supabase/tests/telegram_fixture.sql",
  ])
    run("psql", ["-Xqv", "ON_ERROR_STOP=1", "-f", file]);
  sql(
    "insert into sw_private.coupons(code,currency,percent_bps,active) values('TEST7','INR',1000,true),('FREE7','INR',10000,true);",
  );
  container("rest", "postgrest/postgrest:v14.18", {
    PGRST_DB_URI: uri,
    PGRST_DB_ANON_ROLE: "anon",
    PGRST_JWT_SECRET: secret,
    PGRST_SERVER_HOST: loop,
    PGRST_SERVER_PORT: 27454,
    PGRST_DB_SCHEMAS: "public",
    PGRST_DB_MAX_ROWS: 1000,
  });
  await ready(env.SUPABASE_URL + "/rest/v1/");
  step = "Next and browser accounts";
  next = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", loop, "-p", "3210"],
    { env, stdio: "ignore" },
  );
  await ready(env.SITE_URL);
  const admin = createClient(env.SUPABASE_URL, service);
  const browser = await chromium.launch({ executablePath: env.CHROMIUM_PATH });
  try {
    for (const role of ["owner", "customer"]) {
      const email = role + "@local.test";
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error || !data.user) throw Error("Could not set up fixture");
      if (role === "owner")
        sql(
          `select sw_private.bootstrap_owner('${data.user.id}', 'owner@local.test');`,
        );
      const page = await browser.newPage({ baseURL: env.SITE_URL });
      await page.goto(role === "owner" ? "/admin/login" : "/login");
      await page.fill("#email", email);
      await page.fill("#password", password);
      await page.locator(".auth-form .primary:visible").click();
      await page.waitForURL(role === "owner" ? "**/admin" : "**/account", {
        timeout: 12000,
      });
      await page.context().storageState({ path: tmp + "/" + role });
      await page.close();
    }
  } finally {
    await browser.close();
  }
  step = "performance";
  await execute(["scripts/measure.mjs"]);
  step = "local browser tests";
  await execute([
    "node_modules/@playwright/test/cli.js",
    "test",
    "-g",
    "Local |Responsive layouts|Public discovery|Private responses|Streaming webhooks",
    "--workers=1",
    "--output=" + tmp + "/results",
  ]);
  step = "local monitoring";
  await execute(["scripts/telegram-worker.mjs"]);
  await execute(["scripts/probe.mjs"]);
  step = "restore drill";
  const inventory = (database) =>
    run("psql", [
      "-XqAt",
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `
    select (select count(*) from public.stories), (select count(*) from public.entitlements),
      (select count(*) from storage.objects),(select count(*) from pg_policies),
      (select count(*) from public.user_roles where role='owner'),
      (select count(*) from public.site_settings where key='policy_contact');`,
    ])
      .toString()
      .trim();
  const before = inventory("postgres");
  run("pg_dump", ["-Fc", "-f", tmp + "/fixture.dump", "postgres"]);
  run("createdb", ["restore_test"]);
  run("pg_restore", ["-e", "-d", "restore_test", tmp + "/fixture.dump"]);
  if (before !== inventory("restore_test") || !before.endsWith("|1|1"))
    throw Error();
  console.log(
    "Restore matched stories, entitlements, objects, policies, owner and policy page",
    before,
  );
} catch {
  console.error(
    "Local verification failed during " +
      step +
      ". Check ports, installed images, database tools and production build.",
  );
  process.exitCode = 1;
} finally {
  next?.kill();
  gateway.close();
  smtp.close();
  for (const id of containers)
    try {
      run("docker", ["rm", "-f", id]);
    } catch {
      console.warn("Test container cleanup failed for " + prefix);
    }
  if (started) run("pg_ctl", ["-D", db, "-m", "immediate", "stop"]);
  fs.rmSync(tmp, { recursive: true, force: true });
}
