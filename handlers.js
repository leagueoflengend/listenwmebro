// Xử lý sự kiện socket. Nhận io và youtube từ ngoài vào để kiểm thử được.
const crypto = require('crypto');
const { parseVideoId, parsePlaylistId, isVideoId } = require('./public/youtube-id');
const { parseGifUrl } = require('./gifs');
const { createCache } = require('./cache');
const games = require('./games');
const { createAccounts } = require('./accounts');
const gardenLib = require('./garden');
const { createPhotos, decodePhoto } = require('./photos');
const petsLib = require('./pets');

const REACTIONS = ['❤️', '🥰', '😘', '🤗', '🔥', '😂', '👏', '🥳', '😮', '🥹', '😢', '😴'];
const AVATARS = ['🐰', '🐴', '🐱', '🐶', '🐻', '🦊', '🐼'];     // '' = avatar chữ cái mặc định
const cleanAvatar = value => (AVATARS.includes(value) ? value : '');
const HISTORY_SIZE = 100;
const MAX_FAVORITES = 100;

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

const digest = text => crypto.createHash('sha256').update(text).digest();

// Cho phép tối đa `limit` lần trong mỗi `windowMs`
function limiter(limit, windowMs) {
    let times = [];
    const recent = () => (times = times.filter(t => Date.now() - t < windowMs));
    return {
        full: () => recent().length >= limit,
        hit: () => recent().push(Date.now())
    };
}

