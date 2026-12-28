// Một thế giới cho mỗi cặp tài khoản. Không lưu socket hoặc đồng hồ đang chạy.
const { vnDate } = require('./garden');
const MIN = 60000;
const items = [
    ['house', 'Nhà gỗ', 0], ['sofa', 'Sofa', 25], ['lamp', 'Đèn đọc sách', 15],
    ['rug', 'Thảm dệt', 20], ['shelf', 'Kệ sách', 35], ['plant', 'Chậu lá', 10]
];
const levels = [[1, 'Rừng cây'], [5, 'Nhà gỗ'], [15, 'Hồ trăng'], [30, 'Thỏ rừng'], [60, 'Chòm sao']];
const blooms = ['Lan ánh trăng', 'Hồng tinh tú', 'Sen ngân hà'];
function createPlanets(garden, displayName) {
    const worlds = garden.planets ||= [];
    const requests = new Map();
    const find = who => worlds.find(w => w.pair.includes(who));
    const wallet = who => garden.wallets[who] ||= { coins: 0, food: 0, treats: 0 };
    const active = new Set();
    let last = null;
    function daily(w, time) {
        const date = vnDate(time);
        if (w.day?.date !== date) w.day = { date, ms: 0, paid: false };
        return w.day;
    }
    // Gọi cả khi đổi bài, tạm dừng hoặc rời phòng. Chia khoảng nghe qua nửa đêm.
    function sync(time, online, playing) {
        const start = Math.max(last ?? time, time - 30000);
        const midnight = Date.parse(vnDate(time) + 'T00:00:00+07:00');
        let dirty = false, flush = false, changed = false;
        last = time;
        for (const w of worlds) {
            const before = active.has(w);
            const after = !!playing && w.pair.every(u => online.has(u));
            const day = daily(w, time);
            if (before && time > start) {
                const energy = Math.floor(w.ms / MIN);
                w.ms += time - start;
                day.ms += Math.max(0, time - Math.max(start, midnight));
                dirty = true;
                if (Math.floor(w.ms / MIN) !== energy) changed = true;
            }
            if (before !== after) {
                changed = true;
                if (before) flush = true;
                if (after) active.add(w); else active.delete(w);
            }
        }
        for (const [u, req] of requests) {
            if (req.until <= time || !online.has(u) || !online.has(req.to)) {
                requests.delete(u);
                changed = true;
            }
        }
        return { dirty, flush, changed };
    }
    function candidates(who, users) {
        const seen = new Set([who]), result = [];
        for (const [sid, u] of users) {
            if (!u.account || seen.has(u.account) || find(u.account)) continue;
            seen.add(u.account);
            result.push({ sid, name: displayName(u.account), sent: requests.get(who)?.to === u.account,
                waiting: requests.get(u.account)?.to === who });
        }
        return result;
    }
    function view(who, time, users) {
        if (!who) return null;
        const w = find(who);
        if (!w) return { candidates: candidates(who, users), time };
        const day = daily(w, time);
        const water = w.pair.filter(u => garden.days[day.date]?.includes(u)).length;
        const other = w.pair.find(u => u !== who);
        const slot = w.pair.indexOf(who);
        const flower = w.flowers[slot];
        return {
            time, partner: displayName(other), listening: active.has(w), energy: Math.floor(w.ms / MIN),
            seconds: Math.floor(w.ms / 1000), levels, items, built: w.built,
            task: { water, minutes: Math.min(5, Math.floor(day.ms / MIN)), paid: day.paid },
            pets: garden.pets.filter(p => w.pair.includes(p.owner)).map(p => ({ id: p.id, name: p.name })),
            trip: w.trip, flower, received: w.gifts[slot], coins: garden.wallets[who]?.coins || 0
        };
    }
    function act(who, raw, time, users) {
        if (!who) return { error: 'Hãy đăng nhập trước nhé.' };
        const { action, id } = raw;
        const w = find(who);
        if (action === 'cancel' && !w) {
            requests.delete(who);
            return { temporary: true };
        }
        if (action === 'pair' && !w) {
            const to = users.get(id)?.account;
            if (!to || to === who || find(to)) return { error: 'Người này không còn sẵn sàng.' };
            const req = requests.get(to);
            if (req?.to !== who || req.until <= time) {
                requests.set(who, { to, until: time + 5 * MIN });
                return { temporary: true, text: 'Chờ người kia xác nhận trong 5 phút nhé.' };
            }
            worlds.push({ pair: [to, who], ms: 0, built: [], trip: null, flowers: [null, null], gifts: [null, null] });
            for (const [from, r] of requests) if ([to, who].includes(from) || [to, who].includes(r.to)) requests.delete(from);
            return { text: '🪐 Hai bạn đã có hành tinh chung!' };
        }
        if (!w) return { error: 'Cần hai người cùng xác nhận.' };
        const slot = w.pair.indexOf(who);
        const energy = Math.floor(w.ms / MIN);
        const day = daily(w, time);
        if (action === 'buy') {
            const item = items.find(x => x[0] === id);
            if (!item || w.built.includes(id)) return { error: 'Món này không còn bán.' };
            if (energy < 5 || (id !== 'house' && !w.built.includes('house'))) return { error: 'Nghe chung 5 phút rồi xây nhà trước nhé.' };
            if (wallet(who).coins < item[2]) return { error: 'Bạn chưa đủ xu.' };
            wallet(who).coins -= item[2];
            w.built.push(id);
            return { text: 'Đã thêm ' + item[1] + ' vào hành tinh.' };
        }
        if (action === 'task') {
            if (day.paid || day.ms < 5 * MIN || !w.pair.every(u => garden.days[day.date]?.includes(u)))
                return { error: 'Chưa đủ điều kiện hoặc đã nhận hôm nay.' };
            day.paid = true;
            for (const u of w.pair) wallet(u).coins += 15;
            return { text: 'Hai bạn mỗi người nhận 15 xu!' };
        }
        if (action === 'go') {
            const p = garden.pets.find(p => p.id === id && w.pair.includes(p.owner));
            if (!p || w.trip) return { error: 'Chưa thể bắt đầu chuyến đi.' };
            w.trip = { name: p.name, until: time + 30 * MIN };
            return { text: p.name + ' đã lên đường!' };
        }
        if (action === 'return') {
            if (!w.trip || time < w.trip.until) return { error: 'Chưa có quà để nhận.' };
            w.trip = null;
            const treats = Math.random() < 0.3;
            for (const u of w.pair) {
                wallet(u).coins += 5;
                if (treats) wallet(u).treats++;
            }
            return { text: 'Mỗi người nhận 5 xu' + (treats ? ' và 1 bánh!' : '!') };
        }
        if (action === 'plant') {
            if (w.flowers[slot] || wallet(who).coins < 5) return { error: 'Cần chậu trống và 5 xu.' };
            wallet(who).coins -= 5;
            w.flowers[slot] = { name: blooms[Math.floor(Math.random() * blooms.length)], until: time + 60 * MIN };
            return { text: 'Đã gieo hạt hoa hiếm.' };
        }
        const flower = w.flowers[slot];
        if (action === 'pick' && flower && !flower.picked && time >= flower.until) {
            flower.picked = true;
            return { text: 'Đã hái ' + flower.name + '!' };
        }
        if (action === 'gift' && flower?.picked) {
            const prev = w.gifts[1 - slot];
            w.gifts[1 - slot] = { name: flower.name, count: (prev?.count || 0) + 1, at: time };
            w.flowers[slot] = null;
            return { text: 'Đã tặng hoa cho ' + displayName(w.pair[1 - slot]) + '!' };
        }
        return { error: 'Thao tác chưa sẵn sàng.' };
    }
    return { view, sync, act };
}
module.exports = { createPlanets };
