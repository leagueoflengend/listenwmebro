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

// "" = chữ cái đầu tên theo màu riêng; còn lại là thú cưng emoji
const AVATARS = [
    { value: "", label: "Chữ cái" },
    { value: "🐰", label: "Thỏ" },
    { value: "🐴", label: "Ngựa" }
];
const AVATAR_CLASS = { "🐰": "bunny", "🐴": "pony" };
let myAvatar = AVATARS.some(a => a.value === localStorage.getItem("avatar")) ? localStorage.getItem("avatar") : "";

function avatar(name, emoji = "") {
    if (AVATAR_CLASS[emoji]) return el("div", { className: `avatar pet ${AVATAR_CLASS[emoji]}`, title: name }, emoji);
    const hue = [...name].reduce((sum, c) => sum + c.codePointAt(0) * 37, 0) % 360;
    const node = el("div", { className: "avatar", title: name }, [...name][0].toUpperCase());
    node.style.background = `hsl(${hue} 55% 52%)`;
    return node;
}

function renderAvatarChoice() {
    const name = $("nameInput").value.trim() || "?";
    $("avatarPicker").replaceChildren(...AVATARS.map(({ value, label }) => {
        const button = el("button", {
            type: "button",
            className: "avatar-option",
            title: label,
            onclick: () => setMyAvatar(value)
        }, avatar(name, value), el("span", {}, label));
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", value === myAvatar);
        return button;
    }));
    // Ảnh lớn trên thẻ vào phòng: thú cưng đã chọn, hoặc tai nghe như cũ
    $("joinAvatar").className = myAvatar ? `avatar big pet ${AVATAR_CLASS[myAvatar]}` : "avatar big";
    $("joinAvatar").replaceChildren(myAvatar || icon("headphones"));
    $("myAvatarBtn").replaceChildren(avatar(myName || name, myAvatar));
}

function setMyAvatar(value) {
    myAvatar = value;
    localStorage.setItem("avatar", value);
    renderAvatarChoice();
    if (!$("join").hidden) return;
    socket.emit("avatar", value);
}

function toast(text, type = "") {
    const node = el("div", { className: `toast ${type}` }, text);
    $("toasts").append(node);
    while ($("toasts").children.length > 3) $("toasts").firstChild.remove();
    setTimeout(() => node.remove(), 3500);
}

// ---------- Vào phòng ----------
// Giữ riêng cho từng tab, để tải lại trang vẫn nhận ra tin nhắn của mình
const clientId = sessionStorage.getItem("clientId") || Math.random().toString(36).slice(2) + Date.now().toString(36);
sessionStorage.setItem("clientId", clientId);
let password = sessionStorage.getItem("roomPassword") || "";

const join = () => socket.emit("join", { name: myName, password, clientId, avatar: myAvatar });

$("nameInput").value = localStorage.getItem("name") || "";
$("nameInput").oninput = renderAvatarChoice;
renderAvatarChoice();
// Nút trên thanh đầu trang: bấm để đổi lần lượt chữ cái → thỏ → ngựa
$("myAvatarBtn").onclick = () => {
    const i = AVATARS.findIndex(a => a.value === myAvatar);
    setMyAvatar(AVATARS[(i + 1) % AVATARS.length].value);
};
$("passInput").value = password;
$("joinForm").onsubmit = e => {
    e.preventDefault();
    myName = $("nameInput").value.trim();
    if (!myName) return;
    password = $("passInput").value;
    localStorage.setItem("name", myName);
    $("joinError").hidden = true;
    join();
};

socket.on("config", ({ needPassword, gifSearch }) => {
    $("passInput").hidden = !needPassword;
    $("passInput").required = needPassword;
    setupGifPanel(gifSearch);
});
socket.on("joined", () => {
    sessionStorage.setItem("roomPassword", password);
    $("join").hidden = true;
    renderAvatarChoice();
});
socket.on("joinError", text => {
    myName = "";
    sessionStorage.removeItem("roomPassword");
    $("join").hidden = false;
    $("joinError").textContent = text;
    $("joinError").hidden = false;
    if (playerReady) player.stopVideo();
});

