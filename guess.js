// Vẽ đoán: lần lượt mỗi người chọn một từ rồi vẽ, người còn lại gõ đoán.
// Chỉ có logic thuần, không đụng socket, để kiểm thử dễ.

const PICK_MS = 15000;
const DRAW_MS = 90000;
const REVEAL_MS = 6000;
const AWAY_MS = 12000;          // rời bảng vẽ quá chừng này mới tính là bỏ cuộc (điện thoại hay rớt mạng)
const ROUND_CHOICES = [2, 3, 5];

const WORDS = `con mèo, con chó, con gà, con vịt, con heo, con bò, con trâu, con ngựa, con thỏ, con chuột, con voi, con hổ, con khỉ, con rắn, con rùa, con ếch, con cua, con tôm, con mực, con bạch tuộc, cá mập, cá voi, cá vàng, con ốc sên, con bướm, con ong, con kiến, con nhện, con muỗi, chuồn chuồn, con dơi, con cú, chim cánh cụt, hươu cao cổ, con sóc, con nhím, gấu trúc, cá sấu, khủng long, con rồng, kỳ lân, chuột hamster, con công, con lạc đà,
phở, bánh mì, bánh chưng, bún bò, cơm tấm, trà sữa, trà đá, cà phê, kem ốc quế, bánh sinh nhật, trứng chiên, mì tôm, xúc xích, pizza, gà rán, khoai tây chiên, kẹo mút, bánh bao, bánh xèo, lẩu, gỏi cuốn, sầu riêng, dưa hấu, quả chuối, quả táo, quả nho, dâu tây, quả ớt, củ cà rốt, bắp ngô, củ hành, quả dừa, thanh long, quả chanh,
cái ghế, cái bàn, cái giường, cái tủ lạnh, máy giặt, tivi, điện thoại, máy tính, bàn phím, tai nghe, cái loa, đàn guitar, đàn piano, cái trống, micro, máy ảnh, đồng hồ, cái ô, cái quạt, bóng đèn, cây nến, cái chổi, cái kéo, cái búa, chìa khóa, ổ khóa, bàn chải đánh răng, cái gương, cái lược, cái gối, cái chảo, cái thìa, cái nĩa, ấm trà, bình hoa, quyển sách, bút chì, cục tẩy, cái thước, ba lô, va li, thùng rác, cái thang,
áo dài, nón lá, đôi giày, đôi dép, đôi tất, cái mũ, kính râm, cái váy, quần đùi, găng tay, khăn quàng cổ, nhẫn cưới, vương miện, cà vạt, son môi,
xe máy, xe đạp, ô tô, xe buýt, tàu hỏa, máy bay, trực thăng, tên lửa, thuyền buồm, tàu ngầm, xe cứu thương, máy xúc, khinh khí cầu, đèn giao thông, cột điện, cây cầu, trạm xăng,
mặt trời, mặt trăng, ngôi sao, đám mây, cầu vồng, tia sét, cơn mưa, người tuyết, núi lửa, thác nước, bãi biển, hòn đảo, sa mạc, lâu đài, ngôi nhà, cái lều, kim tự tháp, tháp Eiffel, chùa một cột, cánh đồng, trái đất, người ngoài hành tinh, đĩa bay,
hoa hồng, hoa mai, hoa sen, hướng dương, xương rồng, cây thông, cây tre, cây nấm, cỏ bốn lá,
kính thiên văn, con mắt, cái mũi, bàn tay, bàn chân, cái răng, bộ râu, bộ xương, mái tóc dài,
bác sĩ, cảnh sát, đầu bếp, ca sĩ, cô giáo, lính cứu hỏa, cướp biển, công chúa, siêu nhân, phù thủy, con ma, nàng tiên cá, ông già Noel, tuần lộc, chú hề, ninja, em bé, cô dâu, ông bụt, thiên thần, robot,
đi ngủ, tắm mưa, câu cá, đá bóng, bơi lội, nhảy dây, thả diều, nấu ăn, đập tay, nhảy dây đôi, đi bộ, tặng quà, hát karaoke, chụp ảnh tự sướng, trốn tìm, cắm trại, đánh răng, leo núi, trượt tuyết, chơi game, khóc nhè, ngáp, ngủ gật, gội đầu, đấm lưng, bắt tay, kéo co,
bao lì xì, pháo hoa, đèn lồng, múa lân, mâm ngũ quả, bánh trung thu, hộp quà, thiệp mời, bóng bay, diều giấy, gấu bông, búp bê, con xúc xắc, bộ bài, cờ vua, rubik, quả bóng rổ, cúp vàng, kho báu, bản đồ, quả bom, thanh kiếm, cung tên, cây đũa thần, đồng tiền, lá thư, cái bẫy chuột, wifi`
    .split(',').map(w => w.trim().normalize('NFC')).filter(Boolean);

const letters = text => String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const PREFIXES = new Set(['con', 'cai', 'qua', 'trai', 'cay', 'chiec', 'cu', 'doi', 'quyen', 'nguoi']);
// Không cần dấu, không cần "con", "cái", "quả"... ở đầu
function answerKey(text) {
    const parts = letters(text);
    if (parts.length > 1 && PREFIXES.has(parts[0])) parts.shift();
    return parts.join('');
}

// Sai đúng một chữ (thiếu, thừa hoặc nhầm)
function almost(a, b) {
    if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    const rest = (x, y) => x === y;
    return rest(a.slice(i + 1), b.slice(i + 1)) || rest(a.slice(i + 1), b.slice(i)) || rest(a.slice(i), b.slice(i + 1));
}

