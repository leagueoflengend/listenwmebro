// Tài khoản: tên đăng nhập + mật khẩu (băm bằng scrypt), phiên đăng nhập bằng token.
// Chỉ lưu bản băm của token, nên lộ dữ liệu cũng không dùng lại được phiên.
const crypto = require('crypto');

const USERNAME_RE = /^[a-z0-9_.]{2,20}$/;
const MAX_SESSIONS = 10;        // mỗi tài khoản tối đa 10 máy đăng nhập cùng lúc

const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const hashPassword = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');

function createAccounts(saved, { onChange = () => {}, now = Date.now } = {}) {
    const data = {
        retired: Array.isArray(saved?.retired) ? saved.retired : [],
        users: saved?.users && typeof saved.users === 'object' ? saved.users : {},
        sessions: saved?.sessions && typeof saved.sessions === 'object' ? saved.sessions : {}
    };
    const publicInfo = u => ({ username: u.username, displayName: u.displayName, avatar: u.avatar || '' });

    function newSession(username) {
        const token = crypto.randomBytes(32).toString('hex');
        data.sessions[sha(token)] = { username, createdAt: now() };
        // Bỏ phiên cũ nhất nếu quá nhiều
        const mine = Object.entries(data.sessions).filter(([, s]) => s.username === username)
            .sort((a, b) => a[1].createdAt - b[1].createdAt);
        for (const [key] of mine.slice(0, Math.max(0, mine.length - MAX_SESSIONS))) delete data.sessions[key];
        onChange(data);
        return token;
    }

    return {
        register({ username, password, displayName, avatar = '' }) {
            const name = typeof username === 'string' ? username.trim().toLowerCase() : '';
            if (!USERNAME_RE.test(name)) return { error: 'Tên đăng nhập 2–20 ký tự: chữ thường không dấu, số, dấu _ hoặc .' };
            if (typeof password !== 'string' || password.length < 6 || password.length > 100)
                return { error: 'Mật khẩu cần từ 6 đến 100 ký tự' };
            if (data.users[name] || data.retired.includes(name)) return { error: 'Tên đăng nhập này đã có người dùng' };
            const shown = typeof displayName === 'string' && displayName.trim() ? displayName.trim().slice(0, 24) : name;
            const salt = crypto.randomBytes(16).toString('hex');
            data.users[name] = { username: name, displayName: shown, avatar, salt, hash: hashPassword(password, salt), createdAt: now() };
            return { account: publicInfo(data.users[name]), token: newSession(name) };
        },

        login({ username, password }) {
            const name = typeof username === 'string' ? username.trim().toLowerCase() : '';
            const user = data.users[name];
            const given = typeof password === 'string' ? password : '';
            // Vẫn băm khi không có tài khoản để thời gian trả lời như nhau
            const expected = Buffer.from(user ? user.hash : '0'.repeat(128), 'hex');
            const actual = Buffer.from(hashPassword(given, user ? user.salt : 'x'), 'hex');
            if (!user || !crypto.timingSafeEqual(expected, actual)) return { error: 'Sai tên đăng nhập hoặc mật khẩu' };
            return { account: publicInfo(user), token: newSession(name) };
        },

        fromToken(token) {
            if (typeof token !== 'string' || !token) return null;
            const session = data.sessions[sha(token)];
            const user = session && data.users[session.username];
            return user ? publicInfo(user) : null;
        },

        logout(token) {
            if (typeof token !== 'string') return;
            const key = sha(token);
            if (!data.sessions[key]) return;
            delete data.sessions[key];
            onChange(data);
        },

        setAvatar(username, avatar) {
            const user = data.users[username];
            if (!user || user.avatar === avatar) return;
            user.avatar = avatar;
            onChange(data);
        },

        // Admin: đăng xuất tài khoản khỏi mọi máy
        revokeSessions(username) {
            let count = 0;
            for (const [key, s] of Object.entries(data.sessions)) {
                if (s.username === username) { delete data.sessions[key]; count++; }
            }
            if (count) onChange(data);
            return count;
        },

        // Admin: đặt lại mật khẩu, mọi phiên cũ bị huỷ
        setPassword(username, password) {
            const user = Object.hasOwn(data.users, username) ? data.users[username] : null;
            if (!user) return { error: 'Không có tài khoản này' };
            if (typeof password !== 'string' || password.length < 6 || password.length > 100)
                return { error: 'Mật khẩu cần từ 6 đến 100 ký tự' };
            user.salt = crypto.randomBytes(16).toString('hex');
            user.hash = hashPassword(password, user.salt);
            for (const [key, s] of Object.entries(data.sessions)) if (s.username === username) delete data.sessions[key];
            onChange(data);
            return {};
        },

        // Admin: đổi tên hiển thị
        setDisplayName(username, displayName) {
            const user = Object.hasOwn(data.users, username) ? data.users[username] : null;
            const shown = typeof displayName === 'string' ? displayName.trim().slice(0, 24) : '';
            if (!user) return { error: 'Không có tài khoản này' };
            if (!shown) return { error: 'Nhập tên hiển thị mới' };
            user.displayName = shown;
            onChange(data);
            return { displayName: shown };
        },

        displayName: username => data.users[username]?.displayName || username,
        avatarOf: username => data.users[username]?.avatar || '',
        exists: username => typeof username === 'string' && Object.hasOwn(data.users, username),
        // Danh sách tên để Admin chọn người nhận, không kèm mật khẩu hay phiên
        list: () => Object.values(data.users).map(u => ({ username: u.username, displayName: u.displayName })),
        save: () => onChange(data)
    };
}

module.exports = { createAccounts };
