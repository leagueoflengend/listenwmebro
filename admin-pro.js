const { randomUUID, randomInt } = require('node:crypto');
const { LEVELS, WEAR, wear } = require('./pets');
const { GOALS } = require('./duo');
const buildings = [...require('./planet').items, ...GOALS, ['lantern', 'Đèn lồng'], ['fox', 'Cáo sao']];
const flags = ['gate', 'chat', 'draw', 'game', 'diary'];
const defaults = {
    gate: false,
    chat: true,
    draw: true,
    game: true,
    diary: true,
    title: 'Listen With Me',
    accent: '',
    background: '',
    doubleUntil: 0
};
const ownerOnly = new Set([
    'adminPromote',
    'adminGive',
    'adminTake',
    'adminRipen',
    'adminUnpair',
    'adminResetPassword',
    'adminLogoutAccount',
    'adminRename',
    'adminRoomMode',
    'adminBan',
    'adminUnban',
    'clearChat'
]);
const tracked = {
    adminGive: 'Tặng tài sản',
    adminTake: 'Thu tài sản',
    adminRipen: 'Cho cây ra trái',
    shopBuy: 'Mua ở shop',
    planetAction: 'Giao dịch hành tinh'
};
const labels = {
    adminKick: 'Mời ra',
    adminBan: 'Chặn',
    adminUnban: 'Bỏ chặn',
    adminMute: 'Đổi quyền chat',
    adminPromote: 'Đổi vai trò',
    adminLock: 'Khóa nhạc',
    adminAnnounce: 'Thông báo',
    adminClearQueue: 'Dọn hàng đợi',
    adminPlayNow: 'Phát ngay',
    adminSeek: 'Tua nhạc',
    adminResetPassword: 'Đổi mật khẩu',
    adminLogoutAccount: 'Đăng xuất',
    adminRename: 'Đổi tên',
    adminRoomMode: 'Chế độ phòng',
    adminTheme: 'Giao diện',
    adminUnpair: 'Gỡ ghép đôi',
    clearChat: 'Dọn chat',
    drawClear: 'Dọn bảng vẽ',
    adminTestPet: 'Thả thú thử',
    adminTestClear: 'Dọn thú thử',
    adminTestLevel: 'Cấp thú thử'
};
const copy = (x) => JSON.parse(JSON.stringify(x));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const int = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const wallet = (g, key) => (g.wallets[key] ||= { coins: 0, food: 0, treats: 0 });
const assetKeys = [
    'wallets',
    'pets',
    'flowers',
    'planets',
    'bonds',
    'growth',
    'cycle',
    'harvests',
    'people',
    'days',
    'planetArchive'
];
const totals = (data) => ({
    accounts: Object.keys(data.wallets).length,
    coins: Object.values(data.wallets).reduce((n, w) => n + w.coins, 0),
    pets: data.pets.length,
    flowers: data.flowers.length,
    buildings: data.planets.reduce((n, w) => n + w.built.length, 0)
});

