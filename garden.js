// Khu vườn chung: mỗi tài khoản điểm danh 1 lần/ngày để tưới cây.
// Ngày tính theo giờ Việt Nam (UTC+7).

const STAGES = [
    { at: 0, emoji: '🌰', name: 'Hạt giống' },
    { at: 3, emoji: '🌱', name: 'Nảy mầm' },
    { at: 8, emoji: '🌿', name: 'Cây con' },
    { at: 15, emoji: '🪴', name: 'Cây nhỏ' },
    { at: 25, emoji: '🌳', name: 'Cây lớn' },
    { at: 40, emoji: '🌸', name: 'Ra hoa' },
    { at: 60, emoji: '🍎', name: 'Kết trái' }
];
const THIRSTY_DAYS = 3;     // quá 3 ngày không ai tưới thì cây khát nước (không bị trừ điểm)
const KEEP_DAYS = 40;       // đủ để vẽ lịch cả tháng

const vnDate = time => new Date(time + 7 * 3600 * 1000).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

function createGarden(saved, time = Date.now()) {
    // Resume previously paused garden clocks once, without reactivating retired features.
    const paused = saved?.world?.frozen;
    if (Number.isFinite(paused) && paused > 0) {
        const dt = Math.max(0, time - paused);
        saved = { ...saved, pets: structuredClone(saved.pets || []), flowers: structuredClone(saved.flowers || []) };
        for (const p of saved.pets) {
            for (const k of ['born', 'fullAt', 'happyAt']) if (Number.isFinite(p[k])) p[k] += dt;
            for (const k of Object.keys(p.played || {})) p.played[k] += dt;
        }
        for (const f of saved.flowers) {
            if (f.wateredAt) f.wateredAt += dt;
            f.planted += dt;
        }
    }
    const archive = saved?.world || saved?.retiredWorld;
    return {
        ...(archive ? { retiredWorld: archive } : {}),
        gifts: Array.isArray(saved?.gifts) ? saved.gifts : [],
        growth: Number.isFinite(saved?.growth) ? saved.growth : 0,
        people: saved?.people && typeof saved.people === 'object' ? saved.people : {},
        days: saved?.days && typeof saved.days === 'object' ? saved.days : {},
        // Nhật ký: { 'YYYY-MM-DD': { username: { note, photo, at, reactions: { người thả: loại } } } }, giữ mãi
        diary: saved?.diary && typeof saved.diary === 'object' ? saved.diary : {},
        // Số lần mỗi người tưới kể từ lần thu hoạch trước (để chia xu).
        // Dữ liệu cũ chưa có thì tính từ tổng số lần đã tưới.
        cycle: saved?.cycle && typeof saved.cycle === 'object'
            ? saved.cycle
            : Object.fromEntries(Object.entries(saved?.people || {}).map(([u, p]) => [u, p.total || 0])),
        harvests: Number.isFinite(saved?.harvests) ? saved.harvests : 0,
        planets: Array.isArray(saved?.planets) ? saved.planets : [],
        planetArchive: Array.isArray(saved?.planetArchive) ? saved.planetArchive : [],     // hành tinh đã gỡ, giữ lại phòng gỡ nhầm
        wallets: saved?.wallets && typeof saved.wallets === 'object' ? saved.wallets : {},
        pets: Array.isArray(saved?.pets) ? saved.pets : [],
        bonds: saved?.bonds && typeof saved.bonds === 'object' ? saved.bonds : {},     // độ thân của từng cặp bé, tính bằng giây
        flowers: Array.isArray(saved?.flowers) ? saved.flowers : []
    };
}

const NOTE_MAX = 500;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Viết / sửa nhật ký của mình cho một ngày (hôm nay hoặc trước đó).
// photo: undefined = giữ ảnh cũ, null = bỏ ảnh, chuỗi = id ảnh mới.
// song: undefined = giữ như cũ, null = tự động (bài nghe chung nhiều nhất), 'none' = ẩn, { id, title } = bài tự chọn.
// Trả về { error } hoặc { created, removedPhoto }
function writeDiary(garden, username, { date, note, photo, song } = {}, time = Date.now()) {
    const today = vnDate(time);
    const day = date === undefined || date === null ? today : date;
    if (typeof day !== 'string' || !DATE_RE.test(day) || Number.isNaN(Date.parse(day))) return { error: 'Ngày không hợp lệ' };
    if (day > today) return { error: 'Chưa tới ngày đó mà 😄' };
    const text = typeof note === 'string' ? note.replace(/\r\n/g, '\n').trim().slice(0, NOTE_MAX) : '';

    const entries = garden.diary[day] || {};
    const old = entries[username];
    const nextPhoto = photo === undefined ? old?.photo || null : photo;
    const removedPhoto = old?.photo && old.photo !== nextPhoto ? old.photo : null;

    if (!text && !nextPhoto) {
        if (!old) return { error: 'Viết vài chữ hoặc thêm một tấm ảnh nhé' };
        delete entries[username];
        if (Object.keys(entries).length) garden.diary[day] = entries;
        else delete garden.diary[day];
        return { created: false, removed: true, removedPhoto };
    }
    entries[username] = { note: text, photo: nextPhoto, at: old?.at || time, edited: old ? time : undefined, reactions: old?.reactions };
    const nextSong = song === undefined ? old?.song : song;
    if (nextSong) entries[username].song = nextSong;
    garden.diary[day] = entries;
    return { created: !old, removed: false, removedPhoto };
}