// Mất mạng rồi có lại thì tự vào lại phòng
socket.on("connect", () => {
    $("offline").hidden = true;
    if (myName) {
        remote = null;      // server khởi động lại thì mã lượt đếm lại từ đầu
        loadedTurn = null;
        join();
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
        renderPlaying();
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
    renderPlaying();
    syncPlayer();
});

function renderPlaying() {
    document.querySelector(".now").classList.toggle("playing", Boolean(remote.current && remote.playing));
}

function renderNow() {
    const current = remote.current;
    $("idle").hidden = Boolean(current);
    $("nowTitle").textContent = current ? current.title : "Đang chờ bài hát";
    $("nowTitle").title = current ? current.title : "";
    $("nowBy").textContent = current ? `Thêm bởi ${current.addedBy}` : "—";
    $("skipBtn").disabled = $("dropBtn").disabled = !current;
    $("backdrop").style.backgroundImage = current ? `url("${thumb(current.id)}")` : "";
    baseTitle = current ? `♪ ${current.title}` : "Listen With Me";
    updateTitle();
}

// Tiêu đề tab: thêm số tin chưa đọc phía trước, như "(3) ♪ Tên bài"
let baseTitle = "Listen With Me";
function updateTitle() {
    document.title = unread ? `(${unread > 99 ? "99+" : unread}) ${baseTitle}` : baseTitle;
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

let shownUids = new Set();  // để chỉ bài mới thêm mới có hiệu ứng trượt vào

function renderQueue() {
    const { queue, loop } = queueState;
    const previous = shownUids;
    shownUids = new Set(queue.map(v => v.uid));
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
        const row = el("li", { className: previous.has(v.uid) ? "track" : "track new" },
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
    updateTitle();
}

// Đang ở tab khác rồi quay lại khung chat thì coi như đã đọc
document.addEventListener("visibilitychange", () => {
    if (!document.hidden && chatOpen()) setUnread(0);
});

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

const scrollChat = () => { $("messages").scrollTop = $("messages").scrollHeight; };

// Ảnh tải xong làm khung cao thêm, cuộn lại nếu đang ở cuối
function gifImage(url) {
    const img = el("img", { alt: "GIF" });
    img.onload = () => {
        const box = $("messages");
        if (box.scrollHeight - box.scrollTop - box.clientHeight < img.height + 60) scrollChat();
    };
    img.src = url;
    return img;
}

function renderMessage({ name, message, gif, time, mine, avatar: emoji }) {
    const bubble = el("div", { className: `msg ${mine ? "me" : ""}` },
        el("b", {}, name),
        gif ? gifImage(gif) : message,
        el("time", {}, new Date(time).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })));
    addToChat(mine ? bubble : el("div", { className: "msg-row" }, avatar(name || "?", emoji), bubble));
}

socket.on("history", list => {
    $("messages").replaceChildren();
    list.forEach(renderMessage);
    scrollChat();
});

socket.on("chat", data => {
    renderMessage(data);
    if (data.mine) scrollChat();
    else if (!chatOpen() || document.hidden) setUnread(unread + 1);
});

// ---------- GIF ----------
let gifSearchOn = false;
let lastGifQuery = "";

function setupGifPanel(searchOn) {
    gifSearchOn = searchOn;
    $("gifInput").placeholder = searchOn ? "Tìm GIF hoặc dán link" : "Dán link GIF (GIPHY / Tenor)";
    $("gifCredit").hidden = !searchOn;
}

function toggleGifPanel(open) {
    $("gifPanel").hidden = !open;
    $("gifBtn").setAttribute("aria-pressed", open);
    if (open) $("gifInput").focus();
}
const gifNote = text => $("gifGrid").replaceChildren(el("p", { className: "muted small" }, text));

function sendGif(url) {
    socket.emit("chat", url);
    $("gifInput").value = "";
    $("gifGrid").replaceChildren();
    toggleGifPanel(false);
}

$("gifBtn").onclick = () => toggleGifPanel($("gifPanel").hidden);
$("gifForm").onsubmit = e => {
    e.preventDefault();
    const text = $("gifInput").value.trim();
    if (!text) return;
    if (/^https:\/\/\S+$/i.test(text)) return sendGif(text);
    if (!gifSearchOn) return gifNote("Hãy dán link GIF. Muốn tìm theo từ khoá cần thêm GIPHY_API_KEY.");
    lastGifQuery = text.slice(0, 50);
    gifNote("Đang tìm GIF…");
    socket.emit("gifSearch", lastGifQuery);
};

socket.on("gifResults", ({ q, items, error }) => {
    if (q !== lastGifQuery) return;
    if (error) return gifNote("Tìm GIF đang lỗi, thử lại sau");
    if (!items.length) return gifNote("Không có GIF nào");
    $("gifGrid").replaceChildren(...items.map(url =>
        el("button", { type: "button", onclick: () => sendGif(url) }, el("img", { src: url, alt: "GIF", loading: "lazy" }))));
});

// ---------- Cảm xúc ----------
$("reactions").replaceChildren(...["❤️", "🔥", "😂", "👏", "😮", "😢"].map(emoji =>
    el("button", { type: "button", className: "reaction", onclick: () => socket.emit("react", emoji) }, emoji)));

socket.on("reaction", ({ emoji, name }) => {
    const node = el("div", { className: "floater" }, emoji, el("small", {}, name));
    node.style.left = `${8 + Math.random() * 78}%`;
    node.onanimationend = () => node.remove();
    $("floaters").append(node);
    while ($("floaters").children.length > 30) $("floaters").firstChild.remove();
});

socket.on("notice", text => {
    addToChat(el("div", { className: "system" }, text));
    toast(text);
});
socket.on("problem", text => toast(text, "error"));

socket.on("users", list => {
    $("userCount").textContent = `${list.length} online`;
    $("online").title = list.map(u => u.name).join(", ");
    const shown = list.slice(0, 5).map(u => avatar(u.name, u.avatar));
    if (list.length > 5) shown.push(el("div", { className: "avatar" }, `+${list.length - 5}`));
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

// ---------- Chế độ nghe nhạc: thu nhỏ video, tắt nền mờ (chỉ trên máy này) ----------
function setCompact(on) {
    document.documentElement.classList.toggle("compact", on);
    $("compactBtn").setAttribute("aria-pressed", on);
    localStorage.setItem("compact", on ? "1" : "");
}
$("compactBtn").onclick = () => setCompact(!document.documentElement.classList.contains("compact"));
setCompact(localStorage.getItem("compact") === "1");

renderQueue();
document.body.append(el("script", { src: "https://www.youtube.com/iframe_api" }));