function createPro({
    garden: g,
    now,
    accounts,
    users,
    io,
    joined,
    board,
    redraw,
    refresh,
    onFlags,
    controls,
    saved,
    save,
    savedBackup,
    saveBackup,
    isGuessing,
    friends
}) {
    const settings = { ...defaults, ...saved?.settings };
    const log = saved?.log || [];
    const pending = new Map();
    let backups = savedBackup || {};
    let live = null;
    const persist = () => save({ settings, log });
    const state = () => ({
        ...settings,
        serverTime: now(),
        live:
            live && live.end > now()
                ? {
                      id: live.id,
                      kind: live.kind,
                      effect: live.effect,
                      start: live.start,
                      end: live.end,
                      amount: live.amount
                  }
                : null
    });
    const publicUpdate = () => joined().emit('roomOptions', state());
    const assets = () => copy(Object.fromEntries(assetKeys.map((k) => [k, g[k]])));
    const snap = (type) => (type === 'board' ? copy(board.snapshot()) : assets());
    const summary = (type, s) => (type === 'board' ? { strokes: s.strokes.length } : totals(s));
    const backup = (type, data) => {
        const old = backups[type];
        const previous = old ? [{ id: old.id, at: old.at, data: old.data }, ...(old.previous || [])].slice(0, 2) : [];
        backups[type] = { previous, id: randomUUID(), at: now(), data };
        saveBackup(backups);
    };
    const send = (id, u) => {
        if (!u.isAdmin) return;
        const view = {
            owner: u.owner,
            waiting: [...pending].map(([sid, p]) => ({ sid, name: p.name, account: p.account })),
            log: log.map(({ id, at, by, text, undo }) => ({ id, at, by, text, canUndo: Boolean(u.owner && undo) }))
        };
        if (u.owner)
            Object.assign(view, {
                backups: Object.fromEntries(
                    Object.entries(backups).map(([k, v]) => [
                        k,
                        {
                            id: v.id,
                            at: v.at,
                            ...summary(k, v.data),
                            previous: (v.previous || []).map((p) => ({ id: p.id, at: p.at, ...summary(k, p.data) }))
                        }
                    ])
                ),
                current: { assets: totals(g), board: { strokes: board.snapshot().strokes.length } },
                accounts: accounts.list().map(({ username: key, displayName }) => {
                    const w = g.wallets[key] || {};
                    const world = !friends() && g.planets.find((x) => x.pair.includes(key));
                    return {
                        key,
                        displayName,
                        coins: w.coins || 0,
                        food: w.food || 0,
                        treats: w.treats || 0,
                        pets: g.pets
                            .filter((p) => p.owner === key)
                            .map((p) => ({ id: p.id, name: p.name, xp: p.xp, owned: Object.keys(p.owned || {}) })),
                        built: world ? world.built : null
                    };
                }),
                wear: Object.entries(WEAR)
                    .filter(([k]) => !friends() || !['hearts', 'balloon'].includes(k))
                    .map(([k, v]) => [k, v.name]),
                buildings: friends() ? [] : buildings,
                levels: LEVELS.map((x) => x.name),
                codes: (g.gifts || [])
                    .filter((c) => c.end > now())
                    .map((c) => ({ code: c.code, left: c.left, amount: c.amount }))
            });
        io.to(id).emit('proState', view);
    };
    function admins() {
        for (const [id, u] of users) send(id, u);
    }
    function record(user, text, undo) {
        log.unshift({ id: randomUUID(), by: user.account ? '@' + user.account : user.name, at: now(), text, undo });
        log.length = Math.min(80, log.length);
        let bytes = 0;
        for (const item of log) if (item.undo && (bytes += JSON.stringify(item.undo).length) > 350000) delete item.undo;
        persist();
        admins();
    }
    // Compare only affected wallets and objects. Never roll back a later purchase implicitly.
    function capture() {
        const out = { growth: g.growth };
        for (const [k, w] of Object.entries(g.wallets)) out['wallets:' + k] = w;
        for (const k of ['pets', 'flowers']) for (const v of g[k]) out[k + ':' + v.id] = v;
        for (const w of g.planets) out['planet:' + w.pair.join('/')] = { built: w.built, funds: w.funds || {} };
        return copy(out);
    }
    function transaction(user, text, before) {
        const after = capture(),
            changes = [];
        for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
            if (!same(before[k], after[k])) changes.push([k, before[k] ?? null, after[k] ?? null]);
        }
        if (changes.length) {
            const amounts = changes
                .filter(([k]) => k.startsWith('wallets:'))
                .map(([, a, b]) => (b?.coins || 0) - (a?.coins || 0))
                .filter(Boolean);
            record(
                user,
                text + (amounts.length ? ' · ' + amounts.map((n) => (n > 0 ? '+' : '') + n).join(', ') + ' xu' : ''),
                { changes }
            );
        }
    }
    function undo(user, id) {
        const row = log.find((x) => x.id === id);
        if (!row?.undo) return 'Không còn bản hoàn tác.';
        const { changes, options, stroke, control } = row.undo;
        if (changes) {
            const cur = capture();
            if (changes.some(([k, , v]) => !same(cur[k] ?? null, v)))
                return 'Tài sản đã đổi. Hãy hoàn tác giao dịch mới hơn trước.';
            for (const [k, v] of changes) {
                const [kind, key] = k.split(':');
                if (kind === 'growth') g.growth = v;
                else if (kind === 'wallets') {
                    if (v) g.wallets[key] = v;
                    else delete g.wallets[key];
                } else if (kind === 'planet')
                    Object.assign(
                        g.planets.find((w) => w.pair.join('/') === key),
                        v
                    );
                else {
                    const i = g[kind].findIndex((x) => x.id === key);
                    if (i >= 0) g[kind].splice(i, 1);
                    if (v) g[kind].push(v);
                }
            }
            refresh();
        } else if (options) {
            if (Object.entries(options.after).some(([k, v]) => !same(settings[k], v))) return 'Cài đặt đã thay đổi.';
            Object.assign(settings, options.before);
            apply();
        } else if (control) {
            if (!same(controls[control.key].read(), control.after)) return 'Trạng thái đã thay đổi, không thể hoàn tác.';
            controls[control.key].write(copy(control.before));
        } else if (stroke) {
            if (isGuessing() || !board.insert(stroke)) return 'Không thể thêm lại nét này.';
            redraw();
        }
        delete row.undo;
        record(user, 'Hoàn tác · ' + row.text);
    }
    function apply() {
        onFlags(settings);
        publicUpdate();
        if (!settings.gate)
            for (const [id, p] of pending) {
                pending.delete(id);
                p.accept();
            }
    }
    function allowed(event, u) {
        if (!u.owner && ownerOnly.has(event)) return false;
        if (!settings.chat && ['chat', 'typing', 'likeMessage', 'gifSearch', 'pinMessage'].includes(event)) return false;
        if (!settings.draw && /^(draw|guess)/.test(event) && event !== 'drawLeave') return false;
        if (!settings.game && /^(game|guess)/.test(event)) return false;
        if (!settings.diary && /^(diary|recap)/.test(event)) return false;
        return true;
    }
    // Only synchronous mutations are tracked. Avoid copying inventory for chat, music or drawing points.
    function around(event, raw, u, run) {
        if (!Object.hasOwn(tracked, event) && !Object.hasOwn(labels, event)) return run();
        const track = tracked[event] && (event !== 'planetAction' || ['fund', 'refund', 'buy'].includes(raw?.action));
        const before = track && capture();
        const target = users.get(raw?.sid)?.name || raw?.to || raw?.username || '';
        const control = Object.hasOwn(controls, event) && u.isAdmin ? controls[event] : null;
        const old = control && copy(control.read());
        const result = run();
        if (control) {
            const after = copy(control.read());
            if (!same(old, after)) record(u, labels[event], { control: { key: event, before: old, after } });
            return result;
        }
        if (track)
            transaction(
                u,
                tracked[event] + (typeof target === 'string' && target ? ' · ' + target.slice(0, 32) : ''),
                before
            );
        else if (labels[event] && u.isAdmin)
            record(u, 'Lệnh ' + labels[event] + (typeof target === 'string' && target ? ' · ' + target.slice(0, 32) : ''));
        return result;
    }
    function asset(r, u) {
        const key = r.key,
            n = r.value;
        if (typeof key !== 'string' || !accounts.exists(key)) return 'Chọn tài khoản.';
        const before = capture();
        let label;
        if (['coins', 'food', 'treats'].includes(r.kind)) {
            if (!int(n, 0, 1000000)) return 'Nhập số nguyên từ 0 đến 1.000.000.';
            const w = wallet(g, key);
            if (w[r.kind] !== r.previous) return 'Số dư đã thay đổi, hãy làm mới.';
            label = { coins: 'Xu', food: 'Thức ăn', treats: 'Bánh' }[r.kind] + ' ' + w[r.kind] + ' → ' + n;
            w[r.kind] = n;
        } else if (r.kind === 'building') {
            const w = g.planets.find((x) => x.pair.includes(key)),
                item = buildings.find(([id]) => id === r.item);
            if (friends() || !w || !item || typeof r.add !== 'boolean') return 'Không có công trình này.';
            if (w.funds?.[r.item]?.some(Boolean) && !w.built.includes(r.item)) return 'Hoàn phần đang góp trước.';
            if (w.built.includes(r.item) === r.add) return 'Công trình đã thay đổi.';
            if (r.add) {
                if (
                    ['lux', 'villa', 'castle', 'sofa', 'lamp', 'rug', 'shelf', 'plant'].includes(r.item) &&
                    !w.built.includes('house')
                )
                    w.built.push('house');
                w.built.push(r.item);
            } else {
                if (
                    r.item === 'house' &&
                    w.built.some((k) => ['lux', 'villa', 'castle', 'sofa', 'lamp', 'rug', 'shelf', 'plant'].includes(k))
                )
                    return 'Gỡ nội thất và nhà nâng cấp trước.';
                w.built = w.built.filter((k) => k !== r.item);
                if (w.funds) delete w.funds[r.item];
            }
            label = (r.add ? 'Thêm ' : 'Gỡ ') + item[1];
        } else {
            const pet = g.pets.find((p) => p.id === r.pet && p.owner === key);
            if (!pet) return 'Chọn thú cưng.';
            if (r.kind === 'level' && int(n, 0, LEVELS.length - 1)) {
                pet.xp = LEVELS[n].at;
                label = pet.name + ' · ' + LEVELS[n].name;
            } else if (
                r.kind === 'wear' &&
                typeof r.add === 'boolean' &&
                typeof r.item === 'string' &&
                Object.hasOwn(WEAR, r.item) &&
                !(friends() && ['balloon', 'hearts'].includes(r.item))
            ) {
                pet.owned ||= {};
                if (r.add) {
                    pet.owned[r.item] ||= WEAR[r.item].colors[0] || true;
                    wear(g, pet.id, r.item, true);
                } else delete pet.owned[r.item];
                pet.hidden = (pet.hidden || []).filter((k) => k !== r.item);
                label = (r.add ? 'Thêm ' : 'Gỡ ') + WEAR[r.item].name + ' · ' + pet.name;
            } else return 'Mục không hợp lệ.';
        }
        transaction(u, label + ' · @' + key, before);
        refresh();
    }
    function command(r, u, socket) {
        const action = r.action;
        if (action === 'claim' || action === 'redeem') {
            if (!u.account) return 'Đăng nhập tài khoản để nhận quà.';
            const redeem = action === 'redeem';
            const prize = redeem ? g.gifts?.find((c) => c.code === String(r.code).trim().toUpperCase()) : live;
            if (
                !prize ||
                (!redeem && (prize.id !== r.id || now() < prize.start)) ||
                !prize.amount ||
                prize.end <= now() ||
                prize.left < 1
            )
                return 'Quà không còn hoặc chưa mở.';
            if (prize.used.includes(u.account)) return 'Bạn đã nhận rồi.';
            const amount = redeem
                ? prize.amount
                : prize.kind === 'wheel'
                  ? prize.amount * randomInt(1, 7)
                  : randomInt(1, prize.amount + 1);
            prize.used.push(u.account);
            prize.left--;
            wallet(g, u.account).coins += amount;
            refresh();
            socket.emit('prize', { amount, wheel: prize.kind === 'wheel', unit: prize.amount, liveId: prize.id });
            record(u, 'Nhận quà +' + amount + ' xu');
            return;
        }
        if (!u.isAdmin) return 'Chỉ Admin mới dùng được.';
        if (action === 'get') return send(socket.id, u);
        if (action === 'admit') {
            const p = pending.get(r.sid);
            if (!p) return 'Người này đã rời hàng chờ.';
            pending.delete(r.sid);
            if (r.ok) p.accept();
            else io.to(r.sid).emit('joinError', 'Yêu cầu vào phòng bị từ chối.');
            record(u, (r.ok ? 'Duyệt ' : 'Từ chối ') + p.name);
            return;
        }
        if (action === 'show' && (u.owner || r.kind === 'effect')) {
            if (
                !['rain', 'packet', 'wheel', 'effect', 'party', 'countdown'].includes(r.kind) ||
                !int(r.amount, 1, 1000) ||
                !int(r.delay, 0, 120) ||
                !['stars', 'confetti', 'fireworks'].includes(r.effect)
            )
                return 'Kiểm tra thông số sự kiện.';
            if (live && live.end > now()) return 'Dừng sự kiện hiện tại trước.';
            const start = now() + r.delay * 1000 + 600;
            const amount = ['effect', 'countdown'].includes(r.kind) ? 0 : r.amount;
            live = {
                id: randomUUID(),
                kind: r.kind,
                effect: r.effect,
                start,
                end: start + (amount ? 45000 : 5500),
                amount,
                left: 1000,
                used: []
            };
            publicUpdate();
            record(
                u,
                'Mở sự kiện · ' +
                    {
                        rain: 'Mưa xu',
                        packet: 'Lì xì',
                        wheel: 'Vòng quay',
                        party: 'Đại tiệc',
                        countdown: 'Đếm ngược',
                        effect: 'Hiệu ứng'
                    }[r.kind]
            );
            return;
        }
        if (!u.owner) return 'Chỉ Chủ phòng mới dùng được.';
        if (action === 'stop') {
            live = null;
            publicUpdate();
            record(u, 'Dừng sự kiện');
            return;
        }
        if (action === 'code') {
            const code = String(r.code).trim().toUpperCase();
            if (!/^[A-Z0-9_-]{4,20}$/.test(code) || !int(r.amount, 1, 10000) || !int(r.limit, 1, 500))
                return 'Mã 4–20 ký tự A–Z, số, - hoặc _. Tối đa 500 lượt.';
            const gifts = (g.gifts || []).filter((c) => c.end > now());
            if (gifts.some((c) => c.code === code) || gifts.length >= 30) return 'Mã trùng hoặc đã đủ 30 mã.';
            g.gifts = [...gifts, { code, amount: r.amount, left: r.limit, end: now() + 86400000, used: [] }];
            refresh();
            record(u, 'Tạo mã quà · ' + r.limit + ' lượt');
            return;
        }
        if (action === 'revoke') {
            g.gifts = (g.gifts || []).filter((c) => c.code !== r.code);
            refresh();
            record(u, 'Thu hồi mã');
            return;
        }
        if (action === 'options') {
            const before = copy(settings);
            if (flags.includes(r.key) && typeof r.value === 'boolean') settings[r.key] = r.value;
            else if (r.key === 'double' && int(r.value, 0, 1440))
                settings.doubleUntil = r.value ? now() + r.value * 60000 : 0;
            else if (
                r.key === 'style' &&
                typeof r.title === 'string' &&
                typeof r.accent === 'string' &&
                (!r.accent || /^#[0-9a-f]{6}$/i.test(r.accent)) &&
                typeof r.background === 'string' &&
                (!r.background || /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(r.background)) &&
                r.background.length < 220000
            ) {
                Object.assign(settings, {
                    title: r.title.trim().slice(0, 40) || defaults.title,
                    accent: r.accent,
                    background: r.background
                });
            } else return 'Cài đặt không hợp lệ.';
            const after = {};
            for (const k of Object.keys(before)) {
                if (before[k] === settings[k]) delete before[k];
                else after[k] = settings[k];
            }
            if (!Object.keys(after).length) return;
            apply();
            record(
                u,
                'Cài đặt · ' +
                    {
                        gate: 'Duyệt vào phòng',
                        chat: 'Chat',
                        draw: 'Vẽ',
                        game: 'Game',
                        diary: 'Nhật ký',
                        double: 'Xu ×2',
                        style: 'Trang trí'
                    }[r.key],
                { options: { before, after } }
            );
            return;
        }
        if (action === 'asset') return asset(r, u);
        if (action === 'undo') return undo(u, r.id);
        if (action === 'strokes') {
            const authors = new Map([...users.values()].map((v) => ['id:' + v.clientId, v.name]));
            const list = board.snapshot().strokes;
            const offset = int(r.offset, 0, list.length) ? r.offset : 0;
            const rows = list
                .slice(Math.max(0, list.length - offset - 40), list.length - offset)
                .reverse()
                .map(({ id, by, c, w, p }) => ({
                    id,
                    by: by.startsWith('acc:') ? '@' + by.slice(4) : authors.get(by) || 'Khách',
                    c,
                    w,
                    x: Math.round(p[0]),
                    y: Math.round(p[1])
                }));
            socket.emit('proStrokes', { rows, offset, total: list.length });
            return;
        }
        if (action === 'stroke') {
            if (isGuessing()) return 'Hãy kết thúc ván vẽ đoán trước.';
            const stroke = board.remove(r.id);
            if (!stroke) return 'Nét đã thay đổi.';
            redraw();
            record(u, 'Gỡ nét vẽ ' + stroke.data.c, { stroke });
            return;
        }
        const type = r.type;
        if (!['board', 'assets'].includes(type)) return 'Chọn loại dữ liệu.';
        if (action === 'backup') {
            backup(type, snap(type));
            record(u, 'Sao lưu ' + (type === 'board' ? 'bảng vẽ' : 'vườn và tài sản'));
            return;
        }
        if (action === 'restore') {
            const latest = backups[type];
            const b = latest && [latest, ...(latest.previous || [])].find((v) => v.id === r.id);
            if (!b || b.id !== r.id || isGuessing()) return 'Kiểm tra lại bản sao hoặc kết thúc ván vẽ đoán.';
            const current = snap(type);
            if (!same(summary(type, current), r.current)) return 'Dữ liệu đã đổi. Làm mới để xem lại.';
            backup(type, current);
            if (type === 'board') {
                board.load(b.data);
                redraw();
            } else {
                const data = copy(b.data);
                g.planets.splice(0, g.planets.length, ...data.planets);
                delete data.planets;
                Object.assign(g, data);
                refresh(true);
            }
            record(u, 'Khôi phục ' + (type === 'board' ? 'bảng vẽ' : 'vườn và tài sản'));
            return;
        }
        return 'Lệnh không hợp lệ.';
    }
    return {
        command,
        record,
        allowed,
        around,
        settings,
        state,
        admins,
        send,
        ownerOnly,
        wait(id, p) {
            pending.set(id, p);
            admins();
        },
        leave(id) {
            if (pending.delete(id)) admins();
        },
        double: () => (settings.doubleUntil > now() ? 2 : 1)
    };
}
module.exports = { createPro };
