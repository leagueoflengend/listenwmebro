// Ảnh nhật ký điểm danh. Trình duyệt luôn nén về JPEG trước khi gửi,
// server chỉ nhận JPEG (kiểm tra cả byte đầu file) nên không nhận được SVG/HTML giả ảnh.
const crypto = require('crypto');

const MAX_PHOTO_BYTES = 450 * 1024;
const PREFIX = 'data:image/jpeg;base64,';
const ID_RE = /^[a-f0-9]{24}$/;

// Trả về Buffer JPEG, hoặc null nếu không hợp lệ
function decodePhoto(dataUrl) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith(PREFIX)) return null;
    if (dataUrl.length > PREFIX.length + Math.ceil(MAX_PHOTO_BYTES / 3) * 4) return null;
    const buf = Buffer.from(dataUrl.slice(PREFIX.length), 'base64');
    if (buf.length < 4 || buf.length > MAX_PHOTO_BYTES) return null;
    if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
    return buf;
}

// save/load/remove: lưu bền (Upstash). Không có thì ảnh chỉ nằm trong bộ nhớ.
function createPhotos({ save = () => {}, load = async () => null, remove = () => {}, maxCached = 300 } = {}) {
    const cache = new Map();
    const remember = (id, buf) => {
        cache.delete(id);
        cache.set(id, buf);
        while (cache.size > maxCached) cache.delete(cache.keys().next().value);
    };
    return {
        add(buf) {
            const id = crypto.randomBytes(12).toString('hex');
            remember(id, buf);
            save(id, buf.toString('base64'));
            return id;
        },
        async get(id) {
            if (typeof id !== 'string' || !ID_RE.test(id)) return null;
            if (cache.has(id)) return cache.get(id);
            const b64 = await load(id);
            if (!b64) return null;
            const buf = Buffer.from(b64, 'base64');
            remember(id, buf);
            return buf;
        },
        remove(id) {
            if (typeof id !== 'string' || !ID_RE.test(id)) return;
            cache.delete(id);
            remove(id);
        }
    };
}

module.exports = { createPhotos, decodePhoto, MAX_PHOTO_BYTES };
