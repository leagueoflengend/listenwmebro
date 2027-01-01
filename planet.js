// Một thế giới cho mỗi cặp tài khoản. Không lưu socket hoặc đồng hồ đang chạy.
const { vnDate } = require('./garden');
const duo = require('./duo');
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
    const daily = duo.daily;
    function mark(who, type, time, other) {
        const w = who && find(who);
        if (!w) return false;
        const d = daily(w,time);
        if (type === 'game') {
            if (!other || who === other || !w.pair.includes(other) || d.game) return false;
            d.game = true;
        } else if (type === 'care') d.care[w.pair.indexOf(who)] = true;
        duo.settle(w,garden,time);
        return true;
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
            if (before && start < midnight && w.day?.date === vnDate(midnight-1)) {
                w.day.ms += midnight-start;
                duo.settle(w,garden,midnight-1);
                dirty = flush = changed = true;
            }
            if (w.day?.date !== vnDate(time)) changed = true;
            const day = daily(w, time);
            if (before && time > start) {
                const energy = Math.floor(w.ms / MIN);
                w.ms += time - start;
                day.ms += Math.max(0, time - Math.max(start, midnight));
                dirty = true;
                if (Math.floor(w.ms / MIN) !== energy) changed = true;
            }
            if (duo.settle(w,garden,time)) dirty = flush = changed = true;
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
        // A read just after midnight must not consume the previous day's final tick.
        if (w.day?.date !== vnDate(time)) {
            const snapshot = { ...w };
            daily(snapshot,time);
            return pairedView(snapshot,who,time);
        }
        return pairedView(w,who,time);
    }
    function pairedView(w,who,time) {
        const day = daily(w, time);
        const water = w.pair.filter(u => garden.days[day.date]?.includes(u)).length;
        const other = w.pair.find(u => u !== who);
        const slot = w.pair.indexOf(who);
        const flower = w.flowers[slot];
        return {
            time, partner: displayName(other), listening: active.has(w), energy: Math.floor(w.ms / MIN),
            seconds: Math.floor(w.ms / 1000), levels, items, built: w.built,
            rewards: duo.view(w,garden,time,slot),
            task: { water, minutes: Math.min(5, Math.floor(day.ms / MIN)), paid: day.done.includes('combo') && !day.pending },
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
            const next = { pair: [to, who], ms: 0, built: [], trip: null, flowers: [null, null], gifts: [null, null] };
            // A fresh world must not reopen rewards already paid to this pair today.
            const today = vnDate(time);
            const previous = (garden.planetArchive || []).slice().reverse().find(old =>
                old.day?.date === today && next.pair.every(u => old.pair.includes(u)));
            if (previous) {
                const day = daily(next, time);
                day.done = [...(previous.day.done || [])];
                day.chest = previous.day.chest || null;
                day.trips = previous.day.trips || 0;
            }
            worlds.push(next);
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
        duo.settle(w,garden,time);
        const result = duo.act(w,garden,time,slot,raw,wallet);
        if (result) {
            if (!result.error) duo.settle(w,garden,time);
            if (result.both) result.recipients = w.pair;
            return result;
        }
        if (action === 'go') {
            if (day.trips >= 3) return { error:'Đã nhận 3 chuyến hôm nay, mai đi tiếp nhé.' };
            const p = garden.pets.find(p => p.id === id && w.pair.includes(p.owner));
            if (!p || w.trip) return { error: 'Chưa thể bắt đầu chuyến đi.' };
            w.trip = { name: p.name, until: time + 30 * MIN };
            return { text: p.name + ' đã lên đường!' };
        }
        if (action === 'return') {
            if (!w.trip || time < w.trip.until) return { error: 'Chưa có quà để nhận.' };
            if (day.trips >= 3) return { error:'Mai quay lại nhận quà nhé.' };
            day.trips++;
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
            day.gift[slot] = true;
            duo.settle(w,garden,time);
            return { text: 'Đã tặng hoa cho ' + displayName(w.pair[1 - slot]) + '!' };
        }
        return { error: 'Thao tác chưa sẵn sàng.' };
    }
    const list = () => worlds.map(w => ({
        pair: w.pair.map(u => ({ username: u, name: displayName(u) })), energy: Math.floor(w.ms / MIN)
    }));
    // Admin gỡ ghép đôi: hoàn xu đang góp dở, cất hành tinh vào kho, hai người được ghép lại từ đầu
    function unpair(pair, time) {
        const w = Array.isArray(pair) && pair.length === 2 && worlds.find(w => w.pair.every((u, i) => u === pair[i]));
        if (!w) return { error: 'Cặp này không còn ghép đôi.' };
        // Pay earned rewards before archiving so nobody loses an unclaimed balance.
        const pending = (w.credit || 0) + (w.day?.pending || 0);
        if (w.day) w.day.pending = 0;
        w.credit = 0;
        const refunds = [pending, pending];
        for (const [id, paid] of Object.entries(w.funds || {})) {
            if (w.built.includes(id)) continue;
            paid.forEach((coins, i) => { refunds[i] += coins; });
            w.funds[id] = [0, 0];
        }
        w.pair.forEach((u, i) => { if (refunds[i]) wallet(u).coins += refunds[i]; });
        active.delete(w);
        worlds.splice(worlds.indexOf(w), 1);
        garden.planetArchive.push({ ...w, removedAt: time });
        return { pair: w.pair };
    }
    function resetSessions() { active.clear(); requests.clear(); last = null; }
    return { view, sync, act, mark, list, unpair, resetSessions, partnerOf: who => find(who)?.pair.find(u => u !== who) };
}
module.exports = { createPlanets, items };
