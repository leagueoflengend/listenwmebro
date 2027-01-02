// Thu hoạch cây ra xu, shop, và nuôi chó, mèo, thỏ chung.
// Dữ liệu nằm chung trong khối "garden": wallets, pets, cycle, harvests.
const crypto = require('crypto');
const { STAGES, vnDate } = require('./garden');
const flowersLib = require('./flowers');

const FRUIT_AT = STAGES[STAGES.length - 1].at;        // cây kết trái thì thu hoạch được
const REGROW = 20;                                     // thu hoạch xong cây lùi về "Ra hoa", tưới thêm 20 điểm thì có trái lại
const HARVEST_BONUS = 20;                              // mỗi người góp công được 20 xu + 5 xu mỗi lần tưới
const COINS_PER_WATER = 5;
const MAX_PETS = 6;
const PLAY_COOLDOWN = 60 * 60 * 1000;                  // mỗi người chơi với một bé 1 lần/giờ
const HOUR = 3600 * 1000;

const PET_KINDS = {
    dog: { name: 'Chó', defaultName: 'Cún', colors: ['vang', 'nau', 'trang'] },
    cat: { name: 'Mèo', defaultName: 'Mèo', colors: ['cam', 'xam', 'den'] },
    rabbit: { name: 'Thỏ', defaultName: 'Thỏ', colors: ['trang', 'xam', 'nau'] },
    hamster: { name: 'Hamster', defaultName: 'Hams', colors: ['vang', 'trang', 'xam'] },
    fox: { name: 'Cáo', defaultName: 'Cáo', colors: ['cam', 'tuyet', 'bac'] },
    penguin: { name: 'Chim cánh cụt', defaultName: 'Cụt', colors: ['den', 'xanh', 'hong'] },
    panda: { name: 'Gấu trúc', defaultName: 'Trúc', colors: ['den', 'nau', 'hong'] },
    capybara: { name: 'Capybara', defaultName: 'Capy', colors: ['nau', 'cafe', 'vang'] }
};
// Đồ cho bé: mua cho một bé cụ thể, bé mặc luôn; cởi/mặc lại miễn phí.
// group: chỗ mặc, mỗi chỗ chỉ một món nên mặc món này thì món kia tự cất. Hình vẽ trong public/pet-art.js
const COLORS = ['hong', 'do', 'xanh', 'vang', 'tim', 'la'];
const WEAR = {
    bow: { name: 'Nơ xinh', group: 'bow', colors: COLORS },
    hat: { name: 'Mũ tiệc', group: 'head', colors: [] },
    beret: { name: 'Mũ nồi', group: 'head', colors: COLORS },
    berry: { name: 'Mũ dâu tây', group: 'head', colors: [] },
    wreath: { name: 'Vòng hoa', group: 'head', colors: [] },
    sprout: { name: 'Mầm cây', group: 'head', colors: [] },
    santa: { name: 'Mũ Noel', group: 'head', colors: [] },
    phones: { name: 'Tai nghe', group: 'head', colors: COLORS },
    glasses: { name: 'Kính tròn', group: 'face', colors: [] },
    hearts: { name: 'Kính trái tim', group: 'face', colors: COLORS },
    collar: { name: 'Vòng cổ chuông', group: 'neck', colors: ['do', 'xanh', 'hong', 'vang', 'tim', 'la'] },
    scarf: { name: 'Khăn len', group: 'neck', colors: COLORS },
    bowtie: { name: 'Nơ cổ', group: 'neck', colors: COLORS },
    cape: { name: 'Áo choàng', group: 'back', colors: COLORS },
    balloon: { name: 'Bóng bay', group: 'hand', colors: COLORS }
};
const SHOP = [
    { id: 'dog', name: 'Cún con', price: 100, pet: 'dog', note: 'Một bé cún để nuôi chung' },
    { id: 'cat', name: 'Mèo con', price: 100, pet: 'cat', note: 'Một bé mèo để nuôi chung' },
    { id: 'rabbit', name: 'Thỏ con', price: 100, pet: 'rabbit', note: 'Một bé thỏ tai dài để nuôi chung' },
    { id: 'hamster', name: 'Hamster', price: 200, pet: 'hamster', note: 'Bé chuột má phính, hay giấu hạt trong má' },
    { id: 'fox', name: 'Cáo nhỏ', price: 350, pet: 'fox', note: 'Bé cáo đuôi bông xù, tinh nghịch' },
    { id: 'penguin', name: 'Chim cánh cụt', price: 500, pet: 'penguin', note: 'Bé đi lạch bạch, mê cá' },
    { id: 'panda', name: 'Gấu trúc', price: 800, pet: 'panda', note: 'Bé hiếm, mê ăn tre' },
    { id: 'capybara', name: 'Capybara', price: 1500, pet: 'capybara', note: 'Bé đắt nhất shop, chill nhất hệ mặt trời, đội cam trên đầu' },
    { id: 'food', name: 'Túi thức ăn', price: 20, give: { food: 5 }, note: '5 bữa ăn, cho bé no bụng' },
    { id: 'treat', name: 'Bánh thưởng', price: 10, give: { treats: 1 }, note: 'Bé vui hơn hẳn và lớn nhanh' },
    { id: 'bow', name: 'Nơ xinh', price: 30, wear: 'bow', note: 'Cài lên đầu bé, chọn màu nơ' },
    { id: 'hat', name: 'Mũ tiệc', price: 40, wear: 'hat', note: 'Mũ chóp sọc cho bé đi tiệc' },
    { id: 'glasses', name: 'Kính tròn', price: 35, wear: 'glasses', note: 'Bé đeo kính trông rất trí thức' },
    { id: 'collar', name: 'Vòng cổ chuông', price: 25, wear: 'collar', note: 'Vòng cổ có chuông leng keng' },
    { id: 'sprout', name: 'Mầm cây', price: 25, wear: 'sprout', note: 'Mầm non mọc trên đầu, lắc lư theo bé' },
    { id: 'bowtie', name: 'Nơ cổ chấm bi', price: 30, wear: 'bowtie', note: 'Lịch sự như sắp đi dự tiệc' },
    { id: 'beret', name: 'Mũ nồi', price: 45, wear: 'beret', note: 'Bé hoá hoạ sĩ, hợp với bảng Vẽ chung' },
    { id: 'hearts', name: 'Kính trái tim', price: 45, wear: 'hearts', note: 'Nhìn đâu cũng thấy yêu' },
    { id: 'scarf', name: 'Khăn len', price: 50, wear: 'scarf', note: 'Ấm cổ những ngày lạnh' },
    { id: 'santa', name: 'Mũ Noel', price: 50, wear: 'santa', note: 'Đội đi chơi Giáng sinh 🎄' },
    { id: 'wreath', name: 'Vòng hoa', price: 60, wear: 'wreath', note: 'Vòng hoa kết đủ màu' },
    { id: 'berry', name: 'Mũ dâu tây', price: 60, wear: 'berry', note: 'Bé biến thành trái dâu chín mọng' },
    { id: 'balloon', name: 'Bóng bay trái tim', price: 60, wear: 'balloon', note: 'Bé cầm bóng đi khắp sân' },
    { id: 'phones', name: 'Tai nghe', price: 80, wear: 'phones', note: 'Cho bé nghe nhạc cùng cả phòng' },
    { id: 'cape', name: 'Áo choàng', price: 90, wear: 'cape', note: 'Siêu nhân nhí ra sân' },
    // Hạt hoa: mua là gieo luôn vào vườn hoa
    ...Object.entries(flowersLib.FLOWER_KINDS).map(([kind, f]) => ({
        id: `seed-${kind}`, name: `Hạt ${f.name.toLowerCase()}`, price: f.price, flower: kind,
        note: `Tưới ${f.waters} lần là nở, hái được ${f.reward} xu (lãi ${f.reward-f.price}, tối đa 20 xu/ngày)`
    }))
];
// gift: xu tặng mỗi người chăm bé khi bé lên cấp. Ngoại hình từng cấp vẽ trong public/pet-art.js
const LEVELS = [
    { at: 0, name: 'Sơ sinh', gift: 0, perk: 'Bé xíu, ngậm ti giả' },
    { at: 25, name: 'Bé con', gift: 5, perk: 'Bỏ ti giả, đầu vẫn to' },
    { at: 60, name: 'Nhỡ nhỡ', gift: 10, perk: 'Lớn hơn một khúc' },
    { at: 110, name: 'Thiếu niên', gift: 15, perk: 'Sắp lớn hẳn rồi' },
    { at: 180, name: 'Trưởng thành', gift: 20, perk: 'Lớn hết cỡ' },
    { at: 350, name: 'Lanh lợi', gift: 30, perk: 'Lấp lánh, biết nhặt xu khi chơi' },
    { at: 600, name: 'Ngôi sao', gift: 50, perk: 'Sao vàng bay quanh, nhặt 2 xu' },
    { at: 1000, name: 'Quý tộc', gift: 80, perk: 'Đội vương miện, nhặt 3 xu' },
    { at: 1600, name: 'Thiên thần', gift: 120, perk: 'Mọc cánh, nhặt 4 xu' },
    { at: 2500, name: 'Huyền thoại', gift: 200, perk: 'Hào quang rực rỡ, nhặt 5 xu' }
];
const ADULT = LEVELS.findIndex(l => l.name === 'Trưởng thành');
const STAR_XP = 500;            // Huyền thoại rồi thì cứ 500 điểm được thêm một sao, không có điểm dừng
const STAR_GIFT = 5;
const starsOf = xp => Math.max(0, Math.floor((xp - LEVELS[LEVELS.length - 1].at) / STAR_XP));

