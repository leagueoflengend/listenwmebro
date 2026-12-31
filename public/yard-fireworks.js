// Pháo hoa chỉ nằm trong sân, phía sau các nút thú cưng.
function startYardFireworks(yard, reduced) {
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
    function launch(x, age = 0) {
        if (shots.length >= 6) return;
        const radius = height * (.24 + rand() * .1);
        const rays = Array.from({length: 46}, (_, i) => {
            const angle = i * 2.4 + rand() * .08;
            const speed = radius * (i < 28 ? .86 + rand() * .22 : .35 + rand() * .36);
            return { dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed, life: .7 + rand() * .6 };
        });
        shots.push({ start: clock - age, rays, color: colors[sequence++ % colors.length],
            x: Math.max(radius, Math.min(width - radius, x)), y: radius + 2 + rand() * 5,
            drift: (x < width / 2 ? -1 : 1) * height * .18 });
    }
    function glow(x, y, radius, color) {
        const g = ctx.createRadialGradient(x,y,0,x,y,radius);
        g.addColorStop(0, color);
        g.addColorStop(1, color + "00");
        ctx.fillStyle = g;
        ctx.fillRect(x-radius, y-radius, radius*2, radius*2);
    }
    function drawShot(shot) {
        const {x,y,drift,color,rays} = shot;
        const t = clock - shot.start - .48;
        if (t < 0) {
            for (let i = 0; i < 14; i++) {
                const u = -t / .48 + i * .024;
                if (u > 1) break;
                const px = x + drift*u, py = y + (height*.87-y)*u**1.6;
                ctx.globalAlpha = 1 - i / 14;
                if (!i) glow(px,py,7,"#ffc477");
                ctx.fillStyle = i ? "#ffc36d" : "#fffce2";
                ctx.fillRect(px-1,py-1,2,2);
            }
            return;
        }
        ctx.globalAlpha = .38 * Math.max(0,1-t*1.6);
        glow(x,y,36,color);
        ctx.globalAlpha = Math.max(0,1-t*4);
        glow(x,y,11,"#fffce2");
        // Lực cản làm tia chậm dần, trọng lực kéo đuôi tia xuống.
        const distance = 1 - Math.exp(-3.6*t);
        const tail = Math.max(0,t-.19);
        const behind = 1 - Math.exp(-3.6*tail);
        rays.forEach(({dx,dy,life},i) => {
            if (t >= life) return;
            const px = x+dx*distance, py = y+dy*distance+17*t*t;
            const intensity = Math.min(1, (life-t)*2) * (.85 + .15*Math.sin(i+27*t));
            ctx.globalAlpha = intensity * .72;
            ctx.strokeStyle = i%3 ? color : "#ffe396";
            ctx.beginPath();
            ctx.moveTo(x+dx*behind, y+dy*behind+17*tail*tail);
            ctx.lineTo(px,py);
            ctx.stroke();
            ctx.globalAlpha = intensity;
            ctx.fillStyle = i%2 ? "#fff9dd" : color;
            ctx.fillRect(px-.8,py-.8,1.6,1.6);
        });
    }
    function paint() {
        ctx.clearRect(0,0,width,height);
        ctx.fillStyle = "#fff4d0";
        stars.forEach(([x,y],i) => {
            ctx.globalAlpha = .52 + .33*Math.sin(clock*2+i);
            ctx.fillRect(x,y,1.3,1.3);
            if (!(i%6)) {
                ctx.fillRect(x-2,y,5,1);
                ctx.fillRect(x,y-2,1,5);
            }
        });
        shots.forEach(drawShot);
        ctx.globalAlpha = 1;
    }
    function tick(time) {
        frame = requestAnimationFrame(tick);
        if (time-previous < 30) return;
        clock += Math.min(.08,(time-previous)/1000);
        previous = time;
        shots = shots.filter(s => clock-s.start < 1.8);
        if (clock >= next) {
            const lane = .09 + rand()*.34;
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
        const scale = Math.min(devicePixelRatio,2);
        canvas.width = width*scale;
        canvas.height = height*scale;
        ctx.scale(scale,scale);
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        ctx.lineWidth = 1.25;
        stars = Array.from({length: Math.ceil(width/10)}, () => [rand()*width,rand()*height*.54]);
        shots = [];
        launch(width*.12,.84);
        launch(width*.88,.73);
        next = clock + .15;
        refresh();
    });
    const view = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        refresh();
    });
    button.onclick = e => launch(e.detail ? e.clientX-button.getBoundingClientRect().left : width/2);
    size.observe(button);
    view.observe(button);
    document.addEventListener("visibilitychange",refresh);
    reduced.addEventListener("change",refresh);
    return () => {
        cancelAnimationFrame(frame);
        size.disconnect();
        view.disconnect();
        document.removeEventListener("visibilitychange",refresh);
        reduced.removeEventListener("change",refresh);
        button.remove();
    };
}
