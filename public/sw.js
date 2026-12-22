/*
 * Lets the app open, refresh and reopen with no connection.
 *
 * It saves the app itself: its pages and the scripts, styles and fonts they use.
 * The pages carry no business data. It never touches /api, so sales, stock and
 * logins always go to the real server, and changes made offline are handled by
 * the queue in src/lib/offline.
 */
const PAGES = "cv-pages-1";
const ASSETS = "cv-assets-1";
const PAGE_WAIT = 4000; // then open the saved copy; a dead connection can hang for minutes

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("cv-") && name !== PAGES && name !== ASSETS) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") return event.respondWith(openPage(event, url));
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(openAsset(request));
  if (url.pathname === "/manifest.json" || url.pathname === "/icon.svg") return event.respondWith(openIcon(request));
  // Moving between pages inside the app. Failing fast makes Next.js open the page itself, from the saved copy.
  if (url.searchParams.has("_rsc")) event.respondWith(within(PAGE_WAIT, fetch(request)).catch(() => Response.error()));
});

const within = (ms, promise) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

const trimmed = (path) => path.replace(/(.)\/$/, "$1");
const isPage = (res) =>
  res.status === 200 && !res.redirected && (res.headers.get("content-type") || "").includes("text/html");

/** The newest page when the server answers, the saved one when it doesn't. */
async function openPage(event, url) {
  const path = trimmed(url.pathname);
  let failed;
  try {
    const res = await within(PAGE_WAIT, fetch(event.request));
    if (res.status < 500) {
      if (isPage(res)) event.waitUntil(savePage(path, res.clone()).catch(() => {}));
      return res;
    }
    failed = res; // the server is up but broken, or a proxy is answering for it
  } catch {
    /* no answer */
  }
  const pages = await caches.open(PAGES);
  const saved = await pages.match(path);
  if (saved) return saved;
  if (path !== "/dashboard" && (await pages.match("/dashboard"))) return Response.redirect("/dashboard", 302);
  return failed || new Response(NOT_SAVED, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

const NOT_SAVED = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>No connection</title><body style="font-family:system-ui;display:grid;place-content:center;min-height:90vh;text-align:center;color:#1e293b">
<h1 style="font-size:1.25rem">No connection</h1><p>This device hasn't saved the app yet.<br>Connect once and sign in, and it will open without a connection after that.</p>
<p><button onclick="location.reload()" style="padding:.5rem 1rem">Try again</button></p></body></html>`;

// File names contain a fingerprint of their content, so a saved copy is never out of date.
const assetKey = (u) => decodeURIComponent(new URL(u, self.location.origin).pathname);

async function openAsset(request) {
  const assets = await caches.open(ASSETS);
  const key = encodeURI(assetKey(request.url));
  const saved = await assets.match(key);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.status === 200) await assets.put(key, res.clone()).catch(() => {});
  return res;
}

async function openIcon(request) {
  const assets = await caches.open(ASSETS);
  try {
    const res = await fetch(request);
    if (res.ok) await assets.put(request, res.clone());
    return res;
  } catch {
    return (await assets.match(request)) || Response.error();
  }
}

/** Every script, style and font named in a page or stylesheet. */
function assetsIn(text, isCss) {
  const found = isCss
    ? text.match(/\/_next\/static\/[^"')\s]+/g)
    : text.match(/(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s<>]+?\.(?:js|css|woff2?|ttf|png|svg|jpg|webp|ico)/g);
  return [...new Set((found || []).map((u) => assetKey(u.startsWith("/") ? u : "/_next/" + u)))];
}

/** Save the files a page needs first, then the page, so a saved page always opens fully. */
async function savePage(path, response) {
  const res = response || (await fetch(path, { credentials: "same-origin", cache: "no-store" }));
  if (!isPage(res)) throw new Error("not a page");
  const html = await res.text();
  await saveAssets(assetsIn(html, false));
  const pages = await caches.open(PAGES);
  await pages.put(path, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
}

async function saveAssets(keys) {
  const assets = await caches.open(ASSETS);
  await Promise.all(
    keys.map(async (key) => {
      const at = encodeURI(key);
      let res = await assets.match(at);
      if (!res) {
        res = await fetch(at);
        if (res.status !== 200) throw new Error("missing " + key);
        await assets.put(at, res.clone());
      }
      if (key.endsWith(".css")) await saveAssets(assetsIn(await res.text(), true));
    })
  );
}

/** After an update of the app, drop files that no saved page uses any more. */
async function tidy() {
  const [pages, assets] = await Promise.all([caches.open(PAGES), caches.open(ASSETS)]);
  const used = new Set();
  for (const req of await pages.keys()) {
    for (const key of assetsIn(await (await pages.match(req)).text(), false)) {
      used.add(key);
      if (!key.endsWith(".css")) continue;
      const css = await assets.match(encodeURI(key));
      if (css) assetsIn(await css.text(), true).forEach((k) => used.add(k));
    }
  }
  for (const req of await assets.keys()) {
    const key = assetKey(req.url);
    if (key.startsWith("/_next/static/") && !used.has(key)) await assets.delete(req);
  }
}

/** The app asks for these pages to be saved, and is told which can now open offline. */
self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "save-pages") return;
  event.waitUntil(
    (async () => {
      const { paths } = event.data;
      const report = async () => {
        const pages = await caches.open(PAGES);
        const missing = [];
        for (const p of paths) if (!(await pages.match(p))) missing.push(p);
        if (event.ports[0]) event.ports[0].postMessage({ missing });
      };
      await report(); // what is saved already, before trying to save anything newer
      const results = await Promise.allSettled(paths.map((p) => savePage(p)));
      if (results.every((r) => r.status === "fulfilled")) await tidy().catch(() => {});
      await report();
    })()
  );
});
