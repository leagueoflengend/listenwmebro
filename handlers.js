// Xử lý sự kiện socket. Nhận io và youtube từ ngoài vào để kiểm thử được.
const crypto = require('crypto');
const { parseVideoId, parsePlaylistId, isVideoId } = require('./public/youtube-id');
const { parseGifUrl } = require('./gifs');
const { createCache } = require('./cache');
const games = require('./games');
const { createAccounts } = require('./accounts');
const gardenLib = require('./garden');
const { createPhotos, decodePhoto } = require('./photos');
const { createBoard } = require('./board');
const { createGuess } = require('./guess');
const petsLib = require('./pets');
const flowersLib = require('./flowers');
const listeningLib = require('./listening');

const REACTIONS = ['❤️', '🥰', '😂', '🔥', '😢'];
const AVATARS = ['🐰', '🐴', '🐱', '🐶', '🐻', '🦊', '🐼'];     // '' = avatar chữ cái mặc định
const cleanAvatar = value => (AVATARS.includes(value) ? value : '');
const HISTORY_SIZE = 100;
const MAX_FAVORITES = 100;
const drawGuides = require('./draw-guides');
const RoomTheme = require('./public/room-theme');
const TICK_MS = 15 * 1000;                  // cứ 15 giây ghi lại đang nghe bài gì
const SAVE_LISTENING_MS = 2 * 60 * 1000;    // lưu lịch sử nghe tối đa 2 phút một lần, đỡ tốn lượt gọi Upstash
const ASK_FIRST = 10 * 60;                  // phát nhạc đủ 10 phút thì có bé xin bài, sau đó 30 phút một lần
const ASK_EVERY = 30 * 60;
const SHOT_MINUTES = [15, 30];              // ảnh tạm trong chat tự xoá sau từng này phút
const MAX_SHOTS = 40;                       // giữ tối đa 40 ảnh tạm trong bộ nhớ
const ARRIVE_AFTER = 20 * 1000;             // vào phòng được 20 giây mới báo, khỏi báo nhầm lúc mạng chập chờn
const ARRIVE_EVERY = 30 * 60 * 1000;        // mỗi người vào phòng chỉ báo 30 phút một lần
const REMIND_HOUR = 20;                     // 20h nhắc tưới cây nếu sắp mất chuỗi
const ASK_TTL = 2 * 60 * 1000;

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
    savedPro, savedBackup, savePro = () => {}, saveBackup = () => {},
    savedPresence = [], savePresence = () => {}, scheduleLeave = (fn, ms) => setTimeout(fn, ms).unref(),
    savedMessages = [], savedFavorites = [], saveMessage = () => {}, updateMessage, replaceMessages = () => {}, saveRoom = () => {}, saveFavorites = () => {},
    savedAccounts = null, savedGarden = null, savedListening = null, saveListening = () => {}, saveAccounts = () => {}, saveGarden: storeGarden = () => {}, photos = createPhotos(), shots = createPhotos(), push = null, savedBoard = null, saveBoard = () => {}, now = Date.now }) {
    const users = new Map();        // socket.id -> { name, clientId, avatar, status, isAdmin, account }
    const accounts = createAccounts(savedAccounts, { onChange: saveAccounts, now });
    const garden = gardenLib.createGarden(savedGarden);
    let world;
    const saveGarden = data => { world?.money(); return storeGarden(data); };
    const friends = () => room.mode === 'friends';
    const coupleAccessories = new Set(['hearts', 'balloon']);
    const modeState = () => ({ mode: room.mode, loveSince: friends() ? '' : clean(loveSince, 20) });
    // Keep one history. Filter before building calendars, pages and yearly highlights.
    function journalFor(user) {
        if (!pro.settings.diary) return { ...garden, diary: {} };
        if (!friends()) return garden;
        const key = user?.account;
        const diary = {};
        if (key) for (const [date, entries] of Object.entries(garden.diary)) {
            if (Object.hasOwn(entries, key)) diary[date] = { [key]: entries[key] };
        }
        return { ...garden, diary };
    }
    const planets = require('./planet').createPlanets(garden, accounts.displayName);
    const sendPlanets = () => {
        if (friends()) return;
        for (const [id, u] of users) if (u.account) io.to(id).emit('planetState', planets.view(u.account, now(), users));
    };
    let planetDirty = false, planetSaved = now();
    function syncPlanets(refresh = false) {
        const time = now();
        const online = new Set([...users.values()].map(u => u.account).filter(Boolean));
        const r = planets.sync(time, online, room.current && room.playing);
        planetDirty ||= r.dirty;
        if (planetDirty && (r.flush || time - planetSaved >= SAVE_LISTENING_MS)) {
            saveGarden(garden);
            planetDirty = false;
            planetSaved = time;
        }
        if (refresh || r.changed) sendPlanets();
    }
    // Tài khoản đã thêm bài. Bài thêm từ bản cũ chỉ ghi tên hiển thị nên dò lại theo tên
    const pickerOf = item => item.by || accounts.list().find(u => u.displayName === item.addedBy)?.username || null;
    const oldPicks = new Map([...room.recent, ...room.queue, room.current].filter(Boolean).map(v => [v.id, pickerOf(v)]));
    const listening = listeningLib.createListening(savedListening, now(), oldPicks);
    if (!savedListening?.picks) saveListening(listening);   // nhớ ngày bắt đầu ghi, và phần lịch sử vừa chia theo người chọn
    const titles = new Map();       // videoId -> tiêu đề, đỡ gọi API lại
    const channels = new Map();     // videoId -> tên kênh, để đoán ca sĩ
    const history = savedMessages.slice(-HISTORY_SIZE);     // tin nhắn gần đây cho người vào sau
    // Ảnh tạm chỉ nằm trong bộ nhớ, tin có ảnh tạm cũng không được lưu lại
    const replaceSaved = () => replaceMessages(history.filter(m => !m.shot));
    const liveShots = [];           // { photo, messageId, until }, cũ trước
    const dropShot = shot => {
        liveShots.splice(liveShots.indexOf(shot), 1);
        shots.remove(shot.photo);
        const idx = history.findIndex(m => m.id === shot.messageId);
        if (idx !== -1) history.splice(idx, 1);
        joined().emit('messageDeleted', shot.messageId);
        if (pinnedMessage?.id === shot.messageId) {
            pinnedMessage = null;
            joined().emit('pinnedMessage', null);
        }
    };
    let favorites = Array.isArray(savedFavorites) ? savedFavorites.slice(0, MAX_FAVORITES) : [];
    let pinnedMessage = null;
    const searchCache = createCache();
    const gifCache = createCache({ ttl: 30 * 60 * 1000 });
    const wrongPasswords = limiter(30, 60 * 1000);      // chặn dò mật khẩu

    // Quyền Admin: đuổi / chặn / cấm chat / khoá điều khiển nhạc
    const sockets = new Map();      // socket.id -> socket, để Admin đuổi người khỏi phòng
    const bans = new Map();         // khoá người dùng -> tên lúc bị chặn
    const muted = new Set();        // khoá người dùng bị cấm chat
    let locked = false;             // true = chỉ Admin được điều khiển nhạc
    const userKey = user => (user.account ? `acc:${user.account}` : `id:${user.clientId}`);

    let sleepTimer = { mode: 'off', endsAt: null, by: '' };
    let sleepTimeout = null;

    const joined = () => io.to('room');
    const notice = text => joined().emit('notice', text);
    // Bảng điều khiển chỉ gửi cho Admin: có mã kết nối để đuổi / chặn từng người
    const adminView = () => ({
        locked,
        users: [...users].map(([sid, u]) => ({
            sid, name: u.name, avatar: u.avatar, account: u.account, owner: u.owner,
            ...(u.isAdmin ? { isAdmin: true } : {}), ...(muted.has(userKey(u)) ? { muted: true } : {})
        })),
        bans: [...bans].map(([key, name]) => ({ key, name })),
        pairs: friends() ? [] : planets.list()
    });
    const refreshAdminAccounts = () => {
        const list = accounts.list();
        for (const [sid, u] of users) if (u.isAdmin) io.to(sid).emit('adminAccounts', list);
    };
    const sendAdmin = () => {
        const view = adminView();
        for (const [id, u] of users) if (u.isAdmin) io.to(id).emit('adminState', view);
    };
    const presence = require('./presence').createPresence({
        now, saved: savedPresence, save: savePresence, schedule: scheduleLeave,
        publish(event) {
            joined().emit('notice', event.name + ' đã rời phòng', event);
            sendActivity();
        }
    });
    const inviteTimes = new Map();
    function sendActivity() {
        const live = new Map();
        for (const u of users.values()) {
            const key = userKey(u), prior = live.get(key);
            live.set(key, { name: u.name, avatar: u.avatar, status: u.status || prior?.status,
                away: Boolean(u.away && prior?.away !== false) });
        }
        joined().emit('roomActivity', { people: presence.roster(live), at: now() });
    }
    const sendUsers = () => {
        syncPlanets(true);
        // Group public presence by account. Admin controls still address individual sockets.
        const roster = new Map();
        for (const u of users.values()) {
            const key = userKey(u), prior = roster.get(key);
            const status = u.status || prior?.status;
            roster.set(key, {
                name: u.name, avatar: u.avatar, ...(world.profile(u.account) ? {profile:world.profile(u.account)} : {}), ...(status ? { status } : {}),
                ...(u.isAdmin || prior?.isAdmin ? { isAdmin: true } : {}),
                ...(muted.has(key) ? { muted: true } : {})
            });
        }
        joined().emit('users', [...roster.values()]);
        sendActivity();
        sendAdmin();
    };
    const persist = () => { syncPlanets(); saveRoom(room.snapshot()); };
    function setRoomTheme(next) {
        if (!next) return;
        const old = room.theme;
        if (old.choice === next.choice && old.key === next.key && old.light === next.light && old.effect === next.effect) return;
        room.theme = next;
        saveRoom(room.snapshot());
        joined().emit('roomTheme', next);
    }
    const sendQueue = () => { joined().emit('queue', room.queueState()); persist(); };
    const sendPlayback = () => { joined().emit('playback', room.playback()); persist(); };
    const sendAll = () => { sendPlayback(); sendQueue(); };
    const sendRecent = () => joined().emit('recent', room.recent);
    const sendFavorites = () => { joined().emit('favorites', favorites); saveFavorites(favorites); };
    const sendSleepTimer = () => joined().emit('sleepTimer', sleepTimer);

    // Mỗi phòng một ván game; mỗi người nhận bản riêng vì lựa chọn oẳn tù tì được giấu
    let game = null;
    let seats = new Map();
    function rewardGame(a,b) {
        if (!planets.mark(a,'game',now(),b)) return;
        saveGarden(garden);
        sendPlanets();
    }
    const sendGame = () => {
        for (const [id, user] of users) io.to(id).emit('game', games.viewGame(game, user.clientId));
    };
    const isOnline = clientId => [...users.values()].some(u => u.clientId === clientId);

    const lab = petsLib.createLab();        // bé thử nghiệm của Admin, chỉ nằm trong bộ nhớ
    const gardenView = user => {
        const time = now();
        const view = {
            planet: friends() ? null : planets.view(user?.account, time, users),
            ...gardenLib.viewGarden(journalFor(user), user?.account, accounts.displayName, time, accounts.avatarOf),
            ...petsLib.viewPets(petsLib.withTestPets(garden, lab), user?.account, accounts.displayName, world?.w.frozen || time)
        };
        // Bài hát của ngày trên từng trang nhật ký
        for (const entry of view.diary) {
            if (entry.songPick === 'none') continue;            // người viết chọn ẩn
            const song = entry.songPick ? { ...entry.songPick, picked: true } : listeningLib.songOfDay(listening, entry.date);
            if (song) entry.song = song;
        }
        if (friends()) {
            const visible = slot => !coupleAccessories.has(slot);
            view.shop = view.shop.filter(item => visible(item.wear));
            for (const pet of view.pets) {
                pet.owned = pet.owned.filter(visible);
                for (const slot of coupleAccessories) delete pet.wear[slot];
            }
        }
        view.pets.forEach((p, i) => {
            const test = lab.pets[i - garden.pets.length];
            if (test) return Object.assign(p, { test: true, owner: test.by, taste: null });
            const taste = listeningLib.tasteOf(listening, garden.pets[i], time);
            p.taste = taste && { artist: taste.artist, minutes: taste.minutes, song: listening.songs[taste.songs[0]]?.title || '' };
        });
        return view;
    };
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
            room.setPlayback(room.turn, false, Math.max(0, room.position()));
            sendPlayback();
        }
        sendSleepTimer();
        notice('Đã tạm dừng nhạc theo hẹn giờ ngủ 🌙');
    };

    // Chỉ lưu mã tin gốc. Nội dung trích dẫn luôn lấy từ lịch sử còn hiệu lực.
    function quoteFor(id) {
        const source = id && history.find(m => m.id === id);
        if (!source) return { id: id || '', unavailable: true, name: '', text: 'Tin gốc không còn trong lịch sử' };
        const text = source.shot ? '[Ảnh tạm]' : source.gif ? '[GIF]' : (source.message || '').slice(0, 80);
        return { id, name: source.name, text };
    }

    // Không gửi clientId của người khác ra ngoài, chỉ báo tin nào là của mình
    const forViewer = ({ owner, likes = [], ...message }, clientId) => ({
        ...message,
        ...(message.replyTo ? { replyTo: quoteFor(message.replyTo.id) } : {}),
        mine: owner === clientId,
        likeCount: likes.length,
        likedByMe: likes.some(l => l.clientId === clientId),
        likedBy: likes.map(l => l.name)
    });

    function remember(id, title, channel = '') {
        titles.set(id, title);
        if (channel) channels.set(id, channel);
        for (const cache of [titles, channels]) if (cache.size > 500) cache.delete(cache.keys().next().value);
    }
    // Biết tên kênh thì đoán chắc hơn; không thì dùng tên đã ghi lần trước
    const artistFor = (id, title) => (!channels.has(id) && listening.songs[id]?.artist) || listeningLib.artistOf(title, channels.get(id));

    // ---------- Lịch sử nghe & thú cưng xin bài ----------
    let lastTick = now();
    let lastSaved = now();
    let unsaved = false;
    let bondsSaved = now();
    let bondsDirty = false;

    // ---------- Bảng vẽ chung ----------
    const board = createBoard(savedBoard);
    const drawers = new Set();      // socket.id đang mở bảng vẽ
    const drawInvited = new Map();  // người vẽ -> lần gần nhất đã rủ cả phòng
    let boardDirty = false;
    let boardSaved = now();
    const toDrawers = (event, data, except) => { for (const id of drawers) if (id !== except) io.to(id).emit(event, data); };
    const drawPeople = () => [...new Set([...drawers].map(id => users.get(id)?.name).filter(Boolean))];
    const sendDrawPeople = () => joined().emit('drawPeople', drawPeople());
    const flushBoard = () => {
        if (!boardDirty) return;
        saveBoard(board.snapshot());
        boardDirty = false;
        boardSaved = now();
    };
    const leaveBoard = id => {
        if (!drawers.delete(id)) return;
        sendDrawPeople();
        if (drawers.size) return;
        flushBoard();
        stopGuess();
    };

    // Vẽ đoán: dùng tờ giấy riêng, tranh vẽ chung vẫn giữ nguyên để chơi xong quay lại
    let guessing = null;            // { game, board }
    let guessTimer = null;
    let guessedWords = [];          // từ vừa ra ở các ván trước, để ván sau đỡ trùng
    const paper = () => (guessing ? guessing.board : board);
    const markDrawn = () => { if (!guessing) boardDirty = true; };
    const guessPlayers = () => [...new Map([...drawers].map(id => users.get(id)).filter(Boolean).map(u => [userKey(u), { key: userKey(u), name: u.name }])).values()];
    const sendGuess = () => {
        for (const id of drawers) {
            const u = users.get(id);
            if (u) io.to(id).emit('guessState', guessing ? guessing.game.view(userKey(u)) : null);
        }
    };
    function stopGuess() {
        if (!guessing) return;
        clearInterval(guessTimer);
        guessing = null;
        toDrawers('drawState', board.view());
        sendGuess();
    }
    // Gọi sau mỗi thay đổi: sang lượt mới thì thay giấy trắng
    function afterGuess(before) {
        const { game } = guessing;
        if (game.phase === 'pick' && before !== 'pick') {
            guessing.board = createBoard();
            toDrawers('drawState', guessing.board.view());
        }
        if (game.phase === 'end') {
            clearInterval(guessTimer);
            guessedWords = [...guessedWords, ...game.used].slice(-120);
        }
        sendGuess();
    }
    function guessTick() {
        if (!guessing) return;
        const before = guessing.game.phase;
        if (guessing.game.tick(new Set(guessPlayers().map(p => p.key)))) afterGuess(before);
    }

    // ---------- Thông báo về điện thoại ----------
    const arrivals = new Map();     // tài khoản -> lúc vừa vào phòng
    const announced = new Map();    // tài khoản -> lần gần nhất đã báo cho người kia
    const lastSeen = new Map();     // tài khoản -> lúc rời phòng
    const accountOnline = username => [...users.values()].some(u => u.account === username);
    function sendArrivals(time) {
        for (const [username, at] of arrivals) {
            if (time - at < ARRIVE_AFTER) continue;
            arrivals.delete(username);
            if (!accountOnline(username) || time - (announced.get(username) ?? -Infinity) < ARRIVE_EVERY) continue;
            const targets = push.accounts().filter(u => u !== username && accounts.exists(u) && !accountOnline(u));
            if (!targets.length) continue;
            announced.set(username, time);
            for (const to of targets) push.send(to, {
                title: `${accounts.displayName(username)} đang ở trong phòng nè 🎧`,
                body: room.current && room.playing ? `Đang nghe: ${room.current.title}` : 'Vào nghe chung nhé!',
                tag: 'room', url: '/'
            }, 15 * 60);
        }
    }
    function sendReminders(time) {
        if (new Date(time + 7 * 3600 * 1000).getUTCHours() < REMIND_HOUR) return;
        const today = gardenLib.vnDate(time);
        const yesterday = gardenLib.vnDate(time - 24 * 3600 * 1000);
        for (const username of push.accounts()) {
            const person = garden.people[username];
            if (person?.last !== yesterday || !push.claimReminder(username, today)) continue;
            push.send(username, {
                title: `Chuỗi ${person.streak} ngày sắp mất rồi 🔥`,
                body: 'Hôm nay bạn chưa tưới cây, vào tưới trước 0h nhé 💧',
                tag: 'water', url: '/#diem-danh'
            }, 3 * 3600);
        }
    }
    let playedSinceAsk = ASK_EVERY - ASK_FIRST;
    let petAsk = null;              // { petId, name, song, until }
    const sendPetAsk = () => joined().emit('petAsk', petAsk && { petId: petAsk.petId, name: petAsk.name, song: petAsk.song });

    function askForSong(time) {
        const hour = new Date(time + 7 * 3600 * 1000).getUTCHours();
        if (hour >= 23 || hour < 5) return;                 // khuya các bé buồn ngủ, không xin nữa
        const busy = new Set([room.current, ...room.queue].map(v => v.id));
        const wishes = garden.pets.flatMap(pet => {
            const id = listeningLib.tasteOf(listening, pet, time)?.songs.find(s => !busy.has(s));
            return id ? [{ petId: pet.id, name: pet.name, song: { id, ...listening.songs[id] } }] : [];
        });
        if (!wishes.length) return;
        playedSinceAsk = 0;
        petAsk = { ...wishes[Math.floor(Math.random() * wishes.length)], until: time + ASK_TTL };
        sendPetAsk();
    }

    function tick() {
        syncPlanets();
        const time = now();
        const seconds = Math.min(Math.max(0, time - lastTick), 2 * TICK_MS) / 1000;    // máy chủ ngủ rồi dậy thì không tính bù
        lastTick = time;
        for (const shot of liveShots.filter(s => time >= s.until)) dropShot(shot);
        if (petAsk && time > petAsk.until) { petAsk = null; sendPetAsk(); }
        const online = new Set([...users.values()].map(u => u.account).filter(Boolean));
        const active = Boolean(room.current && room.playing && online.size);
        if (time - boardSaved >= SAVE_LISTENING_MS) flushBoard();
        if (push) { sendArrivals(time); sendReminders(time); }
        // Hai người cùng ở trong phòng thì các bé thân nhau dần
        if (!world.w.frozen && online.size >= 2 && garden.pets.length >= 2) {
            const closer = petsLib.growBonds(garden, seconds);
            bondsDirty = true;
            for (const c of closer) notice(`🐾 ${c.a} và ${c.b} giờ là ${c.name}`);
            if (closer.length) sendGarden();
        }
        if (bondsDirty && (online.size < 2 || time - bondsSaved >= SAVE_LISTENING_MS)) {
            saveGarden(garden);
            bondsSaved = time;
            bondsDirty = false;
        }
        if (active) {
            const { id, title, artist } = room.current;
            listeningLib.record(listening, { id, title, artist, by: pickerOf(room.current) }, seconds, online.size >= 2, time);
            unsaved = true;
            world.listen(online, seconds);
            playedSinceAsk += seconds;
            if (!world.w.frozen && !petAsk && playedSinceAsk >= ASK_EVERY) askForSong(time);
        }
        if (unsaved && (!active || time - lastSaved >= SAVE_LISTENING_MS)) {
            saveListening(listening);
            lastSaved = time;
            unsaved = false;
        }
    }
    setInterval(tick, TICK_MS).unref();

    // null = video không tồn tại
    async function lookupTitle(id) {
        if (titles.has(id)) return titles.get(id);
        const fallback = `Video YouTube (${id})`;
        if (!hasKey) return fallback;
        try {
            const res = await youtube.videos.list({ part: 'snippet', id });
            const video = res.data.items?.[0];
            if (!video) return null;
            remember(id, video.snippet.title, video.snippet.channelTitle);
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
            remember(v.id.videoId, title, decodeEntities(v.snippet.channelTitle || ''));
            return { id: v.id.videoId, title, channel: decodeEntities(v.snippet.channelTitle || '') };
        });
    }

    let chatEnabled = savedPro?.settings?.chat ?? true;
    const pro = require('./admin-pro').createPro({
        garden, now, accounts, users, io, joined, board, friends, saved: savedPro, save: savePro, savedBackup, saveBackup,
        controls: {
            adminClearQueue: { read: () => room.queue, write(value) { room.queue = value; sendQueue(); } },
            adminTheme: { read: () => room.theme, write: setRoomTheme },
            adminLock: { read: () => locked, write(value) { locked = value; joined().emit('roomLock', locked); sendAdmin(); } }
        },
        isGuessing: () => Boolean(guessing),
        redraw() { boardDirty = true; flushBoard(); toDrawers('drawState', board.view()); },
        refresh(restored) {
            if (restored) { planets.resetSessions(); syncPlanets(); sendAdmin(); }
            saveGarden(garden);
            sendGarden();
        },
        onFlags(options) {
            if (!options.game || !options.draw) stopGuess();
            if (options.chat && !chatEnabled) for (const [sid,u] of users) {
                io.to(sid).emit('history', history.map(m => forViewer(m, u.clientId)));
                io.to(sid).emit('pinnedMessage', pinnedMessage);
            }
            if (!options.draw) for (const id of drawers) leaveBoard(id);
            chatEnabled = options.chat;
            sendGarden();
        }
    });

    world = require('./world').createWorld({ garden, users, room, io, joined, accounts, now, save:saveGarden, sendGarden, sendUsers, pro });
    const gardenActions = new Set(['checkIn','petCare','petWear','petAskGrant','shopBuy','harvest','flowerWater','flowerPick','adminRipen']);
    setInterval(world.tick, 2000).unref();
    io.on('connection', socket => {
        sockets.set(socket.id, socket);
        const chatLimit = limiter(5, 3000);
        const shotLimit = limiter(5, 60000);
        const pushLimit = limiter(6, 60000);
        const drawLimit = limiter(250, 5000);
        const guessLimit = limiter(12, 6000);
        const reactLimit = limiter(8, 3000);
        const gifLimit = limiter(10, 30000);
        const nudgeLimit = limiter(3, 10000);
        const fireworkLimit = limiter(8, 2000);
        const gameLimit = limiter(3, 10000);
        const registerLimit = limiter(3, 60000);
        const diaryLimit = limiter(8, 60000);
        const diaryReactLimit = limiter(20, 30000);
        const petLimit = limiter(20, 60000);

        socket.emit('config', {
            needPassword: Boolean(password),
            hasAdmin: Boolean(adminPassword),
            ...modeState(),
            gifSearch: Boolean(gifSearch),
            pushKey: push?.publicKey || null
        });

        // Chỉ người đã vào phòng mới được điều khiển
        const on = (event, handler) => socket.on(event, async (payload) => {
            const user = users.get(socket.id);
            if (!user) return;
            if (world.w.frozen && (gardenActions.has(event) || (event==='pro' && (payload?.action==='asset' || (payload?.action==='restore' && payload.type==='assets')))))
                return socket.emit('problem','Vườn đang đóng băng. Chủ phòng có thể mở lại trong Studio.');
            if (!pro.allowed(event, user)) return socket.emit('problem', pro.ownerOnly.has(event) ? 'Chỉ Admin có quyền Chủ phòng mới dùng được.' : 'Tính năng đang tắt.');
            try { await pro.around(event, payload, user, () => handler(payload ?? {}, user.name, user)); }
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

        const proLimit = limiter(24, 10000);
        on('worldCommand', (raw, _, user) => {
            if (proLimit.full()) return socket.emit('problem','Thử lại sau vài giây.');
            proLimit.hit();
            const error=world.command(raw,user,socket);
            if(error)socket.emit('problem',error);
        });
        on('pro', (raw, _, user) => {
            if (proLimit.full()) return socket.emit('problem', 'Thử lại sau vài giây.');
            proLimit.hit();
            const error = pro.command(raw, user, socket);
            if (error) socket.emit('problem', error);
        });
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
            refreshAdminAccounts();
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

        // endpoint: máy đang bật thông báo, đăng xuất thì thôi gửi về máy đó
        socket.on('logout', (token, endpoint) => {
            const account = accounts.fromToken(token);
            if (account && typeof endpoint === 'string') push?.unsubscribe(account.username, endpoint);
            accounts.logout(token);
        });

        socket.on('join', raw => enter(raw));
        function enter(raw, approved = false) {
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
                const denied = isNew ? 'joinError' : 'adminJoinError';
                if (wrongPasswords.full()) return socket.emit(denied, 'Sai quá nhiều lần, thử lại sau 1 phút');
                if (!crypto.timingSafeEqual(digest(givenAdmin), digest(adminPassword))) {
                    wrongPasswords.hit();
                    return socket.emit(denied, 'Sai mật khẩu Admin');
                }
                isAdmin = true;
            }
            // Có tài khoản thì tên và avatar lấy từ tài khoản
            const name = account ? account.displayName : clean(raw?.name, 24) || 'Khách';
            const clientId = clean(raw?.clientId, 64) || socket.id;
            const avatar = account ? account.avatar : cleanAvatar(raw?.avatar);
            const user = { name, clientId, avatar, status: clean(raw?.status, 24), isAdmin, owner: isAdmin, account: account?.username || null };
            if (!isAdmin && bans.has(userKey(user))) {
                users.delete(socket.id);
                syncPlanets(true);
                return socket.emit('joinError', 'Bạn đã bị Admin chặn khỏi phòng ⛔');
            }
            const previous = users.get(socket.id);
            if (!isAdmin && !approved && pro.settings.gate && (!previous || previous.account !== user.account || previous.clientId !== user.clientId)) {
                pro.wait(socket.id, {name, account:user.account, accept:()=>enter(raw,true)});
                return socket.emit('waitingApproval', 'Đang chờ Admin duyệt vào phòng…');
            }
            pro.leave(socket.id);
            if (previous && userKey(previous) !== userKey(user)) {
                users.delete(socket.id);
                if (![...users.values()].some(u => userKey(u) === userKey(previous))) presence.leave(userKey(previous), previous, true);
            }
            const firstSession = presence.enter(userKey(user), user);
            if (user.account && firstSession && now() - (lastSeen.get(user.account) ?? -Infinity) > 5 * 60 * 1000) arrivals.set(user.account, now());
            users.set(socket.id, user);
            socket.join('room');
            socket.emit('joined', { isAdmin, account, owner: user.owner });
            socket.emit('roomOptions', pro.state());
            pro.send(socket.id, user);
            world.join(socket.id,user,firstSession);
            if (isAdmin) socket.emit('adminDrawGuides', drawGuides);
            socket.emit('roomActivityLog', presence.history);
            socket.emit('roomMode', modeState());
            socket.emit('roomTheme', room.theme);
            socket.emit('roomLock', locked);
            socket.emit('garden', gardenView(user));
            sendUsers();
            socket.emit('playback', room.playback());
            socket.emit('queue', room.queueState());
            socket.emit('recent', room.recent);
            socket.emit('favorites', favorites);
            socket.emit('sleepTimer', sleepTimer);
            socket.emit('pinnedMessage', pro.settings.chat ? pinnedMessage : null);
            socket.emit('history', pro.settings.chat ? history.map(m => forViewer(m, clientId)) : []);
            socket.emit('game', games.viewGame(game, clientId));
            socket.emit('drawPeople', drawPeople());
            if (petAsk) socket.emit('petAsk', { petId: petAsk.petId, name: petAsk.name, song: petAsk.song });
            if (firstSession) socket.to('room').emit('notice', `${name} vừa vào phòng`, firstSession);
        }

        // ---------- Bảng vẽ chung ----------
        on('drawGet', (_, name, user) => {
            socket.emit('drawState', paper().view());
            const key = userKey(user);
            if (!drawers.has(socket.id)) {
                drawers.add(socket.id);
                sendDrawPeople();
            }
            if (guessing) {
                if (guessing.game.phase !== 'end') guessing.game.join(key, name);
                sendGuess();
            } else socket.emit('guessState', null);
            if (now() - (drawInvited.get(key) ?? -Infinity) < 10 * 60 * 1000) return;
            drawInvited.set(key, now());
            socket.to('room').emit('notice', `🎨 ${name} đang ở bảng vẽ chung, vào tab Game để vẽ cùng nhé`);
        });
        on('drawLeave', () => leaveBoard(socket.id));
        const canDraw = user => {
            if (!drawers.has(socket.id)) return false;
            if (guessing && !guessing.game.canDraw(userKey(user))) return false;
            if (!muted.has(userKey(user))) return true;
            socket.emit('problem', 'Bạn đang bị Admin cấm chat nên chưa vẽ được 🔇');
            socket.emit('drawState', paper().view());
            return false;
        };
        on('drawStart', (raw, name, user) => {
            if (raw.bands && raw.auto !== true) return;
            if (raw.auto && (!user.isAdmin || guessing)) return;
            if (drawLimit.full() || !canDraw(user)) return;
            drawLimit.hit();
            const stroke = paper().start(userKey(user), raw);
            if (stroke?.error) {
                socket.emit('problem', stroke.error);
                return socket.emit('drawState', paper().view());
            }
            if (!stroke) return;
            markDrawn();
            // Với nét tự vẽ, máy gửi cũng chỉ hiển thị khi bảng chung đã nhận.
            toDrawers('drawStroke', { ...stroke, name }, raw.auto ? null : socket.id);
        });
        on('drawPoints', (raw, name, user) => {
            if (drawLimit.full() || !drawers.has(socket.id) || (guessing && !guessing.game.canDraw(userKey(user)))) return;
            drawLimit.hit();
            const added = paper().extend(userKey(user), raw);
            if (!added) return;
            markDrawn();
            toDrawers('drawPoints', { ...added, name }, socket.id);
        });
        on('drawUndo', (raw, name, user) => {
            if (!canDraw(user)) return;
            const id = paper().undo(userKey(user),raw.group);
            if (!id) return socket.emit('problem', 'Bạn chưa có nét nào để bỏ');
            markDrawn();
            toDrawers('drawUndone', id);
            if (Array.isArray(id)) flushBoard();
        });
        for (const [event, action, text] of [['drawClear', 'clear', 'đã dọn bảng vẽ 🧽'], ['drawRestore', 'restore', 'đã lấy lại bức tranh 🎨']]) {
            on(event, (_, name, user) => {
                if (!canDraw(user) || !paper()[action]()) return;
                markDrawn();
                toDrawers('drawState', paper().view());
                if (!guessing) toDrawers('notice', `${name} ${text}`);
            });
        }

        // ---------- Vẽ đoán ----------
        on('guessStart', (raw, name) => {
            if (!drawers.has(socket.id) || (guessing && guessing.game.phase !== 'end')) return;
            const people = guessPlayers();
            if (people.length < 2) return socket.emit('problem', 'Cần ít nhất 2 người ở bảng vẽ, rủ thêm bạn vào đã nhé 🎨');
            const first = Math.floor(Math.random() * people.length);
            guessing = { game: createGuess([...people.slice(first), ...people.slice(0, first)], Number(raw?.rounds), { now, seen: guessedWords }), board: createBoard() };
            clearInterval(guessTimer);
            guessTimer = setInterval(guessTick, 500);
            guessTimer.unref?.();
            toDrawers('drawState', paper().view());
            sendGuess();
            toDrawers('notice', `🎯 ${name} bắt đầu ván vẽ đoán`);
        });
        on('guessPick', (raw, name, user) => {
            if (guessing?.game.pick(userKey(user), Number(raw?.index))) sendGuess();
        });
        on('guessTry', (raw, name, user) => {
            const text = clean(raw, 40);
            if (!text || !guessing || !drawers.has(socket.id) || guessLimit.full()) return;
            guessLimit.hit();
            if (muted.has(userKey(user))) return socket.emit('problem', 'Bạn đang bị Admin cấm chat nên chưa đoán được 🔇');
            const artist = [...drawers].map(id => users.get(id)).find(u => u && guessing.game.canDraw(userKey(u)));
            const kind = guessing.game.guess(userKey(user), text);
            if (!kind) return;
            // Đoán đúng thì không đọc đáp án cho người khác nghe
            toDrawers('guessSaid', kind === 'right' ? { name, kind } : { name, text, kind: 'wrong' });
            if (kind === 'right') {
                rewardGame(artist?.account,user.account);
                afterGuess('draw');
            }
            if (kind === 'close') socket.emit('guessClose', text);
        });
        on('guessStop', (_, name) => {
            if (!guessing || !drawers.has(socket.id)) return;
            const playing = guessing.game.phase !== 'end';
            stopGuess();
            if (playing) toDrawers('notice', `${name} đã dừng ván vẽ đoán`);
        });

        // ---------- Bật / tắt thông báo về máy này ----------
        on('pushOn', (raw, name, user) => {
            if (!push || !user.account || pushLimit.full()) return;
            pushLimit.hit();
            const sub = push.subscribe(user.account, raw.sub);
            if (!sub) return socket.emit('problem', 'Máy này chưa nhận được thông báo, thử trình duyệt khác nhé');
            if (raw.fresh) push.sendTo(sub, { title: 'Đã bật thông báo 🔔', body: 'Có người vào phòng hoặc sắp mất chuỗi tưới cây là mình báo liền.', tag: 'hello', url: '/' }, 300);
        });
        on('pushOff', (raw, name, user) => {
            if (push && user.account && typeof raw.endpoint === 'string') push.unsubscribe(user.account, raw.endpoint);
        });

        on('search', async raw => {
            const q = clean(raw, 100);
            if (!q) return;
            try {
                if (!hasKey) throw new Error('missing key');
                const items = await searchCache(q, () => searchYouTube(q));
                items.forEach(v => remember(v.id, v.title, v.channel));
                socket.emit('searchResults', { q, items });
            } catch (e) {
                socket.emit('searchResults', { q, error: searchErrorCode(e, hasKey) });
            }
        });

        on('gifSearch', async raw => {
            const q = clean(raw, 50);
            if (!q || !gifSearch) return;
            if (gifLimit.full()) return socket.emit('gifResults', { q, error: 'limit' });
            gifLimit.hit();
            try {
                socket.emit('gifResults', { q, items: await gifCache(q, () => gifSearch(q)) });
            } catch (e) {
                console.error('Lỗi tìm GIF:', e.message);
                socket.emit('gifResults', { q, error: true });
            }
        });

        on('add', async (raw, name, user) => {
            if (!canControl(user)) return;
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
                            title: v.snippet?.title,
                            channel: v.snippet?.videoOwnerChannelTitle
                        }))
                        .filter(v => isVideoId(v.id) && v.title && v.title !== 'Private video' && v.title !== 'Deleted video');
                    if (!items.length) return socket.emit('problem', 'Playlist trống hoặc không công khai');
                    let addedCount = 0;
                    let anyStarted = false;
                    for (const v of items) {
                        remember(v.id, v.title, v.channel);
                        const result = room.add({ id: v.id, title: v.title, note, artist: artistFor(v.id, v.title) }, name, user.account);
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
            const result = room.add({ id, title, note, artist: artistFor(id, title) }, name, user.account);
            if (!result) return socket.emit('problem', 'Hàng đợi đã đầy');
            notice(`${name} đã thêm "${title}"`);
            if (result.started) sendPlayback();
            sendQueue();
        });

        // Khi Admin khoá điều khiển, người thường chỉ nghe và chat
        const canControl = user => {
            if (!locked || user.isAdmin) return true;
            socket.emit('problem', 'Admin đang khoá điều khiển nhạc 🔒');
            return false;
        };

        on('skip', ({ turn }, name, user) => {
            if (!canControl(user)) return;
            const title = room.current?.title;
            if (!room.next(turn, { fade: true })) return;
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

        on('dropCurrent', ({ turn }, name, user) => {
            if (!canControl(user)) return;
            const title = room.current?.title;
            if (!room.dropCurrent(turn, { fade: true })) return;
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
            on(event, ({ turn, time }, _, user) => {
                // Bị khoá thì kéo máy người này về đúng trạng thái chung
                if (locked && !user.isAdmin) return socket.emit('playback', room.playback());
                if (!room.setPlayback(turn, playing, time)) return;
                socket.to('room').emit('playback', room.playback());
                persist();
            });
        }

        on('remove', (uid, name, user) => {
            if (!canControl(user)) return;
            const item = room.remove(uid);
            if (!item) return;
            notice(`${name} đã xoá "${item.title}"`);
            sendQueue();
        });

        on('move', ({ uid, to }, _, user) => {
            if (!canControl(user)) return socket.emit('queue', room.queueState());
            if (room.move(uid, to)) sendQueue();
        });

        on('shuffle', (_, name, user) => {
            if (!canControl(user)) return;
            if (room.queue.length < 2) return;
            room.shuffle();
            notice(`${name} đã trộn hàng đợi`);
            sendQueue();
        });

        on('loop', (value, name, user) => {
            if (!canControl(user)) return socket.emit('queue', room.queueState());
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
            if (user.isAdmin && room.theme.choice === 'auto') {
                const next = RoomTheme.select('auto', status, room.theme.light);
                if (next.key !== room.theme.key) setRoomTheme(next);
            }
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
                notice(`${name} đã lưu "${title}" vào yêu thích ⭐`);
            }
            sendFavorites();
        });

        on('sleepTimer', (raw, name, user) => {
            if (!canControl(user)) return;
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

        on('yardFirework', x => {
            if (!Number.isFinite(x) || x < 0 || x > 1 || fireworkLimit.full()) return;
            fireworkLimit.hit();
            joined().emit('yardFirework', { x, seed: crypto.randomInt(65536), at: now() });
        });

        on('nudge', (_, name) => {
            if (nudgeLimit.full()) return socket.emit('problem', 'Chọc nhẹ từ từ thôi nhé 😄');
            nudgeLimit.hit();
            joined().emit('nudge', { name });
        });

        on('chat', (raw, name, user) => {
            const { clientId, avatar } = user;
            if (muted.has(userKey(user))) return socket.emit('problem', 'Bạn đang bị Admin cấm chat 🔇');
            const isObj = raw && typeof raw === 'object';
            const text = clean(isObj ? raw.text : raw, 500);
            const hasShot = isObj && raw.photo !== undefined;
            if (!text && !hasShot) return;
            if (chatLimit.full() || (hasShot && shotLimit.full())) return socket.emit('problem', 'Bạn gửi nhanh quá, chờ chút nhé');
            chatLimit.hit();
            let shot = null;
            if (hasShot) {
                shotLimit.hit();
                const buf = decodePhoto(raw.photo);
                if (!buf) return socket.emit('problem', 'Ảnh không hợp lệ hoặc quá lớn');
                const minutes = SHOT_MINUTES.includes(raw.minutes) ? raw.minutes : 30;
                shot = { photo: shots.add(buf), until: now() + minutes * 60 * 1000 };
            }
            const gif = !shot && parseGifUrl(text);
            const replyId = isObj && clean(raw.replyTo?.id, 64);
            const replyTo = replyId && history.some(m => m.id === replyId) ? { id: replyId } : null;
            const entry = {
                id: crypto.randomUUID(),
                name,
                owner: clientId,
                ...(world.profile(user.account) ? {profile:world.profile(user.account)} : {}),
                time: Date.now(),
                likes: [],
                ...(avatar ? { avatar } : {}),
                ...(user.isAdmin ? { admin: true } : {}),       // vương miện cạnh tên
                ...(replyTo ? { replyTo } : {}),
                ...(shot ? { shot } : {}),
                ...(gif ? { gif } : { message: text })
            };
            history.push(entry);
            if (history.length > HISTORY_SIZE) history.shift();
            if (shot) {
                liveShots.push({ ...shot, messageId: entry.id });
                if (liveShots.length > MAX_SHOTS) dropShot(liveShots[0]);
            } else saveMessage(entry);     // không chờ, để chat không bị chậm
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
            if (!entry.shot && updateMessage) {
                const saved = history.filter(m => !m.shot);
                updateMessage(entry, saved.indexOf(entry) - saved.length);
            }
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
            const id = clean(messageId, 64);
            const shot = liveShots.find(s => s.messageId === id);
            const mine = shot && history.some(m => m.id === id && m.owner === user.clientId);     // ảnh tạm thì người gửi tự xoá sớm được
            if (!user.isAdmin && !mine) return socket.emit('problem', 'Chỉ Admin mới có quyền xoá tin nhắn');
            if (!id) return;
            if (shot) return dropShot(shot);
            const idx = history.findIndex(m => m.id === id);
            if (idx === -1) return;
            history.splice(idx, 1);
            replaceSaved();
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
                text: entry.gif ? '[GIF]' : entry.shot ? `[Ảnh] ${entry.message}`.slice(0, 120) : (entry.message || '').slice(0, 120)
            };
            joined().emit('pinnedMessage', pinnedMessage);
            notice(`${name} đã ghim một tin nhắn 📌`);
        });

        on('clearChat', (_, name, user) => {
            if (!user.isAdmin) return socket.emit('problem', 'Chỉ Admin mới có quyền dọn chat');
            for (const shot of [...liveShots]) dropShot(shot);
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
            if (!result.error) planets.mark(user.account,'water',now());
            if (!result.error) world.progress(user.account,'checkIn');
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
            notice(`💧 ${name} đã tưới cây${result.streak > 1 ? ` · chuỗi ${result.streak} ngày 🔥` : ''}`);
            if (result.together) notice('🌿 Hôm nay mọi người cùng tưới, cây lớn gấp đôi!');
            const after = gardenView(user).stage;
            if (after.index > before) notice(`🎉 Cây đã lớn lên: ${after.emoji} ${after.name}!`);
            if (!readyBefore && petsLib.harvestReady(garden)) notice('🍎 Cây có trái rồi! Vào Điểm danh bấm Thu hoạch để nhận xu 🪙');
        });

        // Nhật ký điểm danh: ghi chú + 1 ảnh cho mỗi người mỗi ngày
        on('diarySave', async (raw, name, user) => {
            if (!user.account) return socket.emit('problem', 'Tạo tài khoản để viết nhật ký nhé 📝');
            const mode = room.mode;
            const changed = () => !pro.settings.diary || mode !== room.mode || (raw.mode !== undefined && raw.mode !== mode);
            if (changed()) return socket.emit('problem', 'Chế độ phòng đã đổi. Hãy mở lại nhật ký.');
            if (diaryLimit.full()) return socket.emit('problem', 'Lưu chậm thôi nhé, thử lại sau ít phút');
            let song;                                   // undefined = giữ lựa chọn cũ
            if (raw.song === null || raw.song === 'none') song = raw.song;
            else if (raw.song !== undefined) {
                const id = isVideoId(raw.song) ? raw.song : parseVideoId(raw.song);
                if (!id) return socket.emit('problem', 'Link bài hát không hợp lệ');
                const title = titles.get(id) || listening.songs[id]?.title || await lookupTitle(id);
                if (title === null) return socket.emit('problem', 'Không tìm thấy bài hát này');
                song = { id, title };
            }
            if (changed()) return socket.emit('problem', 'Chế độ phòng đã đổi. Hãy mở lại nhật ký.');
            let photo;                                  // undefined = giữ ảnh cũ
            if (raw.photo === null) photo = null;
            else if (raw.photo !== undefined) {
                const buf = decodePhoto(raw.photo);
                if (!buf) return socket.emit('problem', 'Ảnh không hợp lệ hoặc quá lớn');
                photo = photos.add(buf);
            }
            const result = gardenLib.writeDiary(garden, user.account, { date: raw.date, note: raw.note, photo, song }, now());
            if (result.error) {
                if (photo) photos.remove(photo);
                return socket.emit('problem', result.error);
            }
            if (!friends()) planets.mark(user.account,'diary',now());
            diaryLimit.hit();
            if (result.removedPhoto) photos.remove(result.removedPhoto);
            saveGarden(garden);
            socket.emit('diarySaved', { removed: result.removed });
            sendGarden();
            if (!friends() && result.created) notice(`📝 ${name} vừa viết nhật ký điểm danh`);
        });

        // Thả cảm xúc vào trang nhật ký: like, tim, haha, buồn, wow
        on('diaryReact', (raw, _, user) => {
            if (friends()) return;
            if (!user.account) return socket.emit('problem', 'Tạo tài khoản để thả cảm xúc nhé 💬');
            if (diaryReactLimit.full()) return socket.emit('problem', 'Từ từ thôi nhé 😄');
            diaryReactLimit.hit();
            const result = gardenLib.reactDiary(garden, user.account, { date: raw.date, at: raw.at, type: raw.type });
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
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

        on('roomAway', (away, _, user) => {
            if (typeof away !== 'boolean' || Boolean(user.away) === away) return;
            user.away = away;
            sendActivity();
        });
        on('invitePartner', async (_, name, user) => {
            if (friends()) return;
            if (!needAccount(user)) return;
            const to = planets.partnerOf(user.account);
            const reply = text => socket.emit('inviteResult', text);
            if (!to) return reply('Ghép đôi ở Điểm danh → Hành tinh trước nhé.');
            if (presence.has('acc:' + to)) return reply('Người ấy đang trong phòng hoặc đang kết nối lại.');
            if (!push?.accounts().includes(to)) return reply('Người ấy chưa bật thông báo trên thiết bị.');
            const time = now(), remaining = 300000 - (time - (inviteTimes.get(user.account) ?? -Infinity));
            if (remaining > 0) return reply('Có thể mời lại sau ' + Math.ceil(remaining / 1000) + ' giây.');
            inviteTimes.set(user.account, time);
            try {
                const results = await push.send(to, {
                    title: name + ' mời bạn nghe nhạc 🎧',
                    body: room.playing && room.current ? 'Đang nghe: ' + room.current.title : 'Vào phòng nghe cùng mình nhé!',
                    tag: 'partner-invite', url: '/'
                }, 300);
                if (results.some(Boolean)) return reply('Đã gửi lời mời đến ' + accounts.displayName(to) + '.');
            } catch { /* Dịch vụ thông báo không phản hồi */ }
            reply('Không gửi được lời mời. Thử lại sau 5 phút nhé.');
        });

        on('planetAction', (raw, _, user) => {
            if (friends()) return;
            if (!needAccount(user) || petBusy()) return;
            syncPlanets();
            const result = planets.act(user.account, raw, now(), users);
            if (result.error) return socket.emit('problem', result.error);
            if (result.recipients) {
                for (const [sid,u] of users) if (result.recipients.includes(u.account)) io.to(sid).emit('planetNote',result.text);
            } else if (result.text) socket.emit('planetNote', result.text);
            if (result.temporary) return sendPlanets();
            syncPlanets();
            saveGarden(garden);
            sendGarden();
            if (raw.action === 'pair') sendAdmin();
        });

        on('harvest', (_, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            const result = petsLib.harvest(garden, now(), pro.double());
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
            if (friends() && coupleAccessories.has(raw.item)) return;
            if (!needAccount(user) || petBusy()) return;
            const result = petsLib.buy(garden, user.account, raw.item,
                { name: raw.name, color: raw.color, petId: raw.petId }, now());
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            const adopted = Boolean(result.item.pet);
            socket.emit('shopBought', { item: result.item.id, pet: result.pet?.id || null, flower: result.flower?.id || null, adopted });
            sendGarden();
            if (adopted) {
                const kind = `một bé ${petsLib.PET_KINDS[result.pet.kind].name.toLowerCase()}`;
                notice(`🏡 ${name} vừa đón ${kind} tên ${result.pet.name} về nhà!`);
            } else if (result.flower) {
                notice(`🌱 ${name} vừa gieo một chậu ${flowersLib.FLOWER_KINDS[result.flower.kind].name.toLowerCase()}, nhớ tưới giúp nhé!`);
            } else if (result.item.wear) {
                notice(`🎁 ${name} vừa tặng ${result.pet.name} ${result.item.name.toLowerCase()}!`);
            }
        });

        on('petCare', (raw, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            if (petsLib.isTest(lab, raw.id)) {
                const tried = petsLib.careTest(lab, raw.id, raw.action, now());
                if (tried.error) return socket.emit('problem', tried.error);
                socket.emit('petCared', { id: raw.id, action: raw.action, grew: tried.grew || tried.stars > 0, found: 0 });
                return sendGarden();
            }
            const result = petsLib.care(garden, user.account, raw.id, raw.action, now(), pro.double());
            if (!result.error) planets.mark(user.account,'care',now());
            if (!result.error) world.progress(user.account,'petCare');
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            socket.emit('petCared', { id: result.pet.id, action: raw.action, grew: result.grew || result.stars > 0, found: result.found });
            sendGarden();
            if (result.grew) notice(`🎉 ${result.pet.name} lên cấp ${result.levelName}! Cả nhà được tặng ${result.gift} xu 🪙`);
            else if (result.stars) notice(`🌟 ${result.pet.name} đạt ${result.stars} sao Huyền thoại! Cả nhà được tặng ${result.gift} xu 🪙`);
        });

        // Xoá gu nhạc của một bé để bé làm quen lại từ đầu
        on('petTasteReset', (raw, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            const pet = garden.pets.find(p => p.id === raw.id);
            if (!pet) return socket.emit('problem', 'Không tìm thấy bé này');
            listeningLib.resetTaste(listening, pet, now());
            if (petAsk?.petId === pet.id) { petAsk = null; sendPetAsk(); }
            saveGarden(garden);
            sendGarden();
            notice(`🎧 ${name} đã xoá gu nhạc của ${pet.name}, bé nghe lại từ đầu nhé!`);
        });

        // Chiều bé: thêm bài bé đang xin vào hàng đợi
        on('petAskGrant', (raw, name, user) => {
            if (!petAsk || raw.petId !== petAsk.petId) return socket.emit('problem', 'Bé hết xin bài này rồi');
            if (!needAccount(user) || !canControl(user)) return;
            const { petId, song } = petAsk;
            const pet = petsLib.cheer(garden, petId, 10, now());
            petAsk = null;
            sendPetAsk();
            if (!pet) return;
            const result = room.add(song, pet.name);
            if (!result) return socket.emit('problem', 'Hàng đợi đã đầy');
            saveGarden(garden);
            notice(`🎧 ${name} chiều ${pet.name}, thêm "${song.title}"`);
            if (result.started) sendPlayback();
            sendQueue();
            sendGarden();
        });

        // ---------- Tổng kết năm ----------
        on('recapGet', (raw, _, user) => {
            if (!user.account) return socket.emit('problem', 'Tạo tài khoản để xem tổng kết nhé 🎁');
            socket.emit('recap', listeningLib.recap(listening, journalFor(user), String(raw.year || ''), accounts.displayName, now()));
        });

        // ---------- Vườn hoa: ai cũng tưới / hái được, xu về người gieo ----------
        on('flowerWater', (raw, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            const result = flowersLib.water(garden, raw.id, now());
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            world.progress(user.account,'flowerWater');
            socket.emit('flowerWatered', { id: result.flower.id, bloomed: result.bloomed });
            sendGarden();
            if (result.bloomed) notice(`🌸 Chậu ${flowersLib.FLOWER_KINDS[result.flower.kind].name.toLowerCase()} của ${accounts.displayName(result.flower.owner)} đã nở!`);
        });

        on('flowerPick', (raw, name, user) => {
            if (!needAccount(user) || petBusy()) return;
            const result = flowersLib.pick(garden, raw.id, now());
            if (!result.error && pro.double() === 2) {
                garden.wallets[result.owner].coins += result.reward;
                result.reward *= 2;
            }
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            for (const [id, u] of users) {
                if (u.account === result.owner) io.to(id).emit('coinsEarned', { coins: result.reward, reason: 'flower' });
            }
            sendGarden();
            notice(`💐 ${name} đã hái ${flowersLib.FLOWER_KINDS[result.flower.kind].name.toLowerCase()}, ${accounts.displayName(result.owner)} +${result.reward} xu 🪙`);
        });

        // ---------- Admin: tặng xu, cho cây ra trái để thử ----------
        const needAdmin = user => {
            if (user.isAdmin) return true;
            socket.emit('problem', 'Chỉ Admin mới làm được việc này');
            return false;
        };
        on('adminRoomMode', ({ mode }, _, user) => {
            if (!needAdmin(user) || !['friends', 'couple'].includes(mode) || mode === room.mode) return;
            room.mode = mode;
            saveRoom(room.snapshot());
            joined().emit('roomMode', modeState());
            sendGarden();
            sendAdmin();
        });
        on('adminTheme', (change, _, user) => {
            if (!needAdmin(user)) return;
            const current = room.theme;
            if (typeof change.choice === 'string') {
                setRoomTheme(RoomTheme.select(change.choice, user.status, current.light));
            } else if (typeof change.light === 'boolean') {
                setRoomTheme({ ...current, light: change.light });
            } else if (RoomTheme.effects.includes(change.effect)) {
                setRoomTheme({ ...current, effect: change.effect });
            }
        });
        on('adminAccounts', (_, __, user) => {
            if (!needAdmin(user)) return;
            socket.emit('adminAccounts', accounts.list());
            pro.send(socket.id, user);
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

        on('adminUnpair', (raw, _, user) => {
            if (friends()) return;
            if (!needAdmin(user) || petBusy()) return;
            syncPlanets();
            const result = planets.unpair(raw?.pair, now());
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
            sendPlanets();
            sendAdmin();
            socket.emit('adminDone', `Đã gỡ ghép đôi ${result.pair.map(accounts.displayName).join(' và ')}`);
        });

        // ---------- Admin: thả bé thử nghiệm ----------
        on('adminTestPet', (raw, name, user) => {
            if (!needAdmin(user) || petBusy()) return;
            const result = petsLib.addTestPet(lab, raw || {}, name, now());
            if (result.error) return socket.emit('problem', result.error);
            sendGarden();
            socket.emit('adminDone', `Đã thả ${result.pet.name} vào sân 🧪`);
        });
        on('adminTestLevel', (raw, _, user) => {
            if (!needAdmin(user) || petBusy()) return;
            if (petsLib.setTestLevel(lab, raw?.id, raw?.level)) sendGarden();
        });
        on('adminTestClear', (raw, _, user) => {
            if (!needAdmin(user) || !lab.pets.length) return;
            lab.pets = raw?.id ? lab.pets.filter(p => p.id !== raw.id) : [];
            sendGarden();
        });

        // ---------- Admin: quản lý người trong phòng ----------
        // Tìm người theo mã kết nối; Admin không tự đuổi / chặn chính mình
        const target = (raw, actor) => {
            const sid = typeof raw?.sid === 'string' ? raw.sid : '';
            const u = users.get(sid);
            if (!u) { socket.emit('problem', 'Người này không còn trong phòng'); return null; }
            if (sid === socket.id) { socket.emit('problem', 'Không tự làm với chính mình được'); return null; }
            if (u.owner || (u.isAdmin && !actor.owner)) {
                socket.emit('problem', 'Không thể quản lý vai trò này.');
                return null;
            }
            return { sid, u };
        };
        const kickSocket = (sid, reason) => {
            const s = sockets.get(sid);
            const u = users.get(sid);
            users.delete(sid);
            io.to(sid).emit('kicked', reason);
            s?.leave?.('room');
            s?.disconnect?.(true);
            if (u && ![...users.values()].some(other => userKey(other) === userKey(u))) presence.leave(userKey(u), u, true);
            return u;
        };

        on('adminKick', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const t = target(raw, user);
            if (!t) return;
            kickSocket(t.sid, `Bạn đã bị Admin ${name} mời ra khỏi phòng 👢`);
            sendUsers();
            notice(`👢 Admin ${name} đã mời ${t.u.name} ra khỏi phòng`);
        });

        on('adminBan', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const t = target(raw, user);
            if (!t) return;
            const key = userKey(t.u);
            bans.set(key, t.u.name);
            // Đuổi luôn mọi tab của người này
            for (const [sid, u] of [...users]) {
                if (userKey(u) === key && !u.isAdmin) kickSocket(sid, `Bạn đã bị Admin ${name} chặn khỏi phòng ⛔`);
            }
            if (t.u.account) { accounts.revokeSessions(t.u.account); push?.drop(t.u.account); }
            sendUsers();
            notice(`⛔ Admin ${name} đã chặn ${t.u.name}`);
        });

        on('adminUnban', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const key = typeof raw?.key === 'string' ? raw.key : '';
            if (!bans.has(key)) return;
            const who = bans.get(key);
            bans.delete(key);
            sendAdmin();
            socket.emit('adminDone', `Đã bỏ chặn ${who}`);
        });

        on('adminMute', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const t = target(raw, user);
            if (!t) return;
            const key = userKey(t.u);
            const on = raw.on !== false;
            if (on) muted.add(key); else muted.delete(key);
            sendUsers();
            notice(on ? `🔇 Admin ${name} đã cấm chat ${t.u.name}` : `🔊 Admin ${name} đã cho ${t.u.name} chat lại`);
        });

        on('adminPromote', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const t = target(raw, user);
            if (!t) return;
            const on = raw.on !== false;
            if (t.u.isAdmin === on) return;
            t.u.isAdmin = on;
            io.to(t.sid).emit('adminRole', on);
            if (on) { pro.send(t.sid, t.u); world.join(t.sid,t.u,false); }
            if (on) {
                muted.delete(userKey(t.u));
                io.to(t.sid).emit('adminDrawGuides', drawGuides);
                io.to(t.sid).emit('adminAccounts', accounts.list());
            }
            sendUsers();
            notice(on ? `👑 Admin ${name} đã trao quyền Admin cho ${t.u.name}` : `Admin ${name} đã thu quyền Admin của ${t.u.name}`);
        });

        on('adminLock', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const on = raw === true || raw?.on === true;
            if (on === locked) return;
            locked = on;
            joined().emit('roomLock', locked);
            sendAdmin();
            notice(locked ? `🔒 Admin ${name} đã khoá điều khiển nhạc, chỉ Admin được đổi bài` : `🔓 Admin ${name} đã mở khoá điều khiển nhạc`);
        });

        on('adminAnnounce', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const text = clean(typeof raw === 'string' ? raw : raw?.text, 200);
            if (!text) return socket.emit('problem', 'Nhập nội dung thông báo');
            joined().emit('announce', { text, by: name });
            notice(`📢 ${name}: ${text}`);
        });

        on('adminClearQueue', (_, name, user) => {
            if (!needAdmin(user)) return;
            const count = room.clearQueue();
            if (!count) return socket.emit('problem', 'Hàng đợi đang trống');
            sendQueue();
            notice(`🧹 Admin ${name} đã xoá ${count} bài trong hàng đợi`);
        });

        on('adminPlayNow', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const item = room.playNow(Number(raw?.uid ?? raw));
            if (!item) return;
            sendAll();
            sendRecent();
            notice(`⏩ Admin ${name} cho phát ngay "${item.title}"`);
        });

        on('adminSeek', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const time = Number(raw?.time);
            if (!room.setPlayback(room.turn, room.playing, time)) return;
            sendPlayback();
        });

        // ---------- Admin: quản lý tài khoản ----------
        const accountArg = raw => {
            const username = typeof raw?.username === 'string' ? raw.username : '';
            if (accounts.exists(username)) return username;
            socket.emit('problem', 'Không có tài khoản này');
            return null;
        };
        const kickAccount = (username, reason) => {
            for (const [sid, u] of [...users]) if (u.account === username && sid !== socket.id) kickSocket(sid, reason);
        };

        on('adminTake', (raw, name, user) => {
            if (!needAdmin(user) || petBusy()) return;
            const to = accountArg({ username: raw?.to });
            if (!to) return;
            const result = petsLib.adminTake(garden, to, raw);
            if (result.error) return socket.emit('problem', result.error);
            saveGarden(garden);
            sendGarden();
            const { coins, food, treats } = result.taken;
            const parts = [coins !== undefined && `${coins} xu`, food !== undefined && `${food} bữa ăn`, treats !== undefined && `${treats} bánh`].filter(Boolean);
            socket.emit('adminDone', `Đã thu lại của ${accounts.displayName(to)} ${parts.join(', ')}`);
        });

        on('adminResetPassword', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const username = accountArg(raw);
            if (!username) return;
            const result = accounts.setPassword(username, raw.password);
            if (result.error) return socket.emit('problem', result.error);
            push?.drop(username);
            kickAccount(username, 'Admin đã đổi mật khẩu tài khoản này, đăng nhập lại nhé');
            sendUsers();
            socket.emit('adminDone', `Đã đặt mật khẩu mới cho ${accounts.displayName(username)}`);
        });

        on('adminLogoutAccount', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const username = accountArg(raw);
            if (!username) return;
            const count = accounts.revokeSessions(username);
            push?.drop(username);
            kickAccount(username, 'Admin đã đăng xuất tài khoản này khỏi mọi máy');
            sendUsers();
            socket.emit('adminDone', `Đã đăng xuất ${accounts.displayName(username)} khỏi ${count} máy`);
        });

        on('adminRename', (raw, name, user) => {
            if (!needAdmin(user)) return;
            const username = accountArg(raw);
            if (!username) return;
            const old = accounts.displayName(username);
            const result = accounts.setDisplayName(username, raw.displayName);
            if (result.error) return socket.emit('problem', result.error);
            for (const u of users.values()) if (u.account === username) u.name = result.displayName;
            sendUsers();
            sendGarden();
            refreshAdminAccounts();
            notice(`✏️ Admin ${name} đã đổi tên ${old} thành ${result.displayName}`);
        });

        on('petWear', (raw, _, user) => {
            if (friends() && coupleAccessories.has(raw.slot)) return;
            if (!needAccount(user) || petBusy()) return;
            const test = petsLib.isTest(lab, raw.id);
            const result = petsLib.wear(test ? lab : garden, raw.id, raw.slot, Boolean(raw.on));
            if (result.error) return socket.emit('problem', result.error);
            if (!test) saveGarden(garden);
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
            seats = new Map();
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

        on('gameMove', (move, _, { clientId, account }) => {
            if (!game) return;
            const result = games.play(game, clientId, move);
            if (result.error) return socket.emit('problem', result.error);
            sendGame();
            seats.set(clientId,account);
            if (game.status === 'over') {
                rewardGame(...game.players.map(p => seats.get(p.id)));
                notice(games.summary(game));
            }
        });

        on('gameRematch', (_, name, { clientId }) => {
            if (!game) return;
            const error = games.rematch(game, clientId);
            if (error) return socket.emit('problem', error);
            sendGame();
            seats.clear();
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
            if (!(friends() ? ['👍', '🎉', '😂', '🔥', '😢'] : REACTIONS).includes(emoji) || reactLimit.full()) return;
            reactLimit.hit();
            joined().emit('reaction', { emoji, name });
        });

        socket.on('disconnect', () => {
            pro.leave(socket.id);
            sockets.delete(socket.id);
            leaveBoard(socket.id);
            const user = users.get(socket.id);
            if (!user) return;
            users.delete(socket.id);
            if (![...users.values()].some(other => userKey(other) === userKey(user))) {
                if (user.account) lastSeen.set(user.account, now());
                presence.leave(userKey(user), user);
            }
            socket.to('room').emit('typing', { name: user.name, typing: false });
            sendUsers();
        });
    });

    return { tick, guessTick, worldTick:world.tick };
}

module.exports = { attachHandlers, decodeEntities, searchErrorCode, REACTIONS, AVATARS, HISTORY_SIZE, MAX_FAVORITES };
