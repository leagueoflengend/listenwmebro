// Lưu lịch sử chat và hàng đợi vào Upstash Redis (REST API) để server khởi động lại không mất.
// Lỗi mạng chỉ ghi log, phòng vẫn chạy bằng bộ nhớ.

const KEY = 'listenwmebro:chat';
const ROOM_KEY = 'listenwmebro:room';
const FAVORITES_KEY = 'listenwmebro:favorites';

function createStore({ url, token, size, fetchImpl = fetch }) {
    const base = url.replace(/\/+$/, '');
    let queue = Promise.resolve();      // ghi lần lượt để giữ đúng thứ tự
    let pendingRoom = null;             // chỉ cần ghi trạng thái phòng mới nhất
    let roomLoaded = true;
    const blocked = new Set();          // khối JSON đọc lỗi thì không ghi

    async function call(path, body) {
        const res = await fetchImpl(base + path, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(5000)
        });
        if (!res.ok) throw new Error(`Upstash trả về ${res.status}`);
        const data = await res.json();
        const failed = [data].flat().find(r => r.error);
        if (failed) throw new Error(failed.error);
        return data;
    }

    return {
        async loadRoom() {
            try {
                const { result } = await call('', ['GET', ROOM_KEY]);
                return result ? JSON.parse(result) : null;
            } catch (e) {
                roomLoaded = false;     // không đọc được thì không ghi đè danh sách đã lưu
                console.error('Không tải được hàng đợi, lần chạy này sẽ không lưu hàng đợi:', e.message);
                return null;
            }
        },
        saveRoom(snapshot) {
            if (!roomLoaded) return queue;
            const waiting = pendingRoom !== null;
            pendingRoom = JSON.stringify(snapshot);
            if (waiting) return queue;
            queue = queue
                .then(() => {
                    const body = ['SET', ROOM_KEY, pendingRoom];
                    pendingRoom = null;
                    return call('', body);
                })
                .catch(e => console.error('Không lưu được hàng đợi:', e.message));
            return queue;
        },
        async load() {
            try {
                const { result } = await call('', ['LRANGE', KEY, -size, -1]);
                const messages = result.flatMap(raw => {
                    try { return [JSON.parse(raw)]; } catch { return []; }
                });
                console.log(`Đã tải ${messages.length} tin nhắn cũ.`);
                return messages;
            } catch (e) {
                console.error('Không tải được lịch sử chat:', e.message);
                return [];
            }
        },
        save(entry) {
            queue = queue
                .then(() => call('/pipeline', [
                    ['RPUSH', KEY, JSON.stringify(entry)],
                    ['LTRIM', KEY, -size, -1]
                ]))
                .catch(e => console.error('Không lưu được tin nhắn:', e.message));
            return queue;
        },
        replaceMessages(list) {
            const trimmed = list.slice(-size).map(e => JSON.stringify(e));
            const cmds = [['DEL', KEY]];
            if (trimmed.length) cmds.push(['RPUSH', KEY, ...trimmed]);
            queue = queue
                .then(() => call('/pipeline', cmds))
                .catch(e => console.error('Không cập nhật được lịch sử chat:', e.message));
            return queue;
        },
        async loadFavorites() {
            try {
                const { result } = await call('', ['GET', FAVORITES_KEY]);
                const list = result ? JSON.parse(result) : [];
                return Array.isArray(list) ? list : [];
            } catch (e) {
                console.error('Không tải được danh sách yêu thích:', e.message);
                return [];
            }
        },
        saveFavorites(list) {
            queue = queue
                .then(() => call('', ['SET', FAVORITES_KEY, JSON.stringify(list)]))
                .catch(e => console.error('Không lưu được danh sách yêu thích:', e.message));
            return queue;
        },
        // Đọc/ghi một khối JSON (tài khoản, khu vườn). Đọc lỗi thì không ghi đè để khỏi mất dữ liệu cũ.
        async loadJson(name) {
            try {
                const { result } = await call('', ['GET', `listenwmebro:${name}`]);
                return result ? JSON.parse(result) : null;
            } catch (e) {
                blocked.add(name);
                console.error(`Không tải được ${name}, lần chạy này sẽ không lưu ${name}:`, e.message);
                return null;
            }
        },
        // Ảnh nhật ký: mỗi ảnh một khoá riêng (base64)
        savePhoto(id, base64) {
            queue = queue
                .then(() => call('', ['SET', `listenwmebro:photo:${id}`, base64]))
                .catch(e => console.error('Không lưu được ảnh:', e.message));
            return queue;
        },
        async loadPhoto(id) {
            try {
                const { result } = await call('', ['GET', `listenwmebro:photo:${id}`]);
                return result || null;
            } catch (e) {
                console.error('Không tải được ảnh:', e.message);
                return null;
            }
        },
        deletePhoto(id) {
            queue = queue
                .then(() => call('', ['DEL', `listenwmebro:photo:${id}`]))
                .catch(e => console.error('Không xoá được ảnh:', e.message));
            return queue;
        },
        // Đọc lỗi nên đang không ghi
        isBlocked: name => blocked.has(name),
        saveJson(name, value) {
            if (blocked.has(name)) return queue;
            queue = queue
                .then(() => call('', ['SET', `listenwmebro:${name}`, JSON.stringify(value)]))
                .catch(e => console.error(`Không lưu được ${name}:`, e.message));
            return queue;
        }
    };
}

module.exports = { createStore };
