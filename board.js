// Bảng vẽ chung: danh sách nét, toạ độ 0–1000 nên màn hình cỡ nào cũng khớp.
const MAX_NUMBERS = 120000;     // tổng số toạ độ cả bảng (mỗi điểm 2 số)
const MAX_STROKE = 4000;        // một nét dài hơn thì máy vẽ tự tách sang nét mới
const MAX_BATCH = 600;
const SIZE = 1000;

const cleanPoints = raw => (Array.isArray(raw) && raw.length >= 2 && raw.length <= MAX_BATCH && raw.length % 2 === 0
    && raw.every(n => Number.isFinite(n))
    ? raw.map(n => Math.round(Math.max(0, Math.min(SIZE, n)) * 10) / 10) : null);

function createBoard(saved) {
    let strokes = Array.isArray(saved?.strokes) ? saved.strokes : [];
    let backup = [];            // nét trước khi dọn bảng, để lỡ tay còn lấy lại được
    const count = list => list.reduce((sum, s) => sum + s.p.length, 0);
    let total = count(strokes);
    const publicStroke = ({ id, c, w, p, bands }) => ({ id, c, w, p, ...(bands ? {bands:true} : {}) });

    return {
        // Trả về nét đã làm sạch, null nếu không hợp lệ, hoặc { error }
        start(by, raw) {
            const p = cleanPoints(raw?.p);
            const id = raw?.id;
            if (!p || typeof id !== 'string' || !/^[\w-]{6,40}$/.test(id) || strokes.some(s => s.id === id)) return null;
            if (typeof raw.c !== 'string' || !/^#[0-9a-f]{6}$/i.test(raw.c)) return null;
            if (total + p.length > MAX_NUMBERS) return { error: 'Bảng vẽ đầy rồi, lưu lại rồi dọn bảng để vẽ tiếp nhé 🎨' };
            const stroke = { id, by, c: raw.c.toLowerCase(), w: Math.max(1, Math.min(120, Number(raw.w) || 6)), p };
            if (raw.auto === true && typeof raw.group === 'string' && /^[a-f0-9]{18}$/.test(raw.group)) stroke.group = raw.group;
            // Mỗi nhóm bốn số là hai góc của một dải màu ngang.
            if (raw.bands) {
                if (p.length % 4) return null;
                for (let i=0; i<p.length; i+=4) {
                    if (p[i+2]<=p[i] || p[i+3]<=p[i+1] || p[i+3]-p[i+1]>17) return null;
                }
                stroke.bands=true;
            }
            strokes.push(stroke);
            total += p.length;
            if (backup.length) backup = [];         // đã vẽ bức mới thì thôi giữ bức cũ
            return publicStroke(stroke);
        },
        // Nối thêm điểm vào nét của chính mình
        extend(by, raw) {
            const p = cleanPoints(raw?.p);
            const stroke = p && strokes.findLast(s => s.id === raw.id && s.by === by);
            if (!stroke || stroke.bands || stroke.p.length + p.length > MAX_STROKE || total + p.length > MAX_NUMBERS) return null;
            stroke.p.push(...p);
            total += p.length;
            return { id: stroke.id, p };
        },
        undo(by, group) {
            const i = strokes.findLastIndex(s => s.by === by && (!group || s.group === group));
            if (i === -1) return null;
            const batch = strokes[i].group;
            if (batch) {
                const ids = [];
                strokes = strokes.filter(s => {
                    if (s.by !== by || s.group !== batch) return true;
                    ids.push(s.id);
                    total -= s.p.length;
                    return false;
                });
                return ids;
            }
            const [gone] = strokes.splice(i, 1);
            total -= gone.p.length;
            return gone.id;
        },
        remove(id) {
            const index = strokes.findIndex(s => s.id === id);
            if (index < 0) return null;
            const [data] = strokes.splice(index, 1);
            total -= data.p.length;
            return { index, data };
        },
        insert({ index, data }) {
            if (strokes.some(s => s.id === data.id) || total + data.p.length > MAX_NUMBERS) return false;
            strokes.splice(index, 0, data);
            total += data.p.length;
            return true;
        },
        load(snapshot) {
            strokes = structuredClone(snapshot.strokes);
            total = count(strokes);
            backup = [];
        },
        clear() {
            if (!strokes.length) return false;
            backup = strokes;
            strokes = [];
            total = 0;
            return true;
        },
        restore() {
            if (strokes.length || !backup.length) return false;
            strokes = backup;
            backup = [];
            total = count(strokes);
            return true;
        },
        view: () => ({ strokes: strokes.map(publicStroke), canRestore: !strokes.length && backup.length > 0 }),
        snapshot: () => ({ strokes })
    };
}

module.exports = { createBoard, MAX_NUMBERS, MAX_STROKE };
