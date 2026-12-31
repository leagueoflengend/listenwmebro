// Bảng vẽ chung: mỗi nét gửi đi ngay lúc đang vẽ để người kia thấy liền.
// Dùng chung $, el, icon, toast, socket... của script.js nên phải nạp sau file đó.
const DRAW_HASH = "#ve";
const DRAW_SIZE = 1000;                 // toạ độ chung của mọi màn hình
const DRAW_COLORS = [["#1f2937", "Đen"], ["#ef4444", "Đỏ"], ["#f97316", "Cam"], ["#facc15", "Vàng"], ["#22c55e", "Xanh lá"], ["#38bdf8", "Xanh trời"], ["#4f46e5", "Xanh đậm"], ["#a855f7", "Tím"], ["#f472b6", "Hồng"], ["#92400e", "Nâu"], ["#fcd5b5", "Da"]];
const DRAW_WIDTHS = [[4, "Nét mảnh"], [10, "Nét vừa"], [22, "Nét to"], [48, "Nét rất to"]];
const PAPER = "#ffffff";

const draw = {
    strokes: [], byId: new Map(), color: DRAW_COLORS[0][0], width: 10, eraser: false, canRestore: false,
    locked: false,          // đang chơi vẽ đoán mà không phải lượt mình vẽ
    live: null,             // nét mình đang vẽ: { stroke, pointer, pending }
    names: new Map()        // id nét -> nhãn tên của người đang vẽ
};
const drawCanvas = $("drawCanvas");
const drawCtx = drawCanvas.getContext("2d");
const drawOpen = () => !$("drawPage").hidden;

// Vẽ phần nét từ điểm thứ from trở đi, bo mềm qua trung điểm
function paintStroke(ctx, scale, s, from = 0) {
    const at = i => [s.p[i * 2] * scale, s.p[i * 2 + 1] * scale];
    const n = s.p.length / 2;
    ctx.strokeStyle = ctx.fillStyle = s.c;
    ctx.lineWidth = s.w * scale;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    if (n === 1) {
        const [x, y] = at(0);
        ctx.arc(x, y, s.w * scale / 2, 0, Math.PI * 2);
        return ctx.fill();
    }
    const mid = i => { const [a, b] = at(i - 1), [c, d] = at(i); return [(a + c) / 2, (b + d) / 2]; };
    const first = Math.max(1, from - 1);
    ctx.moveTo(...(first === 1 ? at(0) : mid(first)));
    for (let i = first; i < n - 1; i++) ctx.quadraticCurveTo(...at(i), ...mid(i + 1));
    ctx.lineTo(...at(n - 1));
    ctx.stroke();
}

function repaint(canvas = drawCanvas) {
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const s of draw.strokes) paintStroke(ctx, canvas.width / DRAW_SIZE, s);
}

function fitCanvas() {
    if (!drawOpen()) return;
    const side = Math.round(drawCanvas.clientWidth * Math.min(2, devicePixelRatio || 1));
    if (!side || side === drawCanvas.width) return;
    drawCanvas.width = drawCanvas.height = side;
    repaint();
}
new ResizeObserver(fitCanvas).observe(drawCanvas);

function addStroke(s) {
    draw.strokes.push(s);
    draw.byId.set(s.id, s);
    draw.canRestore = false;
    paintStroke(drawCtx, drawCanvas.width / DRAW_SIZE, s);
    updateDrawTools();
}
function addPoints(s, points) {
    const from = s.p.length / 2;
    s.p.push(...points);
    paintStroke(drawCtx, drawCanvas.width / DRAW_SIZE, s, from);
}

// ---------- Nét của mình ----------
const drawId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, "0")).join("");
function drawPoint(e) {
    const box = drawCanvas.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height].map(v => Math.round(Math.max(0, Math.min(1, v)) * DRAW_SIZE * 10) / 10);
}
function beginStroke(pointer, point) {
    const stroke = { id: drawId(), c: draw.eraser ? PAPER : draw.color, w: draw.eraser ? draw.width * 2 : draw.width, p: point };
    draw.live = { stroke, pointer, pending: [], steady: $("steadyOn").checked && !draw.eraser };
    addStroke(stroke);
    socket.emit("drawStart", { ...stroke, p: [...point] });
}
function flushStroke() {
    const live = draw.live;
    if (!live?.pending.length) return;
    socket.emit("drawPoints", { id: live.stroke.id, p: live.pending });
    live.pending = [];
}
setInterval(flushStroke, 50);

