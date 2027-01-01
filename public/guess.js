// Vẽ đoán trên bảng vẽ chung. Nạp sau draw.js.
let guess = null;               // trạng thái ván từ server, null = không chơi
let guessEnds = 0;
let guessRounds = 3;
let guessCard = "";             // lớp phủ đang hiện, để không dựng lại khi chẳng có gì đổi

const guessInput = $("guessInput");
const guessActive = () => Boolean(guess) && guess.phase !== "end";

$("guessStart").onclick = () => socket.emit("guessStart", { rounds: guessRounds });
const guessRoundButtons = [2, 3, 5].map(n => {
    const b = el("button", { type: "button", className: "guess-round", onclick: () => { guessRounds = n; paintRounds(); } }, `${n} vòng`);
    b.dataset.n = n;
    return b;
});
$("guessRounds").append(...guessRoundButtons);
function paintRounds() {
    for (const b of guessRoundButtons) {
        const on = Number(b.dataset.n) === guessRounds;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
    }
}
paintRounds();

$("guessQuit").onclick = () => { if (confirm("Dừng ván vẽ đoán của cả phòng?")) socket.emit("guessStop"); };
$("guessForm").onsubmit = e => {
    e.preventDefault();
    const text = guessInput.value.trim();
    if (!text) return;
    socket.emit("guessTry", text);
    guessInput.value = "";
};

function guessLine(text, kind = "") {
    const log = $("guessLog");
    log.append(el("li", { className: kind }, text));
    while (log.children.length > 40) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
}
socket.on("guessSaid", ({ name, text, kind }) => {
    if (kind === "right") guessLine(`✅ ${name} đoán đúng rồi!`, "right");
    else guessLine(`${name}: ${text}`);
});
socket.on("guessClose", text => guessLine(`🔥 "${text}" gần đúng lắm rồi!`, "close"));

socket.on("guessState", state => {
    const before = guess;
    guess = state;
    syncTrace?.(guessActive());
    guessEnds = Date.now() + (state?.left || 0);
    const newTurn = state?.phase === "pick" && before?.phase !== "pick";
    if (!before && state) $("guessLog").replaceChildren();
    if (newTurn) guessLine(`— Vòng ${state.round}/${state.rounds}: ${state.mine ? "tới lượt bạn vẽ" : `${state.drawer} vẽ`} —`, "turn");
    renderGuess();
    if (state?.phase === "draw" && before?.phase !== "draw" && !state.mine && matchMedia("(hover: hover)").matches) guessInput.focus();
});

const guessScores = players => {
    const top = Math.max(...players.map(p => p.score));
    return el("ul", { className: "guess-final" }, ...[...players].sort((a, b) => b.score - a.score)
        .map(p => el("li", {}, el("span", {}, `${p.score === top && top > 0 ? "👑 " : ""}${p.name}`), el("b", {}, `${p.score} điểm`))));
};

// Nội dung phủ lên giấy: chọn từ, lộ đáp án, tổng kết
function guessOverlay() {
    if (guess.phase === "pick") return guess.mine
        ? [el("b", {}, "Chọn một từ để vẽ"), ...guess.choices.map((word, index) => el("button", { type: "button", className: "btn primary", onclick: () => socket.emit("guessPick", { index }) }, word))]
        : [el("span", { className: "guess-emoji" }, "🤔"), el("b", {}, `${guess.drawer} đang chọn từ…`)];
    if (guess.phase === "reveal") return [
        el("span", { className: "muted" }, "Đáp án là"), el("b", { className: "guess-answer" }, guess.word),
        ...guess.players.map(p => el("span", { className: p.gained ? "guess-gain" : "muted" }, `${p.name} +${p.gained}`))];
    const top = Math.max(...guess.players.map(p => p.score));
    const winners = guess.players.filter(p => p.score === top);
    return [
        el("span", { className: "guess-emoji" }, "🏆"),
        el("b", {}, !top ? "Chưa ai ghi điểm" : winners.length > 1 ? "Hoà rồi, ngang tài ngang sức 🤝" : `${winners[0].name} thắng!`),
        guessScores(guess.players),
        el("button", { type: "button", className: "btn primary", onclick: () => $("guessStart").click() }, "Chơi ván nữa"),
        el("button", { type: "button", className: "btn ghost", onclick: () => socket.emit("guessStop") }, "Về bảng vẽ chung")];
}

function renderGuess() {
    const on = Boolean(guess), playing = guessActive();
    const canDraw = !on || (guess.phase === "draw" && guess.mine);
    draw.locked = !canDraw;
    if (draw.locked && draw.live) draw.live = null;
    drawCanvas.classList.toggle("locked", draw.locked);
    $("drawTitle").textContent = on ? "Vẽ đoán" : "Vẽ chung";
    $("drawTools").hidden = !canDraw;
    drawSave.parentNode.hidden = on;
    $("guessLobby").hidden = on;
    $("guessBar").hidden = $("guessPanel").hidden = !playing;

    const cover = on && guess.phase !== "draw";
    $("guessOverlay").hidden = !cover;
    const card = cover ? JSON.stringify([guess.phase, guess.round, guess.drawer, guess.choices, guess.word, guess.players]) : "";
    if (card !== guessCard) {
        guessCard = card;
        $("guessOverlay").replaceChildren(...(cover ? [el("div", { className: "guess-card" }, ...guessOverlay())] : []));
    }
    if (!playing) return;

    const word = $("guessWord");
    const plainWord = guess.word || guess.mask;
    word.replaceChildren(...(plainWord ? plainWord.split(" ").map(part => el("span", { className: "guess-part" }, ...[...part].map(c => el("span", { className: c === "_" ? "blank" : "" }, c === "_" ? "" : c)))) : ["…"]));
    word.setAttribute("aria-label", guess.word ? `Từ: ${guess.word}` : guess.mask ? `Từ có ${guess.mask.split(" ").map(p => [...p].length).join(" và ")} chữ cái` : "Chưa có từ");
    $("guessRole").textContent = `Vòng ${guess.round}/${guess.rounds} · ${guess.mine ? "bạn vẽ" : `${guess.drawer} vẽ`}`;
    $("guessPlayers").replaceChildren(...guess.players.map(p => el("li", { className: [p.guessed && "right", p.away && "away"].filter(Boolean).join(" ") },
        el("span", {}, `${p.drawing ? "✏️ " : p.guessed ? "✅ " : ""}${p.name}`), el("b", {}, String(p.score)))));
    const canGuess = guess.phase === "draw" && !guess.mine && !guess.guessed;
    $("guessForm").hidden = guess.mine;
    guessInput.disabled = $("guessSend").disabled = !canGuess;
    guessInput.placeholder = guess.guessed ? "Bạn đoán đúng rồi 🎉" : canGuess ? "Khỏi cần gõ dấu" : "Chờ chút…";
    guessClock();
}

function guessClock() {
    if (!guessActive() || !drawOpen()) return;
    const left = Math.max(0, Math.ceil((guessEnds - Date.now()) / 1000));
    $("guessTime").textContent = left;
    $("guessTime").classList.toggle("hurry", guess.phase === "draw" && left <= 10);
}
setInterval(guessClock, 250);
