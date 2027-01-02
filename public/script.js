const socket = io();
let roomMode = "friends";
let roomOwner = false;
let roomOptions = { title:"Listen With Me", diary:true, draw:true, chat:true, game:true };
const friendsMode = () => roomMode === "friends";
const rewardCoins = coins => roomOptions.doubleUntil > Date.now() ? 2 * coins : coins;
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
let favorites = [];
let recent = [];
let sleepState = { mode: "off", endsAt: null };
let replyTo = null;
const typingUsers = new Set();

// Tạo phần tử bằng textContent nên nội dung người dùng không chạy được mã
function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(c => c !== null));
    return node;
}
const icon = name => el("i", { className: `fas fa-${name}` });

// Emoji Noto của Google: ảnh tĩnh (svg) hoặc có hoạt ảnh (webp).
// Không tải được ảnh thì dùng emoji của máy.
const notoCode = emoji => [...emoji].map(c => c.codePointAt(0).toString(16)).join("_");
const notoUrl = (emoji, animated) =>
    `https://fonts.gstatic.com/s/e/notoemoji/latest/${notoCode(emoji)}/${animated ? "512.webp" : "emoji.svg"}`;
function notoImg(emoji, animated, className = "noto") {
    const img = el("img", { className, src: notoUrl(emoji, animated), alt: emoji, draggable: false });
    img.onerror = () => img.replaceWith(el("span", { className }, emoji));
    return img;
}
// Rê chuột vào nút thì emoji cử động
function animateOnHover(button, emoji) {
    const img = button.querySelector("img");
    if (!img) return;
    button.addEventListener("mouseenter", () => { img.src = notoUrl(emoji, true); });
    button.addEventListener("mouseleave", () => { img.src = notoUrl(emoji, false); });
}

function iconButton(name, label, onClick, extra = "") {
    const button = el("button", { type: "button", className: `icon-btn ${extra}`, title: label, onclick: onClick }, icon(name));
    button.setAttribute("aria-label", label);
    return button;
}

// "" = chữ cái đầu tên theo màu riêng; còn lại là thú cưng emoji
const AVATARS = [
    { value: "", label: "Chữ cái" },
    { value: "🐰", label: "Thỏ" },
    { value: "🐴", label: "Ngựa" },
    { value: "🐱", label: "Mèo" },
    { value: "🐶", label: "Cún" },
    { value: "🐻", label: "Gấu" },
    { value: "🦊", label: "Cáo" },
    { value: "🐼", label: "Gấu trúc" }
];
const AVATAR_CLASS = {
    "🐰": "bunny",
    "🐴": "pony",
    "🐱": "cat",
    "🐶": "dog",
    "🐻": "bear",
    "🦊": "fox",
    "🐼": "panda"
};
let myAvatar = AVATARS.some(a => a.value === localStorage.getItem("avatar")) ? localStorage.getItem("avatar") : "";
let myStatus = localStorage.getItem("status") || "";
let soundOn = localStorage.getItem("sound") !== "0";
let ambienceMode = "off";
let isAdmin = false;
let roomLocked = false;     // Admin khoá: người thường chỉ nghe và chat
let adminState = { locked: false, users: [], bans: [] };
const adminTools = { petKind: "dog", petColor: "", petLevel: "", account: "", amount: "", newPass: "", newName: "", announce: "" };
const lockedForMe = () => roomLocked && !isAdmin;

let audioCtx = null;
function playChime() {
    if (!soundOn) return;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx ||= new Ctx();
        if (audioCtx.state === "suspended") audioCtx.resume();
        const now = audioCtx.currentTime;
        [[1046.5, 0], [1318.5, 0.09]].forEach(([freq, offset]) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = "sine";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.001, now + offset);
            gain.gain.exponentialRampToValueAtTime(0.045, now + offset + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.25);
            osc.connect(gain).connect(audioCtx.destination);
            osc.start(now + offset);
            osc.stop(now + offset + 0.26);
        });
    } catch {}
}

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
let adminPassword = sessionStorage.getItem("adminPassword") || "";

// Tài khoản: token lưu lâu dài, lần sau mở web là tự vào phòng
let authToken = localStorage.getItem("authToken") || "";
let myAccount = null;
let authMode = "guest";

// Bị Admin mời ra thì kết nối đã đóng, vào lại phải nối lại trước
const join = () => (!socket.connected ? socket.connect() : socket.emit("join", { name: myName, password, adminPassword, clientId, avatar: myAvatar, status: myStatus, token: authToken }));

const roomApp = document.querySelector(".app");
const joinHint = el("div", { className: "small muted", id: "joinHint", role: "status" });
$("joinError").before(joinHint);
$("passInput").setAttribute("aria-describedby", "joinHint");
const waitForRoom = "Chờ kết nối xong rồi bấm lại nhé.";
let configReady = false;
let joining = false;
let joinTimer;
function refreshJoinHint() {
    joinHint.textContent = joining ? "Đang vào phòng…"
        : !configReady ? "Đang kết nối… Bạn có thể điền thông tin trước."
        : !$("passInput").hidden ? "Mật khẩu phòng do chủ phòng cung cấp."
        : authMode === "guest" ? "Chỉ cần đặt tên để nghe chung." : "";
    joinHint.hidden = !joinHint.textContent;
}
function setJoining(busy) {
    joining = busy;
    clearTimeout(joinTimer);
    $("joinSubmit").disabled = $("joinBack").disabled = busy;
    document.querySelectorAll("#authTabs button").forEach(b => b.disabled = busy);
    refreshJoinHint();
    if (busy) joinTimer = setTimeout(() => {
        setJoining(false);
        $("joinError").textContent = "Phản hồi chậm. Nếu vừa tạo tài khoản, hãy thử đăng nhập.";
        $("joinError").hidden = false;
    }, 15000);
}
function setAuthMode(mode) {
    authMode = mode;
    refreshJoinHint();
    document.querySelectorAll("#authTabs button").forEach(b => {
        b.classList.toggle("active", b.dataset.mode === mode);
        b.setAttribute("aria-selected", b.dataset.mode === mode);
    });
    const login = mode === "login";
    const guest = mode === "guest";
    $("avatarPicker").hidden = login;
    $("nameInput").hidden = login;
    $("nameInput").required = !login;
    $("nameInput").placeholder = mode === "register" ? "Tên hiển thị trong phòng (vd: An)" : "Tên của bạn";
    $("userInput").hidden = $("userPassInput").hidden = guest;
    $("userInput").required = $("userPassInput").required = !guest;
    $("userPassInput").autocomplete = mode === "register" ? "new-password" : "current-password";
    $("userPassInput").placeholder = mode === "register" ? "Mật khẩu (ít nhất 6 ký tự)" : "Mật khẩu tài khoản";
    $("joinSubmit").textContent = { guest: "Vào phòng", login: "Đăng nhập", register: "Tạo tài khoản" }[mode];
    $("joinError").hidden = true;
}
document.querySelectorAll("#authTabs button").forEach(b => { b.onclick = () => setAuthMode(b.dataset.mode); });
// Đã đăng nhập thì không hiện màn vào phòng, tự vào luôn khi kết nối
setAuthMode(authMode);
function toggleJoinScreen(visible) {
    $("join").hidden = !visible;
    roomApp.inert = visible;
}
toggleJoinScreen(!authToken);

function showJoinScreen(mode, error = "") {
    setAuthMode(mode);
    $("joinBack").hidden = !myName;     // đang ở trong phòng (khách) thì cho quay lại
    toggleJoinScreen(true);
    $("joinError").textContent = error;
    $("joinError").hidden = !error;
}

$("joinBack").onclick = () => toggleJoinScreen(false);

// ---------- Thông báo về điện thoại ----------
let pushKey = "";
const pushReady = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const pushOn = () => pushReady() && Notification.permission === "granted" && Boolean(localStorage.getItem("pushEndpoint"));
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function dropSession() {
    socket.emit("logout", authToken, localStorage.getItem("pushEndpoint"));
    localStorage.removeItem("pushEndpoint");
}

async function subscribePush(fresh) {
    await navigator.serviceWorker.register("sw.js");
    const reg = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(pushKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    let sub = await reg.pushManager.getSubscription();
    // Server đổi khoá thì phải đăng ký lại
    const old = sub && new Uint8Array(sub.options.applicationServerKey || []);
    if (sub && (old.length !== key.length || old.some((v, i) => v !== key[i]))) {
        await sub.unsubscribe();
        sub = null;
    }
    // Có máy treo luôn ở bước này (mạng chặn dịch vụ đẩy), chờ quá 25 giây thì báo lỗi
    sub ||= await Promise.race([
        reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }),
        new Promise((_, fail) => setTimeout(() => fail(new Error("Chờ quá lâu")), 25000))
    ]);
    localStorage.setItem("pushEndpoint", sub.endpoint);
    socket.emit("pushOn", { sub: sub.toJSON(), fresh });
}
// Mỗi lần vào phòng gửi lại địa chỉ nhận, phòng khi trình duyệt đã đổi
function syncPush() {
    if (pushKey && myAccount && pushOn()) subscribePush(false).catch(e => console.warn("Không nối lại được thông báo:", e));
}

let pushBusy = false;
async function togglePush() {
    if (pushBusy) return;
    pushBusy = true;
    try {
        if (pushOn()) {
            socket.emit("pushOff", { endpoint: localStorage.getItem("pushEndpoint") });
            localStorage.removeItem("pushEndpoint");
            const reg = await navigator.serviceWorker.getRegistration();
            await (await reg?.pushManager.getSubscription())?.unsubscribe();
            toast("Đã tắt thông báo trên máy này");
        } else if (await Notification.requestPermission() === "granted") {
            await subscribePush(true);
            toast("Đã bật thông báo 🔔");
        }
    } catch (e) {
        console.warn("Lỗi bật thông báo:", e);
        toast("Chưa bật được thông báo, thử lại hoặc đổi trình duyệt nhé", "error");
    }
    pushBusy = false;
    renderCheckin();
}
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => {
    if (e.data?.open === "#diem-danh") location.hash = e.data.open;
});

function pushCard() {
    if (!myAccount || !pushKey) return null;
    const on = pushOn();
    let text = on ? "Đang bật trên máy này" : "Nhận lời mời nghe nhạc, báo khi có bạn vào phòng và nhắc tưới cây";
    let action = el("button", { type: "button", className: `btn ${on ? "ghost" : "primary"} small`, onclick: togglePush }, on ? "Tắt" : "Bật");
    if (!pushReady()) {
        action = null;
        text = isIos ? "iPhone: mở bằng Safari, bấm Chia sẻ → Thêm vào MH chính, rồi mở app từ màn hình chính để bật"
            : "Trình duyệt này không nhận được thông báo, mở bằng Chrome nhé";
    } else if (Notification.permission === "denied") {
        action = null;
        text = "Bạn đang chặn thông báo của web này, vào cài đặt trình duyệt cho phép lại rồi tải lại trang";
    }
    return card("ck-push", el("span", { className: "ck-push-icon" }, "🔔"),
        el("div", {}, el("strong", {}, "Thông báo về máy"), el("span", { className: "muted small" }, text)), action);
}

function logout() {
    dropSession();
    localStorage.removeItem("authToken");
    setTimeout(() => location.reload(), 200);   // chờ server nhận lệnh huỷ phiên
}

$("nameInput").value = localStorage.getItem("name") || "";
$("nameInput").oninput = renderAvatarChoice;
renderAvatarChoice();
// Nút trên thanh đầu trang: bấm để đổi lần lượt chữ cái → thỏ → ngựa
$("myAvatarBtn").onclick = () => {
    const i = AVATARS.findIndex(a => a.value === myAvatar);
    setMyAvatar(AVATARS[(i + 1) % AVATARS.length].value);
};
$("passInput").value = password;
$("adminInput").value = adminPassword;
$("adminToggle").onclick = () => {
    const show = $("adminInput").hidden;
    $("adminInput").hidden = !show;
    if (show) $("adminInput").focus();
    else $("adminInput").value = "";
};
$("joinForm").onsubmit = e => {
    e.preventDefault();
    if (joining) return;
    if (!socket.connected || !configReady) {
        if (!socket.connected) socket.connect();
        $("joinError").textContent = waitForRoom;
        $("joinError").hidden = false;
        return;
    }
    const field = authMode === "login" ? "userInput" : "nameInput";
    if (!$(field).value.trim() || (authMode !== "guest" && !$("userInput").value.trim())) {
        $("joinError").textContent = "Tên không thể chỉ gồm khoảng trắng.";
        $("joinError").hidden = false;
        return;
    }
    setJoining(true);
    password = $("passInput").value;
    adminPassword = $("adminInput").hidden ? "" : $("adminInput").value;
    $("joinError").hidden = true;
    if (authMode !== "guest") {
        const payload = { username: $("userInput").value.trim(), password: $("userPassInput").value, roomPassword: password };
        if (authMode === "register") Object.assign(payload, { displayName: $("nameInput").value.trim(), avatar: myAvatar });
        socket.emit(authMode, payload);
        return;
    }
    myName = $("nameInput").value.trim();
    if (!myName) return;
    // Chọn vào làm khách thì bỏ phiên tài khoản cũ trên máy này
    if (authToken) dropSession();
    authToken = "";
    localStorage.removeItem("authToken");
    localStorage.setItem("name", myName);
    join();
};

socket.on("authResult", ({ token, account }) => {
    authToken = token;
    localStorage.setItem("authToken", token);
    myName = account.displayName;
    $("userPassInput").value = "";
    join();
});
socket.on("authError", text => {
    setJoining(false);
    $("joinError").textContent = text;
    $("joinError").hidden = false;
});
socket.on("sessionExpired", text => {
    setJoining(false);
    authToken = "";
    localStorage.removeItem("authToken");
    myName = "";
    showJoinScreen("login", text);
});

let roomHasAdmin = false;
socket.on("config", ({ needPassword, hasAdmin, mode, loveSince, gifSearch, pushKey: key }) => {
    pushKey = key || "";
    roomHasAdmin = Boolean(hasAdmin);
    $("passInput").hidden = !needPassword;
    $("passInput").required = needPassword;
    configReady = true;
    if ($("joinError").textContent === waitForRoom) $("joinError").hidden = true;
    refreshJoinHint();
    $("adminToggle").hidden = !hasAdmin;
    $("adminInput").hidden = !(hasAdmin && adminPassword);
    applyRoomMode({ mode, loveSince });
    setupGifPanel(gifSearch);
});
socket.on("roomMode", applyRoomMode);
function applyRoomMode({ mode, loveSince }) {
    const changed = roomMode !== mode;
    roomMode = mode;
    const friends = friendsMode();
    $("loveBadge").hidden = true;
    if (!friends && loveSince) {
        const start = Date.parse(loveSince);
        if (Number.isFinite(start)) {
            const days = Math.max(1, Math.floor((Date.now() - start) / 86400000) + 1);
            $("loveBadge").textContent = `💕 ${days} ngày`;
            $("loveBadge").hidden = false;
        }
    }
    for (const icon of document.querySelectorAll("#favBtn i, [data-favorite]")) {
        icon.classList.toggle("fa-star", friends);
        icon.classList.toggle("fa-heart", !friends);
    }
    $("nudgeBtn").textContent = friends ? "🙌 Đập tay" : "🫂 Gửi ôm";
    $("nudgeBtn").title = friends ? "Đập tay với mọi người" : "Gửi một cái ôm";
    $("invitePartner").hidden = $("inviteFeedback").hidden = friends;
    renderSocialButtons();
    if (friends && ckTab === "planet") ckTab = "garden";
    if (!changed) return;
    recapData = gardenState = buying = null;
    document.querySelectorAll(".ck-lightbox").forEach(box => box.remove());
    $("floaters").replaceChildren();
    entryCache.clear();
    $("checkin").replaceChildren();
    if (roomOptions.diary && myAccount && ckTab === "recap") socket.emit("recapGet", {});
    document.dispatchEvent(new Event("roommodechange"));
    if (myName) toast(friends ? "Đã chuyển sang Bạn bè" : "Đã chuyển sang Cặp đôi · Nhật ký đang xem chung");
}
socket.on("joined", data => {
    setJoining(false);
    isAdmin = Boolean(data?.isAdmin);
    roomOwner = Boolean(data?.owner);
    if (myAccount?.username !== data?.account?.username) {
        diaryDirty = diarySaving = false;
        diaryLoadedFor = diaryPick = recapData = buying = gardenState = null;
        $("checkin").replaceChildren();
    }
    myAccount = data?.account || null;
    if (myAccount) {
        myName = myAccount.displayName;
        myAvatar = myAccount.avatar;
        localStorage.setItem("avatar", myAvatar);
    }
    applyAdminRole();
    sessionStorage.setItem("roomPassword", password);
    if (isAdmin) sessionStorage.setItem("adminPassword", adminPassword);
    else sessionStorage.removeItem("adminPassword");
    toggleJoinScreen(false);
    renderAvatarChoice();
    renderCheckin();
    syncPush();
});
socket.on("adminJoinError", text => {
    adminPassword = "";
    $("adminInput").value = "";
    toast(text, "error");
});
socket.on("joinError", text => {
    setJoining(false);
    myName = "";
    isAdmin = false;
    applyAdminRole();
    sessionStorage.removeItem("roomPassword");
    sessionStorage.removeItem("adminPassword");
    toggleJoinScreen(true);
    $("joinError").textContent = text;
    $("joinError").hidden = false;
    if (playerReady) player.stopVideo();
});

// Mất mạng rồi có lại thì tự vào lại phòng
socket.on("connect", () => {
    $("offline").hidden = true;
    if (myName || (authToken && $("join").hidden)) {
        remote = null;      // server khởi động lại thì mã lượt đếm lại từ đầu
        loadedTurn = null;
        join();
    }
});
// Bị Admin mời ra thì không báo "đang kết nối lại"
socket.on("disconnect", reason => {
    configReady = false;
    setJoining(false);
    $("offline").hidden = reason === "io server disconnect";
    if (reason === "io server disconnect") joinHint.hidden = true;
});
socket.on("connect_error", () => {
    joinHint.hidden = false;
    joinHint.textContent = "Chưa kết nối được. Kiểm tra mạng hoặc tải lại trang.";
    $("offline").hidden = false;
});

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

// ---------- Hạ nhỏ rồi mới chuyển bài ----------
let fadeBase = null;            // âm lượng người dùng đang để, null = không trong lúc hạ / tăng
let fadeLevel = 1;              // 0 = im, 1 = bằng fadeBase
let fadeTimer = null;
let switchTimer = null;

function fadeTo(target, ms, done) {
    clearInterval(fadeTimer);
    if (fadeBase === null) {
        if (target === 1) return done?.();
        fadeBase = player.getVolume();
    }
    const from = fadeLevel;
    const start = performance.now();
    const step = () => {
        const k = ms > 0 ? Math.min(1, (performance.now() - start) / ms) : 1;
        fadeLevel = from + (target - from) * k;
        player.setVolume(Math.round(fadeBase * fadeLevel));
        if (k < 1) return;
        clearInterval(fadeTimer);
        if (target === 1) fadeBase = null;
        done?.();
    };
    fadeTimer = setInterval(step, 50);
    step();
}
// Đóng trang đúng lúc đang hạ nhỏ thì trả lại âm lượng, vì YouTube nhớ âm lượng cho lần sau
window.addEventListener("pagehide", () => { if (fadeBase !== null) player.setVolume(fadeBase); });

// Bài mới lên tiếng rồi mới tăng dần; chờ lâu quá thì cũng trả lại âm lượng
let raiseTimer = null;
function raiseVolume() {
    clearTimeout(raiseTimer);
    if (fadeBase !== null && loadedTurn === remote?.turn) fadeTo(1, 900);
}
const audible = () => player.getPlayerState() === YT.PlayerState.PLAYING && !player.isMuted();
const switchingSong = () => Boolean(remote?.current) && loadedTurn !== remote.turn;

