(() => {
    const weather = {
        clear: '☀️ Quang',
        rain: '🌧️ Mưa',
        snow: '❄️ Tuyết',
        leaves: '🍁 Lá rơi',
        meteor: '☄️ Sao băng',
        storm: '⛈️ Sấm chớp',
        eclipse: '🌑 Nhật thực',
        aurora: '🌌 Cực quang',
        galaxy: '🪐 Thiên hà'
    };
    const fun = {
        orbit: '🌀 Avatar bay',
        cats: '🐱 Hóa mèo',
        duck: '🦆 Đàn vịt',
        quake: '〰️ Rung nhẹ',
        disco: '🪩 Disco',
        dragon: '🐉 Rồng',
        cat: '🐈 Mèo',
        rabbit: '🐇 Thỏ'
    };
    const tasks = { checkIn: 'Tưới cây', petCare: 'Chăm thú', flowerWater: 'Tưới hoa', listen: 'Nghe nhạc (phút)' };
    const parties = { party: 'Đại tiệc', rain: 'Mưa xu', packet: 'Lì xì', wheel: 'Vòng quay', effect: 'Pháo hoa' };
    const send = (action, fields = {}) => socket.emit('worldCommand', { action, ...fields });
    const ask = (action, fields = {}) => socket.emit('pro', { action, ...fields });
    const div = (className, ...xs) => el('div', { className }, ...xs);
    const small = (t) => el('small', {}, t);
    const btn = (t, onclick, active = false) =>
        el('button', { type: 'button', className: 'ws-btn' + (active ? ' ws-on' : ''), onclick }, t);
    const input = (value, type = 'text', props = {}) => el('input', { value, type, ...props });
    const select = (values, value, change) =>
        el(
            'select',
            { onchange: (e) => change?.(e.target.value) },
            ...Object.entries(values).map(([k, v]) => el('option', { value: k, selected: k === value }, v))
        );
    const field = (title, node) => el('label', {}, small(title), node);
    const row = (...items) => div('ws-row', ...items);
    const card = (title, ...items) => div('ws-card', el('h3', {}, title), ...items);
    const list = () => Object.fromEntries((stats.accounts || []).map((a) => [a.key, a.name + ' · @' + a.key]));
    const dialog = el('dialog', { className: 'ws-dialog' });
    const nav = div('ws-nav'),
        body = div('ws-body'),
        status = div('ws-status');
    let world = {},
        stats = {},
        personal = { tasks: [] },
        page = 'Tổng quan',
        account = '',
        meme = '',
        timer;
    const pill = btn('🎯', () => {
        page = 'Nhiệm vụ';
        open();
    });
    pill.className = 'icon-btn';
    pill.title = 'Nhiệm vụ và huy hiệu';
    pill.setAttribute('aria-label', pill.title);
    $('giftBtn').after(pill);
    dialog.append(
        row(
            el('strong', {}, '✦ Studio'),
            status,
            btn('Đóng', () => dialog.close())
        ),
        nav,
        body
    );
    document.body.append(dialog);
    function open() {
        if (isAdmin) send('stats');
        render();
        if (!dialog.open) dialog.showModal();
    }
    window.openWorldStudio = () => {
        if (isAdmin) {
            page = 'Tổng quan';
            open();
        }
    };
    function feedback(t) {
        if (!dialog.open) return;
        status.textContent = t;
        clearTimeout(timer);
        timer = setTimeout(() => (status.textContent = ''), 4500);
    }
    socket.on('adminDone', feedback);
    socket.on('problem', feedback);
    socket.on('adminRole', () => {
        stats = {};
        dialog.close();
    });
    socket.on('joined', () => {
        stats = {};
        dialog.close();
    });
    socket.on('worldStats', (data) => {
        const initial = !stats.online;
        const changed = JSON.stringify(stats.jobs) !== JSON.stringify(data.jobs);
        stats = data;
        if (!dialog.open) return;
        if (page === 'Tổng quan' || initial) {
            const scroll = dialog.scrollTop;
            render();
            dialog.scrollTop = scroll;
        } else if (page === 'Lịch' && changed) refreshJobs();
    });
    socket.on('quests', (data) => {
        personal = data;
        if (dialog.open && page === 'Nhiệm vụ') refreshQuests();
        pill.title = [
            world.frozen ? 'Vườn đang đóng băng' : 'Nhiệm vụ',
            world.pet ? 'XP ×5' : '',
            world.plant ? 'Cây ×10' : ''
        ]
            .filter(Boolean)
            .join(' · ');
        pill.textContent = world.frozen ? '🧊' : data.profile?.rare || '🎯';
    });
    function overview() {
        const entries = [
            ['Online', stats.online],
            ['Trong hàng đợi', stats.queue],
            ['Đã tưới', stats.water],
            ['Thú cưng', stats.pets],
            ['Chậu hoa', stats.flowers]
        ];
        const items = [
            div('ws-metrics', ...entries.map(([k, v]) => div('', el('strong', {}, v ?? 0), small(k)))),
            row(
                small(stats.playing ? '● Đang phát nhạc' : '○ Đang nghỉ'),
                small(weather[world.weather]),
                small(world.frozen ? '🧊 Vườn tạm dừng' : '🌱 Vườn hoạt động')
            )
        ];
        if (roomOwner && stats.accounts?.length) {
            account = list()[account] ? account : stats.accounts[0].key;
            const user = stats.accounts.find((a) => a.key === account);
            const days = stats.ledger[account] || [];
            const max = Math.max(1, ...days.flatMap((d) => [d.income, d.spent]));
            function bar(v, cls) {
                const line = div('ws-bar ' + cls);
                line.style.width = (100 * v) / max + '%';
                return row(div('ws-track', line), el('b', {}, String(v)));
            }
            items.push(
                card(
                    'Dòng xu · ' + user.coins.toLocaleString('vi-VN') + ' xu',
                    select(list(), account, (v) => {
                        account = v;
                        render();
                    }),
                    small('Xanh là thu, cam là chi. Tối đa 30 ngày có giao dịch, từ khi cập nhật.'),
                    ...days.map((d) => div('ws-day', small(d.date), div('', bar(d.income, 'in'), bar(d.spent, 'out')))),
                    days.length ? null : small('Chưa có giao dịch mới.')
                )
            );
        }
        return items;
    }
    function scene() {
        const change = (v, sky = world.sky) => send('scene', { weather: v, sky });
        return [
            card(
                'Ánh sáng',
                row(
                    ...Object.entries({ auto: 'Theo theme', day: 'Ban ngày', night: 'Ban đêm' }).map(([k, t]) =>
                        btn(t, () => change(world.weather, k), world.sky === k)
                    )
                )
            ),
            card(
                'Bầu trời của cả phòng',
                div('ws-grid', ...Object.entries(weather).map(([k, t]) => btn(t, () => change(k), world.weather === k)))
            ),
            roomOwner
                ? card(
                      'Thế giới',
                      ...Object.entries({
                          entrance: 'Chào Admin khi vào',
                          frozen: 'Đóng băng vườn',
                          plant: 'Điểm cây ×10 và tưới hoa nhanh ×10',
                          pet: 'XP chăm thú ×5'
                      }).map(([key, t]) =>
                          row(
                              el('span', {}, t),
                              btn(
                                  world[key] ? 'Đang bật' : 'Đang tắt',
                                  () => send('switch', { key, on: !world[key] }),
                                  world[key]
                              )
                          )
                      ),
                      small(
                          'Đóng băng tạm dừng chăm sóc, tuổi thú, mức no, vui và thời gian chờ trong vườn. Ngày điểm danh vẫn theo giờ Việt Nam.'
                      )
                  )
                : null
        ];
    }
    function play(kind, duration = 30, count = 15, bpm = 120) {
        if (kind === 'stop') {
            send('effect', { kind, duration: 1, count: 1 });
            return;
        }
        if (kind === 'meme' && !meme) return feedback('Hãy chọn ảnh trước.');
        send('effect', {
            kind,
            count,
            duration: kind === 'quake' ? 2 : duration,
            bpm,
            image: kind === 'meme' ? meme : undefined
        });
        dialog.close();
    }
    function effects() {
        const time = input(30, 'number', { min: 1, max: 120 }),
            count = input(20, 'number', { min: 1, max: 50 }),
            bpm = input(120, 'number', { min: 60, max: 180 });
        const run = (k) => play(k, +time.value, +count.value, +bpm.value);
        const file = input('', 'file', { accept: 'image/*' });
        const preview = el('img', { className: 'ws-preview', hidden: !meme, alt: 'Ảnh hiệu ứng' });
        if (meme) preview.src = meme;
        file.onchange = async () => {
            if (!file.files.length) return;
            meme = '';
            preview.hidden = true;
            try {
                const bitmap = await createImageBitmap(file.files[0]);
                const c = document.createElement('canvas'),
                    s = Math.min(240 / bitmap.width, 240 / bitmap.height, 1);
                c.width = Math.max(1, bitmap.width * s);
                c.height = Math.max(1, bitmap.height * s);
                c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
                bitmap.close();
                meme = c.toDataURL('image/jpeg', 0.72);
                preview.src = meme;
                preview.hidden = false;
            } catch {
                feedback('Không đọc được ảnh.');
            }
        };
        return [
            card(
                'Hiệu ứng toàn phòng',
                row(field('Giây · 1–120', time), field('Số lượng · 1–50', count), field('BPM · 60–180', bpm)),
                div('ws-grid', ...Object.entries(fun).map(([k, t]) => btn(t, () => run(k)))),
                small('Disco chạy theo vị trí bài và BPM bạn nhập. Rung nhẹ kéo dài 2 giây. Một hiệu ứng mỗi lần.'),
                btn('Dừng hiệu ứng', () => run('stop'), true)
            ),
            card(
                'Mưa meme',
                file,
                preview,
                btn('Thả ảnh cho cả phòng', () => run('meme'))
            )
        ];
    }
    function profile() {
        if (!stats.accounts?.length) return [small('Chưa có tài khoản.')];
        if (!list()[account]) account = stats.accounts[0].key;
        const p = stats.profiles?.[account] || {},
            title = input(p.title || '', 'text', { maxLength: 28, placeholder: 'Đại Phú Hào' }),
            color = input(p.color || '#ffd76e', 'color');
        const icons = (a, k) => select(Object.fromEntries(['', ...a].map((i) => [i, i || 'Không'])), p[k]);
        const badge = icons(['🏆', '🎧', '💎', '👑', '⚡', '🌟'], 'badge'),
            rare = icons(['🪄', '🛸', '🦄', '🔮', '🪽'], 'rare');
        return [
            card(
                'Danh hiệu thành viên',
                select(list(), account, (x) => {
                    account = x;
                    render();
                }),
                field('Danh hiệu', title),
                row(field('Màu tên', color), field('Huy hiệu', badge), field('Vật phẩm hiếm', rare)),
                small('Vật phẩm trang trí xuất hiện trên avatar và tin nhắn mới. Không tiêu xu.'),
                btn(
                    'Trao trang bị',
                    () =>
                        send('profile', {
                            key: account,
                            title: title.value,
                            color: color.value,
                            badge: badge.value,
                            rare: rare.value
                        }),
                    true
                )
            )
        ];
    }
    function refreshQuests() {
        const host = $('wsQuests');
        if (!host) return;
        const p = personal.profile;
        host.replaceChildren(
            ...[
                p ? row(p.badge, p.rare, p.title) : null,
                ...personal.tasks.map((t) =>
                    card(
                        t.label + ' · +' + t.coins + ' xu',
                        el('progress', { max: t.goal, value: t.value }),
                        row(
                            small(t.value >= t.goal ? 'Đã nhận xu' : Math.floor(t.value) + ' / ' + t.goal),
                            roomOwner
                                ? btn(
                                      'Gỡ',
                                      confirmThen('Dừng nhiệm vụ này?', () => send('cancel', { id: t.id }))
                                  )
                                : null
                        )
                    )
                ),
                personal.tasks.length ? null : small('Chưa có nhiệm vụ.')
            ].filter(Boolean)
        );
    }
    function daily() {
        const kind = select(tasks),
            goal = input(1, 'number', { min: 1, max: 120 }),
            reward = input(10, 'number', { min: 1, max: 1000 });
        kind.onchange = () => {
            goal.disabled = kind.value === 'checkIn';
            if (goal.disabled) goal.value = 1;
        };
        kind.onchange();
        queueMicrotask(refreshQuests);
        return [
            small(
                myAccount
                    ? 'Tự nhận xu khi hoàn thành. Làm lại mỗi ngày theo giờ Việt Nam.'
                    : 'Đăng nhập tài khoản để nhận thưởng.'
            ),
            el('div', { id: 'wsQuests' }),
            roomOwner
                ? card(
                      'Thêm nhiệm vụ hằng ngày',
                      kind,
                      row(field('Mục tiêu', goal), field('Xu thưởng', reward)),
                      btn(
                          'Tạo nhiệm vụ',
                          () => send('task', { kind: kind.value, goal: +goal.value, coins: +reward.value }),
                          true
                      )
                  )
                : null
        ];
    }
    function refreshJobs() {
        $('wsJobs')?.replaceChildren(
            ...(stats.jobs || []).map((j) =>
                row(
                    el('span', {}, parties[j.kind] + ' · ' + new Date(j.at).toLocaleString('vi-VN')),
                    btn('Hủy', () => send('cancel', { id: j.id }))
                )
            )
        );
    }
    function schedule() {
        const kind = select(parties),
            time = input('', 'datetime-local'),
            amount = input(10, 'number', { min: 1, max: 1000 });
        const d = new Date(Date.now() + 300000);
        time.value = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        queueMicrotask(refreshJobs);
        return [
            card(
                'Hẹn sự kiện',
                kind,
                field('Giờ trên thiết bị này', time),
                field('Mức xu (vòng quay tối đa ×6)', amount),
                btn(
                    'Lên lịch',
                    () =>
                        send('schedule', {
                            kind: kind.value,
                            amount: +amount.value,
                            at: time.valueAsNumber ? new Date(time.value).getTime() : 0
                        }),
                    true
                ),
                small(
                    'Lịch một lần, tối đa 30 ngày tới. Nếu phòng trống, máy chủ ngủ hoặc đang có sự kiện khác, lịch chờ tối đa 5 phút.'
                )
            ),
            el('div', { id: 'wsJobs' })
        ];
    }
    const commands = [
        '/rain coins 100',
        '/give mintuki 500',
        '/weather snow',
        '/weather aurora',
        '/weather clear',
        '/spawn dragon',
        '/spawn cat',
        '/spawn rabbit',
        '/disco 60',
        '/party',
        '/duck 50',
        '/title mintuki Đại Phú Hào',
        '/cats',
        '/orbit',
        '/quake',
        '/stop'
    ];
    let log = [];
    function terminal() {
        const line = input('', 'text', { placeholder: '/weather snow', maxLength: 100, autocomplete: 'off' });
        const choices = div('ws-row');
        let i = 0;
        function suggestions() {
            choices.replaceChildren(
                ...commands
                    .filter((s) => s.startsWith(line.value))
                    .map((c) =>
                        btn(c, () => {
                            line.value = c;
                            line.focus();
                            suggestions();
                        })
                    )
            );
        }
        function run() {
            const text = line.value.trim(),
                [cmd, arg, n, ...rest] = text.split(/\s+/),
                key = arg?.replace(/^@/, '');
            if (!text) return;
            if (['/give', '/rain', '/party', '/title'].includes(cmd) && !roomOwner) return feedback('Cần quyền Chủ phòng.');
            if (cmd === '/weather' && Object.hasOwn(weather, arg)) send('scene', { weather: arg, sky: world.sky });
            else if (cmd === '/give' && list()[key] && /^\d+$/.test(n) && +n > 0 && +n <= 10000) {
                if (!confirm('Tặng @' + key + ' ' + n + ' xu?')) return;
                socket.emit('adminGive', { to: key, coins: +n });
            } else if (cmd === '/title' && list()[key] && n)
                send('profile', {
                    badge: '',
                    rare: '',
                    color: '#ffd76e',
                    ...stats.profiles[key],
                    key,
                    title: [n, ...rest].join(' ')
                });
            else if (cmd === '/party' || (cmd === '/rain' && arg === 'coins' && +n >= 1 && +n <= 1000)) {
                const amount = cmd === '/party' ? 20 : +n;
                if (!confirm('Mỗi tài khoản nhận tối đa ' + amount + ' xu?')) return;
                ask('show', { kind: cmd.slice(1), amount, delay: 3, effect: 'fireworks' });
                dialog.close();
            } else if (cmd === '/spawn' && ['dragon', 'cat', 'rabbit'].includes(arg)) play(arg);
            else if (cmd === '/duck' && Number.isInteger(+arg) && +arg >= 1 && +arg <= 50) play('duck', 30, +arg);
            else if (cmd === '/disco' && +arg > 0 && +arg <= 120) play('disco', +arg);
            else if (['/cats', '/orbit', '/quake', '/stop'].includes(cmd)) play(cmd.slice(1));
            else return feedback('Kiểm tra lệnh, tài khoản hoặc số lượng.');
            log = [text, ...log.filter((t) => t !== text)].slice(0, 20);
            if (dialog.open) render();
        }
        line.oninput = suggestions;
        line.onkeydown = (e) => {
            if (e.key === 'Enter') run();
            if (e.key === 'ArrowUp' && log.length) {
                e.preventDefault();
                line.value = log[i++ % log.length];
                suggestions();
            }
            if (e.key === 'Tab' && choices.firstChild) {
                e.preventDefault();
                choices.firstChild.click();
            }
        };
        suggestions();
        queueMicrotask(() => line.focus());
        return [
            card(
                'Bảng lệnh riêng',
                row(line, btn('Chạy', run, true)),
                small('Tab điền gợi ý · ↑ gọi lại lệnh · Enter chạy'),
                choices
            ),
            card(
                'Gần đây trên máy này',
                ...log.map((c) =>
                    btn(c, () => {
                        line.value = c;
                        suggestions();
                        line.focus();
                    })
                )
            )
        ];
    }
    function render() {
        const tabs = isAdmin
            ? {
                  'Tổng quan': overview,
                  'Thế giới': scene,
                  'Hiệu ứng': effects,
                  Lệnh: terminal,
                  ...(roomOwner ? { 'Trang bị': profile, Lịch: schedule } : {}),
                  'Nhiệm vụ': daily
              }
            : { 'Nhiệm vụ': daily };
        if (!tabs[page]) page = 'Nhiệm vụ';
        nav.replaceChildren(
            ...Object.keys(tabs).map((t) =>
                btn(
                    t,
                    () => {
                        page = t;
                        render();
                    },
                    page === t
                )
            )
        );
        body.replaceChildren(...tabs[page]().filter(Boolean));
    }
    document.addEventListener('keydown', (e) => {
        if (isAdmin && e.ctrlKey && e.key === '/') {
            e.preventDefault();
            page = 'Lệnh';
            open();
        }
    });

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const sky = div('ws-sky'),
        overlay = div('ws-overlay');
    sky.setAttribute('aria-hidden', 'true');
    overlay.setAttribute('aria-hidden', 'true');
    $('roomWall')?.after(sky);
    if (!sky.isConnected) $('backdrop').after(sky);
    document.body.append(overlay);
    let skyFrame, fxFrame, stopAt, active;
    function atmosphere() {
        cancelAnimationFrame(skyFrame);
        sky.replaceChildren();
        sky.dataset.light = world.sky;
        sky.dataset.weather = world.weather;
        const kind = world.weather;
        if (kind === 'clear') return;
        const canvas = el('canvas');
        sky.append(canvas);
        const ctx = canvas.getContext('2d'),
            rain = ['storm', 'rain'].includes(kind);
        const dots = Array.from({ length: kind === 'leaves' ? 23 : kind === 'galaxy' ? 220 : 90 }, () => [
            Math.random(),
            Math.random(),
            Math.random()
        ]);
        let last = -100;
        function frame(ms) {
            if (!calm.matches && !['aurora', 'eclipse'].includes(kind)) skyFrame = requestAnimationFrame(frame);
            if (ms - last < 40) return;
            last = ms;
            const w = Math.min(1440, innerWidth),
                h = Math.round((w * innerHeight) / innerWidth);
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
            ctx.clearRect(0, 0, w, h);
            const t = ms / 1000;
            if (kind === 'storm' && !calm.matches) {
                const a = t % 9;
                if (a < 1.8) {
                    ctx.strokeStyle = 'rgba(230,239,255,' + 0.7 * Math.sin((a / 1.8) * Math.PI) + ')';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(w * 0.72, 0);
                    ctx.lineTo(w * 0.64, h * 0.16);
                    ctx.lineTo(w * 0.68, h * 0.14);
                    ctx.lineTo(w * 0.58, h * 0.32);
                    ctx.stroke();
                }
            }
            for (const [a, b, z] of dots) {
                let x = a * w,
                    y = b * h;
                const speed = 0.6 + z;
                ctx.fillStyle = 'rgba(235,244,255,' + (0.36 + 0.24 * z) + ')';
                if (rain) {
                    y = (y + t * 380 * speed) % h;
                    x = (x + w - y * 0.13) % w;
                    ctx.strokeStyle = '#a2d9ff85';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(x - 2, y + 16);
                    ctx.stroke();
                } else if (kind === 'snow' || kind === 'leaves') {
                    x += 28 * Math.sin(t * speed + b * 8);
                    y = (y + t * 34 * speed) % h;
                    if (kind === 'leaves') {
                        ctx.font = '19px sans-serif';
                        ctx.fillText(z > 0.5 ? '🍁' : '🍂', x, y);
                    } else {
                        ctx.beginPath();
                        ctx.arc(x, y, 1 + z * 2.4, 0, Math.PI * 2);
                        ctx.fill();
                    }
                } else {
                    if (kind === 'galaxy') {
                        const r = a * w * 0.48,
                            angle = 6.28 * (b > 0.5 ? 0 : 0.5) + a * 6 + t * 0.04 + z * 0.7;
                        x = w * 0.5 + r * Math.cos(angle);
                        y = h * 0.46 + 0.42 * r * Math.sin(angle) - 0.18 * (x - w * 0.5);
                    }
                    ctx.fillRect(x, y, 1 + z, 1 + z);
                    if (kind === 'meteor' && z < 0.05) {
                        const phase = (t * 0.25 + z * 24) % 1;
                        ctx.strokeStyle = 'rgba(200,230,255,' + Math.sin(phase * Math.PI) + ')';
                        x = w * (1.1 - phase);
                        y = h * (b * 0.5 + 0.5 * phase);
                        ctx.beginPath();
                        ctx.moveTo(x, y);
                        ctx.lineTo(x + 65, y - 32);
                        ctx.stroke();
                    }
                }
            }
        }
        frame(performance.now());
    }
    function stop() {
        clearTimeout(stopAt);
        cancelAnimationFrame(fxFrame);
        overlay.replaceChildren();
        overlay.className = 'ws-overlay';
        overlay.style.cssText = '';
        delete document.documentElement.dataset.wsEffect;
        active = null;
    }
    function effect(e, now) {
        if (!e || e.end <= now) {
            stop();
            return;
        }
        if (e.id === active) return;
        stop();
        active = e.id;
        stopAt = setTimeout(stop, e.end - now);
        if (calm.matches && e.kind !== 'cats') return toast(fun[e.kind] || 'Mưa meme');
        document.documentElement.dataset.wsEffect = e.kind;
        if (e.kind === 'disco') {
            overlay.classList.add('ws-disco');
            let previous = -100;
            const sync = (ms) => {
                fxFrame = requestAnimationFrame(sync);
                if (ms - previous < 50) return;
                previous = ms;
                const t = remote?.playing && remote.current ? expectedTime() : 0;
                const beat = (t * (e.bpm || 120)) / 60;
                overlay.style.opacity = t ? String(0.18 + 0.14 * Math.cos(beat * Math.PI)) : '0';
                overlay.style.filter = 'hue-rotate(' + beat * 18 + 'deg)';
            };
            sync(0);
        }
        if (['dragon', 'cat', 'rabbit'].includes(e.kind)) {
            const giant = div('ws-giant', '🐉');
            if (e.kind === 'cat') giant.innerHTML = petSvg('cat', 'cam', 3, 'happy', { hat: 'vang' });
            if (e.kind === 'rabbit') giant.innerHTML = petSvg('rabbit', 'trang', 3, 'happy', { bow: 'hong' });
            overlay.append(giant);
        }
        if (['duck', 'meme'].includes(e.kind))
            for (let i = 0; i < e.count; i++) {
                const d =
                    e.kind === 'duck' ? div('ws-duck', '🦆') : el('img', { src: e.image, className: 'ws-meme', alt: '' });
                d.style.setProperty('--x', Math.random() * 95 + 'vw');
                d.style.setProperty('--y', Math.random() * 82 + 'vh');
                d.style.animationDelay = -Math.random() * 7 + 's';
                d.style.animationDuration = 4 + Math.random() * 5 + 's';
                overlay.append(d);
            }
    }
    socket.on('world', (data) => {
        const changed = data.weather !== world.weather || world.sky !== data.sky;
        world = data;
        if ($('roomWall')) $('roomWall').after(sky);
        if (changed) atmosphere();
        effect(data.effect, data.now);
        if (dialog.open && page === 'Thế giới') render();
    });
    socket.on('entrance', (name) => {
        const item = div('ws-arrival', '✦  ' + name + ' đã vào phòng  ✦');
        document.body.append(item);
        setTimeout(() => item.remove(), 3400);
    });
    socket.on('disconnect', () => {
        stop();
        dialog.close();
        stats = {};
        log = [];
        meme = '';
        account = '';
    });
    calm.addEventListener('change', () => {
        stop();
        atmosphere();
    });
})();