// Thả cảm xúc vào một trang nhật ký. Mỗi người một cảm xúc cho mỗi trang;
// thả lại đúng loại đang chọn thì gỡ ra. Trang được tìm theo ngày + thời điểm viết.
const REACTIONS = ['like', 'love', 'haha', 'sad', 'wow'];
// Trả về { error } hoặc { reaction (null = đã gỡ), owner }
function reactDiary(garden, username, { date, at, type } = {}) {
    if (!REACTIONS.includes(type)) return { error: 'Cảm xúc không hợp lệ' };
    const entries = typeof date === 'string' ? garden.diary[date] : null;
    const found = entries && Object.entries(entries).find(([, e]) => e.at === at);
    if (!found) return { error: 'Trang nhật ký này không còn nữa' };
    const [owner, entry] = found;
    const reactions = entry.reactions || {};
    const next = reactions[username] === type ? null : type;
    if (next) reactions[username] = next;
    else delete reactions[username];
    if (Object.keys(reactions).length) entry.reactions = reactions;
    else delete entry.reactions;
    return { reaction: next, owner };
}

// Trả về { error } hoặc { gained, together, streak }
function checkIn(garden, username, time = Date.now()) {
    const today = vnDate(time);
    const person = garden.people[username] || { last: null, streak: 0, total: 0 };
    if (person.last === today) return { error: 'Hôm nay bạn tưới cây rồi, mai quay lại nhé 🌱' };

    person.streak = person.last && dayDiff(person.last, today) === 1 ? person.streak + 1 : 1;
    person.total++;
    person.last = today;
    garden.people[username] = person;
    garden.cycle[username] = (garden.cycle[username] || 0) + 1;

    const todayList = garden.days[today] || [];
    todayList.push(username);
    garden.days[today] = todayList;
    for (const day of Object.keys(garden.days)) if (dayDiff(day, today) >= KEEP_DAYS) delete garden.days[day];

    let gained = 1;
    const together = todayList.length === 2;        // người thứ hai trong ngày: cả hai cùng tưới
    if (together) gained += 1;
    if (person.streak % 7 === 0) gained += 2;       // tròn mỗi 7 ngày liên tiếp
    garden.growth += gained;
    return { gained, together, streak: person.streak };
}

function stageOf(growth) {
    let index = 0;
    STAGES.forEach((s, i) => { if (growth >= s.at) index = i; });
    return index;
}

// displayName: username -> tên hiển thị
function viewGarden(garden, viewer, displayName = u => u, time = Date.now(), avatarOf = () => '') {
    const today = vnDate(time);
    const index = stageOf(garden.growth);
    const stage = STAGES[index];
    const next = STAGES[index + 1] || null;
    const lastDay = Object.keys(garden.days).sort().pop();
    // Lịch: ngày nào có ai tưới, mình có tưới không
    const calendar = {};
    for (const [day, list] of Object.entries(garden.days)) {
        if (dayDiff(day, today) < KEEP_DAYS) calendar[day] = { me: Boolean(viewer && list.includes(viewer)), count: list.length };
    }
    const diary = [];
    for (const [day, entries] of Object.entries(garden.diary)) {
        for (const [username, e] of Object.entries(entries)) {
            const reactions = Object.entries(e.reactions || {})
                .filter(([, type]) => REACTIONS.includes(type))
                .map(([who, type]) => ({ type, name: displayName(who), me: who === viewer }));
            diary.push({ date: day, name: displayName(username), avatar: avatarOf(username), mine: username === viewer, note: e.note, photo: e.photo || null, at: e.at, reactions, songPick: e.song || null });
        }
        if (dayDiff(day, today) < KEEP_DAYS) calendar[day] = { ...(calendar[day] || { me: false, count: 0 }), note: true };
    }
    diary.sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
    const mine = viewer && garden.people[viewer];
    return {
        date: today,
        calendar,
        diary,
        me: mine ? {
            streak: mine.last && dayDiff(mine.last, today) <= 1 ? mine.streak : 0,
            total: mine.total
        } : null,
        growth: garden.growth,
        stage: { ...stage, index, count: STAGES.length },
        next: next && { ...next, left: next.at - garden.growth },
        progress: next ? (garden.growth - stage.at) / (next.at - stage.at) : 1,
        thirsty: Boolean(lastDay) && dayDiff(lastDay, today) >= THIRSTY_DAYS,
        today: garden.days[today]?.map(displayName) || [],
        checkedIn: Boolean(viewer && garden.people[viewer]?.last === today),
        people: Object.entries(garden.people)
            .map(([username, p]) => ({
                name: displayName(username),
                // Bỏ lỡ một ngày thì chuỗi về 0
                streak: p.last && dayDiff(p.last, today) <= 1 ? p.streak : 0,
                total: p.total,
                today: p.last === today
            }))
            .sort((a, b) => b.total - a.total)
    };
}

module.exports = { createGarden, checkIn, writeDiary, reactDiary, REACTIONS, viewGarden, vnDate, STAGES, NOTE_MAX };