const clamp = n => Math.max(0, Math.min(100, Math.round(n)));
const wallet = (garden, username) => {
    garden.wallets[username] ||= { coins: 0, food: 0, treats: 0 };
    return garden.wallets[username];
};
// No bụng giảm 4 điểm/giờ (khoảng 1 ngày là đói), vui vẻ giảm 2 điểm/giờ
const fullnessOf = (pet, time) => clamp(pet.full - ((time - pet.fullAt) / HOUR) * 4);
const happinessOf = (pet, time) => clamp(pet.happy - ((time - pet.happyAt) / HOUR) * 2);

function harvestReady(garden) {
    return garden.growth >= FRUIT_AT;
}

// Ai bấm cũng được, xu chia cho mọi người đã góp công tưới từ lần thu hoạch trước
function harvest(garden, time = Date.now(), multiplier = 1) {
    if (!harvestReady(garden)) return { error: 'Cây chưa có trái để hái, tưới thêm nhé 🌱' };
    const rewards = {};
    for (const [username, count] of Object.entries(garden.cycle)) {
        if (!count) continue;
        rewards[username] = (HARVEST_BONUS + COINS_PER_WATER * count) * multiplier;
        wallet(garden, username).coins += rewards[username];
    }
    garden.cycle = {};
    garden.growth = FRUIT_AT - REGROW;
    garden.harvests++;
    garden.lastHarvest = time;
    return { rewards };
}

