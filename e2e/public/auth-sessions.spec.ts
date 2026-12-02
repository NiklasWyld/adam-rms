import { test, expect } from "@playwright/test";
import { dbQuery } from "../tenants";
import { TEST_USER } from "../env";

async function login(request: any, remember = false) {
  const response = await request.post("/api/login/login.php", { form: {
    formInput: TEST_USER.email, password: TEST_USER.password, remember: remember ? "1" : "0"
  }});
  expect((await response.json()).result).toBe(true);
  return response;
}

test("API expiry is a structured 401 rejected before any action", async ({ request }) => {
  const response = await request.post("/api/account/basicDetails.php");
  expect(response.status()).toBe(401);
  expect((await response.json()).error).toMatchObject({ code: "AUTH", notExecuted: true });
});

test("web login survives proxy and network changes with protected persistent session cookies", async ({ request }) => {
  const response = await login(request);
  const cookies = (await request.storageState()).cookies;
  const session = cookies.find((cookie: any) => cookie.name === "PHPSESSID")!;
  expect(session.httpOnly).toBe(true);
  expect(session.sameSite).toBe("Lax");
  expect(session.expires - Date.now()/1000).toBeGreaterThan(43100);
  // Changing untrusted forwarding headers must neither impersonate an IP nor invalidate browser auth.
  const changed = await request.post("/api/login/session.php", { headers: {
    "X-Forwarded-For": "203.0.113.8, 198.51.100.2", "CF-Connecting-IP": "192.0.2.22"
  }});
  expect((await changed.json()).result).toBe(true);
  const rows = dbQuery("SELECT expires FROM webSessions WHERE id=?", [session.value]);
  expect(rows).toHaveLength(1);
  expect(Number(rows[0].expires) - Date.now()/1000).toBeGreaterThan(43100);
});

test("12-hour web tokens stay valid during long idle periods and expire at the boundary", async ({ request }) => {
  await login(request);
  const state = await (await request.get("/api/login/session.php")).json();
  expect(state.result).toBe(true);
  const id = state.response.tokenId;
  try {
    dbQuery("UPDATE authTokens SET authTokens_created=DATE_SUB(NOW(), INTERVAL 11 HOUR) WHERE authTokens_id=?", [id]);
    expect((await (await request.post("/api/login/session.php")).json()).result).toBe(true);
    dbQuery("UPDATE authTokens SET authTokens_created=DATE_SUB(NOW(), INTERVAL 13 HOUR) WHERE authTokens_id=?", [id]);
    expect((await request.post("/api/login/session.php")).status()).toBe(401);
  } finally { dbQuery("UPDATE authTokens SET authTokens_created=NOW() WHERE authTokens_id=?", [id]); }
});

test("remember tokens rotate, survive loss of PHP session and are revoked by logout", async ({ request, playwright, baseURL }) => {
  await login(request, true);
  const cookie = (await request.storageState()).cookies.find((c: any) => c.name === "adamrms_remember")!;
  expect(cookie).toBeTruthy();
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.expires - Date.now()/1000).toBeGreaterThan(29*86400);
  const resumed = await playwright.request.newContext({ baseURL, storageState: {cookies: [cookie], origins: []} });
  try {
    expect((await (await resumed.post("/api/login/session.php")).json()).result).toBe(true);
    const rotated = (await resumed.storageState()).cookies.find((c: any) => c.name === cookie.name)!;
    expect(rotated.value).not.toBe(cookie.value);
    const row: any = dbQuery("SELECT * FROM authRememberTokens WHERE selector=?", [decodeURIComponent(cookie.value).split(":")[0]])[0];
    expect(JSON.stringify(row)).not.toContain(decodeURIComponent(cookie.value).split(":")[1]);
    await resumed.get("/login/?logout");
    const stolen = await playwright.request.newContext({ baseURL, storageState: {cookies:[rotated], origins:[]} });
    expect((await stolen.post("/api/login/session.php")).status()).toBe(401);
    await stolen.dispose();
  } finally { await resumed.dispose(); }
});