function shuffled(list, random) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

// people = [{ key, name }], key chỉ dùng trong server
function createGuess(people, rounds, { now = Date.now, random = Math.random, seen = [] } = {}) {
    const players = people.map(p => ({ key: p.key, name: p.name, score: 0, gained: 0, guessed: false, awaySince: null }));
    const fresh = shuffled(WORDS.filter(w => !seen.includes(w)), random);
    const deck = [...fresh, ...shuffled(WORDS.filter(w => seen.includes(w)), random)];
    let phase, round = 1, turn = 0, choices = [], word = null, hidden = [], hints = 0, endsAt = 0;
    const used = [];
    const total = ROUND_CHOICES.includes(rounds) ? rounds : 3;
    const drawer = () => players[turn];
    const gone = p => p.awaySince !== null && now() - p.awaySince >= AWAY_MS;
    const guessers = () => players.filter(p => p !== drawer() && !gone(p));

    function beginTurn() {
        for (const p of players) { p.gained = 0; p.guessed = false; }
        phase = 'pick';
        word = null;
        hints = 0;
        choices = deck.splice(0, 3);
        deck.push(...choices);                  // hết từ mới thì quay vòng lại
        endsAt = now() + PICK_MS;
    }
    function nextTurn() {
        do {
            turn++;
            if (turn >= players.length) { turn = 0; round++; }
            if (round > total) return finish();
        } while (gone(players[turn]));
        beginTurn();
    }
    function finish() {
        phase = 'end';
        round = Math.min(round, total);
        endsAt = 0;
    }
    function reveal() {
        phase = 'reveal';
        endsAt = now() + REVEAL_MS;
    }
    function choose(index) {
        word = choices[index];
        used.push(word);
        hidden = shuffled([...word].map((c, i) => (/[\p{L}\p{N}]/u.test(c) ? i : -1)).filter(i => i >= 0), random);
        phase = 'draw';
        endsAt = now() + DRAW_MS;
    }
    const checkAll = () => { const left = guessers(); if (left.length && left.every(p => p.guessed)) reveal(); };
    beginTurn();

    return {
        get phase() { return phase; },
        used,
        join(key, name) {
            const known = players.find(p => p.key === key);
            if (known) { known.name = name; known.awaySince = null; }
            else players.push({ key, name, score: 0, gained: 0, guessed: false, awaySince: null });
        },
        canDraw: key => phase === 'draw' && drawer().key === key,
        pick(key, index) {
            if (phase !== 'pick' || drawer().key !== key || !choices[index]) return false;
            choose(index);
            return true;
        },
        // 'right' | 'close' | 'wrong', null nếu không được đoán lúc này
        guess(key, text) {
            const me = players.find(p => p.key === key);
            if (phase !== 'draw' || !me || me === drawer() || me.guessed) return null;
            const mine = answerKey(text), answer = answerKey(word);
            if (mine !== answer && letters(text).join('') !== letters(word).join('')) return almost(mine, answer) ? 'close' : 'wrong';
            const points = 20 + Math.round(80 * Math.max(0, endsAt - now()) / DRAW_MS);
            const bonus = Math.round(points / 2 / Math.max(1, guessers().length));
            me.guessed = true;
            me.gained = points;
            me.score += points;
            drawer().gained += bonus;
            drawer().score += bonus;
            checkAll();
            return 'right';
        },
        // Gọi đều đặn; trả về true nếu có gì đổi cần gửi lại cho mọi người
        tick(present) {
            if (phase === 'end') return false;
            for (const p of players) {
                if (present.has(p.key)) p.awaySince = null;
                else p.awaySince ??= now();
            }
            if (players.filter(p => !gone(p)).length < 2) { finish(); return true; }
            const late = now() >= endsAt;
            if (phase === 'reveal') { if (late) nextTurn(); return late; }
            if (gone(drawer())) { if (word) reveal(); else nextTurn(); return true; }
            if (phase === 'pick') { if (late) choose(Math.floor(random() * choices.length)); return late; }
            if (late) { reveal(); return true; }
            checkAll();
            if (phase !== 'draw') return true;
            const part = (endsAt - now()) / DRAW_MS;
            const want = Math.min(part <= 0.25 ? 2 : part <= 0.5 ? 1 : 0, Math.floor(hidden.length / 3));
            if (want === hints) return false;
            hints = want;
            return true;
        },
        view(key) {
            const me = players.find(p => p.key === key);
            const mine = drawer().key === key;
            const knows = phase === 'reveal' || phase === 'end' || (phase === 'draw' && (mine || me?.guessed));
            const shown = new Set(hidden.slice(0, hints));
            return {
                phase, round, rounds: total, left: Math.max(0, endsAt - now()),
                drawer: drawer().name, mine, guessed: Boolean(me?.guessed),
                choices: phase === 'pick' && mine ? choices : null,
                word: knows ? word : null,
                mask: phase === 'draw' ? [...word].map((c, i) => (hidden.includes(i) && !shown.has(i) ? '_' : c)).join('') : null,
                players: players.map(p => ({ name: p.name, score: p.score, gained: p.gained, guessed: p.guessed, drawing: p === drawer(), me: p.key === key, away: gone(p) }))
            };
        }
    };
}

module.exports = { createGuess, answerKey, WORDS, PICK_MS, DRAW_MS, REVEAL_MS, AWAY_MS };
