// Logic phòng nghe: hàng đợi, bài đang phát, lặp danh sách.
// Không phụ thuộc thư viện nào để dễ kiểm thử.

const MAX_QUEUE = 200;
const MAX_RECENT = 30;
const FADE_SECONDS = 1.5;       // chuyển bài giữa chừng: chừa chừng này để máy hạ nhỏ bài cũ

const publicItem = ({ by, ...item }) => item;

const RoomTheme = require('./public/room-theme');

class Room {
    constructor(now = Date.now) {
        this.now = now;
        this.mode = 'friends';
        this.theme = RoomTheme.restore();
        this.queue = [];
        this.current = null;
        this.loop = true;        // bài phát xong được đẩy xuống cuối hàng đợi
        this.playing = false;
        this.time = 0;
        this.updatedAt = now();
        this.turn = 0;           // mã lượt phát, tăng mỗi lần đổi bài
        this.nextUid = 1;
        this.recent = [];        // các bài vừa phát gần đây
    }

    position() {
        return this.playing ? this.time + (this.now() - this.updatedAt) / 1000 : this.time;
    }

    // `by` (tên đăng nhập của người thêm) chỉ dùng trong server, không gửi ra ngoài
    playback() {
        return { turn: this.turn, current: this.current && publicItem(this.current), playing: this.playing, time: this.position() };
    }

    queueState() {
        return { queue: this.queue.map(publicItem), loop: this.loop };
    }

    // Những gì cần lưu để khôi phục sau khi server khởi động lại
    snapshot() {
        const { queue, current, loop, turn, nextUid, recent } = this;
        return { queue, current, loop, turn, nextUid, recent, mode: this.mode, theme: this.theme, time: Math.max(0, this.position()) };
    }

    // Khôi phục ở trạng thái tạm dừng, để nhạc không tự chạy khi chưa ai nghe
    restore(saved) {
        if (!Array.isArray(saved?.queue)) return;
        this.mode = saved.mode === 'couple' ? 'couple' : 'friends';
        this.theme = RoomTheme.restore(saved.theme);
        this.queue = saved.queue.slice(0, MAX_QUEUE);
        this.current = saved.current || null;
        this.loop = Boolean(saved.loop);
        this.playing = false;
        this.time = saved.time || 0;
        this.updatedAt = this.now();
        this.turn = (saved.turn || 0) + 1;     // lệnh còn sót từ lượt cũ bị bỏ qua
        this.nextUid = saved.nextUid || 1;
        this.recent = Array.isArray(saved.recent) ? saved.recent.slice(0, MAX_RECENT) : [];
    }

    // Trả về { item, started } hoặc null nếu hàng đợi đã đầy.
    // by: tài khoản của người thêm, để tính gu nhạc của thú cưng
    add({ id, title, note = '', artist = '' }, addedBy, by = null) {
        if (this.queue.length >= MAX_QUEUE) return null;
        const item = { uid: this.nextUid++, id, title, addedBy, ...(note ? { note } : {}), ...(artist ? { artist } : {}), ...(by ? { by } : {}) };
        this.queue.push(item);
        const started = !this.current;
        if (started) this._advance(false);
        return { item, started };
    }

    // Bài hết hoặc bị skip. Chỉ yêu cầu đầu tiên của mỗi lượt có tác dụng,
    // nên nhiều máy cùng gửi cũng chỉ chuyển đúng một bài.
    // fade: người nghe chủ động chuyển khi bài chưa hết, bài mới bắt đầu từ thời điểm âm
    next(turn, { fade = false } = {}) {
        if (!this.current || turn !== this.turn) return false;
        this._advance(this.loop, fade);
        return true;
    }

    // Bỏ hẳn bài đang phát, không cho quay lại vòng lặp.
    dropCurrent(turn, { fade = false } = {}) {
        if (!this.current || turn !== this.turn) return false;
        this._advance(false, fade);
        return true;
    }

    _advance(recycle, fade = false) {
        const before = this.position();
        const lead = !fade || !this.playing ? 0 : before < 0 ? -before : FADE_SECONDS;     // bấm chuyển liên tục thì không chờ thêm
        if (this.current) {
            this.recent = [
                { id: this.current.id, title: this.current.title, addedBy: this.current.addedBy },
                ...this.recent.filter(v => v.id !== this.current.id)
            ].slice(0, MAX_RECENT);
            if (recycle) this.queue.push(this.current);
        }
        this.current = this.queue.shift() || null;
        this.playing = Boolean(this.current);
        this.time = this.current && lead ? -lead : 0;
        this.updatedAt = this.now();
        this.turn++;
    }

    setPlayback(turn, playing, time) {
        if (!this.current || turn !== this.turn) return false;
        if (!Number.isFinite(time) || time < 0) return false;
        this.playing = Boolean(playing);
        this.time = time;
        this.updatedAt = this.now();
        return true;
    }

    remove(uid) {
        const i = this.queue.findIndex(v => v.uid === uid);
        if (i === -1) return null;
        return this.queue.splice(i, 1)[0];
    }

    move(uid, toIndex) {
        if (!Number.isInteger(toIndex)) return false;
        const item = this.remove(uid);
        if (!item) return false;
        this.queue.splice(Math.max(0, Math.min(toIndex, this.queue.length)), 0, item);
        return true;
    }

    shuffle(random = Math.random) {
        for (let i = this.queue.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
        }
    }

    // Admin: phát ngay một bài trong hàng đợi
    playNow(uid) {
        const item = this.remove(uid);
        if (!item) return null;
        this.queue.unshift(item);
        this._advance(this.loop, true);
        return item;
    }

    // Admin: xoá sạch hàng đợi (bài đang phát vẫn giữ)
    clearQueue() {
        const count = this.queue.length;
        this.queue = [];
        return count;
    }

    setLoop(on) {
        this.loop = Boolean(on);
    }
}

module.exports = { Room, MAX_QUEUE, MAX_RECENT };
