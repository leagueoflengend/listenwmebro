const LIMIT = 50;
const GRACE_MS = 8000;

// Only the public roster gets a grace period. Listening rewards use live sockets.
function createPresence({ now, saved, save, schedule, publish }) {
    const sessions = new Map();
    const history = Array.isArray(saved) ? saved.slice(-LIMIT) : [];
    function record(kind, name, at) {
        const event = { kind, name, at };
        history.push(event);
        if (history.length > LIMIT) history.shift();
        save(history.slice());
        return event;
    }
    function enter(key, user) {
        const current = sessions.get(key);
        if (current) {
            clearTimeout(current.timer);
            current.timer = null;
            current.user = user;
            return null;
        }
        const since = now();
        sessions.set(key, { since, user, timer: null });
        return record('join', user.name, since);
    }
    function leave(key, user, immediate = false) {
        const current = sessions.get(key);
        if (!current) return;
        current.user = user;
        const finish = () => {
            if (sessions.get(key) !== current || (!immediate && !current.timer)) return;
            sessions.delete(key);
            publish(record('leave', user.name, now()));
        };
        if (immediate) finish();
        else current.timer = schedule(finish, GRACE_MS);
    }
    function roster(live) {
        return [...sessions].map(([key, session]) => {
            const { name, avatar } = session.user;
            const person = live.get(key);
            return { name, avatar, since: session.since, ...person,
                state: !person ? 'reconnecting' : person.away ? 'away' : 'online' };
        });
    }
    return { enter, leave, history, roster, has: key => sessions.has(key) };
}
module.exports = { createPresence };