drawCanvas.addEventListener("pointerdown", e => {
    if (e.button !== 0 || draw.live || draw.locked) return;
    e.preventDefault();
    drawCanvas.setPointerCapture(e.pointerId);
    beginStroke(e.pointerId, drawPoint(e));
});
drawCanvas.addEventListener("pointermove", e => {
    if (draw.live?.pointer !== e.pointerId) return;
    const events = e.getCoalescedEvents?.() || [];
    for (const move of events.length ? events : [e]) {
        const { stroke, pending } = draw.live;
        const point = drawPoint(move);
        const [x, y] = stroke.p.slice(-2);
        const distance = Math.hypot(point[0] - x, point[1] - y);
        if (distance < 2.5) continue;
        if (draw.live.steady) {
            // Lọc mạnh hơn khi rê chậm, giảm độ trễ khi đưa bút nhanh.
            const weight = Math.min(.94, .38 + distance / 38);
            point[0] = Math.round((x + (point[0] - x) * weight) * 10) / 10;
            point[1] = Math.round((y + (point[1] - y) * weight) * 10) / 10;
        }
        addPoints(stroke, point);
        pending.push(...point);
        if (pending.length >= 400) flushStroke();
        if (stroke.p.length >= 3000) {                                    // nét quá dài thì nối tiếp bằng nét mới
            flushStroke();
            beginStroke(e.pointerId, point);
        }
    }
});
for (const type of ["pointerup", "pointercancel"]) drawCanvas.addEventListener(type, e => {
    if (draw.live?.pointer !== e.pointerId) return;
    if (type === "pointerup" && draw.live.steady) {
        const point = drawPoint(e);
        const [x,y] = draw.live.stroke.p.slice(-2);
        if (Math.hypot(point[0]-x, point[1]-y) >= 2.5) {
            addPoints(draw.live.stroke, point);
            draw.live.pending.push(...point);
        }
    }
    flushStroke();
    draw.live = null;
});

// ---------- Nét của người kia ----------
function showDrawName(id, name) {
    const s = draw.byId.get(id);
    if (!s) return;
    let tag = draw.names.get(name);
    if (!tag) {
        tag = { node: el("span", { className: "draw-name" }, `✏️ ${name}`) };
        draw.names.set(name, tag);
        $("drawPaper").append(tag.node);
    }
    const [x, y] = s.p.slice(-2);
    tag.node.style.left = `${x / 10}%`;
    tag.node.style.top = `${y / 10}%`;
    tag.node.classList.toggle("flip", x > 700);
    clearTimeout(tag.timer);
    tag.timer = setTimeout(() => { tag.node.remove(); draw.names.delete(name); }, 1500);
}
socket.on("drawStroke", ({ name, ...stroke }) => {
    if (!drawOpen() || draw.byId.has(stroke.id)) return;
    addStroke(stroke);
    showDrawName(stroke.id, name);
});
socket.on("drawPoints", ({ id, p, name }) => {
    const s = draw.byId.get(id);
    if (!s || !drawOpen()) return;
    addPoints(s, p);
    showDrawName(id, name);
});
socket.on("drawUndone", id => {
    if (!draw.byId.delete(id)) return;
    draw.strokes = draw.strokes.filter(s => s.id !== id);
    if (draw.live?.stroke.id === id) draw.live = null;
    repaint();
    updateDrawTools();
});
socket.on("drawState", ({ strokes, canRestore }) => {
    draw.strokes = strokes;
    draw.byId = new Map(strokes.map(s => [s.id, s]));
    draw.canRestore = canRestore;
    draw.live = null;
    fitCanvas();
    repaint();
    updateDrawTools();
});
socket.on("drawPeople", names => {
    $("drawPeople").textContent = names.length > 1 ? `${names.join(", ")} đang vẽ` : names.length ? "Đang chờ người kia vào vẽ…" : "";
    $("drawEntryText").textContent = names.length ? `${names.join(", ")} đang ở bảng vẽ, vào vẽ chung nào!` : "Hai đứa vẽ cùng lúc trên một bảng, hoặc chơi vẽ đoán";
    $("drawEntry").classList.toggle("hot", names.length > 0);
});