function cleanName(raw, fallback) {
    const name = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16) : '';
    return name || fallback;
}

// options: { name, color } khi mua thú cưng; { petId, color } khi mua đồ cho bé
function buy(garden, username, itemId, options = {}, time = Date.now()) {
    const item = SHOP.find(i => i.id === itemId);
    if (!item) return { error: 'Không có món này trong shop' };
    const w = wallet(garden, username);
    if (w.coins < item.price) return { error: `Chưa đủ xu, cần ${item.price} xu 🪙` };
    let pet = null;
    let flower = null;
    if (item.flower) {
        const planted = flowersLib.plant(garden, username, item.flower, time);
        if (planted.error) return planted;
        flower = planted.flower;
    } else if (item.wear) {
        pet = findPet(garden, options.petId);
        if (!pet) return { error: 'Chọn một bé để mặc đồ nhé' };
        const colors = WEAR[item.wear].colors;
        const color = colors.length ? (colors.includes(options.color) ? options.color : colors[0]) : true;
        pet.owned ||= {};
        if (pet.owned[item.wear] === color) return { error: `${pet.name} có món này rồi` };
        pet.owned[item.wear] = color;
        putOn(pet, item.wear);          // mua xong mặc luôn
    } else if (item.pet) {
        if (garden.pets.length >= MAX_PETS) return { error: `Nhà chỉ nuôi được ${MAX_PETS} bé thôi` };
        const kind = PET_KINDS[item.pet];
        pet = {
            id: crypto.randomBytes(6).toString('hex'),
            kind: item.pet,
            color: kind.colors.includes(options.color) ? options.color : kind.colors[0],
            name: cleanName(options.name, kind.defaultName),
            owner: username,
            born: time,
            xp: 0,
            full: 80, fullAt: time,
            happy: 90, happyAt: time,
            played: {}
        };
        garden.pets.push(pet);
    }
    w.coins -= item.price;
    for (const [key, n] of Object.entries(item.give || {})) w[key] = (w[key] || 0) + n;
    return { item, pet, flower };
}

