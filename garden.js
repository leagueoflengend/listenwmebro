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

function createGarden(saved) {
    return {
        growth: Number.isFinite(saved?.growth) ? saved.growth : 0,
        people: saved?.people && typeof saved.people === 'object' ? saved.people : {},
        days: saved?.days && typeof saved.days === 'object' ? saved.days : {}
    };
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
function viewGarden(garden, viewer, displayName = u => u, time = Date.now()) {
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
    const mine = viewer && garden.people[viewer];
    return {
        date: today,
        calendar,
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

module.exports = { createGarden, checkIn, viewGarden, vnDate, STAGES };