// ---------- Thanh công cụ ----------
const drawColorButtons = DRAW_COLORS.map(([color, name]) => {
    const b = el("button", { type: "button", className: "draw-color", title: name, onclick: () => pickColor(color) });
    b.setAttribute("aria-label", `Màu ${name.toLowerCase()}`);
    b.style.setProperty("--c", color);
    b.dataset.color = color;
    return b;
});
const drawCustom = el("input", { type: "color", className: "draw-custom", title: "Màu khác", value: "#14b8a6" });
drawCustom.setAttribute("aria-label", "Chọn màu khác");
drawCustom.oninput = () => pickColor(drawCustom.value);
const drawWidthButtons = DRAW_WIDTHS.map(([width, name]) => {
    const dot = el("span");
    dot.style.width = dot.style.height = `${Math.min(26, 4 + width / 2)}px`;
    const b = el("button", { type: "button", className: "draw-width", title: name, onclick: () => { draw.width = width; updateDrawTools(); } }, dot);
    b.setAttribute("aria-label", name);
    b.dataset.width = width;
    return b;
});
const drawEraser = iconButton("eraser", "Tẩy", () => { draw.eraser = !draw.eraser; updateDrawTools(); });
const drawUndo = iconButton("rotate-left", "Bỏ nét vừa vẽ của mình", () => { if (!draw.live) socket.emit("drawUndo"); });
const drawClear = iconButton("trash", "Dọn sạch bảng", () => {
    if (draw.canRestore) return socket.emit("drawRestore");
    if (confirm("Dọn sạch bảng vẽ của cả hai? Chưa vẽ nét mới thì vẫn lấy lại được.")) socket.emit("drawClear");
});
const drawDownload = iconButton("download", "Tải tranh về máy", async () => {
    const link = el("a", { href: URL.createObjectURL(await drawingBlob("image/png")), download: `tranh-${gardenState?.date || "chung"}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
});
const drawSave = el("button", { type: "button", className: "btn primary", onclick: saveDrawing }, "📖 Lưu vào nhật ký");
$("drawTools").prepend(
    el("div", { className: "draw-row draw-colors" }, ...drawColorButtons, drawCustom),
    el("div", { className: "draw-row" }, ...drawWidthButtons, drawEraser, el("span", { className: "draw-gap" }), drawUndo, drawClear),
    el("div", { className: "draw-row draw-save" }, drawSave, drawDownload));

function pickColor(color) {
    draw.color = color;
    draw.eraser = false;
    updateDrawTools();
}
function updateDrawTools() {
    const press = (b, on) => { b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); };
    for (const b of drawColorButtons) press(b, !draw.eraser && b.dataset.color === draw.color);
    drawCustom.classList.toggle("active", !draw.eraser && !DRAW_COLORS.some(([c]) => c === draw.color));
    for (const b of drawWidthButtons) press(b, Number(b.dataset.width) === draw.width);
    press(drawEraser, draw.eraser);
    const empty = !draw.strokes.length;
    const label = draw.canRestore ? "Lấy lại bức vừa dọn" : "Dọn sạch bảng";
    drawClear.disabled = empty && !draw.canRestore;
    drawClear.title = label;
    drawClear.setAttribute("aria-label", label);
    drawClear.firstChild.className = `fas fa-${draw.canRestore ? "trash-arrow-up" : "trash"}`;
    drawUndo.disabled = drawSave.disabled = drawDownload.disabled = empty;
}

// ---------- Lưu tranh ----------
function drawingBlob(type) {
    const canvas = el("canvas", { width: 1280, height: 1280 });
    repaint(canvas);
    return new Promise(done => canvas.toBlob(done, type));
}
// Đưa tranh vào khung viết nhật ký hôm nay, người vẽ viết thêm vài chữ rồi tự bấm lưu
async function saveDrawing() {
    if (!myAccount) return toast("Đăng nhập để lưu tranh vào nhật ký nhé", "error");
    let photo;
    try { photo = await compressPhoto(await drawingBlob("image/png")); }
    catch { return toast("Chưa lưu được tranh, thử lại nhé", "error"); }
    if (diaryPick) {
        pickDiaryDay(null);
        if (diaryPick) return;                      // đang viết dở ngày khác và không muốn bỏ
    }
    syncDiaryEditor();
    const hasPhoto = diaryPhoto === undefined ? myDiaryEntry()?.photo : diaryPhoto;
    if (hasPhoto && !confirm("Nhật ký hôm nay đã có ảnh rồi. Thay bằng bức tranh này?")) return;
    diaryPhoto = photo;
    diaryUi.img.src = photo;
    diaryDirty = true;
    updateDiaryControls();
    openedFromApp = true;
    if (ckTab !== "garden") { ckTab = "garden"; sessionStorage.setItem("ckTab", ckTab); }
    location.hash = CHECKIN_HASH;
    toast("Viết thêm vài chữ rồi bấm Lưu nhật ký nhé 📖");
    setTimeout(() => diaryUi.card.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
}

// ---------- Mở / đóng trang ----------
function syncDrawPage() {
    const open = location.hash === DRAW_HASH;
    if (open === drawOpen()) return;
    $("drawPage").hidden = !open;
    document.body.classList.toggle("draw-open", open);
    draw.live = null;
    if (open) { fitCanvas(); if (myName) socket.emit("drawGet"); }
    else socket.emit("drawLeave");
}
window.addEventListener("hashchange", syncDrawPage);
socket.on("joined", () => { if (drawOpen()) socket.emit("drawGet"); });     // vào phòng xong hoặc mất mạng nối lại
let drawFromApp = false;
$("drawEntry").onclick = () => { drawFromApp = true; location.hash = DRAW_HASH; };
$("drawBack").onclick = () => {
    if (drawFromApp) history.back();
    else {
        history.replaceState(null, "", location.pathname + location.search);
        syncDrawPage();
    }
    drawFromApp = false;
};
document.addEventListener("keydown", e => {
    if (!drawOpen()) return;
    if (e.key === "Escape") $("drawBack").click();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); if (!drawUndo.disabled && !draw.locked) drawUndo.click(); }
});
updateDrawTools();
syncDrawPage();

// Mẫu chỉ nằm trên lớp SVG riêng. Canvas và lịch sử chung chỉ chứa nét tự tay vẽ.
const tracePaths = [
    // Hai đứa
    "M55 116 Q46 69 104 65 C167 55 171 144 117 149 Q63 158 55 116 Z M57 91 Q73 90 94 68 L99 83 L119 69 M85 105 l1 4 M124 102 l0 5 M96 120 q9 9 17 -1 M103 151 l4 67 M70 268 l37 -50 35 48 M68 198 l36 -29 46 30 M172 102 Q179 56 224 64 C283 68 273 154 212 149 Q168 143 172 102 Z M174 95 Q188 84 198 71 Q218 93 257 96 M253 87 q26 3 22 39 l-12 -8 M195 106 l0 4 M230 106 l1 4 M204 121 q10 8 16 -1 M210 150 L170 229 Q209 236 250 229 L210 150 M195 234 l-6 35 M227 234 l7 34 M150 199 l52 -30 M224 174 l41 26 M159 59 C114 31 142 8 158 31 C181 4 203 35 159 59 Z M36 275 q59 -6 120 0 t124 -2",
    // Mèo ngố
    "M79 116 L72 54 L120 83 Q147 74 194 84 L231 51 L229 116 Q257 158 207 175 Q150 198 92 176 Q48 155 79 116 Z M109 121 l1 7 M189 121 l-1 6 M137 141 q9 12 14 0 q8 12 15 -1 M146 135 l9 0 M55 132 l32 8 M51 156 l35 -4 M214 139 l39 -7 M214 151 l38 5 M104 183 Q70 240 106 257 Q140 269 191 258 Q222 249 202 180 M127 228 l-1 32 M167 230 l4 30 M210 241 Q255 258 254 219 Q248 195 235 211 M141 82 l2 16 M161 81 l0 12",
    // Bó hoa
    "M146 64 C104 30 169 5 166 54 C208 26 218 86 173 81 C201 122 141 124 149 88 C110 124 90 64 146 64 Z M93 120 C52 94 96 61 110 102 C133 69 156 126 117 128 C140 159 89 174 94 137 C50 162 51 114 93 120 Z M205 129 C166 116 186 77 213 109 C232 68 265 115 234 125 C274 142 230 175 218 142 C194 177 162 137 205 129 Z M154 111 L156 201 M112 150 L150 206 M205 150 L159 202 M64 165 L145 217 L129 263 L188 262 L167 217 L245 165 M148 213 Q85 178 107 221 Q122 237 150 215 Q204 183 202 217 Q190 235 150 215 M152 215 L113 247 M159 214 L205 242",
    // Thỏ ôm tim
    "M101 107 C33 1 112 5 136 99 L161 98 C178 2 247 4 198 108 Q253 140 211 183 Q193 197 153 199 Q105 204 77 175 Q52 130 101 107 Z M112 143 l0 6 M182 143 l1 6 M137 159 q11 10 19 0 M96 190 Q58 251 96 266 L124 265 M204 189 Q240 264 205 268 L173 265 M148 222 C118 186 79 224 149 266 C219 224 181 188 148 222 Z M100 207 q30 16 3 25 M200 207 q-30 16 -3 25"
];
const trace = document.createElementNS("http://www.w3.org/2000/svg","svg");
trace.setAttribute("viewBox","0 0 300 300");
trace.setAttribute("aria-hidden","true");
trace.id = "traceGuide";
const outline = document.createElementNS(trace.namespaceURI,"path");
trace.append(outline);
drawCanvas.after(trace);
let traceX = 71, traceY = 71, traceDrag;
function positionTrace() {
    const size = Number($("traceSize").value);
    const clamp = n => Math.max(size/2,Math.min(100-size/2,n));
    traceX = clamp(traceX);
    traceY = clamp(traceY);
    trace.style.width = size + "%";
    trace.style.left = (traceX-size/2) + "%";
    trace.style.top = (traceY-size/2) + "%";
}
function moveTrace(on) {
    traceDrag = null;
    trace.classList.toggle("moving",on);
    $("moveTrace").setAttribute("aria-pressed",String(on));
    $("moveTrace").textContent = on ? "Xong" : "Di chuyển";
    $("traceHint").textContent = on ? "Kéo khung đến chỗ muốn vẽ, rồi bấm Xong." : "Chỉ bạn thấy mẫu. Vẽ theo những nét bạn thích.";
}
function syncTrace(playing) {
    $("drawAssist").hidden = playing;
    const show = !playing && $("traceOn").checked;
    trace.style.display = show ? "block" : "none";
    $("traceOptions").hidden = !show;
    outline.setAttribute("d",tracePaths[$("traceStyle").selectedIndex]);
    positionTrace();
    moveTrace(false);
}
$("traceStyle").onchange = $("traceOn").onchange = () => syncTrace(guessActive());
$("traceSize").oninput = positionTrace;
$("moveTrace").onclick = () => moveTrace(!trace.classList.contains("moving"));
trace.onpointerdown = e => {
    if (e.button || traceDrag) return;
    trace.setPointerCapture(e.pointerId);
    traceDrag = { id:e.pointerId, x:e.clientX, y:e.clientY, left:traceX, top:traceY, size:drawCanvas.getBoundingClientRect().width };
};
trace.onpointermove = e => {
    if (traceDrag?.id !== e.pointerId) return;
    traceX = traceDrag.left + 100*(e.clientX-traceDrag.x)/traceDrag.size;
    traceY = traceDrag.top + 100*(e.clientY-traceDrag.y)/traceDrag.size;
    positionTrace();
};
trace.onlostpointercapture = () => { traceDrag=null; };
syncTrace(false);
