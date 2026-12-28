// Giờ và thời tiết trong thế giới ảo, cùng một cảnh cho cả hai người.
function planetSky(time) {
    const hour = new Date(time + 7 * 3600000).getUTCHours();
    const phase = hour < 5 || hour >= 19 ? 'night' : hour < 7 || hour >= 17 ? 'dusk' : 'day';
    const weather = ['clear','cloud','clear','rain','cloud','clear','rain'][Math.floor((time + 7 * 3600000) / 10800000) % 7];
    const label = { night: 'Đêm', day: 'Ban ngày', dusk: hour < 7 ? 'Bình minh' : 'Hoàng hôn' }[phase]
        + ' · ' + { clear: 'Trời trong', rain: 'Mưa nhẹ', cloud: 'Có mây' }[weather];
    return { phase, weather, label };
}

// SVG chỉ chứa hình vẽ cố định. Tên tài khoản, tên thú cưng luôn thêm bằng text node.
function planetArt(p, sky) {
    const stage = el('div', { className: 'pl-art ' + sky.phase + ' ' + sky.weather });
    const n = p.energy || 0;
    const built = p.built || [];
    const tree = (x,y,s) => `<g transform="translate(${x} ${y}) scale(${s})">
        <ellipse rx="18" ry="5" fill="#386c5f" opacity=".5"/><path stroke="#77514b" stroke-width="6" d="M0 0V-34"/>
        <path fill="#20726a" d="M-23-12L-12-28H-19L0-67L20-28H12L23-12Z"/>
        <path fill="#64cd8d" d="M-23-12L-12-28H-19L0-67L-4-31H3L-11-12Z"/>
        <path fill="#bcf09b" d="M0-67L-12-42L-3-46L2-41Z"/></g>`;
    stage.innerHTML = `<svg viewBox="0 0 400 254" aria-hidden="true">
    <defs>
        <linearGradient id="pl-rock" x2="0" y2="1"><stop stop-color="#567490"/><stop offset="1" stop-color="#302954"/></linearGradient>
        <linearGradient id="pl-land" x2=".3" y2="1"><stop stop-color="#d9f798"/><stop offset="1" stop-color="#55bd91"/></linearGradient>
        <linearGradient id="pl-water" x2="0" y2="1"><stop stop-color="#418cca"/><stop offset="1" stop-color="#8be8ea"/></linearGradient>
    </defs>
    <circle cx="318" cy="52" r="39" fill="#ffeab3" opacity=".14"/><circle cx="318" cy="52" r="25" fill="#ffefbc"/>
    ${sky.phase === 'night' ? '<circle cx="327" cy="44" r="22" fill="#30335e"/>' : ''}
    ${n>=60 ? '<g fill="#fff7c5" class="pl-stars"><path d="M42 69L88 31L127 45L172 24L195 48" fill="none" stroke="#fff5b5" opacity=".7"/>' + [[42,69],[88,31],[127,45],[172,24],[195,48],[352,116],[37,177],[267,41]].map(([x,y])=>`<path transform="translate(${x} ${y})" d="M0-8L2-2L7 0L2 2L0 8L-2 2L-7 0L-2-2Z"/>`).join('') + '</g>' : ''}
    ${sky.weather !== 'clear' ? '<g fill="#efefff" opacity=".55"><path d="M24 79q0-13 15-12q15-32 35-4q22-5 25 16Z"/><path d="M269 72q3-17 20-15q17-27 34 2q16-4 23 13Z"/></g>' : ''}
    <ellipse cx="200" cy="151" rx="185" ry="53" transform="rotate(-13 200 151)" stroke="#fff" opacity=".45" fill="none"/>
    <path fill="url(#pl-rock)" d="M74 142Q89 239 202 238Q310 237 326 142Z"/>
    <path d="M93 169L136 202L158 228L176 185L225 237L266 187L285 205L313 163Z" fill="#938aca" opacity=".26"/>
    <ellipse cx="200" cy="148" rx="127" ry="49" fill="#37867d"/>
    <ellipse cx="200" cy="142" rx="127" ry="48" fill="url(#pl-land)"/>
    <path d="M126 142Q165 125 202 147T292 151" fill="none" stroke="#f5dd93" stroke-width="8" stroke-linecap="round"/>
    ${n>=1 ? tree(138,130,.9)+tree(111,145,.67)+tree(270,128,1.1)+tree(294,140,.64) : '<path d="M200 150v-14" stroke="#39865d" stroke-width="3"/><path d="M200 143Q182 145 183 130Q200 129 200 143M200 139Q217 140 218 124Q202 123 200 139" fill="#358758"/>'}
    ${built.includes('house') ? '<g><path d="M168 139V101L205 72L242 101V139Z" fill="#ffe1a5"/><path d="M215 83V65H227V92" fill="#995761"/><path d="M160 104L205 66L250 104L243 110L205 83L167 110Z" fill="#b34458"/><path d="M160 104L205 66L250 104" fill="none" stroke="#ff9869" stroke-width="6"/><rect x="194" y="111" width="20" height="28" rx="5" fill="#976159"/><circle cx="209" cy="126" r="2" fill="gold"/><path d="M174 112h13v14h-13ZM221 112h13v14h-13Z" fill="#fff394" stroke="#b37b58" stroke-width="3"/></g>' : ''}
    ${n>=15 ? '<path d="M103 156Q120 145 148 150Q181 149 186 165Q180 179 138 172Q101 169 103 156" fill="url(#pl-water)" stroke="#ddffcd" stroke-width="2"/><path d="M116 158h19m18 6h20m-41 1h9" stroke="#e8ffff" stroke-linecap="round"/>' : ''}
    ${n>=30 ? '<g fill="#fff1df"><ellipse cx="252" cy="166" rx="17" ry="4" fill="#428d73"/><ellipse cx="252" cy="157" rx="12" ry="10"/><ellipse cx="248" cy="139" rx="4" ry="12"/><ellipse cx="257" cy="138" rx="4" ry="12"/><circle cx="252" cy="149" r="10"/><circle cx="249" cy="149" r="1.6" fill="#433248"/><circle cx="256" cy="149" r="1.6" fill="#433248"/><circle cx="252" cy="152" r="1.5" fill="#ff8394"/></g>' : ''}
    <path d="M21 193Q76 229 279 172Q391 139 377 111" stroke="#fff" stroke-width="1.5" opacity=".56" fill="none"/>
    <circle cx="84" cy="207" r="5" fill="#ffe493"/><circle cx="345" cy="146" r="3" fill="#ffefe4"/>
    </svg>`;
    return stage;
}
function planetRoom(built) {
    const node = el('div', { className: 'pl-room' });
    node.innerHTML = `<svg viewBox="0 0 340 125" aria-hidden="true">
        <rect width="340" height="125" fill="#efd4af"/><path fill="#b57b5f" d="M0 90H340V125H0Z"/>
        <rect x="128" y="9" width="84" height="51" rx="6" fill="#7a9ac4" stroke="#fff7db" stroke-width="5"/>
        <circle cx="188" cy="26" r="9" fill="#ffe991"/><path d="M170 10V59M130 36H210" stroke="#fff7db" stroke-width="3"/>
        ${built.includes('rug') ? '<ellipse cx="170" cy="109" rx="100" ry="13" fill="#f4ba90" stroke="#ffe3a2" stroke-width="3"/>' : ''}
        ${built.includes('shelf') ? '<path d="M25 34h63v6H25Z" fill="#875450"/><path d="M32 14h10v20H32Z" fill="#598786"/><path d="M44 10h8v24h-8Z" fill="#ca6552"/><path d="M56 15l8-2 6 19-8 2Z" fill="#926990"/>' : ''}
        ${built.includes('plant') ? '<path d="M45 76Q14 50 47 61Q64 26 58 67Q97 49 67 79Z" fill="#488566"/><path d="M40 74H72L66 98H46Z" fill="#ce6751"/>' : ''}
        ${built.includes('sofa') ? '<rect x="106" y="58" width="128" height="43" rx="14" fill="#367777"/><rect x="97" y="76" width="146" height="27" rx="10" fill="#4b9a90"/><path d="M114 82H226" stroke="#8ad2b9" stroke-width="9" stroke-linecap="round"/><rect x="125" y="61" width="22" height="20" rx="5" fill="#ffcc73"/>' : ''}
        ${built.includes('lamp') ? '<circle cx="284" cy="42" r="33" fill="#fff9c7" opacity=".4"/><path stroke="#745452" stroke-width="4" d="M284 47V99M272 99H296"/><path d="M272 22H296L305 49H263Z" fill="#fff6b2"/>' : ''}
    </svg>`;
    return node;
}

