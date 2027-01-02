(() => {
    const send = (action, fields = {}) => socket.emit('pro', { action, ...fields });
    const row = (...nodes) => el('div', { className: 'admin-row wrap pro-row' }, ...nodes);
    const note = (text) => el('p', { className: 'muted small pro-note' }, text);
    const field = (label, node) => el('label', { className: 'pro-field small' }, label, node);
    const input = (value, type = 'text', props = {}) => el('input', { className: 'admin-input', type, value, ...props });
    const num = (value, min = 1, max = 1000) => input(value, 'number', { min, max });
    const button = (text, click, style = '') => adminBtn(text, click, style);
    const select = (options, value, change) =>
        el(
            'select',
            { className: 'admin-input', onchange: (e) => change?.(e.target.value) },
            ...options.map(([v, label]) => el('option', { value: v, selected: String(v) === String(value) }, label))
        );
    const date = (at) =>
        new Date(at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const config = (key, value) => send('options', { key, value });
    let page = 'Phòng',
        state = { waiting: [], log: [] },
        key = '',
        petId = '',
        strokes = null;
    let skew = 0;
    const clock = () => Date.now() + skew;
    const mount = () => {
        if (isAdmin && !$('tab-admin').hidden) renderAdmin();
    };
    const redraw = () => {
        const panel = $('proTools');
        if (panel && isAdmin) panel.replaceChildren(...tools());
    };
    socket.on('waitingApproval', (text) => {
        setJoining(false);
        toggleJoinScreen(true);
        $('joinError').textContent = text;
        $('joinError').hidden = false;
    });
    socket.on('adminRole', () => {
        state = { waiting: [], log: [] };
        page = 'Phòng';
        strokes = null;
        mount();
    });
    socket.on('proState', (data) => {
        const incoming = data.waiting.some((p) => !state.waiting.some((q) => q.sid === p.sid));
        state = data;
        if (incoming) toast('Có người chờ duyệt · Admin → Phòng');
        if (page !== 'Sự kiện' && page !== 'Giao diện') redraw();
        else if (page === 'Sự kiện') updateCodes();
        if ($('proWaiting')) $('proWaiting').textContent = state.waiting.length ? ' · ' + state.waiting.length + ' chờ' : '';
    });
    socket.on('proStrokes', (data) => {
        strokes = data;
        redraw();
    });
    socket.on('roomOptions', (data) => {
        const prev = roomOptions;
        roomOptions = data;
        skew = data.serverTime - Date.now();
        $('roomBrand').textContent = data.title;
        if (!remote?.current) {
            baseTitle = data.title;
            updateTitle();
        }
        const root = document.documentElement;
        root.style.setProperty('--accent', data.accent || '');
        let wall = $('roomWall');
        if (!wall) {
            wall = el('div', { id: 'roomWall' });
            $('backdrop').after(wall);
        }
        wall.style.backgroundImage = data.background ? 'url("' + data.background + '")' : '';
        for (const k of ['chat', 'draw', 'game', 'diary']) root.classList.toggle('off-' + k, !data[k]);
        drawSave.hidden = !data.diary;
        if (!data.draw && !$('drawPage').hidden) $('drawBack').click();
        if (!data.diary) {
            recapData = null;
            entryCache.clear();
            if (ckTab === 'recap') setCkTab('garden');
            document.querySelectorAll('.ck-lightbox').forEach((b) => b.remove());
        }
        if (prev.diary !== data.diary) renderCheckin();
        if (!data.chat) {
            $('chatInput').blur();
            $('messages').replaceChildren();
        }
        if (prev.title !== data.title && myName) toast('Tên phòng · ' + data.title);
        if (data.doubleUntil > clock() && prev.doubleUntil !== data.doubleUntil)
            toast('Xu vườn và thú cưng ×2 đến ' + date(data.doubleUntil));
        showEvent(data.live);
        boost();
    });
    $('giftBtn').onclick = () => {
        if (!myAccount) return toast('Đăng nhập để nhận quà nhé.');
        const code = prompt('Nhập mã quà tặng');
        if (code?.trim()) send('redeem', { code });
    };
    function boost() {
        const remaining = roomOptions.doubleUntil - clock();
        $('giftBtn').textContent = remaining > 0 ? '×2' : '🎁';
        $('giftBtn').title =
            remaining > 0
                ? 'Xu vườn và thú cưng ×2 · Còn ' + Math.ceil(remaining / 60000) + ' phút · Nhập mã'
                : 'Nhập mã quà tặng';
    }
    setInterval(boost, 15000);
    function settings() {
        const list = [
            ['gate', 'Duyệt người vào'],
            ['chat', 'Chat'],
            ['draw', 'Bảng vẽ'],
            ['game', 'Trò chơi'],
            ['diary', 'Nhật ký']
        ];
        return [
            state.waiting.length
                ? adminSection(
                      'Chờ duyệt',
                      ...state.waiting.map((p) =>
                          row(
                              el('strong', {}, p.name),
                              note(p.account ? '@' + p.account : 'Khách'),
                              button('Duyệt', () => send('admit', { sid: p.sid, ok: true }), 'primary'),
                              button('Từ chối', () => send('admit', { sid: p.sid, ok: false }))
                          )
                      )
                  )
                : null,
            roomOwner
                ? adminSection(
                      'Quyền trong phòng',
                      ...list.map(([k, label]) => {
                          const active = roomOptions[k];
                          const b = button(
                              active ? 'Đang bật' : 'Đang tắt',
                              () => {
                                  if (
                                      !active &&
                                      k === 'gate' &&
                                      !confirm(
                                          'Người vào sau cần được duyệt. Chủ phòng dùng mật khẩu Admin để vào ngay. Bật duyệt?'
                                      )
                                  )
                                      return;
                                  if (
                                      active &&
                                      k === 'gate' &&
                                      state.waiting.length &&
                                      !confirm('Cho tất cả người đang chờ vào phòng?')
                                  )
                                      return;
                                  config(k, !active);
                              },
                              active ? 'active' : ''
                          );
                          b.setAttribute('aria-pressed', String(active));
                          return row(el('span', { className: 'pro-grow' }, label), b);
                      }),
                      note('Tắt tính năng sẽ tạm dừng sử dụng trong phòng. Dữ liệu đã lưu vẫn được giữ.')
                  )
                : note('Admin phụ có thể duyệt người vào, điều phối nhạc, cấm chat và mời thành viên ra khỏi phòng.')
        ].filter(Boolean);
    }
    function assets() {
        const accounts = state.accounts || [];
        const a = accounts.find((x) => x.key === key) || accounts[0];
        if (!a) return [note('Chưa có tài khoản.')];
        key = a.key;
        const pick = select(
            accounts.map((x) => [x.key, x.displayName + ' · @' + x.key]),
            key,
            (k) => {
                key = k;
                petId = '';
                redraw();
            }
        );
        const change = (kind, props, text) => {
            if (confirm(text + ' · @' + a.key + '?')) send('asset', { kind, key: a.key, ...props });
        };
        const cards = [
            adminSection(
                'Ví và kho',
                pick,
                ...[
                    ['coins', 'Xu'],
                    ['food', 'Thức ăn'],
                    ['treats', 'Bánh']
                ].map(([kind, label]) => {
                    const v = num(a[kind], 0, 1000000);
                    return row(
                        field(label + ' · ' + a[kind], v),
                        button('Đặt lại', () =>
                            change(
                                kind,
                                { value: v.valueAsNumber, previous: a[kind] },
                                label + ' từ ' + a[kind] + ' thành ' + v.value
                            )
                        )
                    );
                })
            )
        ];
        const p = a.pets.find((x) => x.id === petId) || a.pets[0];
        if (p) {
            petId = p.id;
            const levels = select(
                state.levels.map((s, i) => [i, s]),
                0
            );
            const wear = select(state.wear.map(([k, n]) => [k, (p.owned.includes(k) ? '✓ ' : '') + n]));
            cards.push(
                adminSection(
                    'Thú cưng',
                    select(
                        a.pets.map((q) => [q.id, q.name + ' · ' + q.xp + ' XP']),
                        petId,
                        (k) => {
                            petId = k;
                            redraw();
                        }
                    ),
                    row(
                        field('Cấp mới', levels),
                        button('Đặt cấp', () =>
                            change(
                                'level',
                                { pet: p.id, value: +levels.value },
                                'Đặt XP về đầu cấp ' + levels.selectedOptions[0].text
                            )
                        )
                    ),
                    field('Phụ kiện · ✓ đã có', wear),
                    row(
                        ...[true, false].map((add) =>
                            button(add ? 'Thêm' : 'Thu hồi', () =>
                                change(
                                    'wear',
                                    { item: wear.value, pet: p.id, add },
                                    (add ? 'Thêm ' : 'Thu hồi ') + wear.selectedOptions[0].text
                                )
                            )
                        )
                    )
                )
            );
        }
        if (a.built)
            cards.push(
                adminSection(
                    'Hành tinh chung',
                    note('Chỉnh trực tiếp, không tự cộng hoặc trừ xu. Dùng Lịch sử để hoàn tác giao dịch có hoàn tiền.'),
                    ...state.buildings.map(([id, name]) => {
                        const add = !a.built.includes(id);
                        return row(
                            el('span', { className: 'pro-grow' }, name),
                            button(
                                add ? 'Thêm' : 'Gỡ',
                                () => change('building', { item: id, add }, (add ? 'Thêm ' : 'Gỡ ') + name),
                                add ? '' : 'danger-text'
                            )
                        );
                    })
                )
            );
        const mins = num(30, 1, 1440);
        cards.push(
            adminSection(
                'Thưởng xu ×2',
                note('Áp dụng khi thu hoạch, hái hoa, chơi với thú cưng và lên cấp.'),
                row(
                    field('Số phút', mins),
                    button('Bật ×2', () => config('double', mins.valueAsNumber), 'primary'),
                    button('Tắt', () => config('double', 0))
                ),
                roomOptions.doubleUntil > clock() ? note('Đến ' + date(roomOptions.doubleUntil)) : null
            )
        );
        return cards;
    }
    function updateCodes() {
        $('proCodes')?.replaceChildren(
            ...(state.codes || []).map((c) =>
                row(
                    el('strong', {}, c.code),
                    note(c.amount + ' xu · Còn ' + c.left),
                    button(
                        'Thu hồi',
                        confirmThen('Thu hồi mã ' + c.code + '?', () => send('revoke', { code: c.code }))
                    )
                )
            )
        );
    }
    function events() {
        const effect = select([
            ['fireworks', 'Pháo hoa'],
            ['confetti', 'Pháo giấy'],
            ['stars', 'Sao băng']
        ]);
        const delay = num(5, 0, 120),
            amount = num(20);
        function start(kind) {
            const fields = { kind, delay: delay.valueAsNumber, amount: amount.valueAsNumber, effect: effect.value };
            if (kind === 'effect') {
                fields.delay = 0;
                fields.amount = 1;
            }
            if (kind === 'countdown') fields.amount = 0;
            if (kind === 'party') fields.effect = 'fireworks';
            if (
                !['countdown', 'effect'].includes(kind) &&
                !confirm(
                    'Phát quà cho mỗi tài khoản một lượt, tối đa ' +
                        fields.amount * (kind === 'wheel' ? 6 : 1) +
                        ' xu mỗi người?'
                )
            )
                return;
            send('show', { ...fields, amount: fields.amount || 1 });
        }
        const cards = [
            adminSection(
                'Sân khấu',
                field('Hiệu ứng toàn màn hình', effect),
                button('Phát ngay', () => start('effect'), 'primary')
            )
        ];
        if (roomOwner) {
            const code = input('', 'text', { placeholder: 'VD. NHACVUI', maxLength: 20 }),
                value = num(10, 1, 10000),
                limit = num(10, 1, 500);
            cards.push(
                adminSection(
                    'Sự kiện chung',
                    row(field('Đếm ngược (giây)', delay), field('Xu (1–1.000)', amount)),
                    button('🎆 Đại tiệc · Pháo hoa + mưa xu', () => start('party'), 'primary'),
                    row(
                        ...[
                            ['rain', 'Mưa xu'],
                            ['packet', 'Lì xì'],
                            ['wheel', 'Vòng quay'],
                            ['countdown', 'Đếm ngược']
                        ].map(([k, v]) => button(v, () => start(k)))
                    ),
                    note('45 giây nhận quà. Mưa xu và lì xì từ 1 đến mức đã chọn. Vòng quay nhân mức đó từ 1 đến 6 lần.'),
                    button('Dừng sự kiện', () => send('stop'), 'danger-text')
                ),
                adminSection(
                    'Mã quà · 24 giờ',
                    field('Mã', code),
                    row(field('Xu mỗi lượt', value), field('Số lượt', limit)),
                    button(
                        'Tạo mã',
                        () => send('code', { code: code.value, amount: value.valueAsNumber, limit: limit.valueAsNumber }),
                        'primary'
                    ),
                    note('Thành viên bấm 🎁 ở đầu phòng để nhập mã. Mỗi tài khoản dùng một lần.'),
                    el('div', { id: 'proCodes' })
                )
            );
            queueMicrotask(updateCodes);
        }
        return cards;
    }
    function style() {
        const name = input(roomOptions.title, 'text', { maxLength: 40 }),
            color = input(roomOptions.accent || '#8b7cf6', 'color');
        const file = input('', 'file', { accept: 'image/*' });
        let background = roomOptions.background;
        const preview = el('img', { className: 'pro-preview', alt: 'Xem trước ảnh nền', hidden: !background });
        if (background) preview.src = background;
        const apply = button(
            'Áp dụng cho phòng',
            () => send('options', { key: 'style', title: name.value, accent: color.value, background }),
            'primary'
        );
        file.onchange = async () => {
            const f = file.files[0];
            if (!f) return;
            apply.disabled = true;
            try {
                const img = await createImageBitmap(f);
                const canvas = document.createElement('canvas');
                for (const size of [1280, 960, 640, 400]) {
                    const scale = Math.min(1, size / Math.max(img.width, img.height));
                    canvas.width = Math.max(1, img.width * scale);
                    canvas.height = Math.max(1, img.height * scale);
                    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                    const url = canvas.toDataURL('image/jpeg', 0.72);
                    if (url.length < 220000) {
                        background = url;
                        preview.src = url;
                        preview.hidden = false;
                        break;
                    }
                }
                img.close();
            } catch {
                toast('Không đọc được ảnh này.', 'error');
            } finally {
                apply.disabled = false;
            }
        };
        return [
            adminSection(
                'Trang trí phòng',
                field('Tên phòng', name),
                field('Màu nhấn', color),
                field('Ảnh nền', file),
                preview,
                button('Bỏ ảnh nền', () => {
                    background = '';
                    preview.hidden = true;
                    file.value = '';
                }),
                apply,
                button('Về mặc định', () => send('options', { key: 'style', title: '', accent: '', background: '' }))
            )
        ];
    }
    function board() {
        if (!roomOwner) return [];
        const load = (offset) => send('strokes', { offset });
        const cards = [
            adminSection(
                'Nét vẽ gần nhất',
                note('Chọn đúng tác giả, màu và điểm bắt đầu. Mỗi lần chỉ gỡ một nét.'),
                button('Xem các nét', () => load(0))
            )
        ];
        if (strokes) {
            const { offset, total, rows } = strokes;
            cards.push(
                adminSection(
                    'Tổng ' + total + ' nét',
                    row(
                        offset ? button('Mới hơn', () => load(offset - 40)) : null,
                        offset + 40 < total ? button('Cũ hơn', () => load(offset + 40)) : null
                    ),
                    ...rows.map((v, i) => {
                        const swatch = el('span', { className: 'pro-dot' });
                        swatch.style.background = v.c;
                        return row(
                            swatch,
                            el(
                                'div',
                                { className: 'pro-grow' },
                                v.by,
                                note('#' + (total - offset - i) + ' · ' + v.x + ', ' + v.y + ' · Cỡ ' + v.w)
                            ),
                            button(
                                'Gỡ',
                                confirmThen('Gỡ nét này khỏi bảng vẽ chung?', () => {
                                    send('stroke', { id: v.id });
                                    load(offset);
                                })
                            )
                        );
                    })
                )
            );
        }
        return cards;
    }
    function history() {
        const summary = (x) =>
            'strokes' in x
                ? x.strokes + ' nét'
                : [
                      x.accounts + ' ví',
                      x.coins + ' xu',
                      x.pets + ' thú',
                      x.flowers + ' hoa',
                      x.buildings + ' công trình'
                  ].join(' · ');
        const cards = [];
        if (roomOwner && state.current)
            for (const [type, name] of [
                ['board', 'Bảng vẽ'],
                ['assets', 'Vườn và tài sản']
            ]) {
                const b = state.backups[type],
                    current = state.current[type];
                cards.push(
                    adminSection(
                        name,
                        note('Hiện tại · ' + summary(current)),
                        note(b ? date(b.at) + ' · ' + summary(b) : 'Chưa có bản sao.'),
                        type === 'assets'
                            ? note(
                                  'Gồm ví, cây, điểm danh, hoa, thú và hành tinh. Không đổi tài khoản, nhật ký, chat hoặc mã quà.'
                              )
                            : null,
                        row(
                            button('Sao lưu', () => {
                                if (!b || confirm('Tạo bản sao mới? Giữ tối đa 3 mốc gần nhất.')) send('backup', { type });
                            }),
                            ...(b?.previous || []).map((p) =>
                                button(
                                    '↶ ' + date(p.at),
                                    confirmThen(
                                        'Khôi phục ' +
                                            name +
                                            ' · ' +
                                            date(p.at) +
                                            '?\n' +
                                            summary(current) +
                                            ' → ' +
                                            summary(p),
                                        () => send('restore', { type, id: p.id, current })
                                    )
                                )
                            ),
                            b
                                ? button(
                                      'Khôi phục',
                                      confirmThen(
                                          'Thay ' +
                                              name +
                                              ' của cả phòng?\n' +
                                              summary(current) +
                                              '\n→ ' +
                                              summary(b) +
                                              '\nBản hiện tại sẽ được giữ để có thể đổi lại.',
                                          () => send('restore', { type, id: b.id, current })
                                      ),
                                      'danger-text'
                                  )
                                : null
                        )
                    )
                );
            }
        cards.push(
            adminSection(
                'Lịch sử · 80 mục gần nhất',
                note('Hoàn tác khi dữ liệu liên quan chưa đổi. Các lệnh quản lý chỉ ghi nhận yêu cầu.'),
                ...state.log.map((v) =>
                    row(
                        el('div', { className: 'pro-grow' }, v.text, note(v.by + ' · ' + date(v.at))),
                        v.canUndo
                            ? button(
                                  'Hoàn tác',
                                  confirmThen('Hoàn tác ' + v.text + '?', () => send('undo', { id: v.id }))
                              )
                            : null
                    )
                )
            )
        );
        return cards;
    }
    function tools() {
        return (
            {
                Phòng: settings,
                'Tài sản': assets,
                'Sự kiện': events,
                'Giao diện': style,
                'Bảng vẽ': board,
                'Lịch sử': history
            }[page] || (() => [])
        )();
    }
    window.mountAdminPro = () => {
        const panel = $('adminPanel');
        const hero = panel.firstElementChild;
        hero.firstChild.textContent = roomOwner ? '👑 Chủ phòng' : '🛡️ Admin phụ';
        hero.lastChild.append(
            el('span', { id: 'proWaiting' }, state.waiting.length ? ' · ' + state.waiting.length + ' chờ' : '')
        );
        const studio = button('✦ Studio · Bảng lệnh', () => window.openWorldStudio?.(), 'primary');
        hero.append(studio);
        const pages = [
            'Phòng',
            'Thành viên',
            'Nhạc',
            'Sự kiện',
            ...(roomOwner ? ['Tài sản', 'Giao diện'] : []),
            'Bảng vẽ',
            'Lịch sử'
        ];
        if (!pages.includes(page)) page = 'Phòng';
        const nav = el(
            'nav',
            { className: 'pro-nav', ariaLabel: 'Công cụ quản trị' },
            ...pages.map((p) => {
                const b = button(
                    p,
                    () => {
                        page = p;
                        if (p === 'Bảng vẽ' && roomOwner) send('strokes', { offset: 0 });
                        send('get');
                        mount();
                        $('tab-admin').scrollTop = 0;
                    },
                    p === page ? 'active' : ''
                );
                b.setAttribute('aria-pressed', String(p === page));
                return b;
            })
        );
        for (const section of panel.querySelectorAll('.admin-section')) {
            const group = section.dataset.group || 'Phòng';
            section.hidden = group !== page;
        }
        hero.after(nav, el('div', { id: 'proTools' }, ...tools()));
    };
    let timer, eventId;
    function confetti(effect) {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const canvas = el('canvas', { className: 'pro-fx' });
        document.body.append(canvas);
        const ctx = canvas.getContext('2d');
        const scale = Math.min(1, 1280 / innerWidth);
        canvas.width = innerWidth * scale;
        canvas.height = innerHeight * scale;
        const w = canvas.width,
            h = canvas.height,
            start = performance.now();
        const colors = ['#fff6b1', '#70e5fa', '#ff8ac1', '#c7a7ff', '#87ffbf'];
        const points = Array.from({ length: 210 }, (_, i) => {
            const j = i % 5,
                a = Math.random() * Math.PI * 2,
                v = 35 + Math.random() * 130;
            return {
                x: effect === 'fireworks' ? w * [0.24, 0.72, 0.5, 0.14, 0.85][j] : Math.random() * w * 1.3,
                y: effect === 'fireworks' ? h * [0.31, 0.25, 0.42, 0.54, 0.48][j] : -10,
                dx: effect === 'fireworks' ? Math.cos(a) * v : effect === 'stars' ? -190 : Math.random() * 100 - 50,
                dy: effect === 'fireworks' ? Math.sin(a) * v : 170 + Math.random() * 270,
                delay: effect === 'fireworks' ? j * 0.44 : Math.random() * 1.7,
                color: colors[i % colors.length]
            };
        });
        function draw(time) {
            const t = (time - start) / 1000;
            ctx.clearRect(0, 0, w, h);
            for (const p of points) {
                const a = t - p.delay;
                if (a < 0 || a > 3) continue;
                ctx.fillStyle = p.color;
                ctx.globalAlpha = Math.max(0, 1 - a / (effect === 'fireworks' ? 1.65 : 3));
                const x = p.x + p.dx * a,
                    y = p.y + p.dy * a + 50 * a * a;
                if (effect === 'stars') {
                    ctx.font = '18px sans-serif';
                    ctx.fillText('✦', x, y);
                } else ctx.fillRect(x, y, 4, effect === 'confetti' ? 9 : 4);
            }
            if (t < 4.8 && canvas.isConnected) requestAnimationFrame(draw);
            else canvas.remove();
        }
        requestAnimationFrame(draw);
    }
    function showEvent(live) {
        if (live && eventId === live.id) return;
        clearInterval(timer);
        document.querySelectorAll('.pro-event,.pro-fx').forEach((x) => x.remove());
        eventId = live?.id;
        if (!live) return;
        const box = el('div', { className: 'pro-event', role: 'status' });
        document.body.append(box);
        let started = false;
        const frame = () => {
            const time = clock();
            if (time >= live.end) {
                box.remove();
                clearInterval(timer);
                return;
            }
            if (time < live.start) {
                box.textContent = '⏳ ' + Math.ceil((live.start - time) / 1000);
                return;
            }
            if (started) return;
            started = true;
            if (time - live.start < 2000) confetti(live.effect);
            if (!live.amount) {
                box.textContent = '🎉 Bắt đầu!';
                return;
            }
            const wheel = live.kind === 'wheel';
            if (wheel)
                box.append(
                    el(
                        'div',
                        { className: 'pro-wheel' },
                        ...Array.from({ length: 6 }, (_, i) => {
                            const label = el('span', {}, '×' + (i + 1));
                            label.style.transform = 'rotate(' + 60 * i + 'deg)';
                            return label;
                        })
                    )
                );
            const take = button(
                wheel ? 'Quay ngay' : live.kind === 'packet' ? '🧧 Mở lì xì' : '🪙 Nhặt xu',
                () => {
                    if (!myAccount) return toast('Cần đăng nhập tài khoản để nhận quà.');
                    send('claim', { id: live.id });
                    take.disabled = true;
                },
                'primary'
            );
            box.append(
                take,
                button('✕', () => box.remove())
            );
            if (['rain', 'party'].includes(live.kind) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                for (let i = 0; i < 24; i++) {
                    const coin = button('🪙', () => take.click(), 'pro-coin');
                    coin.style.left = Math.random() * 92 + 'vw';
                    coin.style.animationDelay = -Math.random() * 5 + 's';
                    box.append(coin);
                }
            }
        };
        timer = setInterval(frame, 150);
        frame();
    }
    socket.on('prize', ({ amount, wheel, unit, liveId }) => {
        if (liveId === eventId && liveId && !wheel) document.querySelectorAll('.pro-coin').forEach((c) => c.remove());
        const box = document.querySelector('.pro-event');
        const show = () => {
            toast('🎁 Bạn nhận được ' + amount + ' xu!');
            if (box && wheel) box.textContent = '×' + amount / unit + ' · +' + amount + ' xu';
        };
        if (wheel && box?.querySelector('.pro-wheel')) {
            const disc = box.querySelector('.pro-wheel');
            const angle = 1440 - (amount / unit - 1) * 60;
            disc.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(' + angle + 'deg)' }], {
                duration: 2300,
                easing: 'ease-out',
                fill: 'forwards'
            }).onfinish = show;
        } else {
            show();
            if (liveId && liveId === eventId && box) box.textContent = '🪙 +' + amount + ' xu';
        }
    });
})();