function attachHandlers({ io, room, youtube, hasKey, password = '', adminPassword = '', loveSince = '', gifSearch = null,
    savedMessages = [], savedFavorites = [], saveMessage = () => {}, replaceMessages = () => {}, saveRoom = () => {}, saveFavorites = () => {},
    savedAccounts = null, savedGarden = null, saveAccounts = () => {}, saveGarden = () => {}, photos = createPhotos(), now = Date.now }) {
    const users = new Map();        // socket.id -> { name, clientId, avatar, status, isAdmin, account }
    const accounts = createAccounts(savedAccounts, { onChange: saveAccounts, now });
    const garden = gardenLib.createGarden(savedGarden);
    const titles = new Map();       // videoId -> tiêu đề, đỡ gọi API lại
    const history = savedMessages.slice(-HISTORY_SIZE);     // tin nhắn gần đây cho người vào sau
    let favorites = Array.isArray(savedFavorites) ? savedFavorites.slice(0, MAX_FAVORITES) : [];
    let pinnedMessage = null;
    const searchCache = createCache();
    const gifCache = createCache({ ttl: 30 * 60 * 1000 });
    const wrongPasswords = limiter(30, 60 * 1000);      // chặn dò mật khẩu

    let sleepTimer = { mode: 'off', endsAt: null, by: '' };
    let sleepTimeout = null;

    const joined = () => io.to('room');
    const notice = text => joined().emit('notice', text);
    const sendUsers = () => joined().emit('users', [...users.values()].map(({ name, avatar, status, isAdmin }) => ({
        name, avatar, ...(status ? { status } : {}), ...(isAdmin ? { isAdmin: true } : {})
    })));
    const persist = () => saveRoom(room.snapshot());
    const sendQueue = () => { joined().emit('queue', room.queueState()); persist(); };
    const sendPlayback = () => { joined().emit('playback', room.playback()); persist(); };
    const sendAll = () => { sendPlayback(); sendQueue(); };
    const sendRecent = () => joined().emit('recent', room.recent);
    const sendFavorites = () => { joined().emit('favorites', favorites); saveFavorites(favorites); };
    const sendSleepTimer = () => joined().emit('sleepTimer', sleepTimer);

    // Mỗi phòng một ván game; mỗi người nhận bản riêng vì lựa chọn oẳn tù tì được giấu
    let game = null;
    const sendGame = () => {
        for (const [id, user] of users) io.to(id).emit('game', games.viewGame(game, user.clientId));
    };
    const isOnline = clientId => [...users.values()].some(u => u.clientId === clientId);

    const gardenView = user => ({
        ...gardenLib.viewGarden(garden, user?.account, accounts.displayName, now()),
        ...petsLib.viewPets(garden, user?.account, accounts.displayName, now())
    });
    const sendGarden = () => {
        for (const [id, user] of users) io.to(id).emit('garden', gardenView(user));
    };
    const roomPasswordOk = given => !password ||
        crypto.timingSafeEqual(digest(typeof given === 'string' ? given : ''), digest(password));

    const clearSleepTimer = () => {
        if (sleepTimeout) clearTimeout(sleepTimeout);
        sleepTimeout = null;
        sleepTimer = { mode: 'off', endsAt: null, by: '' };
    };

    const triggerSleepPause = () => {
        clearSleepTimer();
        if (room.current && room.playing) {
            room.setPlayback(room.turn, false, room.position());
            sendPlayback();
        }
        sendSleepTimer();
        notice('Đã tạm dừng nhạc theo hẹn giờ ngủ 🌙');
    };

    // Không gửi clientId của người khác ra ngoài, chỉ báo tin nào là của mình
    const forViewer = ({ owner, likes = [], ...message }, clientId) => ({
        ...message,
        mine: owner === clientId,
        likeCount: likes.length,
        likedByMe: likes.some(l => l.clientId === clientId),
        likedBy: likes.map(l => l.name)
    });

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

    async function searchYouTube(q) {
        const res = await youtube.search.list({ part: 'snippet', q, maxResults: 8, type: 'video' });
        return res.data.items.map(v => {
            const title = decodeEntities(v.snippet.title);
            remember(v.id.videoId, title);
            return { id: v.id.videoId, title, channel: decodeEntities(v.snippet.channelTitle || '') };
        });
    }

    io.on('connection', socket => {
        const chatLimit = limiter(5, 3000);
        const reactLimit = limiter(8, 3000);
        const gifLimit = limiter(10, 30000);
        const nudgeLimit = limiter(3, 10000);
        const gameLimit = limiter(3, 10000);
        const registerLimit = limiter(3, 60000);
        const diaryLimit = limiter(8, 60000);
        const petLimit = limiter(20, 60000);

        socket.emit('config', {
            needPassword: Boolean(password),
            hasAdmin: Boolean(adminPassword),
            loveSince: clean(loveSince, 20),
            gifSearch: Boolean(gifSearch)
        });

        // Chỉ người đã vào phòng mới được điều khiển
        const on = (event, handler) => socket.on(event, async (payload) => {
            const user = users.get(socket.id);
            if (!user) return;
            try { await handler(payload ?? {}, user.name, user); }
            catch (e) { console.error(`Lỗi sự kiện ${event}:`, e); }
        });

        // ---------- Tài khoản (làm được trước khi vào phòng) ----------
        // Tạo tài khoản / đăng nhập vẫn cần mật khẩu phòng, nên có token nghĩa là đã từng qua cửa
        const authGate = raw => {
            if (wrongPasswords.full()) return 'Sai quá nhiều lần, thử lại sau 1 phút';
            if (!roomPasswordOk(raw?.roomPassword)) {
                wrongPasswords.hit();
                return 'Sai mật khẩu phòng';
            }
            return null;
        };

        socket.on('register', raw => {
            const blocked = authGate(raw);
            if (blocked) return socket.emit('authError', blocked);
            if (registerLimit.full()) return socket.emit('authError', 'Tạo tài khoản chậm thôi nhé, thử lại sau 1 phút');
            const result = accounts.register({
                username: raw?.username,
                password: raw?.password,
                displayName: clean(raw?.displayName, 24),
                avatar: cleanAvatar(raw?.avatar)
            });
            if (result.error) return socket.emit('authError', result.error);
            registerLimit.hit();
            socket.emit('authResult', result);
        });

        socket.on('login', raw => {
            const blocked = authGate(raw);
            if (blocked) return socket.emit('authError', blocked);
            const result = accounts.login(raw ?? {});
            if (result.error) {
                wrongPasswords.hit();
                return socket.emit('authError', result.error);
            }
            socket.emit('authResult', result);
        });

        socket.on('logout', token => accounts.logout(token));

        socket.on('join', raw => {
            const isNew = !users.has(socket.id);
            const account = raw?.token ? accounts.fromToken(raw.token) : null;
            if (raw?.token && !account) return socket.emit('sessionExpired', 'Phiên đăng nhập đã hết, đăng nhập lại nhé');
            if (password && isNew && !account) {
                if (wrongPasswords.full()) return socket.emit('joinError', 'Sai quá nhiều lần, thử lại sau 1 phút');
                if (!roomPasswordOk(raw?.password)) {
                    wrongPasswords.hit();
                    return socket.emit('joinError', 'Sai mật khẩu phòng');
                }
            }
            let isAdmin = false;
            const givenAdmin = typeof raw?.adminPassword === 'string' ? raw.adminPassword : '';
            if (adminPassword && givenAdmin) {
                if (wrongPasswords.full()) return socket.emit('joinError', 'Sai quá nhiều lần, thử lại sau 1 phút');
                if (!crypto.timingSafeEqual(digest(givenAdmin), digest(adminPassword))) {
                    wrongPasswords.hit();
                    return socket.emit('joinError', 'Sai mật khẩu Admin');
                }
                isAdmin = true;
            }
            // Có tài khoản thì tên và avatar lấy từ tài khoản
            const name = account ? account.displayName : clean(raw?.name, 24) || 'Khách';
            const clientId = clean(raw?.clientId, 64) || socket.id;
            const avatar = account ? account.avatar : cleanAvatar(raw?.avatar);
            const user = { name, clientId, avatar, status: clean(raw?.status, 24), isAdmin, account: account?.username || null };
            users.set(socket.id, user);
            socket.join('room');
            socket.emit('joined', { isAdmin, account });
            socket.emit('garden', gardenView(user));
            sendUsers();
            socket.emit('playback', room.playback());
            socket.emit('queue', room.queueState());
            socket.emit('recent', room.recent);
            socket.emit('favorites', favorites);
            socket.emit('sleepTimer', sleepTimer);
            socket.emit('pinnedMessage', pinnedMessage);
            socket.emit('history', history.map(m => forViewer(m, clientId)));
            socket.emit('game', games.viewGame(game, clientId));
            if (isNew) socket.to('room').emit('notice', `${name} vừa vào phòng`);
        });

        on('search', async raw => {
            const q = clean(raw, 100);
            if (!q) return;
            try {
                if (!hasKey) throw new Error('missing key');
                const items = await searchCache(q, () => searchYouTube(q));
                items.forEach(v => remember(v.id, v.title));
                socket.emit('searchResults', { q, items });
            } catch (e) {
                socket.emit('searchResults', { q, error: searchErrorCode(e, hasKey) });
            }
        });

        on('gifSearch', async raw => {
            const q = clean(raw, 50);
            if (!q || !gifSearch) return;
            if (gifLimit.full()) return socket.emit('problem', 'Bạn tìm GIF nhanh quá, chờ chút nhé');
            gifLimit.hit();
            try {
                socket.emit('gifResults', { q, items: await gifCache(q, () => gifSearch(q)) });
            } catch (e) {
                console.error('Lỗi tìm GIF:', e.message);
                socket.emit('gifResults', { q, error: true });
            }
        });

        on('add', async (raw, name) => {
            const input = typeof raw === 'object' ? raw?.id : raw;
            const note = typeof raw === 'object' ? clean(raw?.note, 80) : '';
            const playlistId = parsePlaylistId(input);
            if (playlistId) {
                if (!hasKey) return socket.emit('problem', 'Server chưa có khoá YouTube API để đọc playlist');
                try {
                    const res = await youtube.playlistItems.list({ part: 'snippet', playlistId, maxResults: 25 });
                    const items = (res.data.items || [])
                        .map(v => ({
                            id: v.snippet?.resourceId?.videoId,
                            title: v.snippet?.title
                        }))
                        .filter(v => isVideoId(v.id) && v.title && v.title !== 'Private video' && v.title !== 'Deleted video');
                    if (!items.length) return socket.emit('problem', 'Playlist trống hoặc không công khai');
                    let addedCount = 0;
                    let anyStarted = false;
                    for (const v of items) {
                        remember(v.id, v.title);
                        const result = room.add({ id: v.id, title: v.title, note }, name);
                        if (!result) break;
                        addedCount++;
                        if (result.started) anyStarted = true;
                    }
                    if (!addedCount) return socket.emit('problem', 'Hàng đợi đã đầy');
                    notice(`${name} đã thêm ${addedCount} bài từ playlist`);
                    if (anyStarted) sendPlayback();
                    sendQueue();
                } catch (e) {
                    console.error('Lỗi đọc playlist:', e.message);
                    socket.emit('problem', 'Không đọc được playlist này');
                }
                return;
            }
            const id = isVideoId(input) ? input : parseVideoId(input);
            if (!id) return socket.emit('problem', 'Link YouTube không hợp lệ');
            const title = await lookupTitle(id);
            if (title === null) return socket.emit('problem', 'Không tìm thấy video này');
            const result = room.add({ id, title, note }, name);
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
            sendRecent();
        });

        on('ended', ({ turn }) => {
            if (!room.next(turn)) return;
            if (sleepTimer.mode === 'end') {
                if (room.current) room.setPlayback(room.turn, false, 0);
                clearSleepTimer();
                sendSleepTimer();
                notice('Đã tạm dừng nhạc theo hẹn giờ ngủ 🌙');
            }
            sendAll();
            sendRecent();
        });

        on('dropCurrent', ({ turn }, name) => {
            const title = room.current?.title;
            if (!room.dropCurrent(turn)) return;
            notice(`${name} đã xoá "${title}"`);
            sendAll();
            sendRecent();
        });

        on('unplayable', ({ turn }) => {
            const title = room.current?.title;
            if (!room.dropCurrent(turn)) return;
            notice(`Không phát được "${title}" nên đã bỏ khỏi danh sách`);
            sendAll();
            sendRecent();
        });

        for (const [event, playing] of [['play', true], ['pause', false]]) {
            on(event, ({ turn, time }) => {
                if (!room.setPlayback(turn, playing, time)) return;
                socket.to('room').emit('playback', room.playback());
                persist();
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

        on('avatar', (raw, _, user) => {
            const avatar = cleanAvatar(raw);
            if (avatar === user.avatar) return;
            user.avatar = avatar;
            if (user.account) accounts.setAvatar(user.account, avatar);
            sendUsers();
        });

        on('status', (raw, _, user) => {
            const status = clean(raw, 24);
            if (status === user.status) return;
            user.status = status;
            sendUsers();
        });

        on('toggleFavorite', (raw, name) => {
            const id = isVideoId(raw?.id) ? raw.id : room.current?.id;
            const title = clean(raw?.title, 150) || room.current?.title;
            if (!id || !title) return;
            const existing = favorites.findIndex(v => v.id === id);
            if (existing !== -1) {
                const [removed] = favorites.splice(existing, 1);
                notice(`${name} đã bỏ "${removed.title}" khỏi yêu thích`);
            } else {
                favorites = [{ id, title, addedBy: name }, ...favorites].slice(0, MAX_FAVORITES);
                notice(`${name} đã lưu "${title}" vào yêu thích ❤️`);
            }
            sendFavorites();
        });

        on('sleepTimer', (raw, name) => {
            const mode = raw?.mode;
            if (mode === 'off' || raw?.minutes === 0) {
                if (sleepTimer.mode === 'off') return;
                clearSleepTimer();
                sendSleepTimer();
                notice(`${name} đã tắt hẹn giờ ngủ`);
                return;
            }
            if (mode === 'end') {
                clearSleepTimer();
                sleepTimer = { mode: 'end', endsAt: null, by: name };
                sendSleepTimer();
                notice(`${name} hẹn tắt nhạc khi hết bài này 🌙`);
                return;
            }
            const minutes = Number(raw?.minutes);
            if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) return;
            clearSleepTimer();
            sleepTimer = { mode: 'time', endsAt: Date.now() + minutes * 60 * 1000, by: name };
            sleepTimeout = setTimeout(triggerSleepPause, minutes * 60 * 1000);
            sleepTimeout.unref?.();
            sendSleepTimer();
            notice(`${name} hẹn tắt nhạc sau ${minutes} phút 🌙`);
        });

        on('typing', (raw, name) => {
            socket.to('room').emit('typing', { name, typing: Boolean(raw) });
        });

        on('nudge', (_, name) => {
            if (nudgeLimit.full()) return socket.emit('problem', 'Chọc nhẹ từ từ thôi nhé 😄');
            nudgeLimit.hit();
            joined().emit('nudge', { name });
        });

        on('chat', (raw, name, { clientId, avatar }) => {
            const isObj = raw && typeof raw === 'object';
            const text = clean(isObj ? raw.text : raw, 500);
            if (!text) return;
            if (chatLimit.full()) return socket.emit('problem', 'Bạn gửi nhanh quá, chờ chút nhé');
            chatLimit.hit();
            const gif = parseGifUrl(text);
            let replyTo = null;
            if (isObj && raw.replyTo && typeof raw.replyTo === 'object') {
                const replyName = clean(raw.replyTo.name, 24);
                const replyText = clean(raw.replyTo.text, 80);
                if (replyName && replyText) replyTo = { id: clean(raw.replyTo.id, 64), name: replyName, text: replyText };
            }
            const entry = {
                id: crypto.randomUUID(),
                name,
                owner: clientId,
                time: Date.now(),
                likes: [],
                ...(avatar ? { avatar } : {}),
                ...(replyTo ? { replyTo } : {}),
                ...(gif ? { gif } : { message: text })
            };
            history.push(entry);
            if (history.length > HISTORY_SIZE) history.shift();
            saveMessage(entry);     // không chờ, để chat không bị chậm
            for (const [id, user] of users) io.to(id).emit('chat', forViewer(entry, user.clientId));
        });

        on('likeMessage', (messageId, name, { clientId }) => {
            const id = clean(messageId, 64);
            if (!id) return;
            const entry = history.find(m => m.id === id);
            if (!entry) return;
            if (!Array.isArray(entry.likes)) entry.likes = [];
            const idx = entry.likes.findIndex(l => l.clientId === clientId);
            if (idx !== -1) entry.likes.splice(idx, 1);
            else entry.likes.push({ clientId, name });
            for (const [sid, user] of users) {
                io.to(sid).emit('messageLiked', {
                    id: entry.id,
                    likeCount: entry.likes.length,
                    likedByMe: entry.likes.some(l => l.clientId === user.clientId),
                    likedBy: entry.likes.map(l => l.name)
                });
            }
        });

        on('deleteMessage', (messageId, _, user) => {
            if (!user.isAdmin) return socket.emit('problem', 'Chỉ Admin mới có quyền xoá tin nhắn');
            const id = clean(messageId, 64);
            if (!id) return;
            const idx = history.findIndex(m => m.id === id);
            if (idx === -1) return;
            history.splice(idx, 1);
            replaceMessages(history);
            joined().emit('messageDeleted', id);
            if (pinnedMessage?.id === id) {
                pinnedMessage = null;
                joined().emit('pinnedMessage', null);
            }
        });

        on('pinMessage', (messageId, name, user) => {
            if (!user.isAdmin) return socket.emit('problem', 'Chỉ Admin mới có quyền ghim tin nhắn');
            if (!messageId) {
                pinnedMessage = null;
                joined().emit('pinnedMessage', null);
                return;
            }
            const id = clean(messageId, 64);
            const entry = history.find(m => m.id === id);
            if (!entry) return;
            pinnedMessage = {
                id: entry.id,
                name: entry.name,
                text: entry.gif ? '[GIF]' : (entry.message || '').slice(0, 120)
            };
            joined().emit('pinnedMessage', pinnedMessage);
            notice(`${name} đã ghim một tin nhắn 📌`);
        });

        on('clearChat', (_, name, user) => {
            if (!user.isAdmin) return socket.emit('problem', 'Chỉ Admin mới có quyền dọn chat');
            history.length = 0;
            pinnedMessage = null;
            replaceMessages([]);
            joined().emit('history', []);
            joined().emit('pinnedMessage', null);
            notice(`${name} đã dọn sạch lịch sử chat 🧹`);
        });

        // ---------- Khu vườn: điểm danh tưới cây ----------
        on('gardenGet', (_, __, user) => socket.emit('garden', gardenView(user)));

        on('checkIn', (_, name, user) => {
            if (!user.account) return socket.emit('problem', 'Tạo tài khoản để điểm danh tưới cây nhé 🌱');
            const before = gardenView(user).stage.index;
            const readyBefore = petsLib.harvestReady(garden);
            const result = gardenLib.checkIn(garden, user.account, now());
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
            notice(`💧 ${name} đã tưới cây${result.streak > 1 ? ` · chuỗi ${result.streak} ngày 🔥` : ''}`);
            if (result.together) notice('🌿 Hôm nay cả hai cùng tưới, cây lớn gấp đôi!');
            const after = gardenView(user).stage;
            if (after.index > before) notice(`🎉 Cây đã lớn lên: ${after.emoji} ${after.name}!`);
            if (!readyBefore && petsLib.harvestReady(garden)) notice('🍎 Cây có trái rồi! Vào Điểm danh bấm Thu hoạch để nhận xu 🪙');
        });

        // Nhật ký điểm danh: ghi chú + 1 ảnh cho mỗi người mỗi ngày
        on('diarySave', (raw, name, user) => {
            if (!user.account) return socket.emit('problem', 'Tạo tài khoản để viết nhật ký nhé 📝');
            if (diaryLimit.full()) return socket.emit('problem', 'Lưu chậm thôi nhé, thử lại sau ít phút');
            let photo;                                  // undefined = giữ ảnh cũ
            if (raw.photo === null) photo = null;
            else if (raw.photo !== undefined) {
                const buf = decodePhoto(raw.photo);
                if (!buf) return socket.emit('problem', 'Ảnh không hợp lệ hoặc quá lớn');
                photo = photos.add(buf);
            }
            const result = gardenLib.writeDiary(garden, user.account, { date: raw.date, note: raw.note, photo }, now());
            if (result.error) {
                if (photo) photos.remove(photo);
                return socket.emit('problem', result.error);
            }
            diaryLimit.hit();
            if (result.removedPhoto) photos.remove(result.removedPhoto);
            saveGarden(garden);
            socket.emit('diarySaved', { removed: result.removed });
            sendGarden();
            if (result.created) notice(`📝 ${name} vừa viết nhật ký điểm danh`);
        });

        // ---------- Thu hoạch, shop, thú cưng ----------
        const needAccount = user => {
            if (user.account) return true;
            socket.emit('problem', 'Tạo tài khoản để nhận xu và nuôi thú cưng nhé 🐾');
            return false;
        };
        const petBusy = () => {
            if (!petLimit.full()) { petLimit.hit(); return false; }
            socket.emit('problem', 'Từ từ thôi nhé 😄');
            return true;
        };

        on('harvest', (_, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            const result = petsLib.harvest(garden, now());
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            for (const [id, u] of users) {
                const coins = u.account ? result.rewards[u.account] : 0;
                if (coins) io.to(id).emit('coinsEarned', { coins, reason: 'harvest' });
            }
            sendGarden();
            const parts = Object.entries(result.rewards).map(([u, c]) => `${accounts.displayName(u)} +${c}`);
            notice(`🍎 ${name} đã thu hoạch cây!${parts.length ? ` Chia xu: ${parts.join(', ')} 🪙` : ''}`);
        });

        on('shopBuy', (raw, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            const result = petsLib.buy(garden, user.account, raw.item,
                { name: raw.name, color: raw.color, petId: raw.petId }, now());
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            const adopted = Boolean(result.item.pet);
            socket.emit('shopBought', { item: result.item.id, pet: result.pet?.id || null, adopted });
            sendGarden();
            if (adopted) {
                const kind = { dog: 'một bé cún', cat: 'một bé mèo', rabbit: 'một bé thỏ' }[result.pet.kind];
                notice(`🏡 ${name} vừa đón ${kind} tên ${result.pet.name} về nhà!`);
            } else if (result.item.wear) {
                notice(`🎁 ${name} vừa tặng ${result.pet.name} ${result.item.name.toLowerCase()}!`);
            }
        });

        on('petCare', (raw, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            const result = petsLib.care(garden, user.account, raw.id, raw.action, now());
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            socket.emit('petCared', { id: result.pet.id, action: raw.action });
            sendGarden();
            if (result.grew) notice(`🎉 ${result.pet.name} đã lớn thêm một chút!`);
        });

        // ---------- Admin: tặng xu, cho cây ra trái để thử ----------
        const needAdmin = user => {
            if (user.isAdmin) return true;
            socket.emit('problem', 'Chỉ Admin mới làm được việc này');
            return false;
        };
        on('adminAccounts', (_, __, user) => {
            if (!needAdmin(user)) return;
            socket.emit('adminAccounts', accounts.list());
        });
        on('adminGive', (raw, name, user) => {
            if (!needAdmin(user) || petBusy()) return;
            const to = typeof raw?.to === 'string' ? raw.to : '';
            if (!accounts.exists(to)) return socket.emit('problem', 'Không có tài khoản này');
            const result = petsLib.adminGive(garden, to, raw);
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
            const { coins, food, treats } = result.gift;
            const parts = [coins && `${coins} xu`, food && `${food} bữa ăn`, treats && `${treats} bánh`].filter(Boolean);
            socket.emit('adminDone', `Đã tặng ${accounts.displayName(to)} ${parts.join(', ')}`);
            notice(`👑 Admin ${name} vừa tặng ${accounts.displayName(to)} ${parts.join(', ')}`);
        });
        on('adminRipen', (_, name, user) => {
            if (!needAdmin(user) || petBusy()) return;
            const result = petsLib.adminRipen(garden);
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
            socket.emit('adminDone', 'Cây đã có trái, vào tab Vườn để thu hoạch');
            notice(`👑 Admin ${name} vừa cho cây ra trái 🍎`);
        });

        on('petWear', (raw, _, user) => {
            if (!needAccount(user) || petBusy()) return;
            const result = petsLib.wear(garden, raw.id, raw.slot, Boolean(raw.on));
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
        });

        // ---------- Mini game ----------
        on('gameCreate', (raw, name, { clientId }) => {
            const type = raw?.type;
            if (!games.GAME_TYPES.includes(type)) return;
            if (game && game.status !== 'over') return socket.emit('problem', 'Đang có một ván chưa xong');
            if (gameLimit.full()) return socket.emit('problem', 'Mời từ từ thôi nhé 😄');
            gameLimit.hit();
            game = games.createGame(type, { id: clientId, name });
            sendGame();
            notice(`🎮 ${name} mời chơi ${games.GAME_NAMES[type]}! Vào tab Game để nhận lời`);
        });

        on('gameJoin', (_, name, { clientId }) => {
            if (!game) return;
            const error = games.joinGame(game, { id: clientId, name });
            if (error) return socket.emit('problem', error);
            sendGame();
            notice(`🎮 ${name} đã nhận lời, bắt đầu ${games.GAME_NAMES[game.type]}!`);
        });

        on('gameMove', (move, _, { clientId }) => {
            if (!game) return;
            const result = games.play(game, clientId, move);
            if (result.error) return socket.emit('problem', result.error);
            sendGame();
            if (game.status === 'over') notice(games.summary(game));
        });

        on('gameRematch', (_, name, { clientId }) => {
            if (!game) return;
            const error = games.rematch(game, clientId);
            if (error) return socket.emit('problem', error);
            sendGame();
            notice(`🎮 ${name} bắt đầu ván ${games.GAME_NAMES[game.type]} mới`);
        });

        // Người chơi huỷ được bất cứ lúc nào; người xem chỉ dọn được ván đã xong hoặc có người chơi đã rời phòng
        on('gameClose', (_, name, { clientId }) => {
            if (!game) return;
            const isPlayer = game.players.some(p => p.id === clientId);
            const abandoned = game.players.some(p => !isOnline(p.id));
            if (game.status !== 'over' && !isPlayer && !abandoned)
                return socket.emit('problem', 'Chỉ người chơi mới huỷ được ván đang chơi');
            const unfinished = game.status !== 'over';
            const type = game.type;
            game = null;
            sendGame();
            if (unfinished) notice(`${name} đã huỷ ván ${games.GAME_NAMES[type]}`);
        });

        on('react', (emoji, name) => {
            if (!REACTIONS.includes(emoji) || reactLimit.full()) return;
            reactLimit.hit();
            joined().emit('reaction', { emoji, name });
        });

        socket.on('disconnect', () => {
            const user = users.get(socket.id);
            if (!user) return;
            users.delete(socket.id);
            socket.to('room').emit('typing', { name: user.name, typing: false });
            sendUsers();
            notice(`${user.name} đã rời phòng`);
        });
    });
}

module.exports = { attachHandlers, decodeEntities, searchErrorCode, REACTIONS, AVATARS, HISTORY_SIZE, MAX_FAVORITES };