function findPet(garden, id) {
    return garden.pets.find(p => p.id === id) || null;
}

// Admin tặng xu / thức ăn / bánh để thử. Mỗi loại tối đa 10.000 một lần.
const ADMIN_MAX = 10000;
function adminGive(garden, username, amounts = {}) {
    const gift = {};
    for (const key of ['coins', 'food', 'treats']) {
        const n = Math.floor(Number(amounts[key]));
        if (Number.isFinite(n) && n > 0) gift[key] = Math.min(n, ADMIN_MAX);
    }
    if (!Object.keys(gift).length) return { error: 'Nhập số xu, thức ăn hoặc bánh muốn tặng' };
    const w = wallet(garden, username);
    for (const [key, n] of Object.entries(gift)) w[key] = (w[key] || 0) + n;
    return { gift };
}

// Admin thu lại xu / thức ăn / bánh (không xuống dưới 0)
function adminTake(garden, username, amounts = {}) {
    const want = {};
    for (const key of ['coins', 'food', 'treats']) {
        const n = Math.floor(Number(amounts[key]));
        if (Number.isFinite(n) && n > 0) want[key] = Math.min(n, ADMIN_MAX);
    }
    if (!Object.keys(want).length) return { error: 'Nhập số xu, thức ăn hoặc bánh muốn thu lại' };
    const w = wallet(garden, username);
    const taken = {};
    for (const [key, n] of Object.entries(want)) {
        taken[key] = Math.min(n, w[key] || 0);
        w[key] = (w[key] || 0) - taken[key];
    }
    return { taken };
}

// Admin cho cây ra trái ngay để thử thu hoạch
function adminRipen(garden) {
    if (harvestReady(garden)) return { error: 'Cây đang có trái rồi' };
    garden.growth = FRUIT_AT;
    return {};
}

// Bé được chiều (cho nghe bài bé xin) thì vui hơn
function cheer(garden, petId, amount, time = Date.now()) {
    const pet = findPet(garden, petId);
    if (!pet) return null;
    pet.happy = clamp(happinessOf(pet, time) + amount);
    pet.happyAt = time;
    return pet;
}

// Mặc một món thì cất món khác cùng chỗ
function putOn(pet, slot) {
    const hidden = new Set(pet.hidden || []);
    for (const k of Object.keys(pet.owned || {})) if (WEAR[k]?.group === WEAR[slot].group) hidden.add(k);
    hidden.delete(slot);
    pet.hidden = [...hidden];
}