function renderPlanet(g) {
    if (!myAccount) return [needAccountCard('Đăng nhập để xây hành tinh với người ấy nhé 🪐')];
    const p = g.planet;
    if (!p) return [card('pl-card', 'Đang tải hành tinh…')];
    const sky = planetSky(p.time);
    const label = text => el('p', { className: 'muted small' }, text);
    const title = text => el('h3', {}, text);
    const row = (...children) => el('div', { className: 'pl-row' },
        ...children.map(c => typeof c === 'string' ? el('span', {}, c) : c));
    function action(text, kind, id, disabled = false, question = '') {
        return el('button', { type: 'button', className: 'pl-button', disabled, onclick: e => {
            if (!socket.connected) return toast('Đang mất kết nối', 'error');
            if (question && !confirm(question)) return;
            e.currentTarget.disabled = true;
            const button = e.currentTarget;
            setTimeout(() => { if (button.isConnected) button.disabled = false; }, 1600);
            socket.emit('planetAction', { action: kind, id });
        } }, text);
    }
    const art = planetArt(p, sky);
    if (p.candidates) return [card('pl-card', title('Hành tinh của hai đứa'), art,
        label('Hai tài khoản chọn nhau trong 5 phút để cùng sở hữu một hành tinh. Mỗi tài khoản chỉ ghép với một người.'),
        ...p.candidates.map(c => row(el('strong', {}, c.name),
            c.sent ? action('Hủy chờ', 'cancel') : action(c.waiting ? 'Xác nhận' : 'Ghép đôi', 'pair', c.sid, false,
                'Ghép đôi lâu dài với ' + c.name + '? Hiện chưa hỗ trợ đổi người sau khi cả hai xác nhận.'))),
        p.candidates.length ? null : label('Chờ người ấy đăng nhập cùng phòng bằng tài khoản khác nhé.'))];
    const next = p.levels.find(([at]) => at > p.energy);
    const hero = card('pl-card pl-hero',
        row(title('Bạn & ' + p.partner), el('strong', { className: 'pl-chip' }, '⚡ ' + p.energy)),
        art, row(el('span', { className: 'small' }, sky.label + ' · VN'), el('b', { className: 'small' }, p.listening ? '♫ Đang tích năng lượng' : 'Chờ nghe chung')),
        el('progress', { max: next ? next[0] * 60 : 3600, value: p.seconds }),
        label(next ? 'Tiếp theo · ' + next[1] + ' ở mốc ' + next[0] + ' phút' : 'Đã mở tất cả cảnh vật!'),
        el('div', { className: 'pl-marks' }, ...p.levels.map(([at, text]) => el('span',
            { className: at <= p.energy ? 'lit' : '' }, (at <= p.energy ? '✓ ' : at + '′ ') + text))),
        label('Mỗi phút nghe chung được 1 ⚡. Xây nhà không mất năng lượng.'));
    const t = p.task;
    const tasks = card('pl-card', title('Nhiệm vụ đôi hôm nay'),
        row('Cùng tưới cây trong Vườn', t.water + '/2'), row('Nghe chung', t.minutes + '/5 phút'),
        action(t.paid ? 'Đã nhận cho cả hai' : 'Nhận 15 xu mỗi người', 'task', null, t.paid || t.water < 2 || t.minutes < 5),
        label('Làm mới lúc 0 giờ Việt Nam.'));
    const home = p.built.includes('house');
    const house = card('pl-card', row(title('Nhà chung'), el('strong', {}, '🪙 ' + p.coins + ' xu')),
        home ? planetRoom(p.built) : label('Nghe chung 5 phút để mở khóa nhà gỗ.'),
        ...p.items.filter(([id]) => home ? id !== 'house' : id === 'house').map(([id, name, price]) =>
            row(name, p.built.includes(id) ? el('span', { className: 'pl-owned' }, '✓ Đã đặt') :
                action(price ? price + ' xu' : 'Xây miễn phí', 'buy', id, p.energy < 5 || p.coins < price,
                    price ? 'Mua ' + name + ' cho nhà chung bằng ' + price + ' xu của bạn?' : ''))));
    const remaining = until => Math.max(0, Math.ceil((until - p.time) / 60000));
    const trip = p.trip;
    const pets = card('pl-card', title('Chuyến đi của bé'), label('Sau 30 phút, bé mang về 5 xu mỗi người và đôi khi có cả bánh.'),
        ...(trip ? [row(trip.name, remaining(trip.until) ? label('Còn ' + remaining(trip.until) + ' phút') : action('Mở quà', 'return'))]
            : p.pets.length ? p.pets.map(pet => row(pet.name, action('Đi chơi', 'go', pet.id))) :
                [el('button', { className: 'pl-button', type: 'button', onclick: () => setCkTab('shop') }, 'Đến Shop nhận nuôi bé')]));
    const f = p.flower;
    const flower = card('pl-card', title('Vườn hoa hiếm'),
        label('Gieo hạt ngẫu nhiên, chờ 1 giờ rồi hái tặng ' + p.partner + '.'),
        !f ? action('Gieo hạt · 5 xu', 'plant', null, p.coins < 5, 'Dùng 5 xu để gieo hạt hoa hiếm?') :
            row('🌷 ' + f.name, f.picked ? action('Tặng hoa', 'gift') : remaining(f.until) ?
                label('Còn ' + remaining(f.until) + ' phút') : action('Hái hoa', 'pick')),
        p.received ? label('💐 Đã nhận ' + p.received.count + ' bông từ ' + p.partner + ' · Gần nhất là ' + p.received.name) : null);
    const col = (...nodes) => el('div', { className: 'ck-col pl-col' }, ...nodes);
    return [col(hero, tasks), col(house, pets, flower)];
}
