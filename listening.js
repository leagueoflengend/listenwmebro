// Lịch sử nghe nhạc: bài hát của ngày, gu nhạc của thú cưng, tổng kết năm.
// "Nghe chung" = nhạc đang phát và có từ 2 tài khoản khác nhau trong phòng.
// Ngày tính theo giờ Việt Nam, giống khu vườn.
const { vnDate } = require('./garden');

const DAY = 24 * 3600 * 1000;
const TASTE_DAYS = 30;              // gu của bé tính theo 30 ngày gần nhất
const TASTE_MIN = 20 * 60;          // nghe đủ 20 phút một ca sĩ thì bé mới mê
const SONG_OF_DAY_MIN = 60;         // nghe chung dưới 1 phút thì chưa gọi là bài của ngày
const KEEP_MIN = 30;                // qua ngày thì bỏ các bài chỉ nghe lướt
const VIDEO_RE = /^[\w-]{11}$/;

const isObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// pickedBy: videoId -> tài khoản đã thêm bài; dùng một lần để chia lịch sử cũ (chưa ghi ai chọn bài) cho từng người
function createListening(saved, time = Date.now(), pickedBy = new Map()) {
    const data = {
        since: typeof saved?.since === 'string' ? saved.since : vnDate(time),
        days: isObject(saved?.days) ? saved.days : {},      // nghe chung: { ngày: { videoId: giây } }, giữ mãi
        picks: isObject(saved?.picks) ? saved.picks : {},   // { ngày: { tài khoản: { videoId: giây } } }: nhạc từng người chọn, để tính gu của bé, giữ 30 ngày
        songs: isObject(saved?.songs) ? saved.songs : {},   // videoId -> { title, artist }
        late: isObject(saved?.late) ? saved.late : {}       // năm -> { at, id, minute }: lúc nghe chung khuya nhất
    };
    if (saved && !isObject(saved.picks)) {
        for (const book of [saved.days, saved.alone]) {
            for (const [day, songs] of Object.entries(book || {})) {
                for (const [id, sec] of Object.entries(songs)) if (pickedBy.get(id)) addPick(data, day, pickedBy.get(id), id, sec);
            }
        }
    }
    return data;
}

function addPick(data, day, by, id, seconds) {
    const people = data.picks[day] ||= {};
    if (!Object.hasOwn(people, by)) people[by] = {};
    people[by][id] = Math.round(((people[by][id] || 0) + seconds) * 10) / 10;
}

// ---------- Đoán tên ca sĩ ----------
// NFKD: đưa cả chữ kiểu (𝙼𝚘𝚘𝚗, 𝓜𝓸𝓸𝓷, Ｍｏｏｎ) về chữ thường
const plain = text => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const cleanChannel = channel => channel
    .replace(/\s+-\s+Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*\(?\bofficial\b( (music|channel))?\)?\s*$/i, '')
    .trim();

// Kênh đăng lại nhạc, không phải ca sĩ (viết liền, không dấu, chữ thường)
const NOT_ARTISTS = ['mooninlibra'];
const notArtist = name => NOT_ARTISTS.some(n => plain(name || '').includes(n));

