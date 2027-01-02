// Vườn hoa chung: mua hạt trong Shop là gieo luôn, ai cũng tưới được,
// tưới đủ thì hoa nở, hái hoa thì người gieo nhận xu (nhiều hơn tiền hạt).
// Dữ liệu nằm trong khối "garden": garden.flowers = [{ id, kind, owner, planted, waters, wateredAt }]
const crypto = require('crypto');

const { vnDate } = require('./garden');
const LEGACY = { daisy:60, sunflower:110, tulip:180, rose:280, lotus:480 };
const LIMIT = 20;
function payout(f, wallet, time) {
    const kind = FLOWER_KINDS[f.kind];
    if (!f.contract) return { reward: LEGACY[f.kind], profit:0, wait:false };
    const profit = f.contract-kind.price;
    const used = wallet?.flowerDay === vnDate(time) ? wallet.flowerProfit : 0;
    return { reward:f.contract, profit, wait:used+profit>LIMIT };
}
const FLOWER_KINDS = {
    daisy: { name: 'Cúc hoạ mi', price: 30, reward: 34, waters: 3 },
    sunflower: { name: 'Hướng dương', price: 50, reward: 56, waters: 4 },
    tulip: { name: 'Tulip', price: 80, reward: 90, waters: 4 },
    rose: { name: 'Hoa hồng', price: 120, reward: 132, waters: 5 },
    lotus: { name: 'Hoa sen', price: 200, reward: 220, waters: 6 }
};
const MAX_FLOWERS = 8;
const WATER_COOLDOWN = 2 * 3600 * 1000;      // mỗi chậu tưới 2 tiếng một lần (ai tưới cũng tính)
// Giai đoạn theo phần trăm số lần tưới: 0 hạt, 1 nảy mầm, 2 có nụ, 3 nở
const STAGE_NAMES = ['Hạt mới gieo', 'Nảy mầm', 'Có nụ', 'Nở rồi'];

function stageOf(flower) {
    const need = FLOWER_KINDS[flower.kind].waters;
    if (flower.waters >= need) return 3;
    if (flower.waters >= Math.ceil(need / 2)) return 2;
    if (flower.waters >= 1) return 1;
    return 0;
}

function plant(garden, username, kind, time = Date.now()) {
    garden.flowers ||= [];
    if (!Object.hasOwn(FLOWER_KINDS, kind)) return { error: 'Không có loại hoa này' };
    if (garden.flowers.length >= MAX_FLOWERS) return { error: `Vườn hoa chỉ có ${MAX_FLOWERS} chậu thôi, hái bớt hoa đã nở nhé` };
    const flower = { id: crypto.randomBytes(6).toString('hex'), kind, contract: FLOWER_KINDS[kind].reward, owner: username, planted: time, waters: 0, wateredAt: 0 };
    garden.flowers.push(flower);
    return { flower };
}

const findFlower = (garden, id) => (garden.flowers || []).find(f => f.id === id) || null;

function water(garden, id, time = Date.now()) {
    const flower = findFlower(garden, id);
    if (!flower) return { error: 'Không tìm thấy chậu hoa này' };
    const name = FLOWER_KINDS[flower.kind].name;
    if (stageOf(flower) === 3) return { error: `${name} nở rồi, hái thôi 💐` };
    const wait = WATER_COOLDOWN / (garden.world?.plant ? 10 : 1) - (time - flower.wateredAt);
    if (wait > 0) return { error: `Chậu ${name} vừa được tưới, ${Math.ceil(wait / 60000)} phút nữa tưới tiếp nhé` };
    const before = stageOf(flower);
    flower.waters++;
    flower.wateredAt = time;
    return { flower, bloomed: stageOf(flower) === 3, grew: stageOf(flower) > before };
}

// Ai hái cũng được, xu về người đã gieo hạt
function pick(garden, id, time = Date.now()) {
    const flower = findFlower(garden, id);
    if (!flower) return { error: 'Không tìm thấy chậu hoa này' };
    if (stageOf(flower) < 3) return { error: 'Hoa chưa nở, tưới thêm nhé 💧' };
    const {reward,profit,wait} = payout(flower,garden.wallets[flower.owner],time);
    if (wait) return {error:'Lãi hoa tối đa 20 xu/người/ngày. Chậu vẫn giữ nguyên, mai hái nhé.'};
    garden.wallets[flower.owner] ||= { coins: 0, food: 0, treats: 0 };
    const w = garden.wallets[flower.owner];
    w.coins += reward;
    if (profit) {
        w.flowerProfit = (w.flowerDay === vnDate(time) ? w.flowerProfit : 0) + profit;
        w.flowerDay = vnDate(time);
    }
    garden.flowers = garden.flowers.filter(f => f !== flower);
    return { flower, reward, owner: flower.owner };
}

function viewFlowers(garden, displayName = u => u, time = Date.now()) {
    return (garden.flowers || []).map(f => {
        const kind = FLOWER_KINDS[f.kind];
        const stage = stageOf(f);
        const {reward,wait} = payout(f,garden.wallets?.[f.owner],time);
        return {
            id: f.id,
            kind: f.kind,
            name: kind.name,
            owner: displayName(f.owner),
            stage,
            stageName: STAGE_NAMES[stage],
            waters: f.waters,
            need: kind.waters,
            reward, wait,
            waterIn: stage === 3 ? 0 : Math.max(0, WATER_COOLDOWN / (garden.world?.plant ? 10 : 1) - (time - f.wateredAt))
        };
    });
}

module.exports = { FLOWER_KINDS, MAX_FLOWERS, WATER_COOLDOWN, plant, water, pick, viewFlowers, stageOf };
