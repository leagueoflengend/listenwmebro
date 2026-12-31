// Pháo hoa chỉ nằm trong sân, phía sau các nút thú cưng.
function startYardFireworks(yard, reduced, send) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "yard-fireworks";
    button.title = "Bắn pháo hoa";
    button.setAttribute("aria-label", button.title);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    button.append(canvas);
    yard.prepend(button);

    const colors = ["#ff83bc", "#6ff7fc", "#ffc35b", "#b99aff", "#83ffc5"];
    let width, height, stars, visible = false, frame, previous, clock = 0, next = 0;
    let shots = [], right = false, sequence = 0;
    const rand = Math.random;
    // Vẽ sẵn các lớp tia một lần, mỗi khung chỉ ghép ảnh và tính quỹ đạo.
    function sprite(size, paint) {
        const image = document.createElement("canvas");
        image.width = image.height = size;
        const brush = image.getContext("2d");
        brush.translate(size/2, size/2);
        paint(brush);
        return image;
    }
    function halo(color) {
        return sprite(48, c => {
            const g = c.createRadialGradient(0,0,0,0,0,24);
            g.addColorStop(0, color);
            g.addColorStop(1, color+"00");
            c.fillStyle = g;
            c.fillRect(-24,-24,48,48);
        });
    }
    const flare = halo("#fff4bd");
    const palettes = colors.map(color => ({
        glow: halo(color),
        layers: [24, 16].map((count, ring) => sprite(128, c => {
            c.lineCap = "round";
            c.lineWidth = 2.2;
            for (let i=0; i<count; i++) {
                const r = 55 + 5*Math.sin(i*7.3 + ring);
                c.rotate(Math.PI*2/count);
                const shade = i%3 ? color : "#ffdb78";
                const g = c.createLinearGradient(r-19,0,r,0);
                g.addColorStop(0, shade+"00");
                g.addColorStop(1, shade);
                c.strokeStyle = g;
                c.beginPath();
                c.moveTo(r-19,0);
                c.lineTo(r,0);
                c.stroke();
                c.fillStyle = ring || i%2 ? "#fffae6" : shade;
                c.fillRect(r-1.5,-1.5,3,3);
            }
        }))
    }));
    function launch(x, age = 0, seed) {
        const manual = seed !== undefined;
        if (shots.length >= (width < 450 ? 4 : 5)) {
            if (!manual) return;
            // Ưu tiên pháo do người trong phòng bắn, vẫn giới hạn số cụm tia.
            shots.splice(Math.max(0, shots.findIndex(s => !s.manual)), 1);
        }
        const radius = height * (.29 + (manual ? seed / 65536 : rand()) * .1);
        const palette = palettes[(manual ? seed : sequence++) % colors.length];
        shots.push({ start: clock - age, radius, palette, manual,
            x: Math.max(radius, Math.min(width - radius, x)), y: radius + (manual ? seed % 4 : rand() * 4),
            drift: (x < width / 2 ? -1 : 1) * height * .18 });
    }
    function drawShot(shot) {
        const {x,y,drift,palette,radius} = shot;
        const t = clock - shot.start - .48;
        if (t < 0) {
            const u = -t/.48;
            const px = x + drift*u, py = y + (height*.87-y)*u**1.6;
            ctx.globalAlpha = 1;
            ctx.drawImage(flare,px-7,py-7,14,14);
            ctx.fillStyle = "#ffdc88";
            for (let i=0; i<9 && u+i*.032<=1; i++) {
                const v = u+i*.032;
                ctx.globalAlpha = 1-i/9;
                ctx.fillRect(x+drift*v-1,y+(height*.87-y)*v**1.6-1,2,2);
            }
            return;
        }
        if (t < .6) {
            ctx.globalAlpha = .45*(1-t/.6);
            ctx.drawImage(palette.glow,x-36,y-36,72,72);
        }
        if (t < .24) {
            ctx.globalAlpha = 1-t/.24;
            ctx.drawImage(flare,x-13,y-13,26,26);
        }
        const spread = radius*(1-Math.exp(-4*t));
        for (let i=0; i<2; i++) {
            const life = i ? .94 : 1.26;
            if (t >= life) continue;
            const r = i ? spread*.63 : spread;
            const drop = (i ? 22 : 16)*t*t;
            ctx.globalAlpha = Math.min(1,(life-t)*1.65);
            ctx.drawImage(palette.layers[i],x-r,y+drop-r,r*2,r*2);
        }
    }
    function paint() {
        ctx.clearRect(0,0,width,height);
        ctx.globalAlpha = .8;
        ctx.drawImage(stars,0,0,width,height);
        shots.forEach(drawShot);
    }
    function tick(time) {
        frame = requestAnimationFrame(tick);
        if (time-previous < 1000/60 - 1) return;
        clock += Math.min(.08,(time-previous)/1000);
        previous = time;
        shots = shots.filter(s => clock-s.start < 1.8);
        if (clock >= next) {
            const lane = Math.min(.31, 90/width) + rand()*.17;
            launch((right ? 1-lane : lane)*width);
            right = !right;
            next = clock + (width < 450 ? .88 : .6) + rand()*.22;
        }
        paint();
    }
    function refresh() {
        cancelAnimationFrame(frame);
        button.disabled = reduced.matches;
        if (!visible || document.hidden || !width || !height) return;
        button.title = reduced.matches ? "" : "Bắn pháo hoa";
        if (reduced.matches) {
            shots = [];
            launch(width*.14,.88);
            launch(width*.86,.88);
            paint();
            return;
        }
        previous = performance.now();
        frame = requestAnimationFrame(tick);
    }
    const size = new ResizeObserver(() => {
        width = button.clientWidth;
        height = button.clientHeight;
        const scale = Math.min(devicePixelRatio,1.5);
        canvas.width = width*scale;
        canvas.height = height*scale;
        ctx.scale(scale,scale);
        ctx.globalCompositeOperation = "lighter";
        stars = document.createElement("canvas");
        stars.width = canvas.width;
        stars.height = canvas.height;
        const sky = stars.getContext("2d");
        sky.scale(scale,scale);
        sky.fillStyle = "#fff4d0";
        for (let i=0; i<width/10; i++) {
            const x=rand()*width, y=rand()*height*.54;
            sky.globalAlpha = .3 + rand()*.7;
            sky.fillRect(x,y,1.3,1.3);
            if (i%6 === 0) {
                sky.fillRect(x-2,y,5,1);
                sky.fillRect(x,y-2,1,5);
            }
        }
        shots = [];
        const offset = Math.min(width*.32, Math.max(94,width*.15));
        launch(offset,.84);
        launch(width-offset,.73);
        next = clock + .15;
        refresh();
    });
    const view = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        refresh();
    });
    button.onclick = e => {
        const rect = button.getBoundingClientRect();
        const x = e.detail ? (e.clientX - rect.left) / rect.width : .5;
        send(Math.max(0, Math.min(1, x)));
    };
    size.observe(button);
    view.observe(button);
    document.addEventListener("visibilitychange",refresh);
    reduced.addEventListener("change",refresh);
    function fire(x, seed, age) {
        if (visible && !document.hidden && !reduced.matches && width && height) launch(x*width, age, seed);
    }
    function stop() {
        cancelAnimationFrame(frame);
        size.disconnect();
        view.disconnect();
        document.removeEventListener("visibilitychange",refresh);
        reduced.removeEventListener("change",refresh);
        button.remove();
    }
    return { fire, stop };
}
