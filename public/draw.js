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
    if (s.bands) {
        for (let i=0; i<s.p.length; i+=4) {
            const x=Math.round(s.p[i]*scale), y=Math.round(s.p[i+1]*scale);
            ctx.fillRect(x,y,Math.round(s.p[i+2]*scale)-x,Math.round(s.p[i+3]*scale)-y);
        }
        return;
    }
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
    let point = [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height];
    if (isAdmin && !draw.eraser && snapTrace) point = snapTrace(point, box.width);
    return point.map(v => Math.round(Math.max(0, Math.min(1, v)) * DRAW_SIZE * 10) / 10);
}
function beginStroke(pointer, point) {
    const stroke = { id: drawId(), c: draw.eraser ? PAPER : draw.color, w: draw.eraser ? draw.width * 2 : draw.width, p: point };
    draw.live = { stroke, pointer, pending: [], steady: isAdmin && Boolean($("steadyOn")?.checked) && !draw.eraser };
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
    const ids = new Set(Array.isArray(id) ? id : [id]);
    for (const key of ids) draw.byId.delete(key);
    draw.strokes = draw.strokes.filter(s => !ids.has(s.id));
    if (ids.has(draw.live?.stroke.id)) draw.live = null;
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
    $("drawPeople").textContent = names.length > 1 ? `${names.join(", ")} đang vẽ` : names.length ? "Đang chờ thêm bạn vào vẽ…" : "";
    $("drawEntryText").textContent = names.length ? `${names.join(", ")} đang ở bảng vẽ, vào vẽ chung nào!` : "Cùng vẽ cùng lúc trên một bảng, hoặc chơi vẽ đoán";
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
const drawUndo = iconButton("rotate-left", "Hoàn tác nét hoặc cả ảnh vừa vẽ (Ctrl+Z)", () => {
    if (draw.live || !socket.connected) return;
    const group = stopPhotoDraw?.();
    socket.emit("drawUndo", group ? {group} : {});
});
const drawClear = iconButton("trash", "Dọn sạch bảng", () => {
    if (draw.canRestore) return socket.emit("drawRestore");
    if (confirm("Dọn sạch bảng vẽ của cả phòng? Chưa vẽ nét mới thì vẫn lấy lại được.")) socket.emit("drawClear");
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
    const startMode = roomMode;
    let photo;
    try { photo = await compressPhoto(await drawingBlob("image/png")); }
    catch { return toast("Chưa lưu được tranh, thử lại nhé", "error"); }
    if (startMode !== roomMode) return toast("Phòng đã đổi chế độ. Hãy chọn lưu tranh lại nhé.");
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
    else {
        stopPhotoDraw?.();
        socket.emit("drawLeave");
    }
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

// Lớp mẫu tách khỏi canvas vẽ, không được gửi lên phòng hay lưu vào nhật ký.
let syncTrace = null, snapTrace = null, stopPhotoDraw = null;
function removeDrawAssist() {
    stopPhotoDraw?.();
    stopPhotoDraw = null;
    if (draw.live) draw.live.steady = false;
    $("drawAssist")?.remove();
    $("traceGuide")?.remove();
    syncTrace = null;
    snapTrace = null;
}
socket.on("disconnect", removeDrawAssist);
document.addEventListener("roommodechange", () => syncTrace?.(guessActive()));
socket.on("adminDrawGuides", paths => {
    if (isAdmin && !syncTrace) syncTrace = installDrawAssist(paths);
});
function installDrawAssist(tracePaths) {
    // Chỉ tạo công cụ sau khi máy chủ xác nhận quyền. Mẫu SVG không nằm trong trang công khai.
    $("drawTools").insertAdjacentHTML("beforeend", `<div id="drawAssist">
    <div class="draw-row">
        <label><input type="checkbox" id="traceOn" autocomplete="off"> Phác mờ</label>
        <label><input type="checkbox" id="steadyOn" autocomplete="off"> Giảm rung</label>
    </div>
    <div id="traceOptions" hidden>
        <div class="draw-row">
            <select id="traceStyle" aria-label="Mẫu phác">
                <option>Hai đứa</option><option>Mèo ngố</option><option>Bó hoa</option><option>Thỏ ôm tim</option>
                <option id="photoOption" disabled>Ảnh của bạn</option>
            </select>
            <button type="button" class="btn ghost small" id="moveTrace" aria-pressed="false">Di chuyển</button>
        </div>
        <label><input type="checkbox" id="autoPhoto" checked autocomplete="off"> Tự vẽ ngay khi chọn ảnh</label>
        <label id="fillOption"><input type="checkbox" id="fillPhoto" checked autocomplete="off"> Tự tô màu theo ảnh</label>
        <div class="muted small" id="autoHint">Cả phòng sẽ thấy tranh. Ctrl+Z gỡ cả ảnh trong một lần. Ảnh gốc chỉ ở máy bạn.</div>
        <input id="traceFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>
        <div class="draw-row">
            <button type="button" class="btn ghost small" id="tracePick">Chọn ảnh từ máy</button>
            <button type="button" class="btn ghost small" id="traceForget" hidden>Bỏ ảnh</button>
        </div>
        <label id="detailRow" hidden>Chi tiết <input id="traceDetail" type="range" min="1" max="100" value="55"></label>
        <label>Cỡ mẫu <input id="traceSize" type="range" min="20" max="96" value="49"></label>
        <label>Độ mờ <input id="traceFade" type="range" min="10" max="85" value="60"></label>
        <div class="draw-row">
            <label><input type="checkbox" id="snapOn" autocomplete="off"> Hút nét</label>
            <output id="snapValue" for="snapPower">60%</output>
        </div>
        <input aria-label="Lực hút nét" id="snapPower" type="range" min="20" max="100" value="60" disabled>
        <div class="muted small" id="traceHint">Chỉ bạn thấy mẫu. Vẽ theo những nét bạn thích.</div>
    </div>
    <div id="autoProgress" hidden>
        <div class="draw-row">
            <output id="autoCount" aria-live="off"></output>
            <button type="button" class="btn ghost small" id="autoPause">Tạm dừng</button>
            <button type="button" class="btn ghost small" id="autoStop">Dừng</button>
            <button type="button" class="btn ghost small" id="autoUndo">Gỡ cả ảnh</button>
        </div>
        <progress id="autoBar" aria-label="Tiến độ vẽ"></progress>
    </div>
</div>`);
    const n = 480;
    const trace = el("canvas", {width:n,height:n});
    trace.setAttribute("aria-hidden","true");
    trace.id = "traceGuide";
    const ctx = trace.getContext("2d", {willReadFrequently:true});
    const mask = new Uint8Array(n*n);
    let peaks = null, generation = 0;
    drawCanvas.after(trace);
    let traceX = 71, traceY = 71, traceDrag, positioned = false;
    const usingPhoto = () => peaks && $("traceStyle").selectedIndex === tracePaths.length;
    function renderGuide() {
        ctx.clearRect(0,0,n,n);
        mask.fill(0);
        $("detailRow").hidden = !usingPhoto();
        if (usingPhoto()) {
            const threshold = 22 + 360*(1-Number($("traceDetail").value)/100)**2;
            const img = ctx.createImageData(n,n);
            let count = 0;
            for (let i=0; i<mask.length; i++) {
                if (peaks[i]<threshold) continue;
                mask[i]=1;
                count++;
                for (const j of [i,i+1,i+n,i+n+1]) {
                    img.data[j*4]=83;
                    img.data[j*4+1]=58;
                    img.data[j*4+2]=145;
                    img.data[j*4+3]=255;
                }
            }
            ctx.putImageData(img,0,0);
            $("traceHint").textContent = count ? "Ảnh chỉ ở máy bạn. Tăng Chi tiết để hiện thêm nét." : "Thử tăng Chi tiết hoặc chọn ảnh tương phản hơn.";
        } else {
            ctx.save();
            ctx.scale(n/300,n/300);
            ctx.strokeStyle="#7354ae";
            ctx.lineCap=ctx.lineJoin="round";
            ctx.lineWidth=2.6;
            ctx.stroke(new Path2D(tracePaths[$("traceStyle").selectedIndex]));
            ctx.restore();
            const pixels=ctx.getImageData(0,0,n,n).data;
            for (let i=0;i<mask.length;i++) mask[i]=pixels[i*4+3]>100;
        }
    }
    snapTrace = ([x,y], width) => {
        if (trace.style.display === "none" || !$("snapOn").checked || guessActive()) return [x,y];
        const fraction = Number($("traceSize").value)/100;
        const left=traceX/100-fraction/2, top=traceY/100-fraction/2;
        const scale=n/fraction;
        const radius=Math.min(32, 11*scale/width);
        const [u,v]=TraceMath.attract(mask,n,(x-left)*scale,(y-top)*scale,radius,Number($("snapPower").value)/100);
        return [left+u/scale,top+v/scale];
    };
    const fileInput = $("traceFile");
    let job = null;
    function updatePhotoMode() {
        const auto=$("autoPhoto").checked;
        $("tracePick").textContent=auto ? "Chọn ảnh và vẽ" : "Chọn ảnh làm mẫu";
        $("autoHint").hidden=!auto;
        $("fillOption").hidden=!auto;
    }
    $("autoPhoto").onchange=updatePhotoMode;
    updatePhotoMode();
    function finish(message) {
        if (!job) return;
        clearTimeout(job.timer);
        socket.off("drawStroke",received);
        socket.off("drawState",reset);
        document.removeEventListener("visibilitychange",pauseHidden);
        job=null;
        $("autoProgress").hidden=true;
        $("traceOn").disabled=false;
        $("traceOn").checked=false;
        sync(guessActive());
        if (message) toast(message);
    }
    function reset() { finish("Đã dừng vì bảng vẽ thay đổi."); }
    stopPhotoDraw = () => { const group=job?.group; generation++; finish(); return group; };
    function pauseHidden() {
        if (document.hidden && job && !job.paused) $("autoPause").click();
    }
    function received(stroke) {
        if (!job || job.waiting!==stroke.id) return;
        clearTimeout(job.timer);
        job.waiting=null;
        job.index++;
        $("autoBar").value=job.index;
        $("autoCount").textContent=Math.round(100*job.index/job.lines.length)+"%";
        if (job.index===job.lines.length) return finish("Đã vẽ xong ảnh trên bảng chung.");
        if (!job.paused) job.timer=setTimeout(sendNext,65);
    }
    function sendNext() {
        if (!job || job.paused || job.waiting) return;
        if (!socket.connected || !isAdmin || !drawOpen() || guess || draw.locked) return finish();
        if (document.hidden) return pauseHidden();
        job.waiting=drawId();
        job.timer=setTimeout(()=>finish("Đã dừng vì bảng chưa nhận nét mới."),6000);
        socket.emit("drawStart",{auto:true,id:job.waiting,group:job.group,...job.lines[job.index]});
    }
    $("autoPause").onclick=()=>{
        if (!job) return;
        job.paused=!job.paused;
        $("autoPause").textContent=job.paused ? "Tiếp tục" : "Tạm dừng";
        if (!job.waiting) { clearTimeout(job.timer); sendNext(); }
    };
    $("autoStop").onclick=()=>finish("Đã dừng. Các nét đã vẽ vẫn còn trên bảng.");
    $("autoUndo").onclick=()=>drawUndo.click();
    function startPhoto(pixels) {
        if (job || !drawOpen() || !socket.connected || !isAdmin || guess || draw.locked || draw.live)
            return toast("Hãy mở bảng vẽ tự do và nhấc bút trước khi chọn ảnh.");
        const size=Number($("traceSize").value)*10;
        const left=traceX*10-size/2, top=traceY*10-size/2;
        const outlines=TraceMath.contours(mask,n).map(p=>({c:draw.color,w:Math.max(1.6,size/n*1.8),p}));
        const used=draw.strokes.reduce((sum,s)=>sum+s.p.length,0);
        const budget=120000-used-outlines.reduce((sum,s)=>sum+s.p.length,0);
        const fills=$("fillPhoto").checked ? TraceMath.colorBands(pixels,n,Math.min(72000,budget)) : [];
        if (!fills || budget<0)
            return toast("Bảng không đủ chỗ cho ảnh này. Chưa thêm nét nào.");
        const lines=fills.concat(outlines);
        if (!lines.length) return toast("Không tìm thấy nét rõ. Hãy thử ảnh có độ tương phản cao hơn.");
        for (const line of lines) line.p=line.p.map((v,i)=>(i%2?top:left)+v*size/n);
        if (draw.canRestore && !confirm("Vẽ ảnh sẽ làm mất tùy chọn khôi phục bảng vừa dọn. Vẫn vẽ?")) return;
        job={lines,index:0,group:drawId(),paused:false};
        trace.style.display="none";
        $("traceOptions").hidden=true;
        $("traceOn").disabled=true;
        $("autoProgress").hidden=false;
        $("autoPause").textContent="Tạm dừng";
        $("autoCount").textContent="0%";
        $("autoBar").max=lines.length;
        $("autoBar").value=0;
        socket.on("drawStroke",received);
        socket.on("drawState",reset);
        document.addEventListener("visibilitychange",pauseHidden);
        sendNext();
    }
    $("tracePick").onclick = () => fileInput.click();
    fileInput.onchange = async () => {
        const file=fileInput.files[0];
        fileInput.value="";
        if (!file) return;
        const id=++generation;
        if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>15*1024*1024)
            return toast("Chọn ảnh PNG, JPG hoặc WebP tối đa 15 MB.", "error");
        try {
            const bitmap=await createImageBitmap(file);
            try {
                if (generation!==id || !trace.isConnected || !isAdmin || !drawOpen() || guess || !$("traceOn").checked) return;
                const ratio=(n-12)/Math.max(bitmap.width,bitmap.height);
                const w=bitmap.width*ratio,h=bitmap.height*ratio;
                const tmp=el("canvas",{width:n,height:n}).getContext("2d");
                tmp.fillStyle="white";
                tmp.fillRect(0,0,n,n);
                tmp.imageSmoothingQuality="high";
                tmp.drawImage(bitmap,(n-w)/2,(n-h)/2,w,h);
                const pixels=tmp.getImageData(0,0,n,n).data;
                peaks=TraceMath.edges(pixels,n);
                if (!positioned && !draw.strokes.length && $("autoPhoto").checked) {
                    traceX = traceY = 50;
                    $("traceSize").value = "84";
                }
                $("photoOption").disabled=false;
                $("traceStyle").selectedIndex=tracePaths.length;
                $("traceForget").hidden=false;
                sync(guessActive());
                if ($("autoPhoto").checked) startPhoto(pixels);
            } finally { bitmap.close(); }
        } catch { if (trace.isConnected) toast("Không đọc được ảnh này.", "error"); }
    };
    $("traceForget").onclick = () => {
        generation++;
        if (usingPhoto()) $("traceStyle").selectedIndex=0;
        peaks=null;
        $("photoOption").disabled=true;
        $("traceForget").hidden=true;
        sync(guessActive());
    };
    $("snapOn").onchange = () => $("snapPower").disabled = !$("snapOn").checked;
    $("snapPower").oninput = () => $("snapValue").textContent = $("snapPower").value+"%";
    $("traceDetail").oninput = renderGuide;
    $("traceFade").oninput = () => trace.style.opacity = 1-Number($("traceFade").value)/100;
    $("traceFade").oninput();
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
    function sync(playing) {
        const select = $("traceStyle");
        select.options[0].hidden = select.options[3].hidden = friendsMode();
        if (friendsMode() && [0, 3].includes(select.selectedIndex)) select.selectedIndex = 1;
        if (job) {
            if (playing) finish();
            return;
        }
        $("drawAssist").hidden = playing;
        const show = !playing && $("traceOn").checked;
        trace.style.display = show ? "block" : "none";
        $("traceOptions").hidden = !show;
        positionTrace();
        moveTrace(false);
        if (show) renderGuide();
    }
    $("traceStyle").onchange = $("traceOn").onchange = () => sync(guessActive());
    $("traceSize").oninput = () => { positioned=true; positionTrace(); };
    $("moveTrace").onclick = () => moveTrace(!trace.classList.contains("moving"));
    trace.onpointerdown = e => {
        if (e.button || traceDrag) return;
        trace.setPointerCapture(e.pointerId);
        traceDrag = { id:e.pointerId, x:e.clientX, y:e.clientY, left:traceX, top:traceY, size:drawCanvas.getBoundingClientRect().width };
    };
    trace.onpointermove = e => {
        if (traceDrag?.id !== e.pointerId) return;
        positioned=true;
        traceX = traceDrag.left + 100*(e.clientX-traceDrag.x)/traceDrag.size;
        traceY = traceDrag.top + 100*(e.clientY-traceDrag.y)/traceDrag.size;
        positionTrace();
    };
    trace.onlostpointercapture = () => { traceDrag=null; };
    sync(guessActive());
    return sync;
}
