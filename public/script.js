const socket = io();
const $ = id => document.getElementById(id);
const thumb = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

let myName = "";
let player = null;
let playerReady = false;
let remote = null;          // trạng thái phát mới nhất từ server
let receivedAt = 0;
let loadedTurn = null;      // lượt đang nạp trong trình phát
let ignoreUntil = 0;        // bỏ qua sự kiện do chính việc đồng bộ gây ra
let queueState = { queue: [], loop: true };
let dragging = false;
let unread = 0;

// Tạo phần tử bằng textContent nên nội dung người dùng không chạy được mã
function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(c => c !== null));
    return node;
}
const icon = name => el("i", { className: `fas fa-${name}` });

function iconButton(name, label, onClick, extra = "") {
    const button = el("button", { type: "button", className: `icon-btn ${extra}`, title: label, onclick: onClick }, icon(name));
    button.setAttribute("aria-label", label);
    return button;
}

function avatar(name) {
    const hue = [...name].reduce((sum, c) => sum + c.codePointAt(0) * 37, 0) % 360;
    const node = el("div", { className: "avatar", title: name }, [...name][0].toUpperCase());
    node.style.background = `hsl(${hue} 55% 52%)`;
    return node;
}

function toast(text, type = "") {
    const node = el("div", { className: `toast ${type}` }, text);
    $("toasts").append(node);
    while ($("toasts").children.length > 3) $("toasts").firstChild.remove();
    setTimeout(() => node.remove(), 3500);
}

// ---------- Vào phòng ----------
$("nameInput").value = localStorage.getItem("name") || "";
$("joinForm").onsubmit = e => {
    e.preventDefault();
    myName = $("nameInput").value.trim();
    if (!myName) return;
    localStorage.setItem("name", myName);
    socket.emit("join", myName);
    $("join").hidden = true;
};

// Mất mạng rồi có lại thì tự vào lại phòng
socket.on("connect", () => {
    $("offline").hidden = true;
    if (myName) {
        remote = null;      // server khởi động lại thì mã lượt đếm lại từ đầu
        loadedTurn = null;
        socket.emit("join", myName);
    }
});
socket.on("disconnect", () => { $("offline").hidden = false; });

// ---------- Trình phát YouTube ----------
window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player("player", {
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0 },
        events: {
            onReady: () => { playerReady = true; syncPlayer(); },
            onStateChange: onPlayerState,
            onError: e => {
                if ([100, 101, 150].includes(e.data) && loadedTurn !== null) socket.emit("unplayable", { turn: loadedTurn });
                else toast("Máy bạn không phát được video này", "error");
            }
        }
    });
};

const expectedTime = () => remote.time + (remote.playing ? (Date.now() - receivedAt) / 1000 : 0);

function syncPlayer() {
    if (!playerReady || !remote) return;
    const { current, turn, playing } = remote;
    ignoreUntil = Date.now() + 1500;

    if (!current) {
        player.stopVideo();
        loadedTurn = null;
        return;
    }
    if (turn !== loadedTurn) {
        loadedTurn = turn;
        const options = { videoId: current.id, startSeconds: expectedTime() };
        if (playing) player.loadVideoById(options);
        else player.cueVideoById(options);
        return;
    }
    if (Math.abs(player.getCurrentTime() - expectedTime()) > 1.5) player.seekTo(expectedTime(), true);
    if (playing) player.playVideo();
    else player.pauseVideo();
}

function onPlayerState(e) {
    if (!remote || !remote.current || loadedTurn !== remote.turn) return;
    if (e.data === YT.PlayerState.ENDED) return socket.emit("ended", { turn: loadedTurn });
    if (Date.now() < ignoreUntil) return;

    const time = player.getCurrentTime();
    const send = playing => {
        remote = { ...remote, playing, time };
        receivedAt = Date.now();
        socket.emit(playing ? "play" : "pause", { turn: loadedTurn, time });
    };
    if (e.data === YT.PlayerState.PLAYING && (!remote.playing || Math.abs(time - expectedTime()) > 2)) send(true);
    if (e.data === YT.PlayerState.PAUSED && remote.playing) send(false);
}