test("remember expiry and replay outside the concurrency window cannot restore access", async ({ request, playwright, baseURL }) => {
  await login(request, true);
  const cookie = (await request.storageState()).cookies.find((c: any) => c.name === "adamrms_remember")!;
  const selector = decodeURIComponent(cookie.value).split(":")[0];
  const one = await playwright.request.newContext({ baseURL, storageState: {cookies: [cookie], origins: []} });
  const two = await playwright.request.newContext({ baseURL, storageState: {cookies: [cookie], origins: []} });
  try {
    const parallel = await Promise.all([one.get("/api/login/session.php"), two.get("/api/login/session.php")]);
    expect(parallel.map(r => r.status())).toEqual([200, 200]);
    dbQuery("UPDATE authRememberTokens SET previousUntil=0 WHERE selector=?", [selector]);
    const replay = await playwright.request.newContext({ baseURL, storageState: {cookies:[cookie], origins:[]} });
    expect((await replay.get("/api/login/session.php")).status()).toBe(401);
    expect((await one.get("/api/login/session.php")).status()).toBe(401);
    await replay.dispose();
  } finally { await one.dispose(); await two.dispose(); }
  await login(request, true);
  const expired = (await request.storageState()).cookies.find((c: any) => c.name === "adamrms_remember")!;
  dbQuery("UPDATE authRememberTokens SET expires=0 WHERE selector=?", [decodeURIComponent(expired.value).split(":")[0]]);
  const restored = await playwright.request.newContext({ baseURL, storageState: {cookies:[expired], origins:[]} });
  expect((await restored.get("/api/login/session.php")).status()).toBe(401);
  await restored.dispose();
});

test("malformed JWTs and cross-origin sign-in fail closed", async ({ request }) => {
  for (const jwt of ["bad.jwt.signature", "", "eyJhbGciOiJub25lIn0.e30."]) {
    expect((await request.post("/api/login/session.php", { form: { jwt } })).status()).toBe(401);
  }
  const foreign = await request.post("/api/login/login.php", { headers: { Origin: "https://attacker.example" },
    form: { formInput: TEST_USER.email, password: TEST_USER.password } });
  expect(foreign.status()).toBe(403);
});

test("remembered access respects global revocation, suspension and credential changes", async ({ request, playwright, baseURL }) => {
  await login(request, true);
  const state = (await (await request.get('/api/login/session.php')).json()).response;
  const original: any = dbQuery('SELECT users_password, users_suspended FROM users WHERE users_userid=?', [state.user])[0];
  const cookie = (await request.storageState()).cookies.find((c: any) => c.name === 'adamrms_remember')!;
  async function refused() {
    const other = await playwright.request.newContext({ baseURL, storageState: {cookies:[cookie], origins:[]} });
    try { expect((await other.get('/api/login/session.php')).status()).toBe(401); }
    finally { await other.dispose(); }
  }
  try {
    dbQuery('UPDATE users SET users_suspended=1 WHERE users_userid=?', [state.user]);
    await refused();
    expect((await request.get('/api/login/session.php')).status()).toBe(401);
  } finally { dbQuery('UPDATE users SET users_suspended=? WHERE users_userid=?', [original.users_suspended, state.user]); }
  await login(request, true);
  const current = (await request.storageState()).cookies.find((c: any) => c.name === 'adamrms_remember')!;
  try {
    dbQuery("UPDATE users SET users_password='changed-for-auth-test' WHERE users_userid=?", [state.user]);
    const other = await playwright.request.newContext({ baseURL, storageState: {cookies:[current], origins:[]} });
    try { expect((await other.get('/api/login/session.php')).status()).toBe(401); }
    finally { await other.dispose(); }
  } finally { dbQuery('UPDATE users SET users_password=? WHERE users_userid=?', [original.users_password, state.user]); }
  await login(request, true);
  const revoked = (await request.storageState()).cookies.find((c: any) => c.name === 'adamrms_remember')!;
  expect(await (await request.post('/api/account/destroyTokens.php', {form:{userid:state.user}})).text()).toBe('1');
  const other = await playwright.request.newContext({ baseURL, storageState: {cookies:[revoked], origins:[]} });
  try { expect((await other.get('/api/login/session.php')).status()).toBe(401); }
  finally { await other.dispose(); }
});