function syncPlayer() {
    if (!playerReady || !remote) return;
    clearTimeout(switchTimer);
    const { current, turn, playing } = remote;
    ignoreUntil = Date.now() + 1500;

    if (!current) {
        loadedTurn = null;
        const stop = () => { player.stopVideo(); fadeTo(1, 0); };
        if (audible()) fadeTo(0, 1200, stop);
        else stop();
        return;
    }
    if (turn !== loadedTurn) {
        // Server chừa sẵn khoảng âm trước khi bài mới bắt đầu: hạ nhỏ bài cũ trong lúc đó
        const wait = -expectedTime() * 1000;
        if (playing && wait > 100) {
            if (audible()) fadeTo(0, wait - 100);
            switchTimer = setTimeout(syncPlayer, wait);
            return;
        }
        clearInterval(fadeTimer);
        clearTimeout(raiseTimer);
        if (fadeBase !== null) raiseTimer = setTimeout(raiseVolume, 5000);
        loadedTurn = turn;
        const options = { videoId: current.id, startSeconds: Math.max(0, expectedTime()) };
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
    if (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.CUED) raiseVolume();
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
    const active = Boolean(remote.current && remote.playing);
    document.querySelector(".now").classList.toggle("playing", active);
    $("playPauseBtn").replaceChildren(icon(active ? "pause" : "play"));
    updateYardMusic();
}

function updateFavButton() {
    const id = remote?.current?.id;
    const isFav = Boolean(id && favorites.some(f => f.id === id));
    $("favBtn").disabled = !id;
    $("favBtn").setAttribute("aria-pressed", isFav);
}

function formatClock(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

function updateProgress() {
    if (!playerReady || !remote?.current) {
        $("nowProgress").hidden = true;
        return;
    }
    const dur = player.getDuration?.() || 0;
    const cur = switchingSong() ? 0 : player.getCurrentTime?.() ?? expectedTime();
    if (!dur) {
        $("nowProgress").hidden = true;
        return;
    }
    $("nowProgress").hidden = false;
    const elapsed = formatClock(cur), duration = formatClock(dur);
    if ($("nowElapsed").textContent !== elapsed) $("nowElapsed").textContent = elapsed;
    if ($("nowDuration").textContent !== duration) $("nowDuration").textContent = duration;
    $("nowBar").style.width = `${Math.min(100, Math.max(0, (cur / dur) * 100))}%`;
}
setInterval(() => {
    if (!roomCovered() && remote?.current) updateProgress();
}, 500);

// Nền mờ theo ảnh bìa. Thu ảnh xuống vài chấm rồi phóng to lại là đã mờ sẵn, không cần filter blur
// (blur toàn màn hình phải vẽ lại từng khung hình lúc đổi bài nên bị khựng). Hai lớp đổi nhau bằng độ trong suốt.
let backdropId = null;
function paintBackdrop(id = null) {
    if (id === backdropId) return;
    backdropId = id;
    const box = $("backdrop");
    const swap = next => {
        const old = [...box.children];
        if (next) {
            box.append(next);
            void next.offsetWidth;              // để hiệu ứng hiện dần chạy
            next.classList.add("on");
        }
        setTimeout(() => old.forEach(c => c.remove()), next ? 1100 : 0);
    };
    if (!id) return swap(null);
    const img = new Image();
    img.onload = () => {
        if (backdropId !== id) return;          // đã sang bài khác trong lúc tải
        const tiny = el("canvas", { width: 9, height: 6 });
        const small = tiny.getContext("2d");
        small.filter = "saturate(1.7)";         // máy không hỗ trợ thì bỏ qua, chỉ nhạt màu hơn
        small.drawImage(img, 0, 0, 9, 6);
        const canvas = el("canvas", { width: 144, height: 96 });
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(tiny, 0.5, 0.5, 8, 5, 0, 0, 144, 96);
        swap(canvas);
    };
    img.src = thumb(id);
}

function renderNow() {
    const current = remote.current;
    $("idle").hidden = Boolean(current);
    $("nowTitle").textContent = current ? current.title : "Đang chờ bài hát";
    $("nowTitle").title = current ? current.title : "";
    $("nowBy").textContent = current ? `Thêm bởi ${current.addedBy}` : "—";
    $("nowNote").hidden = !current?.note;
    $("nowNote").textContent = current?.note ? `📝 ${current.note}` : "";
    $("vinylCover").src = current ? thumb(current.id) : "";
    $("skipBtn").disabled = $("dropBtn").disabled = $("playPauseBtn").disabled = $("rewindBtn").disabled = $("forwardBtn").disabled = !current || lockedForMe();
    updateFavButton();
    updateProgress();
    $("nowCover").hidden = !current;
    if (current) $("nowCover").src = thumb(current.id);
    paintBackdrop(current?.id);
    baseTitle = current ? `♪ ${current.title}` : roomOptions.title;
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
$("favBtn").onclick = () => remote?.current && socket.emit("toggleFavorite", { id: remote.current.id, title: remote.current.title });

$("playPauseBtn").onclick = () => {
    if (!remote?.current || !playerReady || switchingSong()) return;
    const nextPlaying = !remote.playing;
    const time = player.getCurrentTime?.() ?? expectedTime();
    ignoreUntil = Date.now() + 1500;
    if (nextPlaying) player.playVideo();
    else player.pauseVideo();
    remote = { ...remote, playing: nextPlaying, time };
    receivedAt = Date.now();
    renderPlaying();
    socket.emit(nextPlaying ? "play" : "pause", { turn: remote.turn, time });
};

$("rewindBtn").onclick = () => {
    if (!remote?.current || !playerReady) return;
    const cur = player.getCurrentTime?.() ?? expectedTime();
    seekToTimestamp(Math.max(0, cur - 10));
};

$("forwardBtn").onclick = () => {
    if (!remote?.current || !playerReady) return;
    const cur = player.getCurrentTime?.() ?? expectedTime();
    const dur = player.getDuration?.() || Infinity;
    seekToTimestamp(Math.min(dur, cur + 10));
};

$("progressTrack").onclick = e => {
    if (!remote?.current || !playerReady) return;
    const dur = player.getDuration?.() || 0;
    if (!dur) return;
    const rect = $("progressTrack").getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    seekToTimestamp(ratio * dur);
};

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
    $("shuffleBtn").disabled = queue.length < 2 || lockedForMe();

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
                v.note ? el("div", { className: "track-note", title: v.note }, `📝 ${v.note}`) : null,
                el("div", { className: "muted small" }, v.addedBy)),
            isAdmin ? iconButton("bolt", "Phát ngay (Admin)", () => socket.emit("adminPlayNow", { uid: v.uid }), "admin-act") : null,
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
let searchTimer;
$("results").setAttribute("aria-live", "polite");
function closeResults() {
    clearTimeout(searchTimer);
    lastQuery = "";
    $("results").hidden = true;
}
$("searchInput").addEventListener("input", closeResults);
socket.on("disconnect", closeResults);
const showMessage = text => {
    $("results").replaceChildren(el("p", { className: "muted" }, text));
    $("results").hidden = false;
};

function emitAdd(idOrUrl) {
    const note = $("noteInput").value.trim().slice(0, 80);
    socket.emit("add", note ? { id: idOrUrl, note } : idOrUrl);
    $("noteInput").value = "";
}

$("noteToggleBtn").onclick = () => {
    const open = $("noteInput").hidden;
    $("noteInput").hidden = !open;
    $("noteToggleBtn").setAttribute("aria-pressed", open);
    if (open) $("noteInput").focus();
};

$("searchForm").onsubmit = e => {
    e.preventDefault();
    const q = $("searchInput").value.trim().slice(0, 100);
    if (!q) return;
    if (!socket.connected) return toast("Đang mất kết nối. Thử lại khi có mạng nhé.", "error");
    const raw = $("searchInput").value.trim();
    if (YouTubeId.parseVideoId(raw) || YouTubeId.parsePlaylistId(raw)) {
        emitAdd(raw);
        $("searchInput").value = "";
        closeResults();
    } else if (/^https?:\/\//i.test(raw)) {
        toast("Link này không phải video YouTube", "error");
    } else {
        if (lastQuery === q) return;
        clearTimeout(searchTimer);
        lastQuery = q;
        searchTimer = setTimeout(() => {
            lastQuery = "";
            showMessage("Tìm hơi lâu. Thử lại hoặc dán link YouTube nhé.");
        }, 12000);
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
    clearTimeout(searchTimer);
    lastQuery = "";
    if (error) return showMessage(SEARCH_ERRORS[error] || SEARCH_ERRORS.SearchFailed);
    if (!items.length) return showMessage("Không tìm thấy bài nào");
    $("results").replaceChildren(...items.map(v => el("button", {
        type: "button",
        className: "result",
        onclick: () => {
            if (!socket.connected) return toast("Chờ kết nối lại rồi chọn bài nhé.", "error");
            emitAdd(v.id);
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

function messageWrap(id) {
    return id && $("messages").querySelector('[data-msg-id="' + CSS.escape(id) + '"]');
}
function disableQuote(button) {
    button.disabled = true;
    button.textContent = "Tin gốc không còn trong lịch sử";
    button.removeAttribute("title");
}
function makeQuote(rep) {
    const button = el("button", {
        type: "button", className: "reply-quote", title: "Xem tin gốc",
        ondblclick: e => e.stopPropagation(),
        onclick: () => {
            const target = messageWrap(rep.id);
            if (!target) return disableQuote(button);
            const box = $("messages");
            const top = box.scrollTop + target.getBoundingClientRect().top - box.getBoundingClientRect().top
                - (box.clientHeight - target.offsetHeight) / 2;
            box.scrollTo({ top, behavior: reducedMotion.matches ? "instant" : "smooth" });
            target.classList.add("quote-target");
            clearTimeout(target.quoteTimer);
            target.quoteTimer = setTimeout(() => target.classList.remove("quote-target"), 2200);
        }
    }, el("strong", {}, rep.name + " · "), rep.text);
    button.dataset.quoteId = rep.id || "";
    if (rep.unavailable || !messageWrap(rep.id)) disableQuote(button);
    return button;
}
function forgetQuote(id) {
    if (!id) return;
    $("messages").querySelectorAll('[data-quote-id="' + CSS.escape(id) + '"]').forEach(disableQuote);
    if (replyTo?.id === id) setReply(null);
}

function addToChat(node) {
    const box = $("messages");
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.append(node);
    while (box.children.length > 200) {
        const first = box.firstElementChild;
        forgetQuote((first.dataset.msgId || first.querySelector("[data-msg-id]")?.dataset.msgId));
        first.remove();
    }
    if (atBottom) box.scrollTop = box.scrollHeight;
}

function setReply(msg) {
    replyTo = msg ? { id: msg.id, name: msg.name, text: msg.gif ? "[GIF]" : msg.shot ? "[Ảnh tạm]" : (msg.message || "").slice(0, 80) } : null;
    $("replyBar").hidden = !replyTo;
    $("replyText").textContent = replyTo ? `Trả lời ${replyTo.name}: ${replyTo.text}` : "";
    if (replyTo) $("chatInput").focus();
}
$("replyText").setAttribute("aria-live", "polite");
$("chatInput").addEventListener("keydown", e => {
    if (e.key === "Escape" && !e.isComposing && replyTo) setReply(null);
});
$("cancelReply").onclick = () => setReply(null);

let typingTimer = null;
let lastTypingSent = 0;
$("chatInput").addEventListener("input", () => {
    const hasText = $("chatInput").value.trim().length > 0;
    if (!hasText) {
        clearTimeout(typingTimer);
        socket.emit("typing", false);
        return;
    }
    if (Date.now() - lastTypingSent > 1800) {
        lastTypingSent = Date.now();
        socket.emit("typing", true);
    }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => socket.emit("typing", false), 2500);
});

$("chatForm").onsubmit = e => {
    e.preventDefault();
    let message = $("chatInput").value.trim();
    if (!message && !pendingShot) return;
    for (const [code, emoji] of [[":D", "😄"], [":)", "🙂"], ...(friendsMode() ? [] : [["<3", "❤️"]])]) message = message.replaceAll(code, emoji);
    clearTimeout(typingTimer);
    socket.emit("typing", false);
    if (pendingShot) {
        socket.emit("chat", { text: message, replyTo, photo: pendingShot, minutes: Number($("shotMinutes").value) });
        setShot(null);
    } else socket.emit("chat", replyTo ? { text: message, replyTo } : message);
    $("chatInput").value = "";
    setReply(null);
};

const scrollChat = () => { $("messages").scrollTop = $("messages").scrollHeight; };

// ---------- Ảnh tạm trong chat: chọn hoặc dán (Ctrl+V), hết giờ server tự xoá ----------
let pendingShot = null;
function setShot(data) {
    pendingShot = data;
    $("shotBar").hidden = !data;
    if (data) {
        $("shotPreview").src = data;
        $("chatInput").focus();
    } else $("shotPreview").removeAttribute("src");
}
async function pickShot(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Chỉ gửi được ảnh thôi nhé", "error");
    try {
        setShot(await compressPhoto(file, 1920));       // ảnh màn hình cần nét hơn để đọc được chữ
    } catch {
        toast("Không đọc được ảnh này, thử ảnh khác nhé", "error");
    }
}
$("shotBtn").onclick = () => $("shotFile").click();
$("cancelShot").onclick = () => setShot(null);
$("shotFile").onchange = () => {
    const file = $("shotFile").files[0];
    $("shotFile").value = "";
    pickShot(file);
};
document.addEventListener("paste", e => {
    const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith("image/"));
    if (!file || !chatOpen() || !$("checkinPage").hidden || !$("drawPage").hidden) return;
    e.preventDefault();
    pickShot(file);
});

const shotLeft = until => `⏳ Tự xoá sau ${Math.max(1, Math.ceil((until - Date.now()) / 60000))} phút`;
function shotView(shot) {
    const img = gifImage(`/shot/${shot.photo}`);
    img.alt = "Ảnh tạm";
    const left = el("span", { className: "shot-left" }, shotLeft(shot.until));
    left.dataset.until = shot.until;
    return [el("button", { type: "button", className: "shot-open", title: "Xem ảnh to", onclick: () => openPhoto(img.src) }, img), left];
}
setInterval(() => {
    for (const left of document.querySelectorAll(".shot-left")) left.textContent = shotLeft(Number(left.dataset.until));
}, 30000);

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

function parseTimestamp(str) {
    const parts = str.split(":").map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
}

function seekToTimestamp(seconds) {
    if (!remote?.current || !playerReady || switchingSong()) return;
    ignoreUntil = Date.now() + 1500;
    player.seekTo(seconds, true);
    remote = { ...remote, time: seconds };
    receivedAt = Date.now();
    socket.emit(remote.playing ? "play" : "pause", { turn: remote.turn, time: seconds });
    updateProgress();
}

function renderMessageText(text) {
    const nodes = [];
    const re = /\b(\d{1,2}:[0-5]\d(?::[0-5]\d)?)\b/g;
    let lastIndex = 0;
    for (const match of text.matchAll(re)) {
        if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
        const sec = parseTimestamp(match[1]);
        nodes.push(el("button", {
            type: "button",
            className: "ts-link",
            title: "Tua cả phòng tới đoạn này",
            onclick: () => seekToTimestamp(sec)
        }, match[1]));
        lastIndex = match.index + match[0].length;
    }
    if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
    return nodes;
}

function renderMessage(data) {
    const { id, name, message, gif, shot, time, mine, avatar: emoji, replyTo: rep, likeCount = 0, likedByMe = false, likedBy = [], admin = false } = data;
    const crown = admin ? el("span", { className: "msg-crown", title: "Admin" }, "👑") : null;
    crown?.setAttribute("role", "img");
    crown?.setAttribute("aria-label", "Admin");
    const bubble = el("div", { className: `msg ${mine ? "me" : ""} ${admin ? "by-admin" : ""}` },
        el("b", {}, crown, name),
        rep ? makeQuote(rep) : null,
        ...(shot ? shotView(shot) : []),
        ...(gif ? [gifImage(gif)] : renderMessageText(message || "")),
        el("time", {}, new Date(time).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })));

    const likeBtn = el("button", {
        type: "button",
        className: `msg-act ${likedByMe ? "liked" : ""}`,
        title: likedBy.length ? `Đã thích: ${likedBy.join(", ")}` : "Thích",
        onclick: () => id && socket.emit("likeMessage", id)
    }, likeCount ? `👍 ${likeCount}` : "👍");

    const replyBtn = el("button", {
        type: "button",
        className: "msg-act reply-action",
        title: "Trả lời",
        onclick: () => setReply(data)
    }, icon("reply"), " Trả lời");

    const pinBtn = isAdmin && id ? el("button", {
        type: "button",
        className: "msg-act",
        title: "Ghim tin nhắn (Admin)",
        onclick: () => socket.emit("pinMessage", id)
    }, "📌") : null;

    const deleteBtn = (isAdmin || (shot && mine)) && id ? el("button", {
        type: "button",
        className: "msg-act danger",
        title: shot && mine ? "Xoá ảnh ngay" : "Xoá tin nhắn (Admin)",
        onclick: () => socket.emit("deleteMessage", id)
    }, "🗑️") : null;

    if (id) bubble.ondblclick = () => socket.emit("likeMessage", id);

    const actions = el("div", { className: `msg-actions ${likeCount ? "has-likes" : ""}` }, likeBtn, replyBtn, pinBtn, deleteBtn);
    const wrap = el("div", { className: `msg-wrap ${mine ? "me" : ""}` }, bubble, actions);
    if (id) wrap.dataset.msgId = id;
    addToChat(mine ? wrap : el("div", { className: "msg-row" }, avatar(name || "?", emoji), wrap));
}

socket.on("pinnedMessage", pin => {
    $("pinnedBar").hidden = !pin;
    $("pinnedText").textContent = pin ? `📌 ${pin.name}: ${pin.text}` : "";
});

$("unpinBtn").onclick = () => socket.emit("pinMessage", null);
$("clearChatBtn").onclick = () => {
    if (confirm("Xoá toàn bộ lịch sử chat của phòng?")) socket.emit("clearChat");
};

socket.on("messageDeleted", id => {
    const wrap = document.querySelector(`[data-msg-id="${CSS.escape(id)}"]`);
    if (wrap) (wrap.closest(".msg-row") || wrap).remove();
    forgetQuote(id);
});

socket.on("messageLiked", ({ id, likeCount, likedByMe, likedBy }) => {
    const wrap = document.querySelector(`[data-msg-id="${CSS.escape(id)}"]`);
    if (!wrap) return;
    const actions = wrap.querySelector(".msg-actions");
    const likeBtn = actions?.querySelector(".msg-act");
    if (!likeBtn) return;
    likeBtn.className = `msg-act ${likedByMe ? "liked" : ""}`;
    likeBtn.textContent = likeCount ? `👍 ${likeCount}` : "👍";
    likeBtn.title = likedBy.length ? `Đã thích: ${likedBy.join(", ")}` : "Thích";
    actions.classList.toggle("has-likes", likeCount > 0);
});

socket.on("typing", ({ name, typing }) => {
    if (typing) typingUsers.add(name);
    else typingUsers.delete(name);
    $("typing").hidden = typingUsers.size === 0;
    $("typing").textContent = typingUsers.size ? `${[...typingUsers].join(", ")} đang nhắn…` : "";
});

socket.on("history", list => {
    $("messages").replaceChildren();
    list.forEach(renderMessage);
    if (replyTo && !messageWrap(replyTo.id)) setReply(null);
    scrollChat();
});

socket.on("chat", data => {
    renderMessage(data);
    if (data.mine) scrollChat();
    else {
        if (!chatOpen() || document.hidden) setUnread(unread + 1);
        if (document.hidden || !chatOpen()) playChime();
    }
});

// ---------- GIF ----------
let gifSearchOn = false;
let lastGifQuery = "", gifTimer;
function clearGifSearch() {
    clearTimeout(gifTimer);
    lastGifQuery = "";
    $("gifGrid").replaceChildren();
}
$("gifInput").addEventListener("input", clearGifSearch);
socket.on("disconnect", clearGifSearch);

function setupGifPanel(searchOn) {
    gifSearchOn = searchOn;
    $("gifInput").placeholder = searchOn ? "Tìm GIF hoặc dán link" : "Dán link GIF (GIPHY / Tenor)";
    $("gifCredit").hidden = !searchOn;
}

function toggleEmojiPanel(open) {
    $("emojiPanel").hidden = !open;
    $("emojiBtn").setAttribute("aria-pressed", open);
    if (open) toggleGifPanel(false);
}

const CHAT_EMOJIS = [
    "❤️", "🩷", "🥰", "😘", "😍", "🤗", "🫂", "🥺",
    "🥹", "😂", "🤣", "😊", "😉", "😋", "😴", "😭",
    "🔥", "✨", "🎉", "🥳", "👏", "🫶", "🤞", "🙏",
    "🎧", "🎵", "🎶", "☕", "🌙", "⭐", "🌸", "🍓"
];

function renderSocialButtons() {
    const emojis = friendsMode()
        ? ["👍", "🙌", "🤝", "🤩", "😎", "🤪", "👋", "🥺", ...CHAT_EMOJIS.slice(8).map(e => e === "🫶" ? "✌️" : e)]
        : CHAT_EMOJIS;
    $("emojiPanel").replaceChildren(...emojis.map(emoji => el("button", {
        type: "button",
        className: "emoji-item",
        onclick: () => {
            const input = $("chatInput");
            const start = input.selectionStart ?? input.value.length;
            const end = input.selectionEnd ?? input.value.length;
            input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
            input.focus();
            input.setSelectionRange(start + emoji.length, start + emoji.length);
            input.dispatchEvent(new Event("input"));
        }
    }, emoji)));
    renderReactions();
}

$("emojiBtn").onclick = () => toggleEmojiPanel($("emojiPanel").hidden);

function toggleGifPanel(open) {
    $("gifPanel").hidden = !open;
    $("gifBtn").setAttribute("aria-pressed", open);
    if (open) {
        toggleEmojiPanel(false);
        $("gifInput").focus();
    }
}
const gifNote = text => $("gifGrid").replaceChildren(el("p", { className: "muted small" }, text));

function sendGif(url) {
    socket.emit("chat", replyTo ? { text: url, replyTo } : url);
    setReply(null);
    $("gifInput").value = "";
    clearGifSearch();
    toggleGifPanel(false);
}

$("gifBtn").onclick = () => toggleGifPanel($("gifPanel").hidden);
$("gifForm").onsubmit = e => {
    e.preventDefault();
    const text = $("gifInput").value.trim();
    if (!text) return;
    if (!socket.connected) return gifNote("Mất kết nối. Thử lại khi có mạng nhé.");
    if (/^https:\/\/\S+$/i.test(text)) return sendGif(text);
    if (!gifSearchOn) return gifNote("Hãy dán link GIF. Muốn tìm theo từ khoá cần thêm GIPHY_API_KEY.");
    if (lastGifQuery === text.slice(0, 50)) return;
    clearGifSearch();
    lastGifQuery = text.slice(0, 50);
    gifTimer = setTimeout(() => {
        clearGifSearch();
        gifNote("Tìm GIF quá lâu. Thử lại nhé.");
    }, 12000);
    gifNote("Đang tìm GIF…");
    socket.emit("gifSearch", lastGifQuery);
};

socket.on("gifResults", ({ q, items, error }) => {
    if (q !== lastGifQuery) return;
    clearGifSearch();
    if (error === "limit") return gifNote("Bạn tìm GIF nhanh quá, chờ chút nhé.");
    if (error) return gifNote("Tìm GIF đang lỗi, thử lại sau");
    if (!items.length) return gifNote("Không có GIF nào");
    $("gifGrid").replaceChildren(...items.map(url =>
        el("button", { type: "button", onclick: () => sendGif(url) }, el("img", { src: url, alt: "GIF", loading: "lazy" }))));
});

// ---------- Cảm xúc & Gửi ôm ----------
function spawnFloater(emoji, label) {
    const node = el("div", { className: "floater" }, notoImg(emoji, true, "floater-emoji"), label ? el("small", {}, label) : null);
    node.style.left = `${8 + Math.random() * 78}%`;
    node.onanimationend = () => node.remove();
    $("floaters").append(node);
    while ($("floaters").children.length > 40) $("floaters").firstChild.remove();
}

function renderReactions() {
    const reactions = friendsMode() ? ["👍", "🎉", "😂", "🔥", "😢"] : ["❤️", "🥰", "😂", "🔥", "😢"];
    $("reactions").replaceChildren(...reactions.map(emoji => {
        const button = el("button", { type: "button", className: "reaction", title: emoji, onclick: () => socket.emit("react", emoji) },
            notoImg(emoji, false, "reaction-emoji"));
        button.setAttribute("aria-label", `Thả ${emoji}`);
        animateOnHover(button, emoji);
        return button;
    }));
}

$("nudgeBtn").onclick = () => socket.emit("nudge");

socket.on("reaction", ({ emoji, name }) => spawnFloater(emoji, name));

socket.on("nudge", ({ name }) => {
    const app = document.querySelector(".app");
    app.classList.remove("nudged");
    void app.offsetWidth;
    app.classList.add("nudged");
    setTimeout(() => app.classList.remove("nudged"), 600);
    (friendsMode() ? ["🙌", "🎉", "🙌", "✨", "👏"] : ["🫂", "❤️", "💖", "✨", "🥰"]).forEach((em, i) => {
        setTimeout(() => spawnFloater(em, i === 0 ? name : ""), i * 70);
    });
    playChime();
    toast(friendsMode() ? `${name} vừa đập tay với cả phòng 🙌` : `${name} vừa gửi một cái ôm 🫂`);
});

// Chỉ tính thời gian hiển thị khi người dùng đang xem phòng.
let presenceTimer;
function schedulePresenceExpiry() {
    clearTimeout(presenceTimer);
    const box = $("presenceAlerts");
    if (document.hidden || !box.firstChild) return;
    const deadline = Date.now() + 8000;
    for (const row of box.children) row.expiresAt ??= deadline;
    presenceTimer = setTimeout(() => {
        while (box.firstChild && box.firstChild.expiresAt <= Date.now()) box.firstChild.remove();
        schedulePresenceExpiry();
    }, Math.max(0, box.firstChild.expiresAt - Date.now()));
}
document.addEventListener("visibilitychange", () => {
    for (const row of $("presenceAlerts").children) row.expiresAt = null;
    schedulePresenceExpiry();
});

socket.on("notice", (text, info) => {
    if (info?.kind === "join" || info?.kind === "leave") {
        if (info.name) {
            roomLog = [...roomLog, info].slice(-50);
            if (activityDialog.open) renderRoomLog();
        }
        const time = new Date(info.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
        const symbol = info.kind === "join" ? "↪" : "↩";
        const box = $("presenceAlerts");
        box.append(el("div", { className: "toast presence presence-" + info.kind },
            el("span", { ariaHidden: "true" }, symbol), el("strong", {}, text), el("time", {}, time)));
        while (box.children.length > 3) box.firstChild.remove();
        schedulePresenceExpiry();
        addToChat(el("div", { className: "system presence-log presence-" + info.kind }, `${symbol} ${text} · ${time}`));
        playChime();
        return;
    }
    addToChat(el("div", { className: "system" }, text));
    toast(text);
});
socket.on("problem", text => toast(text, "error"));

const activityDialog = $("activityDialog");
let roomPeople = [], roomLog = [], roomClockOffset = 0, activityRefresh;
function renderRoomPeople() {
    const time = Date.now() + roomClockOffset;
    $("activityPeople").replaceChildren(...roomPeople.map(person => {
        const minutes = Math.max(0, Math.floor((time - person.since) / 60000));
        const duration = minutes >= 60 ? Math.floor(minutes / 60) + " giờ " + minutes % 60 + " phút"
            : minutes ? minutes + " phút" : "dưới 1 phút";
        const state = { online: "Đang xem phòng", away: "Ở tab khác", reconnecting: "Đang kết nối lại" }[person.state];
        return el("div", { className: "activity-person state-" + person.state }, avatar(person.name, person.avatar),
            el("div", {}, el("strong", {}, person.name), person.status ? " · " + person.status : "",
                el("div", { className: "muted" }, state + " · " + duration)));
    }));
}
function renderRoomLog() {
    $("activityLog").replaceChildren(...roomLog.slice().reverse().map(event => {
        const entered = event.kind === "join";
        const time = new Date(event.at).toLocaleString("vi-VN", {
            day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
        });
        return el("div", { className: "activity-event" },
            el("span", { className: entered ? "entered" : "departed", ariaHidden: "true" }, entered ? "↪" : "↩"),
            el("span", {}, el("strong", {}, event.name), entered ? " vào phòng" : " rời phòng"),
            el("time", { className: "muted" }, time));
    }));
}
function refreshInvite() {
    if (friendsMode()) return;
    const partner = gardenState?.planet?.partner;
    $("invitePartner").disabled = !partner || !socket.connected;
    $("invitePartner").textContent = partner ? "Mời " + partner + " nghe nhạc" : "Mời người ấy nghe nhạc";
    $("inviteFeedback").textContent = !myAccount ? "Đăng nhập để mời người ấy."
        : !partner ? "Ghép đôi ở Điểm danh → Hành tinh để gửi lời mời."
        : "Gửi thông báo đến thiết bị của người ấy khi họ vắng mặt.";
}
$("userCount").onclick = () => {
    renderRoomPeople();
    renderRoomLog();
    refreshInvite();
    activityDialog.showModal();
    activityRefresh = setInterval(renderRoomPeople, 15000);
};
activityDialog.onclose = () => clearInterval(activityRefresh);
$("invitePartner").onclick = () => {
    if (!socket.connected) return;
    $("invitePartner").disabled = true;
    $("inviteFeedback").textContent = "Đang gửi lời mời…";
    socket.emit("invitePartner");
};
socket.on("inviteResult", text => {
    $("invitePartner").disabled = false;
    $("inviteFeedback").textContent = text;
    if (!activityDialog.open) toast(text);
});
socket.on("roomActivityLog", list => {
    roomLog = list;
    if (activityDialog.open) renderRoomLog();
});
socket.on("roomActivity", ({ people, at }) => {
    roomPeople = people;
    roomClockOffset = at - Date.now();
    if (activityDialog.open) renderRoomPeople();
});
socket.on("disconnect", () => activityDialog.close());
socket.on("joined", () => { if (document.hidden) socket.emit("roomAway", true); });
document.addEventListener("visibilitychange", () => {
    if (socket.connected) socket.emit("roomAway", document.hidden);
});

socket.on("users", list => {
    $("userCount").textContent = list.length + " online";
    $("online").title = list.map(u => `${u.isAdmin ? "👑 " : ""}${u.name}${u.status ? ` (${u.status})` : ""}`).join(", ");
    const shown = list.slice(0, 5).map(u => avatar(u.status ? `${u.name} · ${u.status}` : u.name, u.avatar));
    if (list.length > 5) shown.push(el("div", { className: "avatar" }, `+${list.length - 5}`));
    $("avatars").replaceChildren(...shown);
    $("moodChips").replaceChildren(...list
        .filter(u => u.status)
        .slice(0, 3)
        .map(u => el("span", { className: "mood-chip" }, `${u.avatar || u.name}: ${u.status}`)));
});

document.querySelectorAll(".tab").forEach(tab => {
    tab.onclick = () => {
        document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
        $("tab-queue").hidden = tab.dataset.tab !== "queue";
        $("tab-saved").hidden = tab.dataset.tab !== "saved";
        $("tab-chat").hidden = tab.dataset.tab !== "chat";
        $("tab-game").hidden = tab.dataset.tab !== "game";
        $("tab-admin").hidden = tab.dataset.tab !== "admin";
        if (tab.dataset.tab === "admin") { renderAdmin(); socket.emit("pro", {action:"get"}); }
        if (gameOpen()) $("gameDot").hidden = true;
        if (chatOpen()) {
            setUnread(0);
            $("messages").scrollTop = $("messages").scrollHeight;
        }
    };
});

// ---------- Yêu thích & Vừa nghe ----------
function renderSaved() {
    $("savedCount").textContent = favorites.length;
    $("gachaBtn").disabled = favorites.length === 0;
    updateFavButton();
    $("favorites").replaceChildren(...(favorites.length
        ? favorites.map(v => el("li", { className: "track" },
            el("img", { src: thumb(v.id), alt: "" }),
            el("div", { className: "track-info" },
                el("div", { className: "track-title", title: v.title }, v.title),
                el("div", { className: "muted small" }, v.addedBy || "Đã lưu")),
            iconButton("plus", "Thêm vào hàng đợi", () => emitAdd(v.id)),
            iconButton("xmark", "Bỏ yêu thích", () => socket.emit("toggleFavorite", { id: v.id, title: v.title }), "danger")))
        : [el("li", { className: "empty" }, "Chưa có bài yêu thích nào")]));

    $("recent").replaceChildren(...(recent.length
        ? recent.map(v => el("li", { className: "track" },
            el("img", { src: thumb(v.id), alt: "" }),
            el("div", { className: "track-info" },
                el("div", { className: "track-title", title: v.title }, v.title),
                el("div", { className: "muted small" }, v.addedBy || "")),
            iconButton("plus", "Nghe lại", () => emitAdd(v.id))))
        : [el("li", { className: "empty" }, "Chưa có bài vừa nghe")]));
}

socket.on("favorites", list => { favorites = list || []; renderSaved(); });
socket.on("recent", list => { recent = list || []; renderSaved(); });

$("gachaBtn").onclick = () => {
    if (!favorites.length) return toast("Chưa có bài đã thích để bốc ngẫu nhiên", "error");
    const pool = favorites.length > 1 && remote?.current
        ? favorites.filter(f => f.id !== remote.current.id)
        : favorites;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    emitAdd(pick.id);
    toast(`🎲 Bốc trúng: ${pick.title}`);
};

// ---------- Hẹn giờ ngủ ----------
const SLEEP_OPTIONS = [
    { label: "Tắt hẹn giờ", payload: { mode: "off" } },
    { label: "Hết bài này", payload: { mode: "end" } },
    { label: "15 phút", payload: { minutes: 15 } },
    { label: "30 phút", payload: { minutes: 30 } },
    { label: "60 phút", payload: { minutes: 60 } }
];

function renderSleepMenu() {
    $("sleepMenu").replaceChildren(...SLEEP_OPTIONS.map(opt => el("button", {
        type: "button",
        className: "popover-item",
        onclick: () => {
            socket.emit("sleepTimer", opt.payload);
            $("sleepMenu").hidden = true;
        }
    }, opt.label)));
}
renderSleepMenu();

$("sleepBtn").onclick = e => {
    e.stopPropagation();
    $("statusMenu").hidden = true;
    $("sleepMenu").hidden = !$("sleepMenu").hidden;
};

let sleepTick = null;
function updateSleepBadge() {
    const active = sleepState.mode !== "off";
    $("sleepBtn").setAttribute("aria-pressed", active);
    $("sleepBadge").hidden = !active;
    if (!active) return;
    if (sleepState.mode === "end") {
        $("sleepBadge").textContent = "1 bài";
        return;
    }
    const mins = Math.max(1, Math.ceil((sleepState.endsAt - Date.now()) / 60000));
    $("sleepBadge").textContent = `${mins}p`;
}

socket.on("sleepTimer", state => {
    sleepState = state || { mode: "off", endsAt: null };
    clearInterval(sleepTick);
    updateSleepBadge();
    if (sleepState.mode === "time") sleepTick = setInterval(updateSleepBadge, 15000);
});

// ---------- Trạng thái tâm trạng ----------
const MOODS = RoomTheme.moods;
function applyStatus(val) {
    myStatus = val;
    localStorage.setItem("status", val);
    $("statusBtn").setAttribute("aria-pressed", Boolean(val));
    $("statusBtn").title = val ? `Trạng thái: ${val}` : "Trạng thái tâm trạng";
    if ($("join").hidden) socket.emit("status", val);
}

function renderStatusMenu() {
    const custom = el("input", {
        className: "popover-input",
        maxLength: 24,
        placeholder: "Tự nhập (Enter)…",
        value: MOODS.includes(myStatus) ? "" : myStatus
    });
    custom.onkeydown = e => {
        if (e.key === "Enter") {
            e.preventDefault();
            applyStatus(custom.value.trim());
            $("statusMenu").hidden = true;
            renderStatusMenu();
        }
    };
    $("statusMenu").replaceChildren(
        ...MOODS.map(m => el("button", {
            type: "button",
            className: `popover-item ${myStatus === m ? "active" : ""}`,
            onclick: () => {
                applyStatus(myStatus === m ? "" : m);
                $("statusMenu").hidden = true;
                renderStatusMenu();
            }
        }, m)),
        ...(myStatus ? [el("button", {
            type: "button",
            className: "popover-item",
            onclick: () => {
                applyStatus("");
                $("statusMenu").hidden = true;
                renderStatusMenu();
            }
        }, "Xoá trạng thái")] : []),
        custom
    );
}
renderStatusMenu();
applyStatus(myStatus);

$("statusBtn").onclick = e => {
    e.stopPropagation();
    $("sleepMenu").hidden = true;
    $("installMenu").hidden = true;
    $("statusMenu").hidden = !$("statusMenu").hidden;
};

// ---------- Thêm vào màn hình chính (iPhone / iPad) ----------
// iOS không cho web tự cài, nên nút này chỉ hiện hướng dẫn bấm Chia sẻ → Thêm vào MH chính.
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
$("installWrap").hidden = !isIOS || isStandalone;
$("installBtn").onclick = e => {
    e.stopPropagation();
    $("sleepMenu").hidden = true;
    $("statusMenu").hidden = true;
    const open = $("installMenu").hidden;
    $("installMenu").hidden = !open;
    $("installBtn").setAttribute("aria-expanded", open);
};

document.addEventListener("click", e => {
    if (!e.target.closest(".popover-wrap")) {
        $("sleepMenu").hidden = true;
        $("statusMenu").hidden = true;
        $("installMenu").hidden = true;
        $("installBtn").setAttribute("aria-expanded", false);
    }
});

// ---------- Âm thanh thông báo ----------
function setSound(on) {
    soundOn = on;
    localStorage.setItem("sound", on ? "1" : "0");
    $("soundBtn").setAttribute("aria-pressed", on);
    $("soundBtn").replaceChildren(icon(on ? "bell" : "bell-slash"));
}
$("soundBtn").onclick = () => { setSound(!soundOn); if (soundOn) playChime(); };
setSound(soundOn);

// ---------- Hiệu ứng nền (Tuyết / Mưa / Sao) ----------
const AMBIENCES = RoomTheme.effects;
const AMBIENCE_LABELS = { off: "Tắt hiệu ứng nền", snow: "Hiệu ứng: Tuyết rơi ❄️", rain: "Hiệu ứng: Mưa nhẹ 🌧️", stars: "Hiệu ứng: Sao lấp lánh ✨" };
let particles = [];
let ambienceRaf = null;
let yardFireworks;
let lastAmbience = 0;
function roomCovered() {
    return document.hidden || roomApp.inert || !$("checkinPage").hidden || !$("drawPage").hidden;
}
function refreshRoomMotion() {
    cancelAnimationFrame(ambienceRaf);
    ambienceRaf = null;
    lastAmbience = 0;
    if (!roomCovered() && ambienceMode !== "off") ambienceRaf = requestAnimationFrame(drawAmbience);
    yardFireworks?.refresh?.();
}
const motionObserver = new MutationObserver(refreshRoomMotion);
for (const page of [roomApp, $("checkinPage"), $("drawPage")]) {
    motionObserver.observe(page, { attributes: true, attributeFilter: ["hidden", "inert"] });
}
document.addEventListener("visibilitychange", refreshRoomMotion);

function initParticles(mode, w, h) {
    const count = mode === "rain" ? 75 : mode === "snow" ? 55 : 65;
    particles = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: mode === "snow" ? 1.5 + Math.random() * 2.5 : mode === "stars" ? 0.8 + Math.random() * 1.8 : 1,
        vy: mode === "rain" ? 5 + Math.random() * 5 : mode === "snow" ? 0.6 + Math.random() * 1.2 : 0,
        vx: mode === "snow" ? (Math.random() - 0.5) * 0.6 : mode === "rain" ? -0.8 : 0,
        phase: Math.random() * Math.PI * 2
    }));
}

function drawAmbience(time) {
    if (roomCovered()) return;
    ambienceRaf = requestAnimationFrame(drawAmbience);
    const elapsed = lastAmbience ? time - lastAmbience : 1000 / 30;
    if (elapsed < 1000 / 30 - 1) return;
    lastAmbience = time;
    const step = Math.min(4, elapsed * 0.06);
    const canvas = $("ambience");
    const ctx = canvas.getContext("2d");
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    if (!particles.length) initParticles(ambienceMode, w, h);

    ctx.clearRect(0, 0, w, h);
    const light = document.documentElement.classList.contains("light");
    const color = light ? "101, 82, 224" : "255, 255, 255";

    for (const p of particles) {
        p.x += p.vx * step;
        p.y += p.vy * step;
        if (p.y > h) { p.y = -8; p.x = Math.random() * w; }
        if (p.x > w) p.x = 0;
        if (p.x < 0) p.x = w;
    }
    // Mưa và tuyết cùng một màu: gom hết vào một lần vẽ thay vì vẽ từng hạt
    if (ambienceMode === "rain") {
        ctx.strokeStyle = `rgba(${color}, 0.28)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const p of particles) {
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - 2, p.y + 12);
        }
        ctx.stroke();
    } else if (ambienceMode === "snow") {
        ctx.fillStyle = `rgba(${color}, 0.55)`;
        ctx.beginPath();
        for (const p of particles) {
            ctx.moveTo(p.x + p.r, p.y);
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        }
        ctx.fill();
    } else {
        ctx.fillStyle = `rgb(${color})`;
        for (const p of particles) {
            p.phase += 0.03 * step;
            ctx.globalAlpha = 0.15 + 0.5 * (0.5 + 0.5 * Math.sin(p.phase));
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
}

function setAmbience(mode) {
    ambienceMode = mode;
    $("ambienceBtn").setAttribute("aria-pressed", ambienceMode !== "off");
    $("ambienceBtn").title = AMBIENCE_LABELS[ambienceMode];
    particles = [];
    if (mode === "off") {
        const canvas = $("ambience");
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    }
    refreshRoomMotion();
}

let sharedTheme = RoomTheme.restore();
function requestTheme(change) {
    if (isAdmin && socket.connected) socket.emit("adminTheme", change);
}
$("ambienceBtn").onclick = () => {
    const next = AMBIENCES[(AMBIENCES.indexOf(sharedTheme.effect) + 1) % AMBIENCES.length];
    requestTheme({ effect: next });
};
const scenes = RoomTheme.scenes;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const sceneDialog = el("dialog", { className: "scene-dialog" });
sceneDialog.setAttribute("aria-labelledby", "sceneTitle");
document.body.append(sceneDialog);
const sceneGrid = el("div", { className: "scene-grid" });
const sceneHint = el("p", { className: "small muted", role: "status" });
const lightSwitch = el("button", { type: "button", className: "btn ghost small" });
const closeScene = el("button", { type: "button", className: "icon-btn", title: "Đóng", onclick: () => sceneDialog.close() }, icon("xmark"));
closeScene.setAttribute("aria-label", "Đóng");
sceneDialog.append(el("div", { className: "scene-head" }, el("h2", { id: "sceneTitle" }, "Giao diện"), closeScene),
    sceneGrid, sceneHint, lightSwitch);
function applyScene() {
    const {choice, key, light, effect} = sharedTheme;
    const label = scenes.find(([id]) => id === key)[1];
    const root = document.documentElement;
    if (key === "default") delete root.dataset.scene;
    else root.dataset.scene = key;
    root.classList.toggle("light", light);
    lightSwitch.textContent = light ? "Chuyển phòng sang nền tối" : "Chuyển phòng sang nền sáng";
    const nextEffect = reducedMotion.matches ? "off" : effect;
    if (ambienceMode !== nextEffect || !$("ambienceBtn").hasAttribute("aria-pressed")) setAmbience(nextEffect);
    for (const button of sceneGrid.children) button.setAttribute("aria-pressed", button.dataset.key === choice);
    sceneHint.textContent = (choice === "auto"
        ? "Đang dùng " + label + ". Cả phòng theo tâm trạng của Admin."
        : "Giao diện và hiệu ứng sẽ đổi ngay cho mọi người trong phòng.")
        + (reducedMotion.matches ? " Đã giảm chuyển động." : "");
    $("themeBtn").title = "Giao diện · " + label;
    if ($("petYard").querySelector(".yard-decor")) renderSeason();
}
for (const [key, label] of scenes) {
    const swatch = el("span", { className: "scene-art" });
    swatch.setAttribute("aria-hidden", "true");
    const button = el("button", { type: "button", className: "scene-option", onclick: () => requestTheme({ choice: key }) }, swatch, label);
    button.dataset.key = key;
    sceneGrid.append(button);
}
lightSwitch.onclick = () => requestTheme({ light: !sharedTheme.light });
$("themeBtn").replaceChildren(icon("palette"));
$("themeBtn").setAttribute("aria-haspopup", "dialog");
$("themeBtn").onclick = () => { if (isAdmin) sceneDialog.showModal(); };
socket.on("roomTheme", theme => {
    const previous = sharedTheme;
    sharedTheme = RoomTheme.restore(theme);
    applyScene();
    if (isAdmin && previous.effect !== sharedTheme.effect && previous.key === sharedTheme.key)
        toast(AMBIENCE_LABELS[sharedTheme.effect]);
});
reducedMotion.addEventListener?.("change", applyScene);

// ---------- Chế độ nghe nhạc: thu nhỏ video, tắt nền mờ (chỉ trên máy này) ----------
function setCompact(on) {
    document.documentElement.classList.toggle("compact", on);
    $("compactBtn").setAttribute("aria-pressed", on);
    localStorage.setItem("compact", on ? "1" : "");
}
$("compactBtn").onclick = () => setCompact(!document.documentElement.classList.contains("compact"));
setCompact(localStorage.getItem("compact") === "1");

// ---------- Mini game: Oẳn tù tì & Tic-tac-toe ----------
const RPS = {
    rock: { emoji: "✊", label: "Búa" },
    paper: { emoji: "✋", label: "Bao" },
    scissors: { emoji: "✌️", label: "Kéo" }
};
const GAMES = {
    rps: { icon: "✊✋✌️", name: "Oẳn tù tì", desc: "Ai thắng 2 ván trước thì thắng" },
    ttt: { icon: "❌⭕", name: "Tic-tac-toe", desc: "Xếp 3 quân thẳng hàng trên bàn 3×3" }
};
const MARKS = ["✕", "◯"];
const REVEAL_MS = 1100;     // thời gian "Oẳn… tù… tì!" trước khi lật bài

let gameState = null;
let shownRound = 0;
let revealUntil = 0;
let lastBoard = null;

function gameOpen() { return !$("tab-game").hidden; }
const gameButton = (text, onclick, className = "btn primary") => el("button", { type: "button", className, onclick }, text);

// Có việc cần mình làm: được mời, tới lượt, hoặc chưa chọn
function gameNeedsMe(g) {
    if (!g) return false;
    if (g.status === "waiting") return g.me === -1;
    if (g.status !== "playing" || g.me === -1) return false;
    return g.type === "ttt" ? g.turn === g.me : !g.myPick;
}

socket.on("game", state => {
    const first = gameState === null;
    gameState = state;
    if (state?.type === "rps" && state.last && state.last.round !== shownRound) {
        // Vào giữa chừng thì không diễn lại ván cũ
        if (!first) {
            revealUntil = Date.now() + REVEAL_MS;
            setTimeout(renderGame, REVEAL_MS);
        }
        shownRound = state.last.round;
    }
    if (!state?.last) shownRound = 0;
    $("gameDot").hidden = gameOpen() || !gameNeedsMe(state);
    renderGame();
});

function gameMenu() {
    return el("div", { className: "game-menu" },
        el("p", { className: "muted small game-hint" }, "Mời mọi người trong phòng chơi cùng. Người nhận lời đầu tiên sẽ là đối thủ."),
        ...Object.entries(GAMES).map(([type, g]) => el("div", { className: "game-card" },
            el("div", { className: "game-card-icon" }, g.icon),
            el("div", { className: "game-card-info" },
                el("div", { className: "game-card-name" }, g.name),
                el("div", { className: "muted small" }, g.desc)),
            gameButton("Mời chơi", () => socket.emit("gameCreate", { type })))));
}

function gameResultText(g) {
    if (g.winner === "draw") return "🤝 Hoà rồi!";
    if (g.winner === g.me) return "🎉 Bạn thắng rồi!";
    if (g.me !== -1) return "😢 Bạn thua mất rồi";
    return `🏆 ${g.players[g.winner]} thắng!`;
}

function renderTtt(g) {
    const yourTurn = g.status === "playing" && g.turn === g.me;
    const status = g.status === "over" ? gameResultText(g)
        : yourTurn ? `Tới lượt bạn (${MARKS[g.me]})`
        : `Lượt của ${g.players[g.turn]} (${MARKS[g.turn]})`;
    // Chỉ quân vừa đánh mới có hiệu ứng hiện ra
    const before = lastBoard;
    lastBoard = g.board;
    const board = el("div", { className: `ttt-board ${yourTurn ? "my-turn" : ""}` }, ...g.board.map((cell, i) => {
        const fresh = cell !== null && before?.[i] === null;
        const button = el("button", {
            type: "button",
            className: `ttt-cell ${cell === null ? "" : `mark-${cell}`} ${fresh ? "fresh" : ""} ${g.line?.includes(i) ? "win" : ""}`,
            disabled: !yourTurn || cell !== null,
            onclick: () => socket.emit("gameMove", i)
        }, cell === null ? "" : MARKS[cell]);
        button.setAttribute("aria-label", `Ô ${i + 1}${cell === null ? "" : `: ${MARKS[cell]}`}`);
        return button;
    }));
    return [el("div", { className: `game-status ${yourTurn ? "hot" : ""}` }, status), board];
}

function renderRps(g) {
    const revealing = Date.now() < revealUntil;
    const parts = [];

    // Khu lật bài: rung nắm đấm rồi mới hiện lựa chọn của hai bên
    if (g.last) {
        const [a, b] = g.last.picks;
        const result = g.last.winner === "draw" ? "Hoà ván này" : `${g.players[g.last.winner]} thắng ván ${g.last.round}`;
        parts.push(el("div", { className: `rps-reveal ${revealing ? "shaking" : "shown"}` },
            el("span", { className: "rps-hand left" }, revealing ? "✊" : RPS[a].emoji),
            el("span", { className: "rps-vs" }, revealing ? "Oẳn… tù… tì!" : result),
            el("span", { className: "rps-hand right" }, revealing ? "✊" : RPS[b].emoji)));
    }

    if (revealing) return parts;    // đang lật bài: chưa hiện ván sau
    if (g.status === "over") {
        parts.push(el("div", { className: "game-status hot" }, gameResultText(g)));
        return parts;
    }

    // Ai đã chọn, ai đang nghĩ (không lộ là chọn gì)
    parts.push(el("div", { className: "rps-picked" }, ...g.players.map((name, i) =>
        el("span", { className: g.picked[i] ? "done" : "" }, g.picked[i] ? `✓ ${name} đã chọn` : `${name} đang nghĩ…`))));

    if (g.me !== -1) {
        if (g.myPick) {
            parts.push(el("div", { className: "game-status" }, `Bạn chọn ${RPS[g.myPick].emoji} ${RPS[g.myPick].label}. Chờ ${g.players[1 - g.me]}…`));
        } else {
            parts.push(el("div", { className: "game-status hot" }, `Ván ${g.round}: chọn đi!`));
            parts.push(el("div", { className: "rps-picks" }, ...Object.entries(RPS).map(([pick, { emoji, label }]) =>
                el("button", { type: "button", className: "rps-pick", onclick: () => socket.emit("gameMove", pick) },
                    el("span", {}, emoji), el("small", {}, label)))));
        }
    } else {
        parts.push(el("div", { className: "game-status muted" }, `Ván ${g.round} · bạn đang xem`));
    }
    return parts;
}

function renderGame() {
    const g = gameState;
    if (g?.type !== "ttt") lastBoard = null;
    if (!g) return $("game").replaceChildren(gameMenu());
    const info = GAMES[g.type];
    const isPlayer = g.me !== -1;

    const head = el("div", { className: "game-head" },
        el("div", { className: "game-title" }, `${info.icon} ${info.name}`),
        // Người xem chỉ thấy "Dọn ván" khi đang chơi (dùng khi người chơi bỏ đi giữa chừng)
        g.status === "playing" || (g.status === "waiting" && isPlayer)
            ? gameButton(isPlayer ? (g.status === "waiting" ? "Huỷ lời mời" : "Huỷ ván") : "Dọn ván", () => socket.emit("gameClose"), "btn ghost small")
            : null);

    // Hai người chơi, kèm quân (caro) hoặc điểm (oẳn tù tì)
    const tag = i => g.type === "ttt" ? MARKS[i] : String(g.score[i]);
    const seat = i => el("div", { className: `game-player ${g.me === i ? "me" : ""}` },
        el("span", { className: "game-player-name" }, g.players[i] ? `${g.players[i]}${g.me === i ? " (bạn)" : ""}` : "Đang chờ…"),
        g.players[i] ? el("b", { className: `game-tag tag-${i}` }, tag(i)) : null);
    const players = el("div", { className: "game-players" }, seat(0), el("span", { className: "muted small" }, "vs"), seat(1));

    let body;
    if (g.status === "waiting") {
        body = isPlayer
            ? [el("div", { className: "game-status" }, "Đang chờ người nhận lời…"), el("div", { className: "game-waiting" }, el("span"), el("span"), el("span"))]
            : [el("div", { className: "game-status hot" }, `${g.players[0]} mời bạn chơi ${info.name}!`),
               gameButton("Nhận lời chơi", () => socket.emit("gameJoin"))];
    } else {
        body = g.type === "ttt" ? renderTtt(g) : renderRps(g);
    }

    const actions = g.status === "over" && !(g.type === "rps" && Date.now() < revealUntil)
        ? el("div", { className: "game-actions" },
            isPlayer ? gameButton("Chơi lại", () => socket.emit("gameRematch")) : null,
            gameButton("Chọn trò khác", () => socket.emit("gameClose"), "btn ghost"))
        : null;

    $("game").replaceChildren(...[head, players, ...body, actions].filter(Boolean));
}

// ---------- Trang Điểm danh: tưới cây chung mỗi ngày ----------
let gardenState = null;
let shownStage = null;
const CHECKIN_HASH = "#diem-danh";
const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

// Có link riêng #diem-danh: mở thẳng được, nút Back của điện thoại cũng đóng được
function syncCheckinPage() {
    const open = location.hash === CHECKIN_HASH;
    $("checkinPage").hidden = !open;
    document.body.classList.toggle("checkin-open", open);
    if (open) {
        renderCheckin();                // trang đóng thì không dựng, mở ra mới dựng theo dữ liệu mới nhất
        if (roomOptions.diary && myAccount && ckTab === "recap") socket.emit("recapGet", {});
        socket.emit("gardenGet");       // qua nửa đêm thì lấy lại trạng thái "hôm nay"
        $("checkinPage").scrollTop = 0;
    }
}
window.addEventListener("hashchange", syncCheckinPage);
let openedFromApp = false;     // mở từ nút trong app thì "quay lại" = lùi lịch sử
$("gardenBtn").onclick = () => {
    openedFromApp = true;
    location.hash = CHECKIN_HASH;
};
$("checkinBack").onclick = () => {
    if (openedFromApp) {
        history.back();
    } else {
        history.replaceState(null, "", location.pathname + location.search);
        syncCheckinPage();
    }
    openedFromApp = false;
};
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("checkinPage").hidden) $("checkinBack").click(); });
syncCheckinPage();

socket.on("garden", view => {
    const justWatered = gardenState && !gardenState.checkedIn && view.checkedIn;
    const grew = shownStage !== null && view.stage.index > shownStage;
    shownStage = view.stage.index;
    const testCount = g => g?.pets.filter(p => p.test).length;
    const testsChanged = testCount(gardenState) !== testCount(view);
    if (view.planet?.received && gardenState?.planet?.partner === view.planet.partner &&
        (gardenState.planet.received?.count || 0) < view.planet.received.count)
        toast("💐 " + view.planet.partner + " tặng bạn " + view.planet.received.name);
    // Keep an unfinished entry pinned to its original Vietnam date across midnight.
    if (diaryDirty && diaryLoadedFor && !diaryPick && diaryLoadedFor !== view.date) {
        diaryPick = diaryLoadedFor;
        calMonth = diaryPick.slice(0, 7);
    }
    const partnerChanged = gardenState?.planet?.partner !== view.planet?.partner;
    gardenState = view;
    if (activityDialog.open && partnerChanged) refreshInvite();
    if (testsChanged && !$("tab-admin").hidden) renderAdmin();
    $("gardenDot").hidden = !myAccount || view.checkedIn;
    renderCheckin({ justWatered, grew });
    renderYard();
});

function card(className, ...children) {
    return el("div", { className: `ck-card ${className}` }, ...children);
}

let calMonth = null;            // tháng đang xem trên lịch ("2026-11"), null = tháng này
function renderCalendar(g) {
    const thisMonth = g.date.slice(0, 7);
    const month = calMonth || thisMonth;
    const noted = new Set(g.diary.map(e => e.date));
    const [y, m] = month.split("-").map(Number);
    const shift = by => {
        const to = new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
        calMonth = to === thisMonth ? null : to;
        renderCheckin();
    };
    // Chỉ lùi được tới tháng còn dữ liệu
    const hasOlder = [...noted, ...Object.keys(g.calendar)].some(k => k.slice(0, 7) < month);
    const nav = (name, label, by, disabled) => {
        const b = iconButton(name, label, () => shift(by));
        b.disabled = disabled;
        return b;
    };
    const first = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const offset = (first.getUTCDay() + 6) % 7;        // tuần bắt đầu từ thứ Hai
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(el("span", { className: "ck-day empty" }));
    for (let day = 1; day <= daysInMonth; day++) {
        const key = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const info = g.calendar[key];
        const cls = ["ck-day"];
        let mark = "";
        if (info?.count >= 2) { cls.push("both"); mark = "🌱"; }
        else if (info?.me) { cls.push("mine"); mark = "💧"; }
        else if (info?.count) { cls.push("other"); mark = "·"; }
        if (key === g.date) cls.push("today");
        if (key > g.date) cls.push("future");
        if (noted.has(key)) cls.push("has-note");
        if (key === diaryDay()) cls.push("selected");
        const pickable = roomOptions.diary && key <= g.date;
        const cell = el(pickable ? "button" : "span", { className: cls.join(" ") }, el("b", {}, String(day)), el("i", {}, mark));
        if (pickable) {
            cell.type = "button";
            cell.onclick = () => pickDiaryDay(key, noted.has(key) ? ".ck-journal" : ".ck-diary");
        }
        cell.title = [info?.count ? `${info.count} người tưới${info.me ? " (có bạn)" : ""}` : "", noted.has(key) ? "có nhật ký" : ""]
            .filter(Boolean).join(" · ");
        cells.push(cell);
    }
    const watered = Object.keys(g.calendar).filter(k => k.startsWith(month) && g.calendar[k].me).length;
    return card("ck-calendar",
        el("div", { className: "ck-card-head" },
            el("div", { className: "ck-month" }, nav("chevron-left", "Tháng trước", -1, !hasOlder), el("h3", {}, `Tháng ${m}, ${y}`), nav("chevron-right", "Tháng sau", 1, !calMonth)),
            el("span", { className: "muted small" }, myAccount ? `Đã tưới ${watered} ngày` : "")),
        el("div", { className: "ck-grid ck-weekdays" }, ...WEEKDAYS.map(w => el("span", {}, w))),
        el("div", { className: "ck-grid" }, ...cells),
        el("div", { className: "ck-legend muted small" },
            el("span", {}, "💧 Bạn tưới"), el("span", {}, "🌱 Cùng tưới"), el("span", {}, "· Người khác tưới"),
            el("span", { className: "ck-legend-note" }, "Có nhật ký")),
        el("p", { className: "muted small ck-calendar-hint" }, "Bấm ngày nào thì hiện nhật ký ngày đó, chưa có thì viết bù được"));
}

let sceneCache = null;
function renderCheckin({ justWatered = false, grew = false } = {}) {
    const g = gardenState;
    if (!g || $("checkinPage").hidden) return;      // trang đang đóng thì khỏi dựng lại
    const [y, m, d] = g.date.split("-");
    $("checkinDate").textContent = `${d}/${m}/${y}`;

    // Chỉ dựng cây và nhật ký khi tab Vườn đang mở.
    $("checkinCoins").textContent = `🪙 ${g.wallet.coins}`;
    $("checkinCoins").hidden = !myAccount;
    const tabs = renderCheckinTabs(g);
    $("checkin").dataset.tab = ckTab;
    if (ckTab === "planet") return $("checkin").replaceChildren(tabs, ...renderPlanet(g));
    if (ckTab === "pets") return $("checkin").replaceChildren(tabs, ...renderPets(g));
    if (ckTab === "shop") return $("checkin").replaceChildren(tabs, ...renderShop(g));
    if (ckTab === "flowers") return $("checkin").replaceChildren(tabs, ...renderFlowers(g));
    if (!roomOptions.diary && ckTab === "recap") ckTab = "garden";
    if (ckTab === "recap") return $("checkin").replaceChildren(tabs, ...renderRecap());

    // Cảnh vườn: trời, mây, cây vẽ SVG
    // Cây chưa đổi thì dùng lại cảnh cũ: khỏi dựng lại SVG, mây và gió không bị giật về đầu
    const sky = planetSky(g.planet?.time || Date.now());
    const sceneKey = `${g.stage.index}|${g.thirsty}|${sky.phase}|${sky.weather}`;
    const scene = !justWatered && !grew && sceneCache?.key === sceneKey ? sceneCache.node : el("div", { className: `ck-scene pl-sky ${sky.phase} ${sky.weather} ${g.thirsty ? "thirsty" : ""} ${justWatered ? "watered" : ""} ${grew ? "grew" : ""}` },
        el("span", { className: "ck-sun" }),
        el("span", { className: "ck-cloud c1" }),
        el("span", { className: "ck-cloud c2" }),
        el("div", { className: "ck-rain" }, ...Array.from({ length: 9 }, () => el("span"))),
        el("div", { className: "ck-tree" }));
    if (scene !== sceneCache?.node) scene.lastChild.innerHTML = treeSvg(g.stage.index);     // SVG dựng từ số liệu cố định trong tree.js
    sceneCache = { key: sceneKey, node: scene };

    const fill = el("div", { className: "ck-progress-fill" });
    fill.style.width = `${Math.round(g.progress * 100)}%`;
    const hero = card("ck-hero",
        scene,
        el("div", { className: "ck-stage" },
            el("span", { className: "ck-level" }, `Cấp ${g.stage.index + 1}/${g.stage.count}`),
            el("strong", {}, g.stage.name)),
        el("div", { className: "ck-progress" }, fill),
        el("div", { className: "muted small" }, g.next
            ? `Còn ${g.next.left} điểm nữa để lên ${g.next.name}`
            : "Cây đã kết trái rồi, mọi người giỏi quá! 🎉"),
        g.thirsty ? el("div", { className: "ck-warn" }, "Mấy ngày rồi chưa ai tưới, cây đang khát nước 🥀") : null,
        harvestBox(g));

    // Nút điểm danh + số liệu của mình
    let action;
    if (!myAccount) {
        action = card("ck-action",
            el("p", { className: "muted" }, "Tạo tài khoản để điểm danh, giữ chuỗi ngày và cùng nuôi cây nhé."),
            el("button", { type: "button", className: "ck-btn", onclick: () => showJoinScreen("register") }, "Tạo tài khoản"));
    } else {
        const stats = el("div", { className: "ck-stats" },
            el("div", {}, el("b", {}, String(g.me?.streak || 0)), el("span", {}, "ngày liên tiếp 🔥")),
            el("div", {}, el("b", {}, String(g.me?.total || 0)), el("span", {}, "lần đã tưới 💧")),
            el("div", {}, el("b", {}, String(g.growth)), el("span", {}, "điểm của cây 🌳")));
        action = card("ck-action",
            el("button", {
                type: "button",
                className: `ck-btn ${g.checkedIn ? "done" : ""}`,
                disabled: g.checkedIn,
                onclick: () => socket.emit("checkIn")
            }, g.checkedIn ? "Đã điểm danh hôm nay ✓" : "Điểm danh & tưới cây"),
            el("div", { className: "muted small" }, g.checkedIn
                ? "Mai quay lại tưới tiếp để giữ chuỗi nhé"
                : g.today.length ? `${g.today.join(", ")} đã tưới hôm nay, tưới cùng để cây lớn ×2!` : "Hôm nay chưa ai tưới"),
            stats);
    }

    const people = card("ck-people",
        el("div", { className: "ck-card-head" }, el("h3", {}, "Bảng tưới cây")),
        g.people.length
            ? el("ol", {}, ...g.people.map((p, i) => el("li", { className: p.today ? "today" : "" },
                el("span", { className: "ck-rank" }, ["🥇", "🥈", "🥉"][i] || String(i + 1)),
                el("span", { className: "ck-name" }, p.name),
                el("span", { className: "muted small" }, `🔥 ${p.streak} · 💧 ${p.total}`),
                el("span", { className: "ck-tick" }, p.today ? "✓" : ""))))
            : el("p", { className: "muted small" }, "Chưa ai tưới cây. Bạn là người đầu tiên nhé!"));

    const rules = card("ck-rules",
        el("h3", {}, "Luật chơi"),
        el("ul", {},
            el("li", {}, "Mỗi người điểm danh 1 lần mỗi ngày (giờ Việt Nam), mỗi lần +1 điểm cho cây."),
            el("li", {}, "Từ hai người cùng tưới trong ngày, cây được ×2."),
            el("li", {}, "Tròn mỗi 7 ngày liên tiếp: thưởng thêm +2."),
            el("li", {}, "Quá 3 ngày không ai tưới cây sẽ héo, nhưng không bị mất cấp."),
            el("li", {}, "Cây kết trái thì bấm Thu hoạch: ai góp công tưới cũng được 20 xu + 5 xu mỗi lần tưới. Hái xong cây về Ra hoa, tưới tiếp để có trái lại."),
            el("li", {}, "Dùng xu mua thú cưng (cún, mèo, thỏ, hamster, cáo, chim cánh cụt, gấu trúc, capybara), thức ăn, bánh và đồ cho bé trong Shop, rồi cùng nhau chăm bé."),
            el("li", {}, "Mua hạt giống hoa trong Shop là gieo luôn ở tab Hoa. Tưới đủ thì hoa nở, hái hoa được nhiều xu hơn tiền hạt.")),
        myAccount ? el("div", { className: "ck-account small muted" },
            `Đang đăng nhập: @${myAccount.username} · `,
            el("button", { type: "button", className: "link-btn", onclick: logout }, "Đăng xuất"),
            roomHasAdmin && !isAdmin ? " · " : null,
            roomHasAdmin && !isAdmin ? el("button", { type: "button", className: "link-btn", onclick: becomeAdmin }, "Quyền Admin") : null) : null);

    syncDiaryEditor();
    // Máy tính: hai cột. Điện thoại: một cột, thứ tự do CSS xếp (order)
    const box = $("checkin");
    const left = el("div", { className: "ck-col" }, hero, action, recapBanner(g), pushCard(), people, rules);
    const editor = diaryCard(), calendar = renderCalendar(g), journal = renderJournal(g);
    // Keep the live editor attached so typing and IME composition survive room updates.
    if (editor.parentElement === box.lastElementChild && box.contains(editor)) {
        box.children[0].replaceWith(tabs);
        box.children[1].replaceWith(left);
        editor.nextElementSibling.replaceWith(calendar);
        calendar.nextElementSibling.replaceWith(journal);
    } else {
        box.replaceChildren(tabs, left, el("div", { className: "ck-col" }, editor, calendar, journal));
    }
}

// ---------- Tab trong trang Điểm danh: Vườn / Thú cưng / Shop ----------
let ckTab = sessionStorage.getItem("ckTab") || "garden";
let lastCare = null;        // { id, action, at } để bé nhún nhảy sau khi được chăm
let buying = null;          // món đang chọn tên/màu trước khi mua
function setCkTab(tab) {
    if (ckTab === "garden" && tab !== "garden" && diaryDirty) {
        if (!confirm("Ghi chú đang viết dở chưa lưu. Vẫn chuyển tab?")) return;
        diaryDirty = false;
    }
    ckTab = tab;
    sessionStorage.setItem("ckTab", tab);
    if (tab === "planet") socket.emit("gardenGet");
    if (tab === "recap") {
        recapFresh = true;
        socket.emit("recapGet", {});
    }
    renderCheckin();
    enterCheckin();
    $("checkinPage").scrollTop = 0;
}

// Các khung lần lượt hiện lên khi mở trang / đổi tab (không chạy lại mỗi lần dữ liệu đổi)
let enterTimer = null;
function enterCheckin() {
    const box = $("checkin");
    box.classList.remove("enter");
    void box.offsetWidth;
    box.classList.add("enter");
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => box.classList.remove("enter"), 900);
}

function renderCheckinTabs(g) {
    const tab = (id, label, badge) => {
        const b = el("button", { type: "button", className: `ck-tab ${ckTab === id ? "active" : ""}`, onclick: () => setCkTab(id) }, el("span", { className: "pl-emoji" }, label.split(" ")[0]), " " + label.slice(label.indexOf(" ") + 1),
            badge ? el("span", { className: "ck-tab-badge" }, badge) : null);
        b.setAttribute("aria-pressed", String(ckTab === id));
        return b;
    };
    const hungry = g.pets.filter(p => !p.test && (p.mood === "hungry" || p.mood === "sad")).length;
    return el("div", { className: "ck-tabs" },
        tab("garden", "🌱 Vườn", g.harvestReady ? "🍎" : ""),
        friendsMode() ? null : tab("planet", "🪐 Hành tinh", g.planet?.candidates?.some(c => c.waiting) ? "!" : ""),
        tab("pets", "🐾 Thú cưng", hungry ? String(hungry) : ""),
        tab("flowers", "🌷 Hoa", g.flowers.some(f => f.stage === 3) ? "💐" : ""),
        tab("shop", "🛍️ Shop", ""));
}

// ---------- Vườn hoa ----------
function renderFlowers(g) {
    if (!myAccount) return [needAccountCard("Tạo tài khoản để trồng hoa cùng nhau nhé 🌷")];
    if (!g.flowers.length) {
        const art = el("div", { className: "ck-pets-empty-art" });
        art.innerHTML = flowerSvg("sunflower", 3) + flowerSvg("rose", 3) + flowerSvg("tulip", 3);   // SVG từ số liệu cố định trong pet-art.js
        return [walletBar(g), card("ck-pets-empty",
            art,
            el("h3", {}, "Vườn hoa còn trống"),
            el("p", { className: "muted small" }, "Mua hạt giống trong Shop là gieo luôn. Tưới đủ lần thì hoa nở, hái hoa được nhiều xu hơn tiền hạt."),
            el("button", { type: "button", className: "ck-btn", onclick: () => setCkTab("shop") }, "Mua hạt giống"))];
    }
    const pots = g.flowers.map(f => {
        const art = el("div", { className: `ck-flower-art ${f.stage === 3 ? "bloomed" : ""}` });
        art.innerHTML = flowerSvg(f.kind, f.stage);     // SVG từ số liệu cố định trong pet-art.js
        const fill = el("div", { className: "ck-progress-fill flower" });
        fill.style.width = `${Math.round((f.waters / f.need) * 100)}%`;
        const mins = Math.ceil(f.waterIn / 60000);
        const action = f.stage === 3
            ? el("button", { type: "button", className: "btn primary ck-care", disabled: f.wait, onclick: () => socket.emit("flowerPick", { id: f.id }) }, f.wait ? "Mai hái nhé" : `💐 Hái · +${rewardCoins(f.reward)} xu`)
            : el("button", { type: "button", className: "btn ck-care", disabled: f.waterIn > 0, onclick: () => socket.emit("flowerWater", { id: f.id }) },
                f.waterIn > 0 ? `💧 ${mins >= 60 ? `${Math.ceil(mins / 60)} giờ` : `${mins}p`}` : "💧 Tưới");
        return card("ck-flower",
            art,
            el("div", { className: "ck-pet-head" }, el("strong", {}, f.name), el("span", { className: "ck-level" }, f.stageName)),
            el("div", { className: "muted small" }, `của ${f.owner} · tưới ${f.waters}/${f.need}`),
            el("div", { className: "ck-progress" }, fill),
            action);
    });
    return [walletBar(g), el("div", { className: "ck-flower-grid" }, ...pots),
        el("p", { className: "muted small ck-pet-hint" }, `Lãi hoa hôm nay của bạn ${g.flowerProfit || 0}/20 xu. Nếu vượt mức, hoa vẫn chờ đến mai. Ai cũng tưới được, mỗi chậu 2 tiếng tưới một lần. Hoa nở thì ai hái cũng được, xu về người gieo hạt 🌷 · ${g.flowers.length}/${g.maxFlowers} chậu`)];
}

function harvestBox(g) {
    if (g.harvestReady) {
        return el("div", { className: "ck-harvest ready" },
            el("div", {}, el("strong", {}, "Cây có trái rồi! 🍎"),
                el("div", { className: "muted small" }, myAccount
                    ? `Phần của bạn: ${rewardCoins(g.myShare)} xu (tưới ${g.myWaters} lần)`
                    : "Ai góp công tưới đều được chia xu")),
            el("button", { type: "button", className: "ck-harvest-btn", disabled: !myAccount, onclick: () => socket.emit("harvest") }, "Thu hoạch"));
    }
    // Dòng "còn N điểm nữa để lên …" phía trên đã nói lúc nào có trái, ở đây chỉ nhắc chuyện xu
    return el("div", { className: "ck-harvest" },
        el("span", { className: "muted small" }, g.harvests
            ? `🍎 Đã thu hoạch ${g.harvests} lần · cây kết trái thì hái được xu`
            : "🍎 Cây kết trái thì thu hoạch được xu để mua thú cưng"));
}

function walletBar(g) {
    const w = g.wallet;
    return el("div", { className: "ck-wallet" },
        el("div", {}, el("b", {}, `🪙 ${w.coins}`), el("span", {}, "xu")),
        el("div", {}, el("b", {}, `🍖 ${w.food}`), el("span", {}, "bữa ăn")),
        el("div", {}, el("b", {}, `🍪 ${w.treats}`), el("span", {}, "bánh thưởng")));
}

function needAccountCard(text) {
    return card("ck-action",
        el("p", { className: "muted" }, text),
        el("button", { type: "button", className: "ck-btn", onclick: () => showJoinScreen("register") }, "Tạo tài khoản"));
}

function statBar(label, value, cls) {
    const fill = el("div", { className: `ck-stat-fill ${cls}` });
    fill.style.width = `${value}%`;
    return el("div", { className: "ck-stat" },
        el("span", { className: "small" }, label),
        el("div", { className: "ck-stat-track" }, fill),
        el("span", { className: "small muted" }, String(value)));
}

const MOOD_TEXT = { happy: "Đang rất vui 🤩", ok: "Bình thường", sad: "Hơi buồn, chơi với bé nhé", hungry: "Đói bụng rồi 🥺" };

function renderPets(g) {
    if (!myAccount) return [needAccountCard("Tạo tài khoản để nuôi thú cưng cùng nhau nhé 🐾")];
    if (!g.pets.length) {
        const art = el("div", { className: "ck-pets-empty-art" });
        art.innerHTML = petSvg("dog", "vang", 2, "ok") + petSvg("rabbit", "trang", 2, "ok") + petSvg("cat", "cam", 2, "ok");
        return [walletBar(g), card("ck-pets-empty",
            art,
            el("h3", {}, "Nhà chưa có bé nào"),
            el("p", { className: "muted small" }, g.wallet.coins >= 100
                ? "Bạn đủ xu rồi, ghé Shop đón một bé về nhé!"
                : "Thu hoạch cây hoặc hái hoa để có xu, rồi ghé Shop đón một bé về nuôi."),
            el("button", { type: "button", className: "ck-btn", onclick: () => setCkTab("shop") }, "Ghé Shop"))];
    }
    const cards = g.pets.map(p => {
        const art = el("div", { className: `ck-pet-art mood-${p.mood}` });
        art.dataset.kind = p.kind;
        art.innerHTML = petSvg(p.kind, p.color, p.level, p.mood, p.wear);     // SVG dựng từ số liệu cố định trong pet-art.js
        if (lastCare?.id === p.id && Date.now() - lastCare.at < 1500) art.classList.add(lastCare.grew ? "leveled" : `cared-${lastCare.action}`);
        const fill = el("div", { className: "ck-progress-fill pet" });
        fill.style.width = `${Math.round(p.progress * 100)}%`;
        const playMins = Math.ceil(p.playIn / 60000);
        const careBtn = (action, label, disabled, title) => {
            const b = el("button", { type: "button", className: "btn ck-care", disabled, onclick: () => socket.emit("petCare", { id: p.id, action }) }, label);
            if (title) b.title = title;
            return b;
        };
        return card(`ck-pet ${p.test ? "ck-pet-test" : ""}`,
            art,
            p.test ? el("div", { className: "ck-test-row" }, el("span", { className: "ck-test-tag" }, "🧪 Bé thử"),
                isAdmin ? testLevelPick(g, p) : null,
                isAdmin ? iconButton("xmark", `Cất ${p.name}`, () => socket.emit("adminTestClear", { id: p.id })) : null) : null,
            el("div", { className: "ck-pet-head" },
                el("strong", {}, p.name),
                el("span", { className: `ck-level lv${p.level}` }, p.stars ? `${p.levelName} ${p.stars}⭐` : p.levelName)),
            el("div", { className: "muted small" }, `${MOOD_TEXT[p.mood]} · ${p.test ? `${p.owner} thả ra chơi thử, không lưu lại` : `${p.days ? `về nhà ${p.days} ngày` : "mới về nhà"} · của ${p.owner}`}`),
            p.test ? null : el("div", { className: "ck-taste small" }, p.taste
                ? `🎧 Mê ${p.taste.artist} · đã nghe ${listenTime(p.taste.minutes)}`
                : `🎧 Chưa có gu nhạc, bé sẽ mê theo nhạc ${p.owner} chọn`),
            p.taste ? el("div", { className: "ck-taste-why muted small" },
                p.taste.song ? el("span", {}, `${p.owner} hay chọn: ${p.taste.song}`) : null,
                el("button", { type: "button", className: "link-btn", onclick: () => {
                    if (confirm(`Xoá gu nhạc của ${p.name}? Bé sẽ làm quen lại từ đầu, lịch sử nghe của phòng vẫn còn.`)) socket.emit("petTasteReset", { id: p.id });
                } }, "Xoá gu nhạc")) : null,
            el("div", { className: "ck-progress" }, fill),
            el("div", { className: "muted small" }, `Cấp ${p.level + 1}/${p.levelCount} · còn ${p.next.xp} điểm lên ${p.next.name}${p.test ? "" : ` (+${p.next.gift} xu)`}`),
            petLadder(p, g.petLevels),
            statBar("No bụng", p.full, "full"),
            statBar("Vui vẻ", p.happy, "happy"),
            el("div", { className: "ck-care-row" },
                careBtn("feed", `🍖 Cho ăn`, !p.test && (g.wallet.food < 1 || p.full >= 90),
                    p.test ? "" : g.wallet.food < 1 ? "Hết thức ăn, mua thêm ở Shop" : p.full >= 90 ? "Bé no rồi" : ""),
                careBtn("treat", `🍪 Bánh`, !p.test && g.wallet.treats < 1, !p.test && g.wallet.treats < 1 ? "Hết bánh, mua thêm ở Shop" : ""),
                careBtn("play", p.playIn ? `🎾 ${playMins}p` : "🎾 Chơi", p.playIn > 0, p.playIn ? `Bé đang nghỉ, ${playMins} phút nữa chơi tiếp` : "")),
            wardrobe(p));
    });
    return [walletBar(g), el("div", { className: "ck-pet-grid" }, ...cards),
        bondCard(g),
        el("p", { className: "muted small ck-pet-hint" }, `Xu nhặt khi chơi hôm nay ${g.playCoins||0}/10. Chơi mỗi giờ +5 điểm, cho ăn +10, bánh +8. Mỗi sao sau cấp Huyền thoại tặng 5 xu. 🐾`)];
}

// Admin đổi cấp bé thử để ngắm từng hình dạng
function levelOptions(levels, current) {
    return levels.map((l, i) => {
        const o = el("option", { value: i }, `${i + 1}. ${l.name}`);
        o.selected = i === current;
        return o;
    });
}
function testLevelPick(g, p) {
    const pick = el("select", { className: "admin-input", onchange: () => socket.emit("adminTestLevel", { id: p.id, level: Number(pick.value) }) }, ...levelOptions(g.petLevels, p.level));
    pick.setAttribute("aria-label", `Cấp của ${p.name}`);
    return pick;
}

// Tình bạn của các bé
function bondCard(g) {
    const pet = id => g.pets.find(p => p.id === id);
    const real = (g.bonds || []).filter(b => !b.pets.some(id => pet(id).test));
    if (!real.length) return null;
    const rows = real.sort((a, b) => b.minutes - a.minutes).map(b => {
        const [x, y] = b.pets.map(pet);
        const faces = el("div", { className: "ck-bond-art" });
        faces.innerHTML = petSvg(x.kind, x.color, x.level, "happy", x.wear) + petSvg(y.kind, y.color, y.level, "happy", y.wear);   // SVG từ số liệu cố định trong pet-art.js
        const fill = el("div", { className: "ck-progress-fill pet" });
        fill.style.width = `${Math.round(b.progress * 100)}%`;
        return el("div", { className: "ck-bond" }, faces, el("div", { className: "ck-bond-info" },
            el("div", { className: "ck-pet-head" }, el("strong", {}, `${x.name} & ${y.name}`), el("span", { className: "ck-level" }, `${"⭐".repeat(b.level) || "🤝"} ${b.name}`)),
            el("div", { className: "ck-progress" }, fill),
            el("div", { className: "muted small" }, b.next ? `Còn ${listenTime(b.next.minutes)} nữa thành ${b.next.name}` : "Thân hết cỡ rồi, đi đâu cũng có nhau")));
    });
    return card("ck-bonds", el("h3", {}, "Tình bạn của các bé"),
        el("p", { className: "muted small" }, "Mọi người cùng ở trong phòng thì các bé thân nhau dần, và có thêm trò để chơi với nhau."), ...rows);
}

// Các cấp của bé: cấp chưa tới chỉ hiện bóng đen để ngóng
const openLadders = new Set();
function petLadder(p, levels) {
    const steps = el("div", { className: "ck-ladder" });
    const fill = () => {
        if (steps.childElementCount) return;
        steps.append(...levels.map((l, i) => {
            const art = el("div", { className: "ck-ladder-art" });
            art.innerHTML = petSvg(p.kind, p.color, i, "happy", i <= p.level ? p.wear : {});     // SVG từ số liệu cố định trong pet-art.js
            return el("div", { className: `ck-ladder-step ${i > p.level ? "locked" : i === p.level ? "now" : ""}` },
                art, el("strong", {}, l.name), el("span", { className: "muted" }, i > p.level ? `${l.at} điểm` : i === p.level ? "Đang ở đây" : "Đã qua"),
                el("span", { className: "muted" }, l.perk));
        }));
        requestAnimationFrame(() => { steps.scrollLeft = Math.max(0, p.level - 1) * 120; });     // mở ra là thấy cấp hiện tại
    };
    const box = el("details", { className: "ck-ladder-box", open: openLadders.has(p.id) }, el("summary", { className: "small" }, "Xem các cấp của bé"), steps);
    if (box.open) fill();
    box.ontoggle = () => {
        if (box.open) { openLadders.add(p.id); fill(); } else openLadders.delete(p.id);
    };
    return box;
}

const WEAR_ICON = { bow: "🎀", hat: "🥳", glasses: "👓", collar: "🔔", beret: "🎨", berry: "🍓", wreath: "🌸", sprout: "🌱", santa: "🎅", phones: "🎧", hearts: "💗", scarf: "🧣", bowtie: "🤵", cape: "🦸", balloon: "🎈" };
const WEAR_NAME = { bow: "Nơ", hat: "Mũ tiệc", glasses: "Kính tròn", collar: "Vòng cổ", beret: "Mũ nồi", berry: "Mũ dâu", wreath: "Vòng hoa", sprout: "Mầm cây", santa: "Mũ Noel", phones: "Tai nghe", hearts: "Kính tim", scarf: "Khăn len", bowtie: "Nơ cổ", cape: "Áo choàng", balloon: "Bóng bay" };
const COLOR_NAME = { hong: "Hồng", do: "Đỏ", xanh: "Xanh dương", vang: "Vàng", tim: "Tím", la: "Xanh lá" };
const NAME_HINT = { dog: "Cún", cat: "Mướp", rabbit: "Bông", hamster: "Bánh Bao", fox: "Cam Cam", penguin: "Pin Pin", panda: "Tròn Tròn", capybara: "Chill" };

// Hàng nút mặc / cởi đồ bé đã có
function wardrobe(p) {
    if (!p.owned?.length) return null;
    return el("div", { className: "ck-wardrobe" },
        el("span", { className: "muted small" }, "Thay đồ:"),
        ...p.owned.map(slot => {
            const on = Boolean(p.wear[slot]);
            const b = el("button", { type: "button", className: `ck-wear ${on ? "on" : ""}`,
                onclick: () => socket.emit("petWear", { id: p.id, slot, on: !on }) }, `${WEAR_ICON[slot]} ${WEAR_NAME[slot]}`);
            b.setAttribute("aria-pressed", String(on));
            b.title = on ? "Đang mặc, bấm để cởi" : "Bấm để mặc lại";
            return b;
        }));
}

// Form chọn bé và màu khi mua đồ, có hình xem trước
function wearForm(g, item, art) {
    const mine = g.pets.filter(p => !p.test);
    const pet = mine.find(p => p.id === buying.petId) || mine[0];
    buying.petId = pet.id;
    const sameSpot = new Set(g.shop.filter(i => i.wear && i.group === item.group).map(i => i.wear));
    const preview = { ...Object.fromEntries(Object.entries(pet.wear).filter(([slot]) => !sameSpot.has(slot))), [item.wear]: buying.color || true };
    art.innerHTML = petSvg(pet.kind, pet.color, pet.level, "happy", preview);
    const owned = pet.owned.includes(item.wear) && (pet.wear[item.wear] ?? true) === (buying.color || true);
    const pets = el("div", { className: "ck-pick-pets" }, ...mine.map(p =>
        el("button", { type: "button", className: `ck-pick ${p.id === pet.id ? "active" : ""}`,
            onclick: () => { buying.petId = p.id; renderCheckin(); } }, p.name)));
    const colors = item.colors.length ? el("div", { className: "ck-colors" }, ...item.colors.map(col => {
        const b = el("button", { type: "button", className: `ck-color ${buying.color === col ? "active" : ""}`, title: COLOR_NAME[col],
            onclick: () => { buying.color = col; renderCheckin(); } });
        b.style.background = WEAR_COLORS[col];
        b.setAttribute("aria-label", `Màu ${COLOR_NAME[col]}`);
        return b;
    })) : null;
    return el("div", { className: "ck-buy-form" },
        el("span", { className: "muted small" }, "Tặng cho bé:"), pets, colors,
        el("div", { className: "ck-diary-actions" },
            el("button", { type: "button", className: "btn", onclick: () => { buying = null; renderCheckin(); } }, "Thôi"),
            el("button", { type: "button", className: "btn primary ck-save", disabled: owned || g.wallet.coins < item.price,
                onclick: () => socket.emit("shopBuy", { item: item.id, petId: pet.id, color: buying.color }) },
                owned ? `${pet.name} có rồi` : `Tặng · ${item.price} xu`)));
}

// ---------- Admin: tặng xu, cho cây ra trái để thử ----------
let adminAccounts = [];
const adminForm = { to: "", coins: "500", food: "", treats: "" };

// Đang đăng nhập sẵn mà muốn thêm quyền Admin: nhập mật khẩu rồi vào lại phòng
function becomeAdmin() {
    const pass = prompt("Mật khẩu Admin");
    if (!pass) return;
    adminPassword = pass;
    join();
}

socket.on("adminAccounts", list => {
    adminAccounts = Array.isArray(list) ? list : [];
    if (!adminAccounts.some(a => a.username === adminForm.to)) adminForm.to = myAccount?.username || adminAccounts[0]?.username || "";
    renderCheckin();
});
socket.on("adminDone", text => toast(text));

function adminCard() {
    if (!roomOwner) return null;
    const who = el("select", { className: "ck-admin-input", onchange: e => { adminForm.to = e.target.value; } },
        ...adminAccounts.map(a => {
            const o = el("option", { value: a.username }, `${a.displayName} (@${a.username})`);
            o.selected = a.username === adminForm.to;
            return o;
        }));
    who.setAttribute("aria-label", "Tặng cho tài khoản");
    const num = (key, label) => {
        const input = el("input", { className: "ck-admin-input", type: "number", min: 0, max: 10000, inputMode: "numeric", placeholder: "0", value: adminForm[key] });
        input.oninput = () => { adminForm[key] = input.value; };
        return el("label", { className: "ck-admin-field" }, el("span", { className: "small muted" }, label), input);
    };
    return card("ck-admin",
        el("h3", {}, "👑 Admin · để thử"),
        adminAccounts.length ? el("div", { className: "ck-admin-grid" },
            el("label", { className: "ck-admin-field wide" }, el("span", { className: "small muted" }, "Tặng cho"), who),
            num("coins", "🪙 Xu"), num("food", "🍖 Bữa ăn"), num("treats", "🍪 Bánh"))
            : el("p", { className: "muted small" }, "Chưa có tài khoản nào để tặng."),
        el("div", { className: "ck-diary-actions" },
            el("button", { type: "button", className: "btn", onclick: () => socket.emit("adminRipen") }, "🍎 Cho cây ra trái"),
            el("button", { type: "button", className: "btn primary ck-save", disabled: !adminAccounts.length,
                onclick: () => socket.emit("adminGive", { to: adminForm.to, coins: adminForm.coins, food: adminForm.food, treats: adminForm.treats }) }, "Tặng")),
        el("p", { className: "muted small ck-admin-note" }, "Mỗi lần tặng, chat sẽ báo cho cả phòng biết."));
}

function renderShop(g) {
    if (!myAccount) return [adminCard(), needAccountCard("Tạo tài khoản để nhận xu và mua đồ trong Shop nhé 🛍️")].filter(Boolean);
    const shopItem = item => {
        const art = el("div", { className: "ck-shop-art" });
        if (item.pet) art.innerHTML = petSvg(item.pet, (buying?.id === item.id && buying.color) || item.colors[0], 0, "happy");
        else if (item.flower) art.innerHTML = seedPacketSvg(item.flower);     // SVG từ số liệu cố định trong pet-art.js
        else if (item.wear) {        // bé nhà mình mặc thử luôn trong Shop
            const model = g.pets.find(p => !p.test) || { kind: "rabbit", color: "trang" };
            art.innerHTML = petSvg(model.kind, model.color, 4, "happy", { [item.wear]: item.colors[0] || true });     // SVG từ số liệu cố định trong pet-art.js
        } else art.textContent = item.id === "food" ? "🍖" : "🍪";
        const short = g.wallet.coins < item.price;
        const housed = g.pets.filter(p => !p.test).length;
        const full = (item.pet && housed >= g.maxPets) || (item.flower && g.flowers.length >= g.maxFlowers);
        const noPet = item.wear && !housed;
        let form = null;
        if (buying?.id === item.id && item.wear && housed) {
            form = wearForm(g, item, art);
        } else if (buying?.id === item.id && item.pet) {
            const nameInput = el("input", { className: "ck-pet-name", maxLength: 16, placeholder: `Tên bé, ví dụ: ${NAME_HINT[item.pet]}`, value: buying.name || "" });
            nameInput.oninput = () => { buying.name = nameInput.value; };
            const colors = el("div", { className: "ck-colors" }, ...item.colors.map(col => {
                const pal = PET_COLORS[item.pet][col];
                const b = el("button", { type: "button", className: `ck-color ${buying.color === col ? "active" : ""}`, title: pal.label,
                    onclick: () => { buying.color = col; renderCheckin(); } });
                b.style.background = pal.fur;
                b.setAttribute("aria-label", `Màu ${pal.label}`);
                return b;
            }));
            form = el("div", { className: "ck-buy-form" }, nameInput, colors,
                el("div", { className: "ck-diary-actions" },
                    el("button", { type: "button", className: "btn", onclick: () => { buying = null; renderCheckin(); } }, "Thôi"),
                    el("button", { type: "button", className: "btn primary ck-save",
                        onclick: () => socket.emit("shopBuy", { item: item.id, name: buying.name, color: buying.color }) }, `Đón về · ${item.price} xu`)));
            setTimeout(() => nameInput.focus(), 0);
        }
        const buyBtn = el("button", {
            type: "button",
            className: "ck-buy",
            disabled: short || full || noPet,
            onclick: () => {
                if (item.pet) buying = { id: item.id, color: item.colors[0], name: "" };
                else if (item.wear) buying = { id: item.id, color: item.colors[0] || null, petId: buying?.petId };
                else return socket.emit("shopBuy", { item: item.id });
                renderCheckin();
            }
        }, full ? (item.flower ? "Hết chậu trống" : "Nhà đã đủ bé") : noPet ? "Chưa có bé" : `🪙 ${item.price}`);
        return card(`ck-shop-item ${item.pet || form ? "pet" : ""}`,
            art,
            el("div", { className: "ck-shop-info" },
                el("strong", {}, item.name),
                el("span", { className: "muted small" }, item.note),
                form ? null : buyBtn),
            form);
    };
    const section = (title, list) => list.length ? [el("h3", { className: "ck-shop-title" }, title), el("div", { className: "ck-shop" }, ...list.map(shopItem))] : [];
    return [walletBar(g), adminCard(),
        ...section("🐾 Thú cưng", g.shop.filter(i => i.pet)),
        ...section("🍖 Đồ ăn", g.shop.filter(i => !i.pet && !i.wear && !i.flower)),
        ...section("🎀 Đồ cho bé", g.shop.filter(i => i.wear)),
        ...section("🌷 Hạt giống hoa", g.shop.filter(i => i.flower)),
        el("p", { className: "muted small ck-pet-hint" }, "Xu có được khi thu hoạch cây ở tab Vườn 🍎 hoặc hái hoa ở tab Hoa 🌷 · Đồ mua cho bé nào thì bé đó mặc, thay ra mặc lại miễn phí")].filter(Boolean);
}

socket.on("coinsEarned", ({ coins }) => {
    toast(`+${coins} xu 🪙`);
    const rain = el("div", { className: "ck-coin-rain" }, ...Array.from({ length: 14 }, (_, i) => {
        const c = el("span", {}, "🪙");
        c.style.left = `${5 + Math.random() * 90}%`;
        c.style.animationDelay = `${i * 0.07}s`;
        return c;
    }));
    document.body.append(rain);
    setTimeout(() => rain.remove(), 2600);
});
socket.on("shopBought", ({ pet, flower, adopted }) => {
    buying = null;
    if (flower) {
        toast("Đã gieo hạt, nhớ tưới nhé 🌱");
        setCkTab("flowers");
    } else if (pet) {
        toast(adopted ? "Đã đón bé về nhà 🏡" : "Bé mặc luôn rồi, xinh quá 🎀");
        lastCare = { id: pet, action: "play", at: Date.now() };
        setCkTab("pets");
    } else {
        toast("Đã mua, cất vào túi rồi 🛍️");
    }
});
socket.on("petCared", ({ id, action, grew, found }) => {
    lastCare = { id, action, grew, at: Date.now() };
    if (found) toast(`🪙 Bé nhặt được ${found} xu cho bạn nè!`);
});

// ---------- Thú cưng chạy chơi trong phòng nhạc ----------
const yardPets = new Map();     // id -> { btn, art, look, x, timer }
const calmMotion = matchMedia("(prefers-reduced-motion: reduce)");
const SAYS = {
    dog: ["Gâu gâu! 🐶", "Chơi ném bóng hông? 🎾", "Bài này hay ghê 🎶"],
    cat: ["Meo~ 🐱", "Gãi cằm cho mình đi 😽", "Nghe nhạc buồn ngủ ghê 💤"],
    rabbit: ["Hí hí 🐰", "Có cà rốt hông? 🥕", "Nhún nhảy theo nhạc nè 🎵"],
    hamster: ["Chít chít 🐹", "Má mình đầy hạt rồi nè 🌻", "Chạy vòng vòng nè 🎡"],
    fox: ["Cáo đây! 🦊", "Đuôi mình bông chưa? ✨", "Bài này nhảy được nè 💃"],
    penguin: ["Lạch bạch~ 🐧", "Có cá hông? 🐟", "Ở đây ấm quá à 🥵"],
    panda: ["Ư ư~ 🐼", "Cho mình miếng tre đi 🎋", "Ôm một cái nha 🤗"],
    capybara: ["Chill thôi~ 😌", "Ok I pull up 🍊", "Ngâm suối nước nóng hông? ♨️"]
};

// Từ 23h đến 5h (giờ Việt Nam) các bé buồn ngủ
const petBedtime = () => { const h = (new Date().getUTCHours() + 7) % 24; return h >= 23 || h < 5; };
const sameArtist = (a, b) => Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
const isJam = p => Boolean(remote?.playing) && sameArtist(p.taste?.artist, remote.current?.artist);

// Nhạc đang phát thì các bé nhún nhảy; gặp ca sĩ ruột thì quẩy mạnh hơn
function updateYardMusic() {
    $("petYard").classList.toggle("music", Boolean(remote?.current && remote.playing));
    $("petYard").classList.toggle("bedtime", petBedtime());
    for (const entry of yardPets.values()) entry.btn.classList.toggle("jam", isJam(entry.pet));
}

function renderYard() {
    const yard = $("petYard");
    const pets = gardenState?.pets || [];
    yard.hidden = !pets.length;
    const ids = new Set(pets.map(p => p.id));
    for (const [id, entry] of yardPets) {
        if (!ids.has(id)) { clearTimeout(entry.timer); entry.btn.remove(); yardPets.delete(id); }
    }
    pets.forEach((p, i) => {
        let entry = yardPets.get(p.id);
        if (!entry) {
            const art = el("div", { className: "yard-art" });
            const btn = el("button", { type: "button", className: "yard-pet" }, art);
            entry = { btn, art, look: "", x: 15 + ((i * 23) % 70), pet: p };
            btn.onclick = () => poke(entry);
            placePet(entry);
            yard.append(btn);
            yardPets.set(p.id, entry);
            entry.timer = setTimeout(() => wander(entry), 800 + i * 700);
        }
        entry.pet = p;
        entry.btn.setAttribute("aria-label", `${p.name}, bấm để chơi với bé`);
        const mood = petBedtime() && p.mood !== "hungry" && p.mood !== "sad" ? "sleepy" : p.mood;
        const look = JSON.stringify([p.kind, p.color, p.level, mood, p.wear]);
        if (look !== entry.look) {
            entry.look = look;
            entry.art.innerHTML = petSvg(p.kind, p.color, p.level, mood, p.wear);   // SVG từ số liệu cố định trong pet-art.js
        }
    });
    updateYardMusic();
    renderSeason();
}
setInterval(() => { if (!roomCovered() && yardPets.size) renderYard(); }, 60000);     // tới giờ ngủ / giờ dậy thì đổi dáng


// Trang trí sân theo mùa, chỉ dựng lại khi sang mùa khác
let yardSeason = "";
socket.on("yardFirework", ({ x, seed, at }) => {
    const age = Math.max(0, Date.now() + roomClockOffset - at);
    if (age < 1000) yardFireworks?.fire(x, seed, age / 1000);
});
function renderSeason() {
    const season = document.documentElement.dataset.scene === "tet" ? "tet"
        : seasonOf(new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10));
    if (season === yardSeason) return;
    yardSeason = season;
    yardFireworks?.stop();
    const s = SEASONS[season];
    const side = (art, className) => {
        if (!art) return null;
        const node = el("span", { className: `yard-side ${className}` });
        if (art.startsWith("<svg")) { node.classList.add("drawn"); node.innerHTML = art; }     // SVG cố định trong season.js
        else node.textContent = art;
        return node;
    };
    const falling = s.fall.length ? Array.from({ length: 9 }, (_, i) => {
        const f = el("span", { className: "yard-fall" }, s.fall[i % s.fall.length]);
        f.style.left = `${4 + i * 11}%`;
        f.style.animationDelay = `${-i * 1.7}s`;
        f.style.animationDuration = `${7 + (i % 4) * 1.6}s`;
        return f;
    }) : [];
    const decor = el("div", { className: `yard-decor season-${season}` },
        s.sun ? el("span", { className: "yard-sun" }) : null, s.snow ? el("span", { className: "yard-snow" }) : null,
        side(s.left, "left"), side(s.right, "right"), side(s.small, "gift"), ...falling);
    decor.setAttribute("aria-hidden", "true");
    $("petYard").querySelector(".yard-decor")?.remove();
    $("petYard").prepend(decor);
    yardFireworks = s.fireworks ? startYardFireworks($("petYard"), calmMotion, x => {
        if (socket.connected) socket.volatile.emit("yardFirework", x);
    }) : null;
    for (const entry of yardPets.values()) placePet(entry);
}

// Vị trí bé tính bằng % chiều ngang sân, đổi ra px để dùng transform (nhẹ hơn đổi left)
let yardWidth = 0;
const yardInset = () => SEASONS[yardSeason]?.fireworks ? Math.min(68, yardWidth * .19) : 0;
const playWidth = () => yardWidth - 2 * yardInset();
const petCenter = entry => yardInset() + entry.x / 100 * playWidth();
function placePet(entry) {
    yardWidth ||= $("petYard").clientWidth || 300;
    entry.btn.style.transform = `translateX(${petCenter(entry) - 32}px)`;
}
window.addEventListener("resize", () => {
    yardWidth = 0;
    for (const entry of yardPets.values()) {
        entry.btn.style.transitionDuration = "0s";
        placePet(entry);
    }
});

// Đi tới một chỗ ngẫu nhiên, nghỉ một lúc rồi đi tiếp
const isTired = p => p.mood === "hungry" || p.mood === "sad" || petBedtime();
// Không ai nhìn thấy (ẩn tab, mở trang Điểm danh) thì khỏi đi, đỡ tốn pin
const yardAsleep = () => calmMotion.matches || document.hidden || $("petYard").hidden || !$("checkinPage").hidden || !$("drawPage").hidden;

// Cho bé đi tới target (% chiều ngang), trả về số mili giây đi hết quãng đó
function walk(entry, target, speed) {
    yardWidth ||= $("petYard").clientWidth || 300;
    const secs = Math.max(0.4, Math.abs(target - entry.x) / 100 * playWidth() / speed);
    entry.btn.style.setProperty("--dir", target > entry.x ? "1" : "-1");
    entry.btn.style.transitionDuration = `${secs}s`;
    entry.btn.classList.add("walking");
    entry.x = target;
    placePet(entry);
    return secs * 1000;
}

function wander(entry) {
    if (!yardPets.has(entry.pet.id)) return;
    const tired = isTired(entry.pet);
    if (yardAsleep()) {
        entry.timer = setTimeout(() => wander(entry), 5000);
        return;
    }
    const ms = walk(entry, 6 + Math.random() * 88, tired ? 22 : 48);     // bé đói / buồn thì lết chậm
    entry.timer = setTimeout(() => {
        entry.btn.classList.remove("walking");
        entry.timer = setTimeout(() => wander(entry), (petBedtime() ? 15000 : tired ? 5000 : 2000) + Math.random() * 4000);
    }, ms);
}

// ---------- Các bé chơi với nhau ----------
const PALS = {
    hello: [["Chào bạn nha! 👋", "Hi hi, chơi hông? 😆"], ["Bạn đi đâu đó? 👀", "Đi kiếm bạn nè 🐾"]],
    chase: [["Đố bắt được mình! 💨", "Đứng lại đóoo! 😝"], ["Rượt mình đi! 🏃", "Tới liền! 💨"]],
    ball: [["Chụp nè! 🎾", "Bắt được rồi! 🙌"]],
    dance: [["Nhảy với mình nha 💃", "Một hai ba, lên! 🕺"]],
    cuddle: [["Ngồi đây với mình nha 😄", "Bạn thân mà 🤝"]],
    nap: [["Ngủ chung cho ấm nha 😴", "Ngủ ngon nha 💤"]]
};
const later = ms => new Promise(done => setTimeout(done, ms));
let palsBusy = false;

async function walkAll(moves, speed) {
    const ms = moves.map(([entry, target]) => walk(entry, target, speed));
    await Promise.all(moves.map(async ([entry], i) => { await later(ms[i]); entry.btn.classList.remove("walking"); }));
}

// Thân càng lâu thì càng có nhiều trò: ném bóng, nhảy đôi, ôm nhau
async function playTogether(a, b, bond) {
    const games = petBedtime() ? ["nap"] : ["hello", "chase", ...(bond >= 1 ? ["ball"] : []), ...(bond >= 2 ? ["dance"] : []), ...(bond >= 3 ? ["cuddle", "cuddle"] : [])];
    const game = games[Math.floor(Math.random() * games.length)];
    const [first, second] = PALS[game][Math.floor(Math.random() * PALS[game].length)];
    yardWidth ||= $("petYard").clientWidth || 300;
    if (a.x > b.x) [a, b] = [b, a];                         // a luôn đứng bên trái
    const near = 46 / playWidth() * 100;                      // đứng sát nhau
    const gap = game === "ball" ? Math.min(60, 170 / playWidth() * 100) : near;
    const left = Math.max(12, Math.min(88 - gap, (a.x + b.x - gap) / 2));
    await walkAll([[a, left], [b, left + gap]], petBedtime() ? 24 : 60);
    a.btn.style.setProperty("--dir", "1");
    b.btn.style.setProperty("--dir", "-1");
    say(a, first);
    await later(1300);
    say(b, second);
    if (game === "chase") {
        for (let lap = 0; lap < 3; lap++) {
            const right = lap % 2 === 0;
            // Bé dẫn đầu chạy trước, bé kia đuổi ngay phía sau
            const lead = right ? b : a, tail = right ? a : b;
            const goal = right ? 92 : 8;
            await walkAll([[lead, goal], [tail, right ? goal - near : goal + near]], 130);
        }
    } else if (game === "ball") {
        const ball = el("span", { className: "yard-ball" }, "🎾");
        $("petYard").append(ball);
        for (let i = 0; i < 4; i++) {
            const [from, to] = (i % 2 ? [b, a] : [a, b]).map(e => petCenter(e) - 9);
            await ball.animate([{ transform: `translate(${from}px, 0)` }, { transform: `translate(${(from + to) / 2}px, -44px) rotate(200deg)` }, { transform: `translate(${to}px, 0) rotate(400deg)` }],
                { duration: 800, easing: "linear", fill: "forwards" }).finished;
            hop(i % 2 ? a : b);
        }
        ball.remove();
    } else if (game === "dance") {
        for (let i = 0; i < 4; i++) { hop(i % 2 ? a : b); await later(420); }
    } else if (game === "nap") {
        await later(20000);
    }
    hearts(a, bond >= 3 ? 3 : 1);
    hearts(b, bond >= 3 ? 3 : 1);
    await later(game === "cuddle" ? 4000 : 1500);
}

async function pickPals() {
    if (palsBusy || yardAsleep()) return;
    // Bé đói hoặc buồn thì không chơi nổi, bé đang đi dở thì để đi cho xong
    const free = [...yardPets.values()].filter(e => e.pet.mood !== "hungry" && e.pet.mood !== "sad" && !e.btn.classList.contains("walking"));
    if (free.length < 2) return;
    const a = free.splice(Math.floor(Math.random() * free.length), 1)[0];
    const b = free[Math.floor(Math.random() * free.length)];
    const bond = gardenState.bonds?.find(x => x.pets.includes(a.pet.id) && x.pets.includes(b.pet.id))?.level || 0;
    palsBusy = true;
    clearTimeout(a.timer);
    clearTimeout(b.timer);
    try { await playTogether(a, b, bond); }
    finally {
        palsBusy = false;
        for (const e of [a, b]) { clearTimeout(e.timer); e.timer = setTimeout(() => wander(e), 1500 + Math.random() * 3000); }
    }
}
(function palsLoop() {
    setTimeout(() => pickPals().catch(e => console.warn("Các bé chơi bị lỗi:", e)).finally(palsLoop), 9000 + Math.random() * 9000);
})();

function petLines(p) {
    if (p.mood === "hungry") return ["Đói bụng quá 🍖"];
    if (p.mood === "sad") return ["Chơi với mình đi 🥺"];
    if (petBedtime()) return ["Buồn ngủ quá à… 😴", "Khuya rồi, ngủ thôi 💤", "Oáp… 🥱"];
    if (isJam(p)) return ["Bài tủ của mình nè! 💃", `${p.taste.artist} kìa! 🤩`];
    return [...(SAYS[p.kind] || SAYS.dog), ...(p.taste ? [`Mê ${p.taste.artist} lắm luôn 🎧`] : [])];
}

function hop(entry) {
    entry.btn.classList.remove("jump");
    void entry.btn.offsetWidth;                          // chạy lại hiệu ứng nhảy
    entry.btn.classList.add("jump");
    clearTimeout(entry.jumpTimer);
    entry.jumpTimer = setTimeout(() => entry.btn.classList.remove("jump"), 650);    // nhảy xong thì nhún theo nhạc tiếp
}

function say(entry, text) {
    entry.btn.querySelector(".yard-bubble")?.remove();
    const yardBox = $("petYard").getBoundingClientRect();
    const petBox = entry.btn.getBoundingClientRect();
    const middle = (petBox.left + petBox.width / 2 - yardBox.left) / (yardBox.width || 1);
    const edge = middle < 0.3 ? " edge-left" : middle > 0.7 ? " edge-right" : "";
    entry.btn.append(el("span", { className: `yard-bubble${edge}` }, `${entry.pet.name}: ${text}`));
    const bubble = entry.btn.lastChild;
    setTimeout(() => bubble.remove(), 2300);
}

function hearts(entry, count) {
    for (let i = 0; i < count; i++) {
        const h = el("span", { className: "yard-heart" }, friendsMode() ? "⭐" : "💗");
        h.style.setProperty("--hx", `${(i - (count - 1) / 2) * 18}px`);
        h.style.animationDelay = `${i * 0.12}s`;
        entry.btn.append(h);
        setTimeout(() => h.remove(), 1500);
    }
}

function poke(entry) {
    const lines = petLines(entry.pet);
    hop(entry);
    say(entry, lines[Math.floor(Math.random() * lines.length)]);
    hearts(entry, 3);
}
// Bé xin nghe một bài: ai bấm trước thì bài vào hàng đợi, bé vui hơn
socket.on("petAsk", ask => {
    const box = $("petAsk");
    box.hidden = !ask;
    if (!ask) return box.replaceChildren();
    box.replaceChildren(
        el("img", { src: thumb(ask.song.id), alt: "" }),
        el("div", { className: "pet-ask-info" },
            el("strong", {}, `${ask.name} xin nghe 🥺`),
            el("div", { className: "muted small", title: ask.song.title }, ask.song.title)),
        el("button", { type: "button", className: "btn primary small", onclick: () => socket.emit("petAskGrant", { petId: ask.petId }) }, "Chiều bé"),
        iconButton("xmark", "Để sau", () => { box.hidden = true; }));
});
// Mất mạng thì lời xin cũ không còn chắc đúng; vào lại phòng server sẽ gửi lại nếu bé còn xin
socket.on("disconnect", () => { $("petAsk").hidden = true; });

// Đang xem thú cưng thì cập nhật mỗi phút (bé đói dần, hết giờ nghỉ chơi)
setInterval(() => {
    if (!$("checkinPage").hidden && ["pets", "planet", "garden", "flowers"].includes(ckTab) && !document.hidden) socket.emit("gardenGet");
}, 60000);

// ---------- Nhật ký điểm danh: ghi chú + ảnh ----------
const NOTE_MAX = 500;
let journalAll = false;         // đang xem tất cả các trang thay vì chỉ ngày đang chọn
let diaryPick = null;           // ngày đang xem/viết, null = hôm nay
let diaryDirty = false;         // đang gõ dở thì không ghi đè khi trang vẽ lại
let diarySong;                  // undefined = giữ như cũ, null = tự động, "none" = ẩn, chuỗi = id hoặc link bài tự chọn
let diaryPhoto;                 // undefined = giữ ảnh cũ, null = bỏ ảnh, chuỗi = ảnh mới (data URL)
let diarySaving = false;
let diaryLoadedFor = null;
const diaryDay = () => diaryPick || gardenState?.date;
const photoUrl = id => `/photo/${encodeURIComponent(id)}`;
const shortDate = day => { const [y, m, d] = day.split("-"); return `${d}/${m}/${y}`; };

// Khung viết dựng một lần, giữ nguyên giữa các lần vẽ lại để không mất chữ đang gõ
const diaryUi = (() => {
    const title = el("h3", {}, "Nhật ký");
    const day = el("span", { className: "muted small" });
    const text = el("textarea", { className: "ck-note", rows: 4, maxLength: NOTE_MAX, placeholder: "Hôm nay thế nào? Ghi lại vài điều đáng nhớ nhé…" });
    const count = el("span", { className: "muted small" });
    const img = el("img", { alt: "Ảnh nhật ký" });
    const removeImg = el("button", { type: "button", className: "ck-photo-remove", title: "Bỏ ảnh" }, icon("xmark"));
    removeImg.setAttribute("aria-label", "Bỏ ảnh");
    const preview = el("div", { className: "ck-photo-preview" }, img, removeImg);
    const file = el("input", { type: "file", accept: "image/*", hidden: true });
    const pick = el("button", { type: "button", className: "btn ck-pick" }, icon("image"), " Thêm ảnh");
    const save = el("button", { type: "button", className: "btn primary ck-save" }, "Lưu nhật ký");
    const del = el("button", { type: "button", className: "link-btn ck-delete" }, "Xoá nhật ký ngày này");
    const status = el("span", { className: "muted small ck-diary-status" });
    const song = el("select", { className: "ck-song-pick" });
    const songLink = el("input", { type: "text", className: "ck-song-link", placeholder: "Dán link YouTube của bài hát", maxLength: 200, hidden: true });
    songLink.setAttribute("aria-label", "Link YouTube của bài hát");
    const card = el("div", { className: "ck-card ck-diary" },
        el("div", { className: "ck-card-head" }, title, day),
        el("div", { className: "small muted", id: "diaryAudience" }),
        text,
        el("div", { className: "ck-note-foot" }, status, count),
        preview,
        file,
        el("label", { className: "ck-song-field" }, el("span", { className: "small" }, "🎵 Bài hát kèm trang này"), song),
        songLink,
        el("div", { className: "ck-diary-actions" }, pick, save),
        del);
    return { card, title, day, text, count, img, preview, removeImg, file, pick, save, del, status, song, songLink };
})();

function updateDiaryControls() {
    const u = diaryUi;
    u.count.textContent = `${u.text.value.length}/${NOTE_MAX}`;
    const mine = myDiaryEntry();
    const hasPhoto = diaryPhoto === undefined ? Boolean(mine?.photo) : Boolean(diaryPhoto);
    u.preview.hidden = !hasPhoto;
    u.pick.lastChild.textContent = hasPhoto ? " Đổi ảnh" : " Thêm ảnh";
    u.save.disabled = diarySaving || !diaryDirty || (!u.text.value.trim() && !hasPhoto) || (u.song.value === "link" && !u.songLink.value.trim());
    u.save.textContent = diarySaving ? "Đang lưu…" : mine ? "Lưu thay đổi" : "Lưu nhật ký";
    u.del.hidden = !mine || diarySaving;
    u.status.textContent = diaryDirty ? "Chưa lưu" : mine ? "Đã lưu ✓" : "";
}

// Danh sách chọn bài: tự động, ẩn, bài đang chọn, bài đang phát / vừa nghe / đã lưu, hoặc dán link
function fillSongPicker(keep = null) {
    const pick = myDiaryEntry()?.songPick;
    const saved = pick === "none" ? "none" : pick?.id || "auto";
    const songs = new Map();
    for (const s of [pick?.id && pick, keep, remote?.current, ...queueState.queue, ...recent, ...favorites]) {
        if (s?.id && !songs.has(s.id) && songs.size < 40) songs.set(s.id, s.title);
    }
    const option = (value, text) => el("option", { value }, text);
    const group = el("optgroup", { label: "Tự chọn bài" }, option("link", "🔗 Dán link YouTube…"), ...[...songs].map(([id, title]) => option(id, title)));
    diaryUi.song.replaceChildren(option("auto", "✨ Tự động (bài nghe chung nhiều nhất)"), option("none", "🚫 Không hiện bài hát"), group);
    diaryUi.song.value = keep?.value || saved;
}

function myDiaryEntry() {
    return gardenState?.diary.find(e => e.mine && e.date === diaryDay()) || null;
}

// Nạp nội dung đã lưu vào khung viết (trừ khi đang gõ dở)
function syncDiaryEditor(force = false) {
    if (!gardenState || (diaryDirty && !force && diaryLoadedFor === diaryDay())) return updateDiaryControls();
    const mine = myDiaryEntry();
    if (diaryUi.text.value !== (mine?.note || "")) diaryUi.text.value = mine?.note || "";
    diaryPhoto = undefined;
    diarySong = undefined;
    fillSongPicker();
    diaryUi.songLink.hidden = true;
    diaryUi.songLink.value = "";
    diaryDirty = false;
    diaryLoadedFor = diaryDay();
    if (mine?.photo) diaryUi.img.src = photoUrl(mine.photo);
    else diaryUi.img.removeAttribute("src");
    updateDiaryControls();
}

function diaryCard() {
    const u = diaryUi;
    const isToday = diaryDay() === gardenState.date;
    u.card.querySelector("#diaryAudience").textContent = friendsMode()
        ? "Bạn đang xem trang của mình. Khi Admin bật xem chung, cả phòng sẽ thấy cả bài cũ và ảnh."
        : "Cả phòng xem được các trang và ảnh, kể cả những ngày trước.";
    u.title.textContent = friendsMode() ? "Nhật ký của bạn" : isToday ? "Nhật ký hôm nay" : "Nhật ký";
    u.day.textContent = shortDate(diaryDay());
    if (!myAccount) {
        return el("div", { className: "ck-card ck-diary" },
            el("div", { className: "ck-card-head" }, el("h3", {}, "Nhật ký")),
            el("p", { className: "muted small" }, "Tạo tài khoản để viết ghi chú và lưu ảnh mỗi ngày nhé."));
    }
    if (!isToday && !u.card.querySelector(".ck-back-today")) {
        u.card.firstChild.append(el("button", { type: "button", className: "link-btn ck-back-today", onclick: () => pickDiaryDay(null) }, "Về hôm nay"));
    } else if (isToday) {
        u.card.querySelector(".ck-back-today")?.remove();
    }
    return u.card;
}

// target: khung cần cuộn tới (khung viết, hoặc các trang của ngày đó)
function pickDiaryDay(day, target = ".ck-diary") {
    if (diaryDirty && !confirm("Ghi chú đang viết dở chưa lưu. Bỏ và chuyển ngày?")) return;
    diaryPick = day && day !== gardenState?.date ? day : null;
    diaryDirty = false;
    journalAll = false;
    calMonth = diaryPick && diaryPick.slice(0, 7) !== gardenState.date.slice(0, 7) ? diaryPick.slice(0, 7) : null;
    renderCheckin();
    $("checkin").querySelector(target)?.scrollIntoView({ behavior: "smooth", block: target === ".ck-journal" ? "nearest" : "start" });
}

diaryUi.text.addEventListener("input", () => { diaryDirty = true; updateDiaryControls(); });
diaryUi.song.onchange = () => {
    const value = diaryUi.song.value;
    diaryUi.songLink.hidden = value !== "link";
    if (value === "link") diaryUi.songLink.focus();
    diarySong = value === "auto" ? null : value;
    diaryDirty = true;
    updateDiaryControls();
};
// Sắp mở danh sách thì nạp lại, vì bài đang phát / hàng đợi có thể đã đổi
for (const type of ["pointerdown", "focus"]) diaryUi.song.addEventListener(type, () => {
    const { value, selectedOptions } = diaryUi.song;
    fillSongPicker({ value, id: YouTubeId.isVideoId(value) ? value : null, title: selectedOptions[0]?.text });
});
diaryUi.songLink.oninput = updateDiaryControls;
diaryUi.pick.onclick = () => diaryUi.file.click();
diaryUi.removeImg.onclick = () => {
    diaryPhoto = null;
    diaryUi.img.removeAttribute("src");
    diaryDirty = true;
    updateDiaryControls();
};
diaryUi.file.onchange = async () => {
    const file = diaryUi.file.files[0];
    diaryUi.file.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Chỉ chọn được ảnh thôi nhé", "error");
    diaryUi.status.textContent = "Đang xử lý ảnh…";
    try {
        diaryPhoto = await compressPhoto(file);
        diaryUi.img.src = diaryPhoto;
        diaryDirty = true;
    } catch {
        toast("Không đọc được ảnh này, thử ảnh khác nhé", "error");
    }
    updateDiaryControls();
};
diaryUi.save.onclick = () => {
    if (diarySaving) return;
    if (!socket.connected) return toast("Mất kết nối. Bản nháp vẫn còn, hãy lưu lại khi có mạng.", "error");
    diarySaving = true;
    updateDiaryControls();
    const payload = { mode: roomMode, date: diaryDay(), note: diaryUi.text.value };
    if (diaryPhoto !== undefined) payload.photo = diaryPhoto;
    if (diarySong !== undefined) payload.song = diarySong === "link" ? diaryUi.songLink.value.trim() : diarySong;
    socket.emit("diarySave", payload);
};
diaryUi.del.onclick = () => {
    if (!confirm(`Xoá nhật ký ngày ${shortDate(diaryDay())} (cả ghi chú và ảnh)?`)) return;
    diarySaving = true;
    updateDiaryControls();
    socket.emit("diarySave", { mode: roomMode, date: diaryDay(), note: "", photo: null });
};
socket.on("disconnect", () => {
    if (!diarySaving) return;
    diarySaving = false;
    updateDiaryControls();
    toast("Chưa xác nhận lưu nhật ký. Kiểm tra lại khi có mạng.", "error");
});
socket.on("diarySaved", ({ removed }) => {
    diarySaving = false;
    diaryDirty = false;
    diaryLoadedFor = null;
    toast(removed ? "Đã xoá nhật ký" : "Đã lưu nhật ký 📝");
});
// Lỗi từ server (ảnh quá lớn, lưu quá nhanh…) thì mở khoá nút lưu
socket.on("problem", () => { if (diarySaving) { diarySaving = false; updateDiaryControls(); } });

// Thu nhỏ ảnh và chuyển sang JPEG trước khi gửi, để nhẹ và nhanh
async function compressPhoto(file, side = 1280) {
    const url = URL.createObjectURL(file);
    try {
        const image = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = url;
        });
        let quality = 0.82;
        for (let i = 0; i < 6; i++) {
            const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = el("canvas", { width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale) });
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#fff";                         // ảnh PNG trong suốt thì nền trắng
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            const data = canvas.toDataURL("image/jpeg", quality);
            if (data.length * 0.75 <= 400 * 1024) return data;
            side *= 0.8;
            quality = Math.max(0.5, quality - 0.08);
        }
        throw new Error("Ảnh quá lớn");
    } finally {
        URL.revokeObjectURL(url);
    }
}

// Xem ảnh to: mở ra vừa màn hình; bấm ảnh, lăn chuột hoặc chụm 2 ngón để phóng, kéo để di chuyển
const PHOTO_MAX_ZOOM = 5;
const PHOTO_TAP_ZOOM = 2.5;
function openPhoto(src) {
    const img = el("img", { src, alt: "Ảnh phóng to", draggable: false });
    const closeBtn = el("button", { type: "button", className: "ck-lightbox-close", title: "Đóng", onclick: () => box.remove() }, icon("xmark"));
    const box = el("div", { className: "ck-lightbox" }, img, closeBtn);
    const pointers = new Map();                             // ngón/chuột đang nhấn -> vị trí
    let zoom = 1, x = 0, y = 0;
    let downOnImg = false, travelled = 0;

    const render = () => {
        // Không cho kéo ảnh ra khỏi mép màn hình
        const maxX = Math.max(0, (img.offsetWidth * zoom - box.clientWidth) / 2);
        const maxY = Math.max(0, (img.offsetHeight * zoom - box.clientHeight) / 2);
        x = Math.min(maxX, Math.max(-maxX, x));
        y = Math.min(maxY, Math.max(-maxY, y));
        img.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
        box.classList.toggle("zoomed", zoom > 1);
    };
    // Phóng quanh điểm (cx, cy) trên màn hình: điểm đó đứng yên
    const zoomAt = (next, cx, cy) => {
        next = Math.min(PHOTO_MAX_ZOOM, Math.max(1, next));
        const px = cx - box.clientWidth / 2;
        const py = cy - box.clientHeight / 2;
        x = px - (px - x) * next / zoom;
        y = py - (py - y) * next / zoom;
        zoom = next;
        render();
    };
    // Tâm và khoảng cách của các ngón đang chạm
    const gesture = () => {
        const [p, q = p] = [...pointers.values()];
        return { cx: (p.x + q.x) / 2, cy: (p.y + q.y) / 2, dist: Math.hypot(p.x - q.x, p.y - q.y) };
    };

    box.addEventListener("pointerdown", e => {
        if (e.button !== 0 || closeBtn.contains(e.target) || pointers.size >= 2) return;
        if (!pointers.size) { downOnImg = e.target === img; travelled = 0; }
        else travelled = Infinity;                          // chụm 2 ngón thì không tính là bấm
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        box.setPointerCapture(e.pointerId);
    });
    box.addEventListener("pointermove", e => {
        if (!pointers.has(e.pointerId)) return;
        const before = gesture();
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const after = gesture();
        travelled += Math.hypot(after.cx - before.cx, after.cy - before.cy);
        x += after.cx - before.cx;
        y += after.cy - before.cy;
        zoomAt(before.dist ? zoom * after.dist / before.dist : zoom, after.cx, after.cy);
        box.classList.toggle("dragging", zoom > 1);
    });
    const release = e => {
        pointers.delete(e.pointerId);
        if (!pointers.size) box.classList.remove("dragging");
    };
    box.addEventListener("pointerup", release);
    box.addEventListener("pointercancel", release);
    box.addEventListener("click", e => {
        if (closeBtn.contains(e.target) || travelled > 8) return;      // vừa kéo xong, không phải bấm
        if (!downOnImg) box.remove();
        else zoomAt(zoom > 1 ? 1 : PHOTO_TAP_ZOOM, e.clientX, e.clientY);
    });
    box.addEventListener("wheel", e => {
        e.preventDefault();
        const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;     // Firefox tính theo dòng
        zoomAt(zoom * Math.exp(-step * 0.002), e.clientX, e.clientY);
    }, { passive: false });
    const onResize = () => box.isConnected ? render() : window.removeEventListener("resize", onResize);
    window.addEventListener("resize", onResize);

    document.body.append(box);
    closeBtn.focus({ preventScroll: true });
}
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelector(".ck-lightbox")?.remove(); });

// Cảm xúc cho trang nhật ký: like, tim, haha, buồn, wow (emoji Noto, xem notoImg)
const DIARY_REACTIONS = [
    { type: "like", emoji: "👍", label: "Thích" },
    { type: "love", emoji: "🥰", label: "Thương" },
    { type: "haha", emoji: "🤣", label: "Haha" },
    { type: "sad", emoji: "🥺", label: "Buồn" },
    { type: "wow", emoji: "😮", label: "Wow" }
];

function diaryReactions(e) {
    const list = e.reactions || [];
    const buttons = DIARY_REACTIONS.map(r => {
        const who = list.filter(x => x.type === r.type);
        const mine = who.some(x => x.me);
        const button = el("button", {
            type: "button",
            className: `ck-react ${mine ? "on" : ""} ${who.length ? "has" : ""}`,
            title: who.length ? `${r.label}: ${who.map(x => x.me ? "Bạn" : x.name).join(", ")}` : r.label,
            disabled: !myAccount,
            onclick: () => socket.emit("diaryReact", { date: e.date, at: e.at, type: r.type })
        }, notoImg(r.emoji, mine, "ck-react-emoji"), who.length ? el("span", { className: "ck-react-count" }, String(who.length)) : null);
        if (!mine) animateOnHover(button, r.emoji);
        button.setAttribute("aria-label", `${r.label}${who.length ? `, ${who.length}` : ""}`);
        button.setAttribute("aria-pressed", String(mine));
        return button;
    });
    return el("div", { className: "ck-reactions" }, ...buttons);
}

const listenTime = minutes => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h ? `${h} giờ${m ? ` ${m} phút` : ""}` : `${m} phút`;
};

function songRow(song, detail, className = "") {
    return el("div", { className: `ck-song ${className}` },
        el("img", { src: thumb(song.id), alt: "", loading: "lazy" }),
        el("div", { className: "ck-song-info" },
            el("div", { className: "ck-song-title", title: song.title }, song.title),
            el("div", { className: "muted small" }, detail)),
        iconButton("play", "Nghe lại (thêm vào hàng đợi)", () => socket.emit("add", song.id)));
}
const daySong = song => songRow(song, song.picked ? "🎧 Bài hát mình chọn" : `🎵 Bài hát của ngày · ${listenTime(song.minutes)}`, "day");

// ---------- Tổng kết năm ----------
let recapData = null;
let recapFresh = false;         // vừa mở: số giờ chạy từ 0 lên
socket.on("recap", data => {
    if (data.year !== recapData?.year) recapFresh = true;
    recapData = data;
    if (ckTab === "recap") renderCheckin();
});

function countUp(node, total) {
    if (calmMotion.matches || total < 2) return;
    const start = performance.now();
    const step = t => {
        const k = Math.min(1, Math.max(0, (t - start) / 1100));
        node.textContent = listenTime(Math.round(total * (1 - (1 - k) ** 3)));
        if (k < 1 && node.isConnected) requestAnimationFrame(step);
        else node.textContent = listenTime(total);
    };
    requestAnimationFrame(step);
}

function recapBanner(g) {
    if (!myAccount) return null;
    return el("button", { type: "button", className: "ck-card ck-recap-banner", onclick: () => setCkTab("recap") },
        el("span", { className: "ck-recap-icon" }, "🎁"),
        el("span", {}, el("strong", {}, `Tổng kết nghe nhạc ${g.date.slice(0, 4)}`),
            el("span", { className: "muted small" }, "Giờ nghe chung, bài ruột, đêm khuya nhất, ảnh đẹp nhất")),
        icon("chevron-right"));
}

function renderRecap() {
    if (!myAccount) return [needAccountCard("Tạo tài khoản để xem tổng kết nghe nhạc nhé 🎁")];
    const back = el("button", { type: "button", className: "btn ghost ck-recap-back", onclick: () => setCkTab("garden") }, icon("arrow-left"), " Về vườn");
    const r = recapData;
    if (!r) socket.emit("recapGet", {});       // tải lại trang ngay ở mục này
    if (!r) return [back, card("", el("p", { className: "muted" }, "Đang gom kỷ niệm…"))];

    const years = r.years.length > 1 ? el("div", { className: "ck-recap-years" }, ...r.years.map(y => {
        const b = el("button", { type: "button", className: `ck-pick ${y === r.year ? "active" : ""}`, onclick: () => socket.emit("recapGet", { year: y }) }, y);
        b.setAttribute("aria-pressed", String(y === r.year));
        return b;
    })) : null;
    const total = el("strong", {}, listenTime(r.minutes));
    if (recapFresh) countUp(total, r.minutes);
    recapFresh = false;
    const hero = card("ck-recap-hero",
        r.topSongs.length ? el("div", { className: "ck-recap-covers" }, ...r.topSongs.slice(0, 3).map(s => el("img", { src: thumb(s.id), alt: "" }))) : null,
        el("span", {}, `Năm ${r.year}, cả phòng đã nghe chung`),
        total,
        el("span", {}, r.days ? `trong ${r.days} ngày, ${r.songCount} bài hát` : "Mở nhạc cùng nhau để có số đầu tiên nhé"),
        r.since.startsWith(r.year) ? el("small", {}, `Tính từ ngày ${shortDate(r.since)}, khi có người đăng nhập nghe cùng nhau`) : null);

    const parts = [];
    if (r.topSongs.length) parts.push(card("ck-recap-list songs", el("h3", {}, "💿 Bài ruột"),
        ...r.topSongs.map((s, i) => songRow(s, `${["🥇", "🥈", "🥉"][i] || `#${i + 1}`} nghe chung ${listenTime(s.minutes)}`))));
    if (r.topArtists.length) parts.push(card("ck-recap-list", el("h3", {}, "🎤 Ca sĩ nghe nhiều nhất"),
        el("ol", { className: "ck-recap-artists" }, ...r.topArtists.map(a => el("li", {}, el("b", {}, a.artist), el("span", { className: "muted small" }, listenTime(a.minutes)))))));
    if (r.latest) {
        // Luôn hiện theo giờ Việt Nam, giống lịch điểm danh
        const [date, clock] = new Date(r.latest.at + 7 * 3600 * 1000).toISOString().split("T");
        parts.push(card("ck-recap-list night", el("h3", {}, "🌙 Khuya nhất"),
            el("p", { className: "ck-recap-big" }, `${clock.slice(0, 5)} · ${shortDate(date)}`),
            songRow(r.latest.song, "Lúc đó cả phòng đang nghe bài này")));
    }
    if (r.longest) parts.push(card("ck-recap-list warm", el("h3", {}, "🔥 Ngày nghe nhiều nhất"),
        el("p", { className: "ck-recap-big" }, `${shortDate(r.longest.date)} · ${listenTime(r.longest.minutes)}`)));
    parts.push(card("ck-recap-list diary", el("h3", {}, "📖 Nhật ký"),
        el("p", { className: "muted small" }, r.pages ? `${r.pages} trang, ${r.photoCount} tấm ảnh` : "Năm này chưa có trang nhật ký nào"),
        r.photos.length ? el("div", { className: "ck-recap-photos" }, ...r.photos.map(p => {
            const label = `Ảnh của ${p.name}, ${shortDate(p.date)}`;
            return el("button", { type: "button", title: label, onclick: () => openPhoto(photoUrl(p.photo)) },
                el("img", { src: photoUrl(p.photo), alt: label, loading: "lazy" }),
                el("span", {}, `${shortDate(p.date).slice(0, 5)}${p.hearts ? ` · 👍 ${p.hearts}` : ""}`));
        })) : null));
    return [back, years, hero, ...parts].filter(Boolean);
}

function renderJournal(g) {
    const day = diaryDay();
    const list = journalAll ? g.diary : g.diary.filter(e => e.date === day);
    const toggle = el("button", { type: "button", className: "link-btn small", onclick: () => { journalAll = !journalAll; renderCheckin(); } },
        journalAll ? "Xem theo ngày" : `Xem tất cả (${g.diary.length})`);
    const when = day === g.date ? "hôm nay" : shortDate(day).slice(0, 5);
    const head = el("div", { className: "ck-card-head" }, el("h3", {}, journalAll ? "Tất cả nhật ký" : friendsMode() ? `Trang của bạn · ${when}` : `Nhật ký của hai đứa ${when}`),
        g.diary.length ? toggle : null);
    if (!g.diary.length) {
        return card("ck-journal", head, el("p", { className: "muted small" }, "Chưa có trang nhật ký nào. Viết trang đầu tiên ở trên nhé ✍️"));
    }
    if (!list.length) {
        return card("ck-journal", head, el("p", { className: "muted small" }, day === g.date
            ? "Hôm nay chưa có ghi chú. Bấm ngày có dấu hồng trên lịch để đọc lại trang cũ nhé 📖"
            : "Ngày này chưa có ghi chú."));
    }
    // Trang nào không đổi thì dùng lại khung cũ, thả một cảm xúc không phải dựng lại cả cuốn nhật ký
    const kept = new Map();
    const items = list.map(e => {
        const id = `${e.date}|${e.at}|${e.name}|${e.mine}`;
        const look = JSON.stringify([e, e.date === g.date, e.date === diaryDay(), Boolean(myAccount)]);
        const old = entryCache.get(id);
        const node = old?.look === look ? old.node : renderEntry(e, g);
        kept.set(id, { look, node });
        return node;
    });
    entryCache = kept;
    return card("ck-journal", head, el("div", { className: "ck-entries" }, ...items));
}

let entryCache = new Map();
// Giờ viết theo giờ Việt Nam; viết bù cho ngày cũ thì ghi rõ viết hôm nào
function writtenAt(e) {
    if (!Number.isFinite(e.at)) return "";
    const [day, clock] = new Date(e.at + 7 * 3600 * 1000).toISOString().split("T");
    const time = clock.slice(0, 5);
    return day === e.date ? ` · ${time}` : ` · viết lúc ${time} ngày ${shortDate(day).slice(0, 5)}`;
}

function renderEntry(e, g) {
        const photo = e.photo
            ? el("button", { type: "button", className: "ck-entry-photo", onclick: () => openPhoto(photoUrl(e.photo)) },
                el("img", { src: photoUrl(e.photo), alt: `Ảnh của ${e.name}`, loading: "lazy", decoding: "async" }))
            : null;
        return el("article", { className: `ck-entry ${e.mine ? "mine" : ""} ${e.date === diaryDay() ? "selected" : ""}` },
            el("div", { className: "ck-entry-head" },
                avatar(e.name, e.avatar),
                el("strong", {}, e.name),
                el("span", { className: "muted small" }, `${e.date === g.date ? "Hôm nay" : shortDate(e.date)}${writtenAt(e)}`),
                e.mine ? el("button", { type: "button", className: "link-btn", onclick: () => pickDiaryDay(e.date) }, "Sửa") : null),
            e.note ? el("p", { className: "ck-entry-note" }, e.note) : null,
            photo,
            e.song ? daySong(e.song) : null,
            friendsMode() ? null : diaryReactions(e));
}

renderGame();
renderQueue();
document.body.append(el("script", { src: "https://www.youtube.com/iframe_api" }));


// ---------- Bảng điều khiển Admin ----------

function applyAdminRole() {
    if (!isAdmin) $("adminPanel").replaceChildren();
    if (!isAdmin && typeof removeDrawAssist === "function") removeDrawAssist();
    $("themeBtn").hidden = $("ambienceBtn").hidden = !isAdmin;
    if (!isAdmin && sceneDialog.open) sceneDialog.close();
    $("clearChatBtn").hidden = !roomOwner;
    $("unpinBtn").hidden = !isAdmin;
    $("adminTab").hidden = !isAdmin;
    if (isAdmin) socket.emit("adminAccounts");
    else if (!$("tab-admin").hidden) document.querySelector('.tab[data-tab="queue"]').click();
    applyLock();
    renderQueue();
}

// Không phải Admin thì khi bị khoá chỉ nghe; nút điều khiển mờ đi
function applyLock() {
    $("lockBar").hidden = !lockedForMe();
    document.body.classList.toggle("room-locked", lockedForMe());
    const noSong = !remote?.current;
    ["skipBtn", "dropBtn", "playPauseBtn", "rewindBtn", "forwardBtn"].forEach(id => { $(id).disabled = noSong || lockedForMe(); });
    $("loopBtn").disabled = lockedForMe();
    $("sleepBtn").disabled = lockedForMe();
    if (lockedForMe()) $("sleepMenu").hidden = true;
    $("shuffleBtn").disabled = lockedForMe() || queueState.queue.length < 2;
}

socket.on("roomLock", on => {
    roomLocked = Boolean(on);
    applyLock();
});

socket.on("adminRole", on => {
    isAdmin = Boolean(on);
    roomOwner = false;
    toast(isAdmin ? "Bạn vừa được trao quyền Admin 👑" : "Quyền Admin của bạn đã bị thu lại");
    applyAdminRole();
    renderCheckin();
});

socket.on("adminState", state => {
    adminState = state || adminState;
    if (!$("tab-admin").hidden) renderAdmin();
});
socket.on("adminAccounts", () => { if (!$("tab-admin").hidden) renderAdmin(); });

socket.on("kicked", reason => {
    setJoining(false);
    myName = "";
    isAdmin = false;
    applyAdminRole();
    if (playerReady) player.stopVideo();
    if (/đăng nhập lại|đăng xuất|chặn/.test(reason)) {
        authToken = "";
        localStorage.removeItem("authToken");
    }
    showJoinScreen(authToken ? "login" : "guest", reason);
    $("joinBack").hidden = true;
});

socket.on("announce", ({ text, by }) => {
    $("announceBy").textContent = `${by}: `;
    $("announceText").textContent = text;
    $("announce").hidden = false;
    $("announce").classList.remove("pop");
    void $("announce").offsetWidth;
    $("announce").classList.add("pop");
    playChime();
});
$("announceClose").onclick = () => { $("announce").hidden = true; };

function adminSection(title, ...children) {
    return el("section", { className: "admin-section" }, el("h4", {}, title), ...children);
}
function adminGroup(group, ...args) {
    const node = adminSection(...args);
    node.dataset.group = group;
    return node;
}

function adminInput(key, props = {}) {
    const input = el("input", { className: "admin-input", value: adminTools[key], ...props });
    input.oninput = () => { adminTools[key] = input.value; };
    return input;
}

function adminBtn(label, onclick, extra = "") {
    return el("button", { type: "button", className: `btn ghost small ${extra}`, onclick }, label);
}

const confirmThen = (question, fn) => () => { if (confirm(question)) fn(); };

// Thả bé cấp bất kỳ vào sân để xem thử, không đụng tới các bé thật
function adminTestPets() {
    const g = gardenState;
    if (!g) return null;
    const kinds = g.shop.filter(i => i.pet);
    const kind = kinds.find(i => i.pet === adminTools.petKind) || kinds[0];
    if (!kind.colors.includes(adminTools.petColor)) adminTools.petColor = kind.colors[0];
    const level = adminTools.petLevel === "" ? g.petLevels.length - 1 : Number(adminTools.petLevel);
    const choose = (key, label, options) => {
        const pick = el("select", { className: "admin-input", onchange: () => { adminTools[key] = pick.value; renderAdmin(); } }, ...options);
        pick.setAttribute("aria-label", label);
        return pick;
    };
    const option = (value, text, selected) => { const o = el("option", { value }, text); o.selected = selected; return o; };
    const art = el("div", { className: "admin-pet-art" });
    art.innerHTML = petSvg(kind.pet, adminTools.petColor, level, "happy");     // SVG từ số liệu cố định trong pet-art.js
    const out = g.pets.filter(p => p.test).length;
    return adminGroup("Tài sản", "🧪 Thả bé thử nghiệm",
        el("div", { className: "admin-row" }, art, el("div", { className: "admin-stack admin-pet-form" },
            choose("petKind", "Loại bé", kinds.map(i => option(i.pet, i.name, i === kind))),
            choose("petColor", "Màu", kind.colors.map(c => option(c, `Màu ${PET_COLORS[kind.pet][c].label.toLowerCase()}`, c === adminTools.petColor))),
            choose("petLevel", "Cấp", levelOptions(g.petLevels, level)))),
        el("div", { className: "admin-row wrap" },
            adminBtn("🐾 Thả vào sân", () => socket.emit("adminTestPet", { kind: kind.pet, color: adminTools.petColor, level }), "primary"),
            out ? adminBtn(`Cất hết ${out} bé thử`, () => socket.emit("adminTestClear"), "danger-text") : null),
        el("p", { className: "muted small admin-note" }, "Cả phòng đều thấy bé. Cho ăn và chơi thoải mái, không tốn đồ, không ra xu, không ảnh hưởng các bé thật. Bé tự mất khi bạn cất hoặc server khởi động lại."));
}

function renderAdmin() {
    if (!isAdmin) return;
    const { users, bans, locked } = adminState;

    const announce = adminInput("announce", { maxLength: 200, placeholder: "Gửi thông báo nổi bật cho cả phòng…" });
    const sendAnnounce = () => {
        if (!adminTools.announce.trim()) return;
        socket.emit("adminAnnounce", adminTools.announce);
        adminTools.announce = "";
        announce.value = "";
    };
    announce.onkeydown = e => { if (e.key === "Enter") sendAnnounce(); };

    const people = users.map(u => {
        const me = u.sid === socket.id;
        return el("li", { className: "admin-user" },
            avatar(u.name, u.avatar),
            el("div", { className: "admin-user-info" },
                el("div", { className: "track-title" }, `${u.isAdmin ? "👑 " : ""}${u.name}${me ? " (bạn)" : ""}`),
                el("div", { className: "muted small" }, [u.owner ? "Chủ phòng" : u.isAdmin ? "Admin phụ" : "Thành viên", u.account ? `@${u.account}` : "Khách", u.muted ? "🔇 cấm chat" : ""].filter(Boolean).join(" · "))),
            me || u.owner || (!roomOwner && u.isAdmin) ? null : el("div", { className: "admin-user-acts" },
                iconButton(u.muted ? "volume-high" : "comment-slash", u.muted ? "Cho chat lại" : "Cấm chat",
                    () => socket.emit("adminMute", { sid: u.sid, on: !u.muted })),
                !roomOwner ? null : iconButton("crown", u.isAdmin ? "Thu quyền Admin" : "Trao quyền Admin",
                    confirmThen(u.isAdmin ? `Thu quyền Admin của ${u.name}?` : `Trao quyền Admin phụ cho ${u.name} đến khi rời phòng?`,
                        () => socket.emit("adminPromote", { sid: u.sid, on: !u.isAdmin })), u.isAdmin ? "on" : ""),
                iconButton("door-open", "Mời ra khỏi phòng",
                    confirmThen(`Mời ${u.name} ra khỏi phòng?`, () => socket.emit("adminKick", { sid: u.sid })), "danger"),
                !roomOwner ? null : iconButton("ban", "Chặn khỏi phòng",
                    confirmThen(`Chặn ${u.name}? Người này sẽ không vào lại được cho tới khi bạn bỏ chặn (hoặc server khởi động lại).`,
                        () => socket.emit("adminBan", { sid: u.sid })), "danger")));
    });

    if (!adminAccounts.some(a => a.username === adminTools.account)) adminTools.account = adminAccounts[0]?.username || "";
    const pick = el("select", { className: "admin-input", onchange: e => { adminTools.account = e.target.value; } },
        ...adminAccounts.map(a => {
            const o = el("option", { value: a.username }, `${a.displayName} (@${a.username})`);
            o.selected = a.username === adminTools.account;
            return o;
        }));
    const acc = () => adminTools.account;
    const accName = () => adminAccounts.find(a => a.username === acc())?.displayName || acc();

    $("adminPanel").replaceChildren(...[
        el("div", { className: "admin-hero" }, el("b", {}, "👑 Bảng điều khiển Admin"),
            el("span", { className: "muted small" }, `${users.length} người online · ${bans.length} bị chặn`)),

        !roomOwner ? null : adminSection("Chế độ phòng",
            el("div", { className: "admin-row wrap" },
                ...[["friends", "Bạn bè"], ["couple", "Cặp đôi"]].map(([mode, label]) => {
                    const active = roomMode === mode;
                    const button = adminBtn(active ? "✓ " + label : label, () => {
                        if (mode === "couple" && !confirm("Chuyển sang Cặp đôi? Cả phòng sẽ xem được mọi trang nhật ký và ảnh, kể cả bài cũ.")) return;
                        socket.emit("adminRoomMode", { mode });
                    }, active ? "active" : "");
                    button.disabled = active;
                    button.setAttribute("aria-pressed", String(active));
                    return button;
                })),
            el("p", { className: "muted small admin-note" }, friendsMode()
                ? "Mỗi người xem nhật ký của mình. Chuyển sang Cặp đôi để xem chung cả những trang cũ."
                : "Nhật ký đang xem chung. Chuyển sang Bạn bè để mỗi người chỉ xem trang của mình.")),

        adminGroup("Bảng vẽ", "✎ Hỗ trợ vẽ riêng",
            el("p", {className:"small muted"}, "Ảnh và nét phác chỉ hiện trên máy bạn. Người trong phòng thấy nét bạn tự vẽ."),
            adminBtn("Mở bảng vẽ và chọn mẫu", () => {
                if (!isAdmin || !$("traceOn")) return;
                $("drawEntry").click();
                $("traceOn").checked = true;
                syncTrace?.(guessActive());
                requestAnimationFrame(() => $("drawAssist")?.scrollIntoView({block:"nearest"}));
            })),
        adminSection("📢 Thông báo toàn phòng",
            el("div", { className: "admin-row" }, announce, adminBtn("Gửi", sendAnnounce, "primary"))),

        adminGroup("Nhạc", "🎵 Điều khiển nhạc",
            el("div", { className: "admin-row wrap" },
                adminBtn(locked ? "🔓 Mở khoá điều khiển" : "🔒 Khoá: chỉ Admin đổi bài", () => socket.emit("adminLock", { on: !locked }), locked ? "active" : ""),
                adminBtn("🧹 Xoá hết hàng đợi", confirmThen("Xoá toàn bộ bài trong hàng đợi?", () => socket.emit("adminClearQueue")), "danger-text"),
                !roomOwner ? null : adminBtn("💬 Dọn sạch chat", confirmThen("Dọn sạch lịch sử chat?", () => socket.emit("clearChat")), "danger-text")),
            el("p", { className: "muted small admin-note" }, "Khi khoá, người khác vẫn nghe và chat nhưng không thêm / bỏ qua / tua / xếp bài được. Bấm ⚡ ở hàng đợi để phát ngay một bài.")),

        adminGroup("Thành viên", `👥 Trong phòng (${users.length})`,
            el("ul", { className: "admin-users" }, ...people)),

        roomOwner && bans.length ? adminGroup("Thành viên", `⛔ Đang chặn (${bans.length})`,
            el("ul", { className: "admin-users" }, ...bans.map(b => el("li", { className: "admin-user" },
                el("div", { className: "admin-user-info" }, el("div", { className: "track-title" }, b.name),
                    el("div", { className: "muted small" }, b.key.startsWith("acc:") ? `@${b.key.slice(4)}` : "Khách")),
                adminBtn("Bỏ chặn", () => socket.emit("adminUnban", { key: b.key })))))) : null,

        !roomOwner ? null : adminGroup("Thành viên", "🔑 Tài khoản",
            adminAccounts.length ? el("div", { className: "admin-stack" },
                pick,
                el("div", { className: "admin-row" },
                    adminInput("amount", { type: "number", min: 1, max: 10000, placeholder: "Số xu" }),
                    adminBtn("+ Tặng", () => socket.emit("adminGive", { to: acc(), coins: adminTools.amount })),
                    adminBtn("− Thu lại", () => socket.emit("adminTake", { to: acc(), coins: adminTools.amount }), "danger-text")),
                el("div", { className: "admin-row" },
                    adminInput("newName", { maxLength: 24, placeholder: "Tên hiển thị mới" }),
                    adminBtn("Đổi tên", () => socket.emit("adminRename", { username: acc(), displayName: adminTools.newName }))),
                el("div", { className: "admin-row" },
                    adminInput("newPass", { type: "text", maxLength: 100, placeholder: "Mật khẩu mới (≥ 6 ký tự)", autocomplete: "off" }),
                    adminBtn("Đặt lại", confirmThen("Đặt mật khẩu mới? Tài khoản sẽ bị đăng xuất khỏi mọi máy.", () => {
                        socket.emit("adminResetPassword", { username: acc(), password: adminTools.newPass });
                        adminTools.newPass = "";
                    }))),
                adminBtn("🚪 Đăng xuất khỏi mọi máy", confirmThen(`Đăng xuất ${accName()} khỏi mọi máy?`,
                    () => socket.emit("adminLogoutAccount", { username: acc() })), "danger-text"))
                : el("p", { className: "muted small" }, "Chưa có tài khoản nào.")),

        roomOwner && !friendsMode() && adminState.pairs?.length ? adminGroup("Tài sản", "🪐 Hành tinh đôi",
            el("ul", { className: "admin-users" }, ...adminState.pairs.map(({ pair, energy }) => {
                const names = pair.map(p => p.name).join(" & ");
                return el("li", { className: "admin-user" },
                    el("div", { className: "admin-user-info" },
                        el("div", { className: "track-title" }, names),
                        el("div", { className: "muted small" }, `${pair.map(p => "@" + p.username).join(" · ")} · ⚡ ${energy}`)),
                    adminBtn("Gỡ ghép đôi", confirmThen(`Gỡ ghép đôi ${names}? Hành tinh chung sẽ mất, xu đang góp dở được hoàn lại. Hai người có thể ghép lại từ đầu.`,
                        () => socket.emit("adminUnpair", { pair: pair.map(p => p.username) })), "danger-text"));
            }))) : null,

        adminTestPets(),

        !roomOwner ? null : adminGroup("Tài sản", "🌳 Vườn",
            el("div", { className: "admin-row wrap" }, adminBtn("🍎 Cho cây ra trái ngay", () => socket.emit("adminRipen"))))
    ].filter(Boolean));
    window.mountAdminPro?.();
}

socket.on("planetNote", text => toast(text));
socket.on("planetState", planet => {
    if (!gardenState || !myAccount) return;
    const previous = gardenState.planet;
    gardenState.planet = planet;
    if (activityDialog.open && previous?.partner !== planet.partner) refreshInvite();
    if (planet.candidates?.some(c => c.waiting) && !previous?.candidates?.some(c => c.waiting))
        toast("🪐 Có người chờ ghép đôi ở Điểm danh → Hành tinh");
    if (ckTab === "planet") renderCheckin();
    else if (planet.candidates && !$("checkinPage").hidden)
        $("checkin").querySelector(".ck-tabs")?.replaceWith(renderCheckinTabs(gardenState));
});