// Mặc / cởi một món bé đã có (ai cũng thay đồ cho bé được)
function wear(garden, petId, slot, on) {
    const pet = findPet(garden, petId);
    if (!pet) return { error: 'Không tìm thấy bé này' };
    if (!Object.hasOwn(WEAR, slot) || !Object.hasOwn(pet.owned || {}, slot)) return { error: 'Bé chưa có món này' };
    if (on) putOn(pet, slot);
    else pet.hidden = [...new Set([...(pet.hidden || []), slot])];
    return { pet };
}

// Các món đang mặc: { bow: 'hong', hat: true, ... }
function wearing(pet) {
    const hidden = new Set(pet.hidden || []);
    return Object.fromEntries(Object.entries(pet.owned || {}).filter(([slot]) => Object.hasOwn(WEAR, slot) && !hidden.has(slot)));
}

// Các bé thân nhau dần khi hai người cùng ở trong phòng
const BONDS = [
    { at: 0, name: 'Mới quen' },
    { at: 30 * 60, name: 'Bạn mới' },
    { at: 3 * 3600, name: 'Bạn thân' },
    { at: 10 * 3600, name: 'Thân thiết' },
    { at: 30 * 3600, name: 'Tri kỷ' }
];
const bondKey = (a, b) => [a.id, b.id].sort().join('|');
const bondLevel = seconds => BONDS.findLastIndex(l => seconds >= l.at);
const pairsOf = pets => pets.flatMap((a, i) => pets.slice(i + 1).map(b => [a, b]));

// Cộng thêm thời gian cho mọi cặp, trả về những cặp vừa thân hơn một bậc
function growBonds(garden, seconds) {
    const closer = [];
    for (const [a, b] of pairsOf(garden.pets)) {
        const key = bondKey(a, b);
        const before = garden.bonds[key] || 0;
        garden.bonds[key] = before + seconds;
        const level = bondLevel(garden.bonds[key]);
        if (level > bondLevel(before)) closer.push({ a: a.name, b: b.name, name: BONDS[level].name });
    }
    return closer;
}

function viewBonds(garden) {
    return pairsOf(garden.pets).map(([a, b]) => {
        const seconds = garden.bonds[bondKey(a, b)] || 0;
        const level = bondLevel(seconds);
        const next = BONDS[level + 1];
        return {
            pets: [a.id, b.id], level, name: BONDS[level].name, minutes: Math.floor(seconds / 60),
            progress: next ? (seconds - BONDS[level].at) / (next.at - BONDS[level].at) : 1,
            next: next ? { name: next.name, minutes: Math.ceil((next.at - seconds) / 60) } : null
        };
    });
}

