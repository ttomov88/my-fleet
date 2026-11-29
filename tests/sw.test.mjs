// The service worker, run in a sandbox with fake browser parts.
import fs from "node:fs";
import vm from "node:vm";
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? "  ✓" : "  ✗ FAIL"} ${m}`); };

const code = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const listeners = {}, deleted = [], shown = [];
const self = {
  location: { origin: "https://ttomov88.github.io" },
  addEventListener: (type, fn) => { listeners[type] = fn; },
  skipWaiting() {}, clients: { claim() {}, matchAll: async () => [], openWindow: async () => {} },
  registration: { showNotification: async (title, opts) => { shown.push({ title, ...opts }); } },
};
const caches = {
  keys: async () => ["fleet-log-v1", "fleet-log-v8", "fast-track-v3", "poker-v2", vm.runInNewContext(code + ";CACHE_NAME", { self: { addEventListener() {} }, caches: {} })],
  delete: async (k) => { deleted.push(k); return true; },
  match: async (req) => (String(req.url || req).endsWith("index.html") ? { cached: true } : undefined),
  open: async () => ({ put: async () => {} }),
};
const calls = [];
const fakeFetch = async (url, opts) => { calls.push({ url, body: opts && opts.body ? JSON.parse(opts.body) : null }); return { ok: true, json: async () => ({ ok: true }) }; };
self.registration.pushManager = { getSubscription: async () => ({ toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { auth: "secret", p256dh: "p" } }) }) };
vm.runInNewContext(code, { self, caches, URL, Request: class { constructor(u) { this.url = u; } }, fetch: fakeFetch, Response: { error: () => "error" } });

let waits = [];
const ev = (extra) => ({ waitUntil: (p) => waits.push(p), ...extra });
listeners.activate(ev()); await Promise.all(waits); waits = [];
ok(deleted.includes("fleet-log-v1") && deleted.includes("fleet-log-v8"), "old My Fleet caches are removed");
ok(!deleted.includes("fast-track-v3") && !deleted.includes("poker-v2"), "other apps' caches on the same site are left alone");

listeners.push(ev({ data: { json: () => ({ title: "My Fleet: просрочени събития", body: "Golf: Каско (просрочено с 2 д.)", tag: "fleet-log-due" }) } }));
await Promise.all(waits); waits = [];
ok(shown[0] && shown[0].title === "My Fleet: просрочени събития" && shown[0].tag === "fleet-log-due" && shown[0].renotify === true && shown[0].icon, "a reminder push shows a notification");
listeners.push(ev({ data: { json: () => { throw new Error("not json"); }, text: () => "plain" } }));
await Promise.all(waits);
ok(shown[1] && shown[1].title === "My Fleet" && shown[1].body === "plain", "a malformed push still shows something");

waits = [];
listeners.push(ev({ data: { json: () => ({ title: "My Fleet: предстоящи събития", body: "x", tag: "fleet-log-due", actions: [{ action: "snooze", title: "Отложи 3 дни" }], snooze: { events: ["e1", "e2"], done: "Отложено до 25.11.2026", failed: "Не успях" } }) } }));
await Promise.all(waits); waits = [];
const n = shown[shown.length - 1];
ok(n.actions && n.actions[0].title === "Отложи 3 дни" && n.data.snooze.events.length === 2, "reminder shows the 'Snooze 3 days' button");
listeners.notificationclick(ev({ action: "snooze", notification: { close() {}, data: n.data } }));
await Promise.all(waits); waits = [];
const call = calls.find(c => c.body && c.body.action === "snooze");
ok(call && call.body.endpoint.includes("fcm") && call.body.auth === "secret" && call.body.events.join() === "e1,e2", "pressing it asks the server to snooze those events");
ok(shown[shown.length - 1].body === "Отложено до 25.11.2026", "and confirms on the phone");

// Opening the app: the saved copy is used straight away, the newest version is fetched alongside.
{
  let served = null; const before = calls.length; waits = [];
  listeners.fetch({ request: { method: "GET", url: "https://ttomov88.github.io/my-fleet/index.html", mode: "navigate", destination: "document" },
    respondWith: (p) => { served = p; }, waitUntil: (p) => waits.push(p) });
  const r = await served; await Promise.all(waits);
  ok(r && r.cached === true && calls.length === before + 1, "app opens from the phone's copy and updates in the background");
}

let responded = false;
listeners.fetch({ request: { method: "GET", url: "https://lsyihonmzxpjnmiueqgp.supabase.co/rest/v1/fleets", mode: "cors", destination: "" }, respondWith: () => { responded = true; } });
ok(!responded, "account data requests are never cached");
// The page and the service worker must ask for the same file versions.
const indexHtml = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const cacheV = code.match(/fleet-log-v(\d+)/)[1];
const pageVs = [...indexHtml.matchAll(/\?v=(\d+)/g)].map(m => m[1]);
ok(pageVs.length === 3 && pageVs.every(v => v === cacheV) && [...code.matchAll(/\?v=(\d+)/g)].every(m => m[1] === cacheV), "index.html, sw.js and the cache use the same version (" + cacheV + ")");
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
