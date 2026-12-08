// Lưu tạm kết quả tìm kiếm để đỡ tốn hạn mức API.
function createCache({ ttl = 6 * 60 * 60 * 1000, max = 200, now = Date.now } = {}) {
    const entries = new Map();

    return async function cached(query, load) {
        const key = query.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
        const hit = entries.get(key);
        if (hit && now() - hit.at < ttl) return hit.value;

        // Lưu cả lời hứa đang chạy: hai người tìm cùng lúc chỉ gọi API một lần
        const value = load();
        const entry = { value, at: now() };
        entries.delete(key);
        entries.set(key, entry);
        if (entries.size > max) entries.delete(entries.keys().next().value);
        try {
            return await value;
        } catch (e) {
            if (entries.get(key) === entry) entries.delete(key);    // không lưu lỗi
            throw e;
        }
    };
}

module.exports = { createCache };