// action: 'feed' | 'treat' | 'play'
function care(garden, username, petId, action, time = Date.now(), multiplier = 1) {
    const pet = findPet(garden, petId);
    if (!pet) return { error: 'Không tìm thấy bé này' };
    const w = wallet(garden, username);
    const xpBefore = pet.xp;
    const levelBefore = levelOf(xpBefore);
    let found = 0;
    if (action === 'feed') {
        if (w.food < 1) return { error: 'Hết thức ăn rồi, ghé Shop mua thêm nhé 🛍️' };
        if (fullnessOf(pet, time) >= 90) return { error: `${pet.name} no căng bụng rồi 😋` };
        w.food--;
        pet.full = 100; pet.fullAt = time;
        pet.xp += 10 * (garden.world?.pet ? 5 : 1);
    } else if (action === 'treat') {
        if (w.treats < 1) return { error: 'Hết bánh thưởng rồi, ghé Shop mua thêm nhé 🛍️' };
        w.treats--;
        pet.happy = clamp(happinessOf(pet, time) + 40); pet.happyAt = time;
        pet.xp += 8 * (garden.world?.pet ? 5 : 1);
    } else if (action === 'play') {
        const last = pet.played[username] || 0;
        if (time - last < PLAY_COOLDOWN) {
            const mins = Math.ceil((PLAY_COOLDOWN - (time - last)) / 60000);
            return { error: `${pet.name} đang nghỉ mệt, ${mins} phút nữa chơi tiếp nhé` };
        }
        pet.played[username] = time;
        pet.happy = clamp(happinessOf(pet, time) + 25); pet.happyAt = time;
        pet.xp += 5 * (garden.world?.pet ? 5 : 1);
        if (w.playDay !== vnDate(time)) { w.playDay = vnDate(time); w.playCoins = 0; }
        found = Math.min(10 - w.playCoins, Math.max(0, levelBefore - ADULT));
        w.playCoins += found;        // bé cấp cao đi chơi nhặt được xu
        found *= multiplier;
        w.coins += found;
    } else {
        return { error: 'Không hiểu thao tác' };
    }
    const level = levelOf(pet.xp);
    const newStars = starsOf(pet.xp) - starsOf(xpBefore);
    let gift = newStars * STAR_GIFT;
    for (let i = levelBefore + 1; i <= level; i++) gift += LEVELS[i].gift;
    // Quà lên cấp chia cho cả nhà: chủ của bé và những ai từng chơi với bé
    gift *= multiplier;
    if (gift) for (const who of new Set([username, pet.owner, ...Object.keys(pet.played)])) wallet(garden, who).coins += gift;
    return { pet, grew: level > levelBefore, levelName: LEVELS[level].name, stars: newStars > 0 ? starsOf(pet.xp) : 0, gift, found };
}

// ---------- Bé thử nghiệm của Admin ----------
// Sống trong một "vườn" riêng chỉ nằm trong bộ nhớ: không lưu, không đụng xu, đồ ăn hay các bé thật
const MAX_TEST_PETS = 3;
const createLab = () => ({ pets: [], wallets: {}, bonds: {} });
const isLevel = level => Number.isInteger(level) && level >= 0 && level < LEVELS.length;

function addTestPet(lab, { kind, color, level } = {}, by = 'Admin', time = Date.now()) {
    if (!Object.hasOwn(PET_KINDS, kind)) return { error: 'Chọn loại bé muốn thả' };
    if (lab.pets.length >= MAX_TEST_PETS) return { error: `Thả tối đa ${MAX_TEST_PETS} bé thử thôi, cất bớt nhé` };
    const { colors, defaultName } = PET_KINDS[kind];
    const pet = {
        id: `thu-${crypto.randomBytes(6).toString('hex')}`,
        kind, by,
        color: colors.includes(color) ? color : colors[0],
        name: `${defaultName} thử`,
        owner: '',
        born: time,
        xp: LEVELS[isLevel(level) ? level : LEVELS.length - 1].at,
        full: 80, fullAt: time, happy: 90, happyAt: time,
        played: {},
        owned: Object.fromEntries(Object.entries(WEAR).map(([slot, w]) => [slot, w.colors[0] || true])),
        hidden: Object.keys(WEAR)
    };
    lab.pets.push(pet);
    return { pet };
}
function setTestLevel(lab, id, level) {
    const pet = findPet(lab, id);
    if (!pet || !isLevel(level)) return null;
    pet.xp = LEVELS[level].at;
    return pet;
}
// Thử thoải mái: đồ ăn không cạn, bé không no, không phải chờ giữa hai lần chơi
const isTest = (lab, id) => Boolean(findPet(lab, id));
function careTest(lab, petId, action, time = Date.now()) {
    const pet = findPet(lab, petId);
    if (!pet) return { error: 'Bé thử này đã được cất rồi' };
    lab.wallets = { thu: { coins: 0, food: 1, treats: 1 } };
    pet.played = {};
    if (action === 'feed') { pet.full = 40; pet.fullAt = time; }
    const result = care(lab, 'thu', petId, action, time);
    pet.played = {};
    return result;
}
// Vườn để hiển thị: các bé thật rồi tới các bé thử, bé thử thân sẵn với mọi bé để xem hết trò
function withTestPets(garden, lab) {
    if (!lab.pets.length) return garden;
    const pets = [...garden.pets, ...lab.pets];
    const bonds = { ...garden.bonds };
    for (const [a, b] of pairsOf(pets)) if (lab.pets.includes(b)) bonds[bondKey(a, b)] = BONDS[BONDS.length - 1].at;
    return { ...garden, pets, bonds };
}