// Tên kênh thường là ca sĩ. Nếu kênh lạ (kênh lời bài hát, hãng đĩa) thì lấy phần trước dấu "-" trong tiêu đề.
function artistOf(title = '', channel = '') {
    const parts = title.split(/\s+[-–—|]\s+|\s*\|\s*/).map(s => s.trim()).filter(Boolean);
    const name = notArtist(channel) ? '' : cleanChannel(channel);
    const key = plain(name);
    if (key && (name !== channel.trim() || parts.some(p => plain(p).includes(key)))) return name.slice(0, 60);
    if (parts.length > 1) {
        const first = parts[0].replace(/\s*[([].*$/, '').replace(/\s+(ft|feat|x)\b\.?.*$/i, '').trim();
        if (first && !notArtist(first)) return first.slice(0, 60);
    }
    // Không biết kênh thì thử kiểu "Ca sĩ 2026 Playlist"
    if (!name) return title.match(/^\s*(.+?)\s+(?:19|20)\d\d\s+playlist\b/i)?.[1].slice(0, 60) || '';
    return name.slice(0, 60);
}
// Ca sĩ của một bài đã ghi; bài lỡ ghi tên kênh ở trên thì đoán lại từ tiêu đề
function artistIn(data, id) {
    const song = data.songs[id];
    return (notArtist(song?.artist) ? artistOf(song.title) : song?.artist) || '';
}
const artistKey = artist => plain(artist || '') || (artist || '').toLowerCase();

// ---------- Ghi ----------
const nightMinute = time => {
    // Số phút tính từ 18h (giờ VN), để 2h sáng được coi là khuya hơn 23h
    const minutes = Math.floor((time + 7 * 3600 * 1000) / 60000) % 1440;
    return (minutes - 18 * 60 + 1440) % 1440;
};

// song.by: tài khoản đã thêm bài (không có thì không tính vào gu của bé nào)
function record(data, song, seconds, together, time = Date.now()) {
    if (!song || !VIDEO_RE.test(song.id) || !(seconds > 0)) return;
    const today = vnDate(time);
    if (!together && !song.by) return;
    if (!(together ? data.days : data.picks)[today]) prune(data, today, time);
    if (song.by) addPick(data, today, song.by, song.id, seconds);
    if (together) {
        const songs = data.days[today] ||= {};
        songs[song.id] = Math.round(((songs[song.id] || 0) + seconds) * 10) / 10;
    }
    const old = data.songs[song.id];
    data.songs[song.id] = { title: song.title, artist: song.artist || old?.artist || artistOf(song.title) };

    if (!together) return;
    const minute = nightMinute(time);
    const year = today.slice(0, 4);
    if (minute < 12 * 60 && minute > (data.late[year]?.minute ?? -1)) data.late[year] = { at: time, id: song.id, minute };
}

// Sang ngày mới thì dọn: bài nghe lướt, nhạc từng người chọn đã cũ, tên bài không còn dùng
function prune(data, today, time) {
    const oldest = vnDate(time - TASTE_DAYS * DAY);
    for (const day of Object.keys(data.picks)) if (day < oldest) delete data.picks[day];
    const used = new Set(Object.values(data.late).map(l => l.id));
    const clean = (book, key, day) => {
        const songs = book[key];
        if (day < today) for (const [id, sec] of Object.entries(songs)) if (sec < KEEP_MIN) delete songs[id];
        if (!Object.keys(songs).length) delete book[key];
        else Object.keys(songs).forEach(id => used.add(id));
    };
    for (const day of Object.keys(data.days)) clean(data.days, day, day);
    for (const [day, people] of Object.entries(data.picks)) {
        for (const who of Object.keys(people)) clean(people, who, day);
        if (!Object.keys(people).length) delete data.picks[day];
    }
    for (const id of Object.keys(data.songs)) if (!used.has(id)) delete data.songs[id];
}

// ---------- Bài hát của ngày ----------
const songInfo = (data, id) => ({ id, title: data.songs[id]?.title || `Video YouTube (${id})`, artist: artistIn(data, id) });

function songOfDay(data, day) {
    const top = Object.entries(data.days[day] || {}).sort((a, b) => b[1] - a[1])[0];
    if (!top || top[1] < SONG_OF_DAY_MIN) return null;
    return { ...songInfo(data, top[0]), minutes: Math.max(1, Math.round(top[1] / 60)) };
}

// ---------- Gu nhạc của thú cưng ----------
// Bé của ai thì mê theo nhạc người đó chọn (thêm vào hàng đợi).
// Mỗi bé hợp mỗi ca sĩ một mức khác nhau (0,7 – 1,3), nên các bé cùng chủ vẫn có gu riêng
function affinity(petId, key) {
    let h = 2166136261;
    for (const ch of petId + key) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return 0.7 + ((h >>> 0) % 1000) / 1000 * 0.6;
}

const picksOf = (data, day, who) => (Object.hasOwn(data.picks[day] || {}, who) ? data.picks[day][who] : {});

// Xoá gu của bé: từ giờ tính lại từ đầu. Lịch sử nghe (bài của ngày, tổng kết) vẫn giữ nguyên,
// nên phải nhớ hôm nay đã nghe bao nhiêu để trừ ra.
function resetTaste(data, pet, time = Date.now()) {
    const day = vnDate(time);
    pet.tasteReset = { day, heard: { ...picksOf(data, day, pet.owner) } };
}

// Trả về null hoặc { artist, minutes, songs: [id] }. Chỉ tính nhạc chủ của bé chọn, từ ngày bé về nhà (hoặc từ lần xoá gu gần nhất).
function tasteOf(data, pet, time = Date.now()) {
    const reset = pet.tasteReset;
    const from = [vnDate(pet.born), vnDate(time - (TASTE_DAYS - 1) * DAY), reset?.day || ''].sort().pop();
    const artists = new Map();
    for (const day of Object.keys(data.picks)) {
        if (day < from) continue;
        for (const [id, total] of Object.entries(picksOf(data, day, pet.owner))) {
            const sec = total - (day === reset?.day ? reset.heard[id] || 0 : 0);    // bỏ phần đã nghe trước lúc xoá gu
            const artist = artistIn(data, id);
            if (!artist || sec <= 0) continue;
            const key = artistKey(artist);
            const a = artists.get(key) || { key, artist, seconds: 0, songs: new Map() };
            a.seconds += sec;
            a.songs.set(id, (a.songs.get(id) || 0) + sec);
            artists.set(key, a);
        }
    }
    const best = [...artists.values()]
        .filter(a => a.seconds >= TASTE_MIN)
        .sort((a, b) => b.seconds * affinity(pet.id, b.key) - a.seconds * affinity(pet.id, a.key))[0];
    if (!best) return null;
    return {
        artist: best.artist,
        minutes: Math.round(best.seconds / 60),
        songs: [...best.songs].sort((a, b) => b[1] - a[1]).map(([id]) => id)
    };
}

// ---------- Tổng kết năm ----------
function recap(data, garden, year, displayName = u => u, time = Date.now()) {
    const thisYear = vnDate(time).slice(0, 4);
    const years = [...new Set([thisYear, ...Object.keys(data.days).map(d => d.slice(0, 4)), ...Object.keys(garden.diary).map(d => d.slice(0, 4))])].sort().reverse();
    const y = years.includes(year) ? year : thisYear;

    const songs = new Map();
    const artists = new Map();
    let seconds = 0;
    let days = 0;
    let longest = null;
    for (const [day, list] of Object.entries(data.days)) {
        if (!day.startsWith(y)) continue;
        let sum = 0;
        for (const [id, sec] of Object.entries(list)) {
            sum += sec;
            songs.set(id, (songs.get(id) || 0) + sec);
            const artist = artistIn(data, id);
            if (!artist) continue;
            const a = artists.get(artistKey(artist)) || { artist, seconds: 0 };
            a.seconds += sec;
            artists.set(artistKey(artist), a);
        }
        if (sum < 60) continue;
        seconds += sum;
        days++;
        if (!longest || sum > longest.seconds) longest = { date: day, seconds: sum };
    }
    const minutes = sec => Math.max(1, Math.round(sec / 60));

    let pages = 0;
    const photos = [];
    for (const [day, entries] of Object.entries(garden.diary)) {
        if (!day.startsWith(y)) continue;
        for (const [username, e] of Object.entries(entries)) {
            pages++;
            if (e.photo) photos.push({ photo: e.photo, date: day, name: displayName(username), hearts: Object.keys(e.reactions || {}).length, at: e.at });
        }
    }
    // Ảnh nổi bật: nhiều cảm xúc nhất, bằng nhau thì ảnh mới hơn
    photos.sort((a, b) => b.hearts - a.hearts || b.at - a.at);
    const late = data.late[y];
    return {
        year: y,
        years,
        since: data.since,
        minutes: Math.round(seconds / 60),
        days,
        songCount: songs.size,
        topSongs: [...songs].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, sec]) => ({ ...songInfo(data, id), minutes: minutes(sec) })),
        topArtists: [...artists.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 3).map(a => ({ artist: a.artist, minutes: minutes(a.seconds) })),
        longest: longest && { date: longest.date, minutes: minutes(longest.seconds) },
        latest: late ? { at: late.at, song: songInfo(data, late.id) } : null,
        pages,
        photoCount: photos.length,
        photos: photos.slice(0, 6).map(({ at, ...p }) => p)
    };
}

module.exports = { createListening, record, songOfDay, tasteOf, resetTaste, recap, artistOf, artistKey };
