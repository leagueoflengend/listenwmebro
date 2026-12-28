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
    const grove = (x, y, scale, warm = false) => `<g transform="translate(${x} ${y}) scale(${scale})">
        <ellipse rx="20" ry="5" fill="#327967" opacity=".42"/>
        <path d="M-3 0L-2-27H3L4 0Z" fill="#875446"/>
        <path d="M-19-26Q-26-36-16-45Q-21-55-7-60Q3-72 12-55Q24-53 19-39Q32-24 14-16Q0-10-14-16Q-23-18-19-26" fill="url(#${warm?'pl-peach':'pl-pine'})"/>
        <path d="M-13-42Q-16-54-5-55L-1-59M-17-30Q-12-36-10-33" fill="none" stroke="#fff9bc" opacity=".64" stroke-width="4" stroke-linecap="round"/>
        <path d="M0-4V-34M0-20L-10-29M0-16L11-26" fill="none" stroke="#6d4b43" stroke-width="2.5" stroke-linecap="round" opacity=".64"/></g>`;
    const meadow = [[94,148],[135,137],[152,145],[148,178],[190,178],[217,169],[283,156],[306,146],[236,141]].map(([x,y],i) =>
        `<g transform="translate(${x} ${y})"><path d="M0 0Q-13-3-10-12Q-3-12 0 0Q-3-18 4-15Q10-10 0 0Q9-11 13-7Q11-1 0 0" fill="${i%2?'#349370':'#42805e'}"/>
        <circle cx="-6" cy="-7" r="2.8" fill="#ff939f"/><circle cx="4" cy="-10" r="3" fill="#fff9d1"/><circle cx="9" cy="-5" r="2" fill="#ffbf55"/></g>`).join('');
    const cottage = `<ellipse cx="206" cy="137" rx="55" ry="10" fill="#447651" opacity=".36"/>
    <path d="M165 104L196 71L229 103V137H165Z" fill="#ffde9d"/>
    <path d="M228 102L256 99V130L228 137Z" fill="#c77d61"/>
    <path d="M196 65L232 62L264 100L230 106Z" fill="#c54f59"/>
    <path d="M204 75L239 72M214 86L248 82M222 96L257 92" stroke="#f67b62" stroke-width="2.5"/>
    <path d="M158 107L196 66L232 106" stroke="#963852" stroke-width="10" fill="none" stroke-linejoin="round"/>
    <path d="M158 103L196 62L232 102L263 97" stroke="#ffad74" stroke-width="5" fill="none" stroke-linejoin="round"/>
    <path d="M229 70V54H241V84L229 75" fill="#a44a54"/><rect x="226" y="51" width="18" height="6" rx="2" fill="#f8996c"/>
    <g class="pl-smoke" fill="#fff4ef" opacity=".62"><circle cx="237" cy="43" r="4"/><circle cx="243" cy="35" r="5"/><circle cx="250" cy="25" r="6"/></g>
    <path d="M187 137V118A9 9 0 0 1 205 118V137Z" fill="#377177" stroke="#946150" stroke-width="2"/>
    <circle cx="201" cy="125" r="1.5" fill="#ffd075"/>
    <path d="M184 137H208L211 142H181Z" fill="#fbcc93"/>
    <g stroke="#a7644a" stroke-width="2" fill="#fff49d"><circle cx="196" cy="94" r="7"/><rect x="170" y="111" width="12" height="14" rx="2"/><rect x="211" y="111" width="12" height="14" rx="2"/><rect x="236" y="108" width="12" height="14" rx="2"/></g>
    <path d="M190 94H202M196 88V100M176 111V125M217 111V125M242 108V122" stroke="#b77b50" stroke-width="1.5"/>
    <path d="M166 128H184M209 128H227" stroke="#a15750" stroke-width="4"/>`;
    stage.innerHTML = `<svg viewBox="0 0 400 254" aria-hidden="true">
    <defs>
        <radialGradient id="pl-rock" cx=".36" cy=".26" r=".8"><stop stop-color="#b08ed9"/><stop offset=".57" stop-color="#6860a0"/><stop offset="1" stop-color="#2a285f"/></radialGradient>
        <radialGradient id="pl-land" cx=".37" cy=".3" r=".71"><stop stop-color="#eff791"/><stop offset=".63" stop-color="#ace178"/><stop offset="1" stop-color="#4cba88"/></radialGradient>
        <linearGradient id="pl-water" x2="0" y2="1"><stop stop-color="#397fb9"/><stop offset=".72" stop-color="#4bd3d1"/><stop offset="1" stop-color="#c1fff0"/></linearGradient>
        <radialGradient id="pl-pine" cx=".32" cy=".2" r=".8"><stop stop-color="#c3ec77"/><stop offset=".54" stop-color="#4aca85"/><stop offset="1" stop-color="#167364"/></radialGradient>
        <radialGradient id="pl-peach" cx=".32" cy=".2" r=".8"><stop stop-color="#fff1ae"/><stop offset=".54" stop-color="#ff9985"/><stop offset="1" stop-color="#b94b73"/></radialGradient>
        <radialGradient id="pl-halo"><stop stop-color="#fff6a2" stop-opacity=".65"/><stop offset="1" stop-color="#ffe2a6" stop-opacity="0"/></radialGradient>
    </defs>
    ${Array.from({length:58},(_,i)=>`<circle cx="${(i*137+12)%400}" cy="${(i*71+i*i)%251}" r="${i%5===0?1.2:.6}" fill="#fff9db" opacity=".66"/>`).join('')}
    <circle cx="320" cy="50" r="67" fill="url(#pl-halo)"/>
    ${sky.phase==='night' ? '<path d="M329 24A26 26 0 1 0 346 60A24 24 0 0 1 329 24" fill="#fff2bd"/>' : '<circle cx="320" cy="50" r="23" fill="#fff5bf"/>'}
    <g fill="#ffefe9" opacity=".24"><path d="M-5 116Q63 140 90 118T219 133T406 91V136Q310 177 215 149T-5 147Z"/><path d="M-10 69Q50 120 152 61Q66 130-10 97Z"/></g>
    ${n>=60 ? '<g fill="#fff7c5" class="pl-stars"><path d="M42 69L88 31L127 45L172 24L195 48" fill="none" stroke="#fff5b5" opacity=".7"/>' + [[42,69],[88,31],[127,45],[172,24],[195,48],[352,116],[37,177],[267,41]].map(([x,y])=>`<path transform="translate(${x} ${y})" d="M0-8L2-2L7 0L2 2L0 8L-2 2L-7 0L-2-2Z"/>`).join('') + '</g>' : ''}
    ${sky.weather !== 'clear' ? '<g fill="#efefff" opacity=".55"><path d="M24 79q0-13 15-12q15-32 35-4q22-5 25 16Z"/><path d="M269 72q3-17 20-15q17-27 34 2q16-4 23 13Z"/></g>' : ''}
    <ellipse cx="200" cy="151" rx="185" ry="53" transform="rotate(-13 200 151)" stroke="#fff" opacity=".45" fill="none"/>
    <g class="pl-world">
    <path fill="url(#pl-rock)" d="M74 142Q89 239 202 238Q310 237 326 142Z"/>
    <path d="M93 169L136 202L158 228L176 185L225 237L266 187L285 205L313 163Z" fill="#938aca" opacity=".26"/>
    <path d="M101 183L122 207L139 184L151 225L159 206L187 233L205 203L242 231L256 211L275 213L301 182Z" fill="#6fd0b9" opacity=".18"/>
    <path d="M118 178Q125 217 132 185M154 191Q172 237 181 191M242 192Q253 228 269 181" fill="none" stroke="#53cc9d" stroke-width="2"/>
    <g fill="#ffecaf"><circle cx="125" cy="198" r="2"/><circle cx="163" cy="210" r="2.5"/><circle cx="254" cy="207" r="2"/></g>
    <ellipse cx="200" cy="148" rx="127" ry="49" fill="#37867d"/>
    <ellipse cx="200" cy="142" rx="127" ry="48" fill="url(#pl-land)"/>
    ${built.includes('house') ? '<path d="M196 139Q230 147 211 156T213 187" stroke="#f5d28c" stroke-width="11" fill="none"/>' : ''}
    ${n>=1 ? grove(139,132,1.16)+grove(107,145,.78,true)+grove(272,129,1.23)+grove(302,143,.8) : '<g transform="translate(200 149) scale(1.65)"><ellipse rx="15" ry="4" fill="#76b764"/><path d="M0 0v-18" stroke="#43764d" stroke-width="3"/><path d="M0-7Q-19-5-18-22Q0-22 0-7M0-13Q17-12 18-29Q0-29 0-13" fill="url(#pl-pine)"/></g>'}
    ${duoScenery(built)}
    ${built.includes('house') ? cottage : ''}
    ${meadow}
    ${n>=15 ? '<path d="M103 156Q120 145 148 150Q181 149 186 165Q180 179 138 172Q101 169 103 156" fill="url(#pl-water)" stroke="#ddffcd" stroke-width="2"/><path d="M116 158h19m18 6h20m-41 1h9" class="pl-stars" stroke="#e8ffff" stroke-linecap="round"/>' : ''}
    ${n>=30 ? '<g fill="#fff1df"><ellipse cx="252" cy="166" rx="17" ry="4" fill="#428d73"/><ellipse cx="252" cy="157" rx="12" ry="10"/><ellipse cx="248" cy="139" rx="4" ry="12"/><ellipse cx="257" cy="138" rx="4" ry="12"/><circle cx="252" cy="149" r="10"/><circle cx="249" cy="149" r="1.6" fill="#433248"/><circle cx="256" cy="149" r="1.6" fill="#433248"/><circle cx="252" cy="152" r="1.5" fill="#ff8394"/><path stroke="#ffb2be" stroke-width="3" stroke-linecap="round" d="M248 131v7m9-8v7"/></g>' : ''}
    </g>
    <path d="M21 193Q76 229 279 172Q391 139 377 111" stroke="#fff" stroke-width="1.5" opacity=".56" fill="none"/>
    <circle cx="84" cy="207" r="5" fill="#ffe493"/><circle cx="345" cy="146" r="3" fill="#ffefe4"/>
    </svg>`;
    showUpgrades(stage,built);
    return stage;
}
function planetRoom(built, sky) {
    const node = el('div', { className: 'pl-room' });
    node.innerHTML = `<svg viewBox="0 0 340 125" aria-hidden="true">
        <defs>
        <linearGradient id="pl-wall" x2=".28" y2="1"><stop stop-color="#efb390"/><stop offset=".58" stop-color="#ffe4b9"/><stop offset="1" stop-color="#cc8a79"/></linearGradient>
        <linearGradient id="pl-couch" x2="0" y2="1"><stop stop-color="#91dac2"/><stop offset="1" stop-color="#357e81"/></linearGradient>
        <linearGradient id="pl-glass" x2="0" y2="1"><stop stop-color="${sky.phase==='night'?'#373669':'#6fbfdd'}"/><stop offset="1" stop-color="${sky.phase==='night'?'#b990c0':'#ffe5ac'}"/></linearGradient>
        <pattern id="pl-paper" width="15" height="15" patternUnits="userSpaceOnUse"><path d="M7 4L10 8L7 12L4 8Z" fill="#ffedde" opacity=".3"/></pattern>
        <radialGradient id="pl-light"><stop stop-color="#fffbc2" stop-opacity=".95"/><stop offset="1" stop-color="#ffdf72" stop-opacity="0"/></radialGradient>
        </defs>
        <rect width="340" height="125" fill="url(#pl-wall)"/><rect width="340" height="90" fill="url(#pl-paper)"/>
        <path fill="#b5735d" d="M0 90H340V125H0Z"/>
        <path d="M0 87H340" stroke="#995459" stroke-width="6"/>
        <path d="M0 99H340M0 111H340M46 90L12 125M97 90L78 125M243 90L262 125M294 90L328 125" stroke="#874450" opacity=".55"/>
        <path d="M0 4Q60 46 117 4M224 4Q277 44 341 5" fill="none" stroke="#ad6653" stroke-width="1.5"/>
        ${[[13,12],[34,21],[56,25],[82,22],[106,12],[235,11],[256,20],[281,23],[306,20],[328,12]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="9" fill="url(#pl-light)"/><circle cx="${x}" cy="${y}" r="2.5" fill="#fffdcd"/>`).join('')}
        <path d="M116 6H222V64H116Z" fill="#a76965" opacity=".34"/>
        <rect x="128" y="9" width="84" height="51" rx="6" fill="url(#pl-glass)" stroke="#fff7db" stroke-width="5"/>
        <path d="M131 51Q145 38 165 47T209 40V57H131Z" fill="#456583"/>
        <path d="M114 5H138Q128 27 135 36L139 63H111L119 36Z M226 5H202Q212 27 205 36L201 63H229L221 36Z" fill="#cb6b61"/>
        <path d="M116 35H134M205 35H224" stroke="#ffe492" stroke-width="3"/>
        <circle cx="188" cy="26" r="9" fill="#ffe991"/><path d="M170 10V59M130 36H210" stroke="#fff7db" stroke-width="3"/>
        ${built.includes('rug') ? '<ellipse cx="170" cy="109" rx="100" ry="13" fill="#f4ba90" stroke="#ffe3a2" stroke-width="3"/>' : ''}
        ${built.includes('shelf') ? '<g transform="translate(0 8)"><path d="M25 34h63v6H25Z" fill="#875450"/><path d="M32 14h10v20H32Z" fill="#598786"/><path d="M44 10h8v24h-8Z" fill="#ca6552"/><path d="M56 15l8-2 6 19-8 2Z" fill="#926990"/></g>' : ''}
        ${built.includes('plant') ? '<path d="M45 76Q14 50 47 61Q64 26 58 67Q97 49 67 79Z" fill="#488566"/><path d="M40 74H72L66 98H46Z" fill="#ce6751"/>' : ''}
        ${built.includes('sofa') ? '<ellipse cx="170" cy="104" rx="81" ry="7" fill="#6c354a" opacity=".24"/><path d="M109 99v9m121-9v9" stroke="#80464b" stroke-width="6"/><rect x="106" y="58" width="128" height="43" rx="14" fill="#367777"/><rect x="97" y="76" width="146" height="27" rx="10" fill="url(#pl-couch)"/><path d="M114 82H226" stroke="#8ad2b9" stroke-width="9" stroke-linecap="round"/><rect x="125" y="61" width="22" height="20" rx="5" fill="#ffcc73" transform="rotate(-10 136 71)"/><rect x="196" y="62" width="23" height="20" rx="5" fill="#ff9688" transform="rotate(11 207 71)"/><path d="M165 60V79" stroke="#2b6264" stroke-width="2"/>' : ''}
        ${built.includes('lamp') ? '<circle cx="284" cy="42" r="55" fill="url(#pl-light)"/><path stroke="#745452" stroke-width="4" d="M284 47V99M272 99H296"/><path d="M272 22H296L305 49H263Z" fill="#fff6b2"/>' : ''}
    </svg>`;
    if (built.includes('lux')) {
        const svg = node.querySelector('svg');
        svg.insertAdjacentHTML('beforeend', '<g fill="#754169" stroke="#ffdb91" stroke-width="2"><rect x="99" y="51" width="142" height="47" rx="16"/><rect x="92" y="77" width="156" height="29" rx="11" fill="#b75b85"/><path d="M110 84H230M170 54V77M104 106V113M236 106V113"/><circle cx="134" cy="66" r="3" fill="#fff3ae"/><circle cx="206" cy="66" r="3" fill="#fff3ae"/></g>');
    }
    return node;
}

// Các món đã mua được vẽ từ khóa cố định. Mỗi cặp giữ nguyên các nâng cấp cũ.
function duoScenery(built) {
    const has = key => built.includes(key);
    const turret = (x,y,scale) => `<g transform="translate(${x} ${y}) scale(${scale})">
        <rect x="-11" y="-31" width="22" height="32" rx="2" fill="#f5c7b3" stroke="#925886" stroke-width="2"/>
        <path d="M-15-30L0-56L15-30Z" fill="#895ec7" stroke="#653e89" stroke-width="2"/>
        <path d="M0-54V-67L14-63L0-59" fill="#ffada2" stroke="#fdae63"/>
        <rect x="-4" y="-24" width="8" height="13" rx="4" fill="#fff4ac"/></g>`;
    return (has('castle') ? '<g class="duo-castle">'+turret(60,108,.73)+turret(42,110,.47)+turret(79,110,.5)+
        '<path d="M13 114Q15 102 29 104Q36 93 51 103Q65 92 75 104Q94 97 101 114Z" fill="#fff0fc"/></g>' : '')+
        (has('villa') ? '<rect x="174" y="60" width="43" height="33" fill="#fff0c2"/><path d="M164 61L193 38L225 61Z" fill="#cc5366" stroke="#ffbc74" stroke-width="4"/><path d="M181 65h9v10h-9ZM201 65h9v10h-9Z" fill="#ffcd54" stroke="#9a5d50"/>' : '')+
        (has('lantern') ? '<path d="M141 89Q200 20 268 86" fill="none" stroke="#ffdf9b" stroke-width="1.6" stroke-dasharray="2 3"/><g fill="#ffcf6e"><circle cx="153" cy="78" r="4"/><circle cx="173" cy="64" r="4"/><circle cx="230" cy="62" r="4"/><circle cx="259" cy="77" r="4"/></g>' : '');
}
function showUpgrades(stage,built) {
    if (built.includes('galaxy')) stage.classList.add('duo-galaxy');
    if (built.includes('sakura')) stage.classList.add('duo-sakura');
    if (built.includes('fountain')) stage.querySelector('.pl-world').insertAdjacentHTML('beforeend',
        '<g transform="translate(279 158)"><ellipse rx="17" ry="5" fill="#effaff"/><ellipse rx="14" ry="3" fill="#50cdea"/><path d="M0 0V-15M-9-15Q0-7 9-15" fill="none" stroke="#d0ebff" stroke-width="4"/><path class="pl-stars" d="M0-14Q-7-35-14-9M0-14Q6-35 14-9M0-14V-31" stroke="#f3ffff" stroke-width="2" fill="none"/></g>');
}
function companionPortrait(id, bond) {
    const wrap = el('div', { className:'duo-buddy' });
    if (id !== 'dragon') {
        wrap.innerHTML = petSvg(id==='fox'?'fox':'panda', id==='fox'?'tuyet':'hong', Math.min(9, 4+Math.floor(bond/7)), 'happy', id==='fox'?{sprout:true}:{bow:'hong'});
    } else {
        wrap.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true">
        <ellipse cx="61" cy="106" rx="41" ry="7" fill="#40235e" opacity=".22"/>
        <path d="M39 82Q9 47 4 94Q14 82 22 97L39 91M78 82Q112 47 116 94Q103 80 98 98L78 91Z" fill="#a493ff" stroke="#7656a7" stroke-width="3"/>
        <ellipse cx="60" cy="84" rx="29" ry="23" fill="#43cba9"/><ellipse cx="60" cy="90" rx="17" ry="16" fill="#ffe7ad"/>
        <path d="M28 33Q13 27 17 10L39 25M92 33Q107 27 103 10L81 25M46 23L60 4L73 24" fill="#ffc95d" stroke="#ed9850" stroke-width="3"/>
        <rect x="16" y="21" width="88" height="61" rx="30" fill="#63dfc0" stroke="#269988" stroke-width="3"/>
        <g fill="#372947"><circle cx="39" cy="49" r="8"/><circle cx="81" cy="49" r="8"/></g>
        <g fill="white"><circle cx="37" cy="47" r="3"/><circle cx="79" cy="47" r="3"/></g>
        <path d="M52 63Q60 75 68 63" fill="#fc819d" stroke="#683755" stroke-width="2"/>
        <path d="M25 62h11m48 0h11" stroke="#ffabab" stroke-width="6" stroke-linecap="round"/>
        </svg>`;
    }
    return wrap;
}
let planetPane = 'today';
function rewardPanels(p, helpers) {
    const { title, label, row, action } = helpers;
    const r = p.rewards;
    const money = n => n.toLocaleString('vi-VN');
    const button = (text,fn,disabled=false) => el('button',{type:'button',className:'pl-button',onclick:fn,disabled},text);
    const menu = el('div',{className:'duo-menu'}, ...[['today','Hôm nay'],['bank','Heo đất'],['home','Nhà & bé']].map(([key,text])=>{
        const b = button(text,()=>{planetPane=key;renderCheckin();$('checkinPage').scrollTop=0;});
        b.setAttribute('aria-pressed', String(planetPane===key));
        return b;
    }));
    const col = (...nodes) => el('div',{className:'ck-col pl-col'},...nodes);
    if (planetPane === 'bank') {
        const cards = r.funds.map((f,i) => {
            const left=f.price-f.mine-f.theirs;
            const send=(kind,amount)=>{
                if (!socket.connected) return toast('Chờ kết nối lại nhé','error');
                socket.emit('planetAction',{action:kind,id:f.id,amount,before:f.mine,remaining:left});
            };
            const give=()=>{
                const max=Math.min(left,p.coins);
                const raw=prompt('Góp cho '+f.name+' · tối đa '+money(max)+' xu. Đủ tiền sẽ tự mua.',String(Math.min(50,max)));
                if (raw===null) return;
                const amount=Number(raw);
                if (!Number.isSafeInteger(amount)||amount<=0||amount>max) return toast('Nhập số xu nguyên từ 1 đến '+money(max),'error');
                if (amount===left && !confirm('Góp '+money(amount)+' xu và mua ngay '+f.name+' cho hai bạn?')) return;
                send('fund',amount);
            };
            const take=()=>{ if(confirm('Rút '+money(f.mine)+' xu của bạn khỏi mục tiêu này?')) send('refund'); };
            return card('pl-card duo-goal'+(f.owned?' owned':''),
                row(title(['🛋️','⛲','🐼','🏡','🌸','🐉','🏰','🌌'][i]+' '+f.name),el('b',{},money(f.price)+' xu')),
                el('progress',{max:f.price,value:f.mine+f.theirs}),
                label('Bạn góp '+money(f.mine)+' · '+p.partner+' góp '+money(f.theirs)),
                f.owned ? el('strong',{className:'pl-owned'},'✓ Đã mở khóa') :
                    row('Còn '+money(left),f.mine?button('Rút',take):null,button('Góp xu',give,!p.coins)));
        });
        return [menu,card('pl-card',row(title('🐷 Heo đất chung'),el('strong',{},money(p.coins)+' xu trong ví')),
            label('Góp riêng từng món. Bạn chỉ rút được phần của mình trước khi đủ giá. Đủ xu, cả hai sở hữu món đó ngay.')),
            el('div',{className:'duo-goals'},...cards)];
    }
    if (planetPane === 'home') {
        const companions = r.companions.map(c=>card('pl-card duo-friend',companionPortrait(c.id,c.bond),
            title(c.name),label('♥ '+c.bond+' thân thiết · mỗi người chơi 1 lần/ngày'),
            action(c.played?'Mai chơi tiếp':'Chơi với bé','companion',c.id,c.played)));
        return [menu,...companions];
    }
    const mark=(done,text)=>el('span',{className:done?'lit':''},text);
    const claim=card('pl-card duo-claim',row(title('🪙 Thưởng đang chờ'),el('strong',{},money(r.pending)+' xu/người')),
        action(r.pending?'Nhận cho cả hai':'Đã nhận hết','task',null,!r.pending),
        label('Xu chưa nhận được giữ sang ngày sau. Mốc ngày tính từ 0 giờ Việt Nam.'));
    const listen=card('pl-card',row(title('🎧 Nghe cùng nhau'),r.minutes+' phút'),
        el('progress',{max:120,value:Math.min(120,r.minutes)}),
        el('div',{className:'pl-marks'},...r.listen.map(([m,n])=>mark(r.minutes>=m,(r.minutes>=m?'✓ ':'')+m+'′ +'+n))),
        label('Mỗi người tối đa 50 xu/ngày. Mỗi mốc chỉ nhận một lần.'));
    const tasks=card('pl-card',title('Nhiệm vụ đôi · 65 xu'),
        ...r.tasks.map(([id,name,value,n,target])=>row(name,el('b',{className:r.done.includes(id)?'pl-owned':''},
            (r.done.includes(id)?'✓':n+'/'+target)+' · +'+value))),
        label('Chăm bé thật hoặc chơi với bé trên hành tinh. Hoàn thành một ván cùng nhau hoặc đoán đúng hình người kia vẽ.'));
    const chain=card('pl-card',row(title('🔥 Chuỗi nghe chung'),r.streak+' ngày'),
        label((r.today?'✓ Đã giữ chuỗi. ':'')+'Cả hai điểm danh và nghe chung 5 phút để nhận thêm 5 xu mỗi ngày. Mỗi mốc chuỗi thưởng một lần.'),
        ...r.streakTable.map(([n,v,item])=>row((r.milestones.includes(n)?'✓ ':'')+n+' ngày',
            (v?'+'+v+' xu':'')+(item==='lantern'?' + Đèn sao':item==='fox'?'Cáo Sao':''))));
    const chest=card('pl-card duo-chest',title('🎁 Rương chung miễn phí'),
        r.chest?el('b',{},r.chest.name+' · đã cộng '+r.chest.coins+' xu/người'):
        action(r.minutes>=30?'Mở rương cho cả hai':'Nghe thêm '+(30-r.minutes)+' phút','chest',null,r.minutes<30),
        label('Một rương chung mỗi ngày. Mở trước 0 giờ để nhận trực tiếp vào hai ví.'),
        ...r.odds.map(([name,pct,a,b])=>row(name+' · '+pct+'%',a+'–'+b+' xu')));
    return [menu,claim,col(listen,tasks),col(chest,chain)];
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
                'Ghép đôi lâu dài với ' + c.name + '? Sau khi xác nhận, chỉ Admin mới có thể gỡ ghép đôi.'))),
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
    if (!p.rewards) return [hero,label('Đang đồng bộ phần thưởng…')];
    const panels = rewardPanels(p,{ title, label, row, action });
    if (planetPane === 'bank') return panels;
    if (planetPane === 'today') {
        panels[2].prepend(hero);
        return panels;
    }
    const home = p.built.includes('house');
    const house = card('pl-card', row(title('Nhà chung'), el('strong', {}, '🪙 ' + p.coins + ' xu')),
        home ? planetRoom(p.built, sky) : label(p.energy >= 5
            ? 'Đã mở khóa nhà gỗ. Hai bạn có thể xây miễn phí ngay bây giờ.'
            : 'Nghe chung thêm ' + (5 - p.energy) + ' phút để mở khóa nhà gỗ.'),
        ...p.items.filter(([id]) => home ? id !== 'house' && !(id==='sofa' && p.built.includes('lux')) : id === 'house').map(([id, name, price]) =>
            row(name, p.built.includes(id) ? el('span', { className: 'pl-owned' }, '✓ Đã đặt') :
                action(price ? price + ' xu' : 'Xây miễn phí', 'buy', id, p.energy < 5 || p.coins < price,
                    price ? 'Mua ' + name + ' cho nhà chung bằng ' + price + ' xu của bạn?' : ''))));
    const remaining = until => Math.max(0, Math.ceil((until - p.time) / 60000));
    const trip = p.trip;
    const pets = card('pl-card', title('Chuyến đi của bé'), label('Mỗi chuyến 30 phút, mỗi người +5 xu và đôi khi có bánh. Đã nhận '+p.rewards.trips+'/3 chuyến hôm nay.'),
        ...(trip ? [row(trip.name, remaining(trip.until) ? label('Còn ' + remaining(trip.until) + ' phút') : action('Mở quà', 'return'))]
            : p.pets.length ? p.pets.map(pet => row(pet.name, action('Đi chơi', 'go', pet.id, p.rewards.trips>=3))) :
                [el('button', { className: 'pl-button', type: 'button', onclick: () => setCkTab('shop') }, 'Đến Shop nhận nuôi bé')]));
    const f = p.flower;
    const flower = card('pl-card', title('Vườn hoa hiếm'),
        label('Gieo hạt ngẫu nhiên, chờ 1 giờ rồi hái tặng ' + p.partner + '.'),
        !f ? action('Gieo hạt · 5 xu', 'plant', null, p.coins < 5, 'Dùng 5 xu để gieo hạt hoa hiếm?') :
            row('🌷 ' + f.name, f.picked ? action('Tặng hoa', 'gift') : remaining(f.until) ?
                label('Còn ' + remaining(f.until) + ' phút') : action('Hái hoa', 'pick')),
        p.received ? label('💐 Đã nhận ' + p.received.count + ' bông từ ' + p.partner + ' · Gần nhất là ' + p.received.name) : null);
    const col = (...nodes) => el('div', { className: 'ck-col pl-col' }, ...nodes);
    return [panels[0], col(house,flower), col(pets,...panels.slice(1))];
}
