// Xử lý sự kiện socket. Nhận io và youtube từ ngoài vào để kiểm thử được.
const { parseVideoId, isVideoId } = require('./public/youtube-id');

const clean = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
// API tìm kiếm của YouTube trả tiêu đề dạng mã HTML (&#39; &amp; ...)
const decodeEntities = text => text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, code) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all;
    const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : all;
});

function searchErrorCode(error, hasKey) {
    if (!hasKey) return 'NoKey';
    const reason = error?.errors?.[0]?.reason || error?.response?.data?.error?.errors?.[0]?.reason || '';
    return /quota|rateLimit/i.test(reason) ? 'QuotaExceeded' : 'SearchFailed';
}

function attachHandlers({ io, room, youtube, hasKey }) {
    const users = new Map();        // socket.id -> tên
    const titles = new Map();       // videoId -> tiêu đề, đỡ gọi API lại

    const joined = () => io.to('room');
    const notice = text => joined().emit('notice', text);
    const sendUsers = () => joined().emit('users', [...users.values()]);
    const sendQueue = () => joined().emit('queue', room.queueState());
    const sendPlayback = () => joined().emit('playback', room.playback());
    const sendAll = () => { sendPlayback(); sendQueue(); };

    function remember(id, title) {
        titles.set(id, title);
        if (titles.size > 500) titles.delete(titles.keys().next().value);
    }

    // null = video không tồn tại
    async function lookupTitle(id) {
        if (titles.has(id)) return titles.get(id);
        const fallback = `Video YouTube (${id})`;
        if (!hasKey) return fallback;
        try {
            const res = await youtube.videos.list({ part: 'snippet', id });
            const video = res.data.items?.[0];
            if (!video) return null;
            remember(id, video.snippet.title);
            return video.snippet.title;
        } catch (e) {
            console.error('Không lấy được tiêu đề:', e.message);
            return fallback;    // hết hạn mức vẫn thêm được bằng link
        }
    }

    io.on('connection', socket => {
        let chatTimes = [];

        // Chỉ người đã vào phòng mới được điều khiển
        const on = (event, handler) => socket.on(event, async (payload) => {
            const name = users.get(socket.id);
            if (!name) return;
            try { await handler(payload ?? {}, name); }
            catch (e) { console.error(`Lỗi sự kiện ${event}:`, e); }
        });

        socket.on('join', raw => {
            const name = clean(raw, 24) || 'Khách';
            const isNew = !users.has(socket.id);
            users.set(socket.id, name);
            socket.join('room');
            sendUsers();
            socket.emit('playback', room.playback());
            socket.emit('queue', room.queueState());
            if (isNew) socket.to('room').emit('notice', `${name} vừa vào phòng`);
        });

        on('search', async raw => {
            const q = clean(raw, 100);
            if (!q) return;
            try {
                if (!hasKey) throw new Error('missing key');
                const res = await youtube.search.list({ part: 'snippet', q, maxResults: 8, type: 'video' });
                const items = res.data.items.map(v => {
                    const title = decodeEntities(v.snippet.title);
                    remember(v.id.videoId, title);
                    return { id: v.id.videoId, title, channel: decodeEntities(v.snippet.channelTitle || '') };
                });
                socket.emit('searchResults', { q, items });
            } catch (e) {
                socket.emit('searchResults', { q, error: searchErrorCode(e, hasKey) });
            }
        });

        on('add', async (raw, name) => {
            const id = isVideoId(raw) ? raw : parseVideoId(raw);
            if (!id) return socket.emit('problem', 'Link YouTube không hợp lệ');
            const title = await lookupTitle(id);
            if (title === null) return socket.emit('problem', 'Không tìm thấy video này');
            const result = room.add({ id, title }, name);
            if (!result) return socket.emit('problem', 'Hàng đợi đã đầy');
            notice(`${name} đã thêm "${title}"`);
            if (result.started) sendPlayback();
            sendQueue();
        });

        on('skip', ({ turn }, name) => {
            const title = room.current?.title;
            if (!room.next(turn)) return;
            notice(`${name} đã bỏ qua "${title}"`);
            sendAll();
        });

        on('ended', ({ turn }) => {
            if (room.next(turn)) sendAll();
        });

        on('dropCurrent', ({ turn }, name) => {
            const title = room.current?.title;
            if (!room.dropCurrent(turn)) return;
            notice(`${name} đã xoá "${title}"`);
            sendAll();
        });

        on('unplayable', ({ turn }) => {
            const title = room.current?.title;
            if (!room.dropCurrent(turn)) return;
            notice(`Không phát được "${title}" nên đã bỏ khỏi danh sách`);
            sendAll();
        });

        for (const [event, playing] of [['play', true], ['pause', false]]) {
            on(event, ({ turn, time }) => {
                if (room.setPlayback(turn, playing, time)) socket.to('room').emit('playback', room.playback());
            });
        }

        on('remove', (uid, name) => {
            const item = room.remove(uid);
            if (!item) return;
            notice(`${name} đã xoá "${item.title}"`);
            sendQueue();
        });

        on('move', ({ uid, to }) => {
            if (room.move(uid, to)) sendQueue();
        });

        on('shuffle', (_, name) => {
            if (room.queue.length < 2) return;
            room.shuffle();
            notice(`${name} đã trộn hàng đợi`);
            sendQueue();
        });

        on('loop', (value, name) => {
            room.setLoop(value === true);
            notice(`${name} đã ${room.loop ? 'bật' : 'tắt'} lặp danh sách`);
            sendQueue();
        });

        on('chat', (raw, name) => {
            const message = clean(raw, 500);
            const now = Date.now();
            chatTimes = chatTimes.filter(t => now - t < 3000);
            if (!message) return;
            if (chatTimes.length >= 5) return socket.emit('problem', 'Bạn gửi nhanh quá, chờ chút nhé');
            chatTimes.push(now);
            for (const [id] of users) {
                io.to(id).emit('chat', { name, message, time: now, mine: id === socket.id });
            }
        });

        socket.on('disconnect', () => {
            const name = users.get(socket.id);
            if (!name) return;
            users.delete(socket.id);
            sendUsers();
            notice(`${name} đã rời phòng`);
        });
    });
}

module.exports = { attachHandlers, decodeEntities, searchErrorCode };
