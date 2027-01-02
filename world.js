const { randomUUID } = require('node:crypto');
const { vnDate } = require('./garden');
const weather = ['clear', 'rain', 'snow', 'leaves', 'meteor', 'storm', 'eclipse', 'aurora', 'galaxy'];
const effects = ['orbit', 'cats', 'duck', 'quake', 'meme', 'disco', 'dragon', 'cat', 'rabbit', 'stop'];
const badges = ['', '🏆', '🎧', '💎', '👑', '⚡', '🌟'];
const rare = ['', '🪄', '🛸', '🦄', '🔮', '🪽'];
const quests = { checkIn: 'Tưới cây', petCare: 'Chăm thú', flowerWater: 'Tưới hoa', listen: 'Nghe nhạc (phút)' };
const valid = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
function createWorld({ garden: g, users, room, io, joined, accounts, now, save, sendGarden, sendUsers, pro }) {
    const w = (g.world = {
        weather: 'clear',
        sky: 'auto',
        entrance: true,
        profiles: {},
        ledger: {},
        tasks: [],
        jobs: [],
        ...g.world
    });
    const balances = new Map(Object.entries(g.wallets).map(([k, v]) => [k, v.coins]));
    let effect = null,
        lastStats = 0,
        lastDay = vnDate(now());
    const day = () => vnDate(now());
    const profile = (key) => (key && Object.hasOwn(w.profiles, key) ? w.profiles[key] : null);
    function money() {
        for (const [k, b] of Object.entries(g.wallets)) {
            const diff = b.coins - (balances.get(k) || 0);
            if (!diff) continue;
            balances.set(k, b.coins);
            const rows = (w.ledger[k] ||= []);
            if (rows[0]?.date !== day()) rows.unshift({ date: day(), income: 0, spent: 0 });
            rows.length = Math.min(rows.length, 30);
            rows[0][diff > 0 ? 'income' : 'spent'] += Math.abs(diff);
        }
        for (const k of balances.keys())
            if (!Object.hasOwn(g.wallets, k)) {
                const rows = (w.ledger[k] ||= []);
                if (rows[0]?.date !== day()) rows.unshift({ date: day(), income: 0, spent: 0 });
                rows.length = Math.min(rows.length, 30);
                rows[0].spent += balances.get(k);
                balances.delete(k);
            }
    }
    const state = () => ({
        weather: w.weather,
        sky: w.sky,
        entrance: w.entrance,
        frozen: !!w.frozen,
        plant: !!w.plant,
        pet: !!w.pet,
        effect: effect?.end > now() ? effect : null,
        now: now()
    });
    const broadcast = () => joined().emit('world', state());
    function personal(id, u) {
        io.to(id).emit('quests', {
            profile: profile(u.account),
            tasks: w.tasks.map((t) => {
                const p = u.account && t.progress[u.account];
                return {
                    id: t.id,
                    label: quests[t.kind],
                    goal: t.goal,
                    coins: t.coins,
                    value: p?.day === day() ? p.value : 0
                };
            })
        });
    }
    function stats(id, u) {
        if (!u.isAdmin) return;
        const online = new Set([...users.values()].map((x) => x.account || x.clientId));
        io.to(id).emit('worldStats', {
            online: online.size,
            queue: room.queue.length,
            playing: !!room.playing,
            pets: g.pets.length,
            flowers: g.flowers.length,
            water: g.days[day()]?.length || 0,
            jobs: w.jobs,
            ...(u.owner
                ? {
                      profiles: w.profiles,
                      ledger: w.ledger,
                      accounts: accounts
                          .list()
                          .map((a) => ({ key: a.username, name: a.displayName, coins: g.wallets[a.username]?.coins || 0 }))
                  }
                : {})
        });
    }
    function update() {
        for (const [id, u] of users) {
            stats(id, u);
            personal(id, u);
        }
    }
    function progress(key, kind, n = 1, batch = false) {
        if (!key || !w.tasks.length) return;
        let changed = false,
            paid = false;
        for (const t of w.tasks) {
            if (t.kind !== kind) continue;
            if (t.progress[key]?.day !== day()) t.progress[key] = { day: day(), value: 0 };
            const p = t.progress[key];
            if (p.value >= t.goal) continue;
            changed = true;
            p.value = Math.min(t.goal, p.value + n);
            if (p.value === t.goal) {
                const b = (g.wallets[key] ||= { coins: 0, food: 0, treats: 0 });
                b.coins += t.coins;
                paid = true;
                for (const [id, u] of users)
                    if (u.account === key)
                        io.to(id).emit('adminDone', 'Hoàn thành ' + quests[kind] + ' · +' + t.coins + ' xu');
            }
        }
        if (changed) {
            if (!batch) {
                save(g);
                if (paid) sendGarden();
            }
            for (const [id, u] of users) if (u.account === key) personal(id, u);
        }
        return { changed, paid };
    }
    function listen(online, seconds) {
        if (!w.tasks.some((t) => t.kind === 'listen') || !seconds) return;
        const results = [...online].map((k) => progress(k, 'listen', seconds / 60, true));
        if (results.some((r) => r?.changed)) save(g);
        if (results.some((r) => r?.paid)) sendGarden();
    }
    function freeze(on) {
        if (on && !w.frozen) w.frozen = now();
        if (!on && w.frozen) {
            const dt = now() - w.frozen;
            for (const p of g.pets) {
                for (const k of ['born', 'fullAt', 'happyAt']) if (Number.isFinite(p[k])) p[k] += dt;
                for (const k of Object.keys(p.played || {})) p.played[k] += dt;
            }
            for (const f of g.flowers) {
                if (f.wateredAt) f.wateredAt += dt;
                f.planted += dt;
            }
            w.frozen = null;
        }
    }
    function command(r, u, socket) {
        if (!u.isAdmin) return 'Chỉ Admin mới dùng được.';
        if (r.action === 'stats') {
            stats(socket.id, u);
            return;
        }
        let label = '';
        if (r.action === 'effect') {
            if (!effects.includes(r.kind) || !valid(r.duration, 1, 120) || !valid(r.count, 1, 50))
                return 'Hiệu ứng không hợp lệ.';
            if (
                r.kind === 'meme' &&
                (typeof r.image !== 'string' ||
                    r.image.length > 120000 ||
                    !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.image))
            )
                return 'Ảnh không hợp lệ.';
            effect =
                r.kind === 'stop'
                    ? null
                    : {
                          id: randomUUID(),
                          kind: r.kind,
                          bpm: valid(r.bpm, 60, 180) ? r.bpm : 120,
                          count: r.count,
                          end: now() + r.duration * 1000,
                          ...(r.kind === 'meme' ? { image: r.image } : {})
                      };
            label = 'Hiệu ứng · ' + r.kind;
        } else if (r.action === 'scene') {
            if (!weather.includes(r.weather) || !['auto', 'day', 'night'].includes(r.sky)) return 'Chọn lại bầu trời.';
            w.weather = r.weather;
            w.sky = r.sky;
            label = 'Bầu trời · ' + r.weather;
        } else if (!u.owner) return 'Chỉ Chủ phòng mới dùng được.';
        else if (r.action === 'switch') {
            if (!['frozen', 'plant', 'pet', 'entrance'].includes(r.key) || typeof r.on !== 'boolean')
                return 'Chọn công tắc.';
            if (r.key === 'frozen') freeze(r.on);
            else w[r.key] = r.on;
            label =
                (r.on ? 'Bật ' : 'Tắt ') +
                { plant: 'cây ×10', pet: 'XP ×5', frozen: 'đóng băng', entrance: 'chào Admin' }[r.key];
            sendGarden();
        } else if (r.action === 'profile') {
            if (
                typeof r.key !== 'string' ||
                !accounts.exists(r.key) ||
                typeof r.title !== 'string' ||
                r.title.length > 28 ||
                !badges.includes(r.badge) ||
                !rare.includes(r.rare) ||
                typeof r.color !== 'string' ||
                !/^#[a-f\d]{6}$/i.test(r.color)
            )
                return 'Kiểm tra tên, màu và huy hiệu.';
            w.profiles[r.key] = { title: r.title.trim(), color: r.color, badge: r.badge, rare: r.rare };
            sendUsers();
            label = 'Trang bị · @' + r.key;
        } else if (r.action === 'task') {
            if (
                typeof r.kind !== 'string' ||
                !Object.hasOwn(quests, r.kind) ||
                !valid(r.goal, 1, r.kind === 'checkIn' ? 1 : 120) ||
                !valid(r.coins, 1, 1000) ||
                w.tasks.length >= 8
            )
                return 'Kiểm tra mục tiêu, tối đa 8 nhiệm vụ.';
            w.tasks.push({ id: randomUUID(), kind: r.kind, goal: r.goal, coins: r.coins, progress: {} });
            label = 'Nhiệm vụ · ' + quests[r.kind];
        } else if (r.action === 'schedule') {
            if (
                !valid(r.at, now() + 1000, now() + 30 * 86400000) ||
                !['party', 'wheel', 'packet', 'rain', 'effect'].includes(r.kind) ||
                !valid(r.amount, 1, 1000) ||
                w.jobs.length >= 12
            )
                return 'Chọn giờ trong 30 ngày tới, tối đa 12 sự kiện.';
            w.jobs.push({ id: randomUUID(), at: r.at, kind: r.kind, amount: r.amount });
            label = 'Hẹn sự kiện · ' + r.kind;
        } else if (r.action === 'cancel') {
            w.jobs = w.jobs.filter((x) => x.id !== r.id);
            w.tasks = w.tasks.filter((x) => x.id !== r.id);
            label = 'Hủy lịch hoặc nhiệm vụ';
        } else return 'Lệnh không hợp lệ.';
        save(g);
        broadcast();
        update();
        pro.record(u, label);
        socket.emit('adminDone', label);
    }
    function tick() {
        const current = now();
        if (day() !== lastDay) {
            lastDay = day();
            update();
        }
        for (const j of [...w.jobs]) {
            if (j.at > current) continue;
            const expired = current - j.at > 300000;
            if (!expired && (!users.size || pro.state().live)) continue;
            w.jobs = w.jobs.filter((x) => x !== j);
            save(g);
            const system = { owner: true, isAdmin: true, name: 'Hẹn giờ' };
            if (expired) pro.record(system, 'Lịch quá hạn · ' + j.kind);
            else pro.command({ action: 'show', kind: j.kind, delay: 3, amount: j.amount, effect: 'fireworks' }, system);
            update();
        }
        if (current - lastStats >= 5000) {
            lastStats = current;
            for (const [id, u] of users) stats(id, u);
        }
    }
    return {
        w,
        command,
        profile,
        progress,
        listen,
        tick,
        money,
        join(id, u, first) {
            io.to(id).emit('world', state());
            personal(id, u);
            stats(id, u);
            if (first && u.isAdmin && w.entrance) joined().emit('entrance', u.name);
        }
    };
}
module.exports = { createWorld };