function levelOf(xp) {
    let index = 0;
    LEVELS.forEach((l, i) => { if (xp >= l.at) index = i; });
    return index;
}

function moodOf(full, happy) {
    if (full < 25) return 'hungry';
    if (happy < 30) return 'sad';
    if (happy >= 70 && full >= 50) return 'happy';
    return 'ok';
}

function viewPets(garden, viewer, displayName = u => u, time = Date.now()) {
    const w = (viewer && garden.wallets[viewer]) || { coins: 0, food: 0, treats: 0 };
    return {
        harvestReady: harvestReady(garden),
        harvests: garden.harvests,
        nextHarvest: harvestReady(garden) ? 0 : FRUIT_AT - garden.growth,
        myShare: viewer ? HARVEST_BONUS + COINS_PER_WATER * (garden.cycle[viewer] || 0) : 0,
        myWaters: viewer ? garden.cycle[viewer] || 0 : 0,
        wallet: { coins: w.coins, food: w.food, treats: w.treats },
        playCoins: w.playDay === vnDate(time) ? w.playCoins : 0,
        flowerProfit: w.flowerDay === vnDate(time) ? w.flowerProfit : 0,
        shop: SHOP.map(({ id, name, price, pet, wear: slot, flower, note }) => ({
            id, name, price, note,
            pet: pet || null,
            wear: slot || null,
            group: slot ? WEAR[slot].group : null,
            flower: flower || null,
            colors: pet ? PET_KINDS[pet].colors : slot ? WEAR[slot].colors : []
        })),
        maxPets: MAX_PETS,
        petLevels: LEVELS,
        bonds: viewBonds(garden),
        flowers: flowersLib.viewFlowers(garden, displayName, time),
        maxFlowers: flowersLib.MAX_FLOWERS,
        pets: garden.pets.map(p => {
            const full = fullnessOf(p, time);
            const happy = happinessOf(p, time);
            const level = levelOf(p.xp);
            const stars = starsOf(p.xp);
            // Hết cấp thì đích tiếp theo là ngôi sao kế
            const from = LEVELS[level + 1] ? LEVELS[level].at : LEVELS[level].at + stars * STAR_XP;
            const next = LEVELS[level + 1] || { at: from + STAR_XP, name: `${stars + 1} sao`, gift: STAR_GIFT };
            const lastPlay = viewer ? p.played[viewer] || 0 : 0;
            return {
                id: p.id,
                kind: p.kind,
                color: p.color,
                name: p.name,
                owner: displayName(p.owner),
                days: Math.floor((time - p.born) / (24 * HOUR)),
                level,
                levelName: LEVELS[level].name,
                levelCount: LEVELS.length,
                stars,
                progress: (p.xp - from) / (next.at - from),
                next: { name: next.name, gift: next.gift, xp: next.at - p.xp },
                full,
                happy,
                mood: moodOf(full, happy),
                playIn: Math.max(0, PLAY_COOLDOWN - (time - lastPlay)),
                wear: wearing(p),
                owned: Object.keys(p.owned || {}).filter(slot => Object.hasOwn(WEAR, slot))
            };
        })
    };
}

module.exports = { createLab, addTestPet, setTestLevel, careTest, isTest, withTestPets, growBonds, viewBonds, harvest, harvestReady, buy, care, cheer, wear, adminGive, adminTake, adminRipen, ADMIN_MAX, viewPets, SHOP, PET_KINDS, WEAR, LEVELS, STAR_XP, FRUIT_AT, REGROW, MAX_PETS };