socket.on("playback", state => {
    const changedSong = !remote || remote.turn !== state.turn;
    remote = state;
    receivedAt = Date.now();
    if (changedSong) renderNow();
    syncPlayer();
});

function renderNow() {
    const current = remote.current;
    $("idle").hidden = Boolean(current);
    $("nowTitle").textContent = current ? current.title : "Đang chờ bài hát";
    $("nowTitle").title = current ? current.title : "";
    $("nowBy").textContent = current ? `Thêm bởi ${current.addedBy}` : "—";
    $("skipBtn").disabled = $("dropBtn").disabled = !current;
    $("backdrop").style.backgroundImage = current ? `url("${thumb(current.id)}")` : "";
    document.title = current ? `♪ ${current.title}` : "Listen With Me";
}

$("skipBtn").onclick = () => remote && socket.emit("skip", { turn: remote.turn });
$("dropBtn").onclick = () => remote && socket.emit("dropCurrent", { turn: remote.turn });
$("loopBtn").onclick = () => socket.emit("loop", !queueState.loop);
$("shuffleBtn").onclick = () => socket.emit("shuffle");

// ---------- Hàng đợi ----------
socket.on("queue", state => {
    queueState = state;
    if (!dragging) renderQueue();
});

function renderQueue() {
    const { queue, loop } = queueState;
    $("queueCount").textContent = queue.length;
    $("loopBtn").setAttribute("aria-pressed", loop);
    $("loopHint").textContent = loop ? "Đang lặp: phát xong sẽ xuống cuối" : "Phát xong sẽ rời danh sách";
    $("shuffleBtn").disabled = queue.length < 2;

    if (!queue.length) {
        $("queue").replaceChildren(el("li", { className: "empty" }, "Hàng đợi trống"));
        return;
    }
    $("queue").replaceChildren(...queue.map((v, i) => {
        const handle = el("span", { className: "handle", title: "Kéo để đổi thứ tự" }, icon("grip-vertical"));
        const row = el("li", { className: "track" },
            handle,
            el("img", { src: thumb(v.id), alt: "" }),
            el("div", { className: "track-info" },
                el("div", { className: "track-title", title: v.title }, v.title),
                el("div", { className: "muted small" }, v.addedBy)),
            i > 0 ? iconButton("arrow-up", "Phát tiếp theo", () => socket.emit("move", { uid: v.uid, to: 0 })) : null,
            iconButton("xmark", "Xoá khỏi hàng đợi", () => socket.emit("remove", v.uid), "danger"));
        handle.onpointerdown = e => startDrag(e, row, v.uid);
        return row;
    }));
}

