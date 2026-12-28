// Phần thưởng theo cặp. Giá, tiến độ và kết quả rương đều do máy chủ quyết định.
const { vnDate } = require('./garden');
const MIN = 60000;
const GOALS = [
    ['lux', 'Sofa cao cấp', 300], ['fountain', 'Đài phun nước', 800],
    ['panda', 'Gấu trúc đặc biệt', 1500], ['villa', 'Nhà hai tầng', 3000],
    ['sakura', 'Rừng hoa anh đào', 5000], ['dragon', 'Rồng con', 8000],
    ['castle', 'Lâu đài trên mây', 15000], ['galaxy', 'Thiên hà riêng', 30000]
];
const STREAK = [[3,30],[7,80],[14,150],[30,350,'lantern'],[100,0,'fox']];
const LISTEN = [[10,5],[30,10],[60,15],[120,20]];
const CHESTS = [['Thường',60,5,15],['Hiếm',25,20,35],['Sử thi',12,40,70],['Huyền thoại',3,100,150]];
const COMPANIONS = { panda: 'Trúc Hồng', dragon: 'Rồng Mây', fox: 'Cáo Sao' };
function roll(random = Math.random) {
    let chance = Math.floor(random() * 100);
    for (const [name, pct, min, max] of CHESTS) {
        if (chance < pct) return { name, coins: min + Math.floor(random() * (max - min + 1)) };
        chance -= pct;
    }
}
function daily(w, time) {
    const date = vnDate(time);
    if (w.day?.date !== date) {
        // Xu đã đạt nhưng chưa bấm nhận vẫn còn. Rương chưa mở thì hết hạn.
        w.credit = (w.credit || 0) + (w.day?.pending || 0);
        w.day = { date, ms: 0 };
    }
    const day = w.day;
    day.done ||= day.paid ? ['water','combo'] : [];
    day.pending ??= 0;
    day.care ||= [false,false];
    day.gift ||= [false,false];
    day.trips ??= 0;
    return day;
}
function goals(w, g, day) {
    const count = fn => w.pair.filter(fn).length;
    const water = count(u => g.days[day.date]?.includes(u));
    const diary = count(u => Object.hasOwn(g.diary[day.date] || {},u));
    const minutes = Math.floor(day.ms / MIN);
    const tasks = [
        ['water','Cả hai điểm danh',10,water,2],
        ['care','Cả hai chăm thú cưng',10,day.care.filter(Boolean).length,2],
        ['game','Chơi cùng một ván',10,Number(!!day.game),1],
        ['diary','Viết nhật ký hôm nay',10,diary,2],
        ['gift','Tặng hoa cho nhau',5,day.gift.filter(Boolean).length,2]
    ];
    const full = tasks.filter(([id,,,n,target]) => day.done.includes(id) || n >= target).length;
    tasks.push(['all','Hoàn thành cả 5 việc',20,full,5]);
    return { tasks, water, minutes };
}
function settle(w,g,time) {
    const d = daily(w,time);
    const { tasks, water, minutes } = goals(w,g,d);
    let changed = false;
    function earn(id,coins) {
        if (d.done.includes(id)) return;
        d.done.push(id);
        d.pending += coins;
        changed = true;
    }
    for (const [id,,coins,n,target] of tasks) if (n >= target) earn(id,coins);
    for (const [min,coins] of LISTEN) if (minutes >= min) earn('listen'+min,coins);
    if (water === 2 && minutes >= 5) {
        earn('combo',5); // Giữ tổng 15 xu của nhiệm vụ cũ.
        if (w.lastDay !== d.date) {
            w.streak = w.lastDay === vnDate(time-86400000) ? w.streak+1 : 1;
            w.lastDay = d.date;
            changed = true;
            w.milestones ||= [];
            for (const [n,coins,item] of STREAK) {
                if (w.streak !== n || w.milestones.includes(n)) continue;
                w.milestones.push(n);
                if (item && !w.built.includes(item)) w.built.push(item);
                earn('streak'+n,coins);
            }
        }
    }
    return changed;
}
function view(w,g,time,slot) {
    const d = daily(w,time);
    const { tasks, minutes } = goals(w,g,d);
    const streak = [d.date,vnDate(time-86400000)].includes(w.lastDay) ? w.streak : 0;
    return {
        tasks, minutes, done:d.done, pending:d.pending+(w.credit||0), listen:LISTEN,
        streak, milestones:w.milestones || [], streakTable:STREAK, today:w.lastDay === d.date,
        chest:d.chest || null, odds:CHESTS, trips:d.trips,
        funds:GOALS.map(([id,name,price]) => {
            const paid = w.funds?.[id] || [0,0];
            return { id,name,price,mine:paid[slot],theirs:paid[1-slot],owned:w.built.includes(id) };
        }),
        companions:Object.entries(COMPANIONS).filter(([id])=>w.built.includes(id)).map(([id,name])=>({
            id,name,bond:w.bond?.[id]||0,played:!!d.played?.[id]?.[slot]
        }))
    };
}
function act(w,g,time,slot,raw,wallet) {
    const d = daily(w,time);
    const { action,id,amount } = raw;
    const grant = coins => { for (const u of w.pair) wallet(u).coins += coins; };
    if (action === 'task') {
        const coins = d.pending+(w.credit||0);
        if (!coins) return { error:'Chưa có xu mới để nhận.' };
        d.pending = w.credit = 0;
        grant(coins);
        return { both:true, text:'Đã cộng ' + coins + ' xu cho mỗi người.' };
    }
    if (action === 'chest') {
        if (d.chest || d.ms < 30*MIN) return { error:'Rương đã mở hoặc chưa đủ 30 phút nghe chung.' };
        d.chest = roll();
        grant(d.chest.coins);
        return { both:true, text:'🎁 Rương ' + d.chest.name + ' · mỗi người +' + d.chest.coins + ' xu!' };
    }
    if (action === 'companion') {
        if (typeof id!=='string' || !Object.hasOwn(COMPANIONS,id) || !w.built.includes(id)) return { error:'Bé chưa về nhà.' };
        d.played ||= {};
        d.played[id] ||= [false,false];
        if (d.played[id][slot]) return { error:'Mai lại chơi với bé nhé.' };
        d.played[id][slot] = d.care[slot] = true;
        w.bond ||= {};
        w.bond[id] = (w.bond[id]||0)+1;
        return { text:COMPANIONS[id]+' rất vui! +1 thân thiết' };
    }
    if (action !== 'fund' && action !== 'refund') return null;
    const goal = GOALS.find(([key])=>key===id);
    if (!goal || w.built.includes(id)) return { error:'Món này đã mua hoặc không tồn tại.' };
    const account = wallet(w.pair[slot]);
    w.funds ||= {};
    const paid = w.funds[id] ||= [0,0];
    if (action === 'refund') {
        if (raw.before !== paid[slot] || raw.remaining !== goal[2]-paid[0]-paid[1]) return { error:'Tiến độ vừa thay đổi, hãy kiểm tra lại.' };
        if (!paid[slot]) return { error:'Bạn chưa góp vào món này.' };
        const sum = paid[slot];
        account.coins += sum;
        paid[slot] = 0;
        return { text:'Đã hoàn ' + sum + ' xu về ví của bạn.' };
    }
    const left = goal[2]-paid[0]-paid[1];
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > left || amount > account.coins ||
        raw.before !== paid[slot] || raw.remaining !== left)
        return { error:'Số xu hoặc tiến độ đã thay đổi. Kiểm tra lại trước khi góp nhé.' };
    account.coins -= amount;
    paid[slot] += amount;
    if (left === amount) {
        w.built.push(id);
        if (['lux','villa','castle'].includes(id) && !w.built.includes('house')) w.built.push('house');
        return { both:true, text:'🎉 Hai bạn đã mở khóa ' + goal[1] + '!' };
    }
    return { text:'Đã góp ' + amount + ' xu cho ' + goal[1] + '.' };
}
module.exports = { daily, settle, view, act, roll, GOALS };
