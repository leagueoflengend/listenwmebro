// Thông báo đẩy về điện thoại (Web Push). Khoá VAPID tự tạo lần đầu rồi lưu chung với dữ liệu phòng,
// nên không phải cấu hình gì thêm.
const webpush = require('web-push');

const MAX_DEVICES = 5;          // mỗi tài khoản tối đa 5 máy
// Địa chỉ nhận do trình duyệt gửi lên, chỉ cho gọi tới máy chủ đẩy của các hãng
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

function cleanSub(raw) {
    const { endpoint, keys } = raw || {};
    if (typeof endpoint !== 'string' || endpoint.length > 1000) return null;
    let url;
    try { url = new URL(endpoint); } catch { return null; }
    if (url.protocol !== 'https:' || url.port || !HOSTS.some(h => h.test(url.hostname))) return null;
    const ok = key => typeof key === 'string' && /^[\w-]{10,200}={0,2}$/.test(key);
    if (!ok(keys?.p256dh) || !ok(keys?.auth)) return null;
    return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

function createPush(saved, { save = () => {}, contact = 'mailto:admin@example.com', deliver = webpush.sendNotification } = {}) {
    const isObject = v => v && typeof v === 'object';
    const data = {
        keys: saved?.keys?.publicKey && saved.keys.privateKey ? saved.keys : webpush.generateVAPIDKeys(),
        subs: isObject(saved?.subs) ? saved.subs : {},              // tài khoản -> các máy nhận
        reminded: isObject(saved?.reminded) ? saved.reminded : {}   // tài khoản -> ngày đã nhắc gần nhất
    };
    if (data.keys !== saved?.keys) save(data);

    function remove(endpoint) {
        let changed = false;
        for (const [username, list] of Object.entries(data.subs)) {
            const left = list.filter(s => s.endpoint !== endpoint);
            if (left.length === list.length) continue;
            changed = true;
            if (left.length) data.subs[username] = left; else delete data.subs[username];
        }
        return changed;
    }

    async function sendTo(sub, message, ttl) {
        try {
            await deliver(sub, JSON.stringify(message), {
                vapidDetails: { subject: contact, ...data.keys }, TTL: ttl, urgency: 'high', timeout: 8000
            });
            return true;
        } catch (e) {
            // Máy đã tắt thông báo hoặc gỡ app thì bỏ khỏi danh sách
            if (e.statusCode === 404 || e.statusCode === 410) { if (remove(sub.endpoint)) save(data); }
            else console.error('Không gửi được thông báo:', e.statusCode || e.message);
            return false;
        }
    }

    return {
        publicKey: data.keys.publicKey,
        // Một máy chỉ nhận cho tài khoản đang đăng nhập trên máy đó
        subscribe(username, raw) {
            const sub = cleanSub(raw);
            if (!sub) return null;
            const known = Object.hasOwn(data.subs, username) && data.subs[username].some(s => s.endpoint === sub.endpoint && s.keys.auth === sub.keys.auth);
            if (known) return sub;
            remove(sub.endpoint);
            data.subs[username] = [...(data.subs[username] || []), sub].slice(-MAX_DEVICES);
            save(data);
            return sub;
        },
        unsubscribe(username, endpoint) {
            if (!data.subs[username]?.some(s => s.endpoint === endpoint)) return;
            remove(endpoint);
            save(data);
        },
        drop(username) {
            if (!data.subs[username]) return;
            delete data.subs[username];
            save(data);
        },
        accounts: () => Object.keys(data.subs),
        // true nếu hôm nay chưa nhắc người này
        claimReminder(username, date) {
            if (data.reminded[username] === date) return false;
            data.reminded[username] = date;
            save(data);
            return true;
        },
        sendTo,
        send: (username, message, ttl) => Promise.all((data.subs[username] || []).map(s => sendTo(s, message, ttl)))
    };
}

module.exports = { createPush, cleanSub };