// Kéo thả bằng pointer event nên dùng được cả chuột lẫn cảm ứng
function startDrag(event, row, uid) {
    event.preventDefault();
    dragging = true;
    row.classList.add("dragging");
    const list = $("queue");

    const move = e => {
        const after = [...list.children].filter(c => c !== row)
            .find(c => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
        if (after) {
            if (row.nextElementSibling !== after) list.insertBefore(row, after);
        } else if (list.lastElementChild !== row) {
            list.append(row);
        }
        const box = list.getBoundingClientRect();
        if (e.clientY < box.top + 30) list.scrollTop -= 10;
        if (e.clientY > box.bottom - 30) list.scrollTop += 10;
    };
    const stop = e => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        dragging = false;
        if (e.type === "pointerup") socket.emit("move", { uid, to: [...list.children].indexOf(row) });
        renderQueue();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
}

// ---------- Tìm kiếm ----------
let lastQuery = "";
const closeResults = () => { $("results").hidden = true; };
const showMessage = text => {
    $("results").replaceChildren(el("p", { className: "muted" }, text));
    $("results").hidden = false;
};

$("searchForm").onsubmit = e => {
    e.preventDefault();
    const q = $("searchInput").value.trim().slice(0, 100);
    if (!q) return;
    const raw = $("searchInput").value.trim();
    if (YouTubeId.parseVideoId(raw)) {
        socket.emit("add", raw);
        $("searchInput").value = "";
        closeResults();
    } else if (/^https?:\/\//i.test(raw)) {
        toast("Link này không phải video YouTube", "error");
    } else {
        lastQuery = q;
        showMessage("Đang tìm bài…");
        socket.emit("search", q);
    }
};

const SEARCH_ERRORS = {
    QuotaExceeded: "Hết lượt tìm kiếm hôm nay. Hãy dán link YouTube trực tiếp.",
    NoKey: "Server chưa có khoá YouTube API. Hãy dán link YouTube trực tiếp.",
    SearchFailed: "Tìm kiếm đang lỗi, thử lại sau hoặc dán link YouTube."
};

socket.on("searchResults", ({ q, items, error }) => {
    if (q !== lastQuery || $("results").hidden) return;
    if (error) return showMessage(SEARCH_ERRORS[error] || SEARCH_ERRORS.SearchFailed);
    if (!items.length) return showMessage("Không tìm thấy bài nào");
    $("results").replaceChildren(...items.map(v => el("button", {
        type: "button",
        className: "result",
        onclick: () => {
            socket.emit("add", v.id);
            $("searchInput").value = "";
            closeResults();
        }
    },
        el("img", { src: thumb(v.id), alt: "" }),
        el("div", {}, el("div", { className: "track-title" }, v.title), el("div", { className: "muted small" }, v.channel)),
        icon("plus"))));
});

document.addEventListener("click", e => { if (!e.target.closest(".search")) closeResults(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeResults(); });

// ---------- Chat, thông báo, người online ----------
const chatOpen = () => !$("tab-chat").hidden;

function setUnread(n) {
    unread = n;
    $("unread").textContent = n > 99 ? "99+" : n;
    $("unread").hidden = n === 0;
}

function addToChat(node) {
    const box = $("messages");
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.append(node);
    while (box.children.length > 200) box.firstChild.remove();
    if (atBottom) box.scrollTop = box.scrollHeight;
}

$("chatForm").onsubmit = e => {
    e.preventDefault();
    let message = $("chatInput").value.trim();
    if (!message) return;
    for (const [code, emoji] of [[":D", "😄"], [":)", "🙂"], ["<3", "❤️"]]) message = message.replaceAll(code, emoji);
    socket.emit("chat", message);
    $("chatInput").value = "";
};

socket.on("chat", ({ name, message, time, mine }) => {
    addToChat(el("div", { className: `msg ${mine ? "me" : ""}` },
        el("b", {}, name),
        message,
        el("time", {}, new Date(time).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }))));
    if (mine) $("messages").scrollTop = $("messages").scrollHeight;
    else if (!chatOpen()) setUnread(unread + 1);
});

socket.on("notice", text => {
    addToChat(el("div", { className: "system" }, text));
    toast(text);
});
socket.on("problem", text => toast(text, "error"));

socket.on("users", names => {
    $("userCount").textContent = `${names.length} online`;
    $("online").title = names.join(", ");
    const shown = names.slice(0, 5).map(avatar);
    if (names.length > 5) shown.push(el("div", { className: "avatar" }, `+${names.length - 5}`));
    $("avatars").replaceChildren(...shown);
});

document.querySelectorAll(".tab").forEach(tab => {
    tab.onclick = () => {
        document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
        $("tab-queue").hidden = tab.dataset.tab !== "queue";
        $("tab-chat").hidden = tab.dataset.tab !== "chat";
        if (chatOpen()) {
            setUnread(0);
            $("messages").scrollTop = $("messages").scrollHeight;
        }
    };
});

// ---------- Giao diện sáng / tối ----------
function setTheme(light) {
    document.documentElement.classList.toggle("light", light);
    $("themeBtn").replaceChildren(icon(light ? "moon" : "sun"));
    localStorage.setItem("theme", light ? "light" : "dark");
}
$("themeBtn").onclick = () => setTheme(!document.documentElement.classList.contains("light"));
setTheme(localStorage.getItem("theme") === "light");

renderQueue();
document.body.append(el("script", { src: "https://www.youtube.com/iframe_api" }));
