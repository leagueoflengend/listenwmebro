// Chỉ lo thông báo đẩy, không lưu tạm trang nên web luôn là bản mới nhất
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
    let data = {};
    try { data = e.data.json(); } catch { /* tin rỗng thì dùng câu mặc định */ }
    e.waitUntil(self.registration.showNotification(data.title || "Listen With Me", {
        body: data.body || "", tag: data.tag, icon: "/icon-192.png", data: { url: data.url || "/" }
    }));
});

self.addEventListener("notificationclick", e => {
    e.notification.close();
    const url = new URL(e.notification.data?.url || "/", self.location.origin);
    e.waitUntil((async () => {
        const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find(c => new URL(c.url).origin === url.origin);
        if (!open) return self.clients.openWindow(url.href);
        open.postMessage({ open: url.hash });
        return open.focus();
    })());
});
