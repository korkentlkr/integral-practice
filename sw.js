// 한 번 접속하면 인터넷 없이도 열리게 한다.
// 파일을 고친 뒤에는 node 검사/version.js 를 실행해야 패드에 새 내용이 전달된다.
const VERSION = "4a2cb111d3";
const FILES = ["./", "index.html", "manifest.webmanifest", "css/style.css", "js/math.js",
  "js/problems-1.js", "js/problems-2.js", "js/problems-3.js", "js/problems-4.js", "js/problems-5.js",
  "js/problems-6.js", "js/problems-7.js", "js/problems-8.js",
  "js/engine.js", "js/app.js", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];
const NAME = "jeokbun-" + VERSION;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(NAME)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith("jeokbun-") && k !== NAME).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME)
    .then((c) => c.match(e.request, { ignoreSearch: true }))
    .then((hit) => hit || fetch(e.request)));
});
