// Lưu lịch sử chat vào Upstash Redis (REST API) để server khởi động lại không mất.
// Lỗi mạng chỉ ghi log, chat vẫn chạy bằng bộ nhớ.

const KEY = 'listenwmebro:chat';

function createChatStore({ url, token, size, fetchImpl = fetch }) {
    const base = url.replace(/\/+$/, '');
    let queue = Promise.resolve();      // ghi lần lượt để giữ đúng thứ tự tin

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
        }
    };
}

module.exports = { createChatStore };
