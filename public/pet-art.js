// Hình tự vẽ, không lấy từ nhân vật có sẵn.
// Vẽ chó / mèo / thỏ / hamster / cáo / chim cánh cụt / gấu trúc ngồi, capybara đứng 4 chân nhìn nghiêng, đồ cho bé và chậu hoa bằng SVG. Chỉ dùng số liệu cố định trong file, không có dữ liệu người dùng.
(function () {
    const PALETTES = {
        dog: {
            vang: { fur: "#e8b46b", dark: "#b9803f", light: "#fbe6c2", label: "Vàng" },
            nau: { fur: "#9a6440", dark: "#6b4026", light: "#d9b08c", label: "Nâu" },
            trang: { fur: "#f4efe6", dark: "#cdbfa8", light: "#ffffff", label: "Trắng" }
        },
        cat: {
            cam: { fur: "#f2a54a", dark: "#c9772a", light: "#fde3bf", label: "Cam" },
            xam: { fur: "#a3a9b3", dark: "#757c88", light: "#e6e8ec", label: "Xám" },
            den: { fur: "#3d3d48", dark: "#24242c", light: "#6d6d7a", label: "Đen" }
        },
        rabbit: {
            trang: { fur: "#f7f3ee", dark: "#cfc3b6", light: "#ffffff", label: "Trắng" },
            xam: { fur: "#b9b4af", dark: "#8a847e", light: "#ebe7e3", label: "Xám" },
            nau: { fur: "#c69c6d", dark: "#956a40", light: "#efdcc4", label: "Nâu" }
        },
        hamster: {
            vang: { fur: "#f0b867", dark: "#c98a3c", light: "#fff3df", label: "Vàng" },
            trang: { fur: "#f6f1ea", dark: "#d6c8b6", light: "#ffffff", label: "Trắng" },
            xam: { fur: "#b6b0ab", dark: "#86807a", light: "#f0ede9", label: "Xám" }
        },
        fox: {
            cam: { fur: "#ef8a3c", dark: "#3d2a22", light: "#fff4e6", label: "Cam" },
            tuyet: { fur: "#eef2f6", dark: "#9aa6b4", light: "#ffffff", label: "Tuyết" },
            bac: { fur: "#8f96a3", dark: "#3e434c", light: "#eceef2", label: "Bạc" }
        },
        penguin: {
            den: { fur: "#2f3440", dark: "#1c1f27", light: "#ffffff", label: "Đen" },
            xanh: { fur: "#4f86c6", dark: "#2f5f97", light: "#ffffff", label: "Xanh" },
            hong: { fur: "#e98bb0", dark: "#c0628a", light: "#ffffff", label: "Hồng" }
        },
        panda: {
            den: { fur: "#f8f7f4", dark: "#2f2f38", light: "#ffffff", label: "Đen trắng" },
            nau: { fur: "#f8f4ee", dark: "#7a5236", light: "#ffffff", label: "Nâu" },
            hong: { fur: "#fff8fa", dark: "#e07aa3", light: "#ffffff", label: "Hồng" }
        },
        capybara: {
            nau: { fur: "#c98b55", dark: "#8f5a33", light: "#efc699", label: "Nâu" },
            cafe: { fur: "#a07a62", dark: "#6c4f3e", light: "#d2b29c", label: "Cà phê" },
            vang: { fur: "#e0b072", dark: "#a8793f", light: "#f8dcae", label: "Vàng" }
        }
    };
    const INK = "#3a2a35";
    const SCALE = [0.56, 0.66, 0.78, 0.89, 1];      // từ cấp 5 trở lên giữ cỡ trưởng thành, thêm đồ trang trí

    // Viền mềm: màu lông pha chút nâu hồng, không dùng viền đen
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const mix = (a, b, k) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * k).toString(16).padStart(2, "0")).join("")}`;
    const isDark = hex => rgb(hex).reduce((s, v) => s + v, 0) < 240;
    const lineOf = hex => (isDark(hex) ? mix(hex, "#000000", 0.35) : mix(hex, "#7a4436", 0.42));

    // ---------- Khuôn mặt chung: mắt to đặt thấp, cách xa nhau, má hồng ----------
    const EYE = { l: 75, r: 125, y: 99 };
    const HEAD = "M100 46 C135 46 154 69 154 95 C154 121 132 133 100 133 C68 133 46 121 46 95 C46 69 65 46 100 46 Z";
    const shine = `<ellipse cx="78" cy="61" rx="15" ry="6.5" transform="rotate(-24 78 61)" fill="#fff" opacity=".32"/>`;
    const blush = `<path d="M55 114l-2 3m7-3-2 3m87-3-2 3m-3-3-2 3" stroke="#f27680" stroke-width="1.4" stroke-linecap="round" opacity=".52"/><ellipse cx="62" cy="115" rx="14" ry="8" fill="#ff8fab" opacity=".5"/><ellipse cx="138" cy="115" rx="14" ry="8" fill="#ff8fab" opacity=".5"/>`;

    function eyes(mood, { gold = false, ring = "", lid = INK } = {}) {
        const both = fn => fn(EYE.l) + fn(EYE.r);
        const y = EYE.y;
        if (mood === "sleepy") return `<g class="p-eyes">${both(x => `<path d="M${x - 9} ${y} q9 7 18 0" stroke="${lid}" stroke-width="4" fill="none" stroke-linecap="round"/>`)}</g>`;
        const open = both(x => (ring ? `<ellipse cx="${x}" cy="${y}" rx="11.5" ry="13" fill="${ring}"/>` : "")
            + `<ellipse cx="${x}" cy="${y}" rx="9.5" ry="11" fill="${gold ? "#fbd34d" : INK}"/>`
            + (gold ? `<ellipse cx="${x}" cy="${y}" rx="5.5" ry="8.5" fill="${INK}"/>` : `<ellipse cx="${x}" cy="${y + 5}" rx="6" ry="4.2" fill="#a0654f" opacity=".6"/>`)
            + `<circle cx="${x - 3}" cy="${y - 4}" r="4" fill="#fff"/><circle cx="${x + 3.5}" cy="${y + 4}" r="1.9" fill="#fff" opacity=".95"/>`
            + (mood === "happy" ? `<circle cx="${x + 4}" cy="${y - 5}" r="1.4" fill="#fff"/>` : ""));
        const sad = mood === "sad"
            ? `<path d="M64 84 l14 -5 M136 84 l-14 -5" stroke="${lid}" stroke-width="3" stroke-linecap="round"/><path d="M66 110 q-5 8 0 11 q5 -3 0 -11 Z" fill="#7cc6f5"/>` : "";
        return `<g class="p-eyes">${open}</g>${sad}`;
    }

    // Miệng nhỏ nằm sát mũi
    function mouth(mood, y = 112) {
        const w = `<path d="M91 ${y} q4.5 5.5 9 0 q4.5 5.5 9 0" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
        if (mood === "happy") return `<path d="M93.5 ${y + 2.5} q6.5 14 13 0 q-3.5 1.5 -6.5 -2 q-3 3.5 -6.5 2 Z" fill="#c2415d"/><path d="M96.5 ${y + 7} q3.5 -2.5 7 0 q-3.5 4 -7 0 Z" fill="#ff9db5"/>${w}`;
        if (mood === "sad") return `<path d="M93 ${y + 5} q7 -7 14 0" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
        if (mood === "hungry") return `<ellipse cx="100" cy="${y + 4}" rx="4.5" ry="5.5" fill="#c2415d"/><ellipse cx="100" cy="${y + 7}" rx="2.8" ry="2.2" fill="#ff9db5"/>`;
        return w;
    }

    // Thân ngồi nhỏ xíu, bụng sáng, hai tay chụm trước ngực
    const sit = (c, line, { wide = 0, feet = c.fur, paws = c.fur, toes = true } = {}) => `
<path d="M100 118 C${126 + wide} 118 ${139 + wide} 142 ${137 + wide} 162 C${135 + wide} 180 120 185 100 185 C80 185 ${65 - wide} 180 ${63 - wide} 162 C${61 - wide} 142 ${74 - wide} 118 100 118 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.6"/>
<ellipse cx="100" cy="162" rx="${22 + wide}" ry="20" fill="${c.light}"/>
${[80, 120].map(x => `<ellipse cx="${x}" cy="181" rx="13" ry="7.5" fill="${feet}" stroke="${line}" stroke-width="2.4"/>`
        + (toes ? `<path d="M${x - 4} 180 v4 M${x + 4} 180 v4" stroke="${isDark(feet) ? "#ffffff" : line}" stroke-width="1.7" stroke-linecap="round" opacity=".6"/>` : "")).join("")}
${[[87, 14], [113, -14]].map(([x, a]) => `<ellipse cx="${x}" cy="149" rx="7.5" ry="9.5" transform="rotate(${a} ${x} 149)" fill="${paws}" stroke="${line}" stroke-width="2.2"/>`).join("")}`;
    const head = (c, line) => `<path d="${HEAD}" fill="${c.fur}" stroke="${line}" stroke-width="2.8"/>`;

    function dog(c, mood, extra) {
        const line = lineOf(c.fur), ear = lineOf(c.dark);
        const flop = `<path d="M66 54 C46 46 28 62 28 88 C28 108 38 118 48 112 C58 106 56 84 70 68 Z" fill="${c.dark}" stroke="${ear}" stroke-width="2.6" stroke-linejoin="round"/>`;
        return `
<path class="p-tail" d="M130 164 C150 162 162 146 154 132 C149 124 139 130 144 138" stroke="${line}" stroke-width="15" fill="none" stroke-linecap="round"/>
<path class="p-tail" d="M130 164 C150 162 162 146 154 132 C149 124 139 130 144 138" stroke="${c.fur}" stroke-width="10" fill="none" stroke-linecap="round"/>
${sit(c, line)}
<g class="p-head">
  ${head(c, line)}
  <path d="M100 48 C107 62 108 80 118 96 C132 108 126 129 100 130 C74 129 68 108 82 96 C92 80 93 62 100 48 Z" fill="${c.light}"/>
  ${shine}${blush}
  ${flop}<g transform="translate(200 0) scale(-1 1)">${flop}</g>
  <ellipse cx="78" cy="79" rx="5.5" ry="3.5" fill="${c.light}"/><ellipse cx="122" cy="79" rx="5.5" ry="3.5" fill="${c.light}"/>
  ${eyes(mood)}
  ${mouth(mood, 113)}
  <path d="M92 104 Q100 100 108 104 Q107 112 100 112 Q93 112 92 104 Z" fill="${INK}"/><ellipse cx="97.5" cy="105" rx="2.6" ry="1.4" fill="#fff" opacity=".7"/>
  ${extra}
</g>`;
    }

    function rabbit(c, mood, extra) {
        const line = lineOf(c.fur);
        const ear = `<path d="M70 62 C56 40 54 6 70 4 C86 3 94 32 93 58 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.8" stroke-linejoin="round"/><path d="M75 54 C66 38 64 15 71 14 C79 14 85 34 86 53 Z" fill="#ffb3c7"/>`;
        return `
<circle class="p-puff" cx="136" cy="166" r="12" fill="${c.light}" stroke="${line}" stroke-width="2.4"/>
${sit(c, line)}
<g class="p-head">
  <g class="p-ears">${ear}<g transform="translate(200 0) scale(-1 1)">${ear}</g></g>
  ${head(c, line)}
  ${shine}${blush}
  <path d="M91 49 Q93 60 98 62 Q98 55 101 50 Q103 58 108 60 Q109 54 108 48 Z" fill="${c.light}" stroke="${line}" stroke-width="1.8" stroke-linejoin="round"/>
  <ellipse cx="92" cy="115" rx="11" ry="9" fill="${c.light}"/><ellipse cx="108" cy="115" rx="11" ry="9" fill="${c.light}"/>
  ${eyes(mood)}
  ${mood === "happy" || mood === "ok" ? `<path d="M96 116 h8 v6 q-4 3 -8 0 Z" fill="#fff" stroke="${line}" stroke-width="1.3"/><path d="M100 116 v7" stroke="${line}" stroke-width="1.2"/>` : ""}
  ${mouth(mood === "happy" ? "ok" : mood, 113)}
  <path d="M95 105 q5 -3 10 0 q-1 6 -5 6 q-4 0 -5 -6 Z" fill="#f47c9d"/>
  ${extra}
</g>`;
    }

    // ---------- Đồ cho bé ----------
    const WEAR_COLORS = { hong: "#f472b6", do: "#ef4444", xanh: "#3b82f6", vang: "#fbbf24", tim: "#a78bfa", la: "#34d399" };
    // Chỗ đặt đồ trên đầu theo từng loài
    const SPOTS = {
        dog: { hatY: 53, bow: [66, 58] },
        cat: { hatY: 53, bow: [66, 60] },
        rabbit: { hatY: 53, bow: [70, 60] },
        hamster: { hatY: 53, bow: [68, 58] },
        fox: { hatY: 53, bow: [68, 60] },
        penguin: { hatY: 53, bow: [68, 58] },
        panda: { hatY: 53, bow: [70, 56] },
        capybara: { hatY: 80, bow: [136, 84] }     // dáng nghiêng: mũ dời sang phải bằng translate
    };

    function hat(kind) {
        const y = SPOTS[kind].hatY;
        return `<g transform="rotate(-8 100 ${y})">
  <path d="M85 ${y} L100 ${y - 40} L115 ${y} Z" fill="#a78bfa"/>
  <path d="M89 ${y - 10} L111 ${y - 10} M93 ${y - 22} L107 ${y - 22}" stroke="#fde68a" stroke-width="4" stroke-linecap="round"/>
  <path d="M83 ${y} q17 6 34 0" stroke="#7c3aed" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="100" cy="${y - 41}" r="5.5" fill="#f472b6"/>
</g>`;
    }

    function glasses() {
        return `<g fill="rgba(255,255,255,0.18)" stroke="#3b2f2f" stroke-width="3">
  <circle cx="75" cy="99" r="16"/><circle cx="125" cy="99" r="16"/>
  <path d="M91 97 q9 -5 18 0 M59 96 L49 91 M141 96 L151 91" fill="none" stroke-linecap="round"/>
</g>`;
    }

    function bow(kind, color) {
        const [x, y] = SPOTS[kind].bow;
        const c = WEAR_COLORS[color] || WEAR_COLORS.hong;
        return `<g transform="rotate(-18 ${x} ${y})">
  <path d="M${x} ${y} L${x - 15} ${y - 10} Q${x - 18} ${y} ${x - 15} ${y + 10} Z" fill="${c}"/>
  <path d="M${x} ${y} L${x + 15} ${y - 10} Q${x + 18} ${y} ${x + 15} ${y + 10} Z" fill="${c}"/>
  <path d="M${x - 11} ${y - 5} L${x - 4} ${y} M${x + 11} ${y - 5} L${x + 4} ${y}" stroke="#fff" stroke-width="1.6" opacity=".45" stroke-linecap="round"/>
  <circle cx="${x}" cy="${y}" r="5" fill="${c}" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>
</g>`;
    }

    function collar(color) {
        const c = WEAR_COLORS[color] || WEAR_COLORS.do;
        return `<path d="M73 131 Q100 147 127 131" stroke="${c}" stroke-width="7" fill="none" stroke-linecap="round"/>
<circle cx="100" cy="143" r="6" fill="#fbbf24" stroke="#d97706" stroke-width="1.3"/>
<path d="M96.5 144.5 h7" stroke="#b45309" stroke-width="1.4" stroke-linecap="round"/>`;
    }

    function cat(c, mood, extra) {
        const line = lineOf(c.fur), black = isDark(c.fur);
        const stripe = black ? c.light : c.dark;
        const ear = `<path d="M51 82 C48 62 50 42 55 33 C58 29 62 30 66 33 C75 39 84 46 90 53 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.8" stroke-linejoin="round"/><path d="M58 66 C56 55 57 46 60 42 C66 45 72 50 77 55 Z" fill="#ffb3c7"/>`;
        const tail = "M130 168 C158 168 168 146 156 128 C150 118 160 108 166 114";
        return `
<g class="p-tail"><path d="${tail}" stroke="${line}" stroke-width="15" fill="none" stroke-linecap="round"/><path d="${tail}" stroke="${c.fur}" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M155 122 C154 113 161 109 166 114" stroke="${c.light}" stroke-width="9" fill="none" stroke-linecap="round"/></g>
${sit(c, line, { feet: c.light, paws: c.light })}
<g class="p-head">
  ${ear}<g transform="translate(200 0) scale(-1 1)">${ear}</g>
  ${head(c, line)}
  ${shine}
  <path d="M89 50 q0 8 3 13 M100 48 v17 M111 50 q0 8 -3 13" stroke="${stripe}" stroke-width="4.5" stroke-linecap="round" fill="none" opacity=".75"/>
  <path d="M48 98 q6 0 9 2 M152 98 q-6 0 -9 2" stroke="${stripe}" stroke-width="3.6" stroke-linecap="round" fill="none" opacity=".6"/>
  <ellipse cx="91" cy="115" rx="12" ry="9.5" fill="${c.light}"/><ellipse cx="109" cy="115" rx="12" ry="9.5" fill="${c.light}"/>
  ${blush}
  <path d="M54 110 l-15 -3 M54 118 l-14 3 M146 110 l15 -3 M146 118 l14 3" stroke="${black ? "#b9b9c6" : line}" stroke-width="1.8" stroke-linecap="round"/>
  ${eyes(mood, { gold: black, lid: black ? "#f6e27a" : INK })}
  ${mouth(mood, 113)}
  <path d="M95 106 q5 -3 10 0 q-1 5.5 -5 5.5 q-4 0 -5 -5.5 Z" fill="#f47c9d"/>
  ${extra}
</g>`;
    }

    function hamster(c, mood, extra) {
        const line = lineOf(c.fur);
        const ear = `<circle cx="62" cy="56" r="14" fill="${c.fur}" stroke="${line}" stroke-width="2.8"/><circle cx="63" cy="57" r="7.5" fill="#ffb3c7"/>`;
        return `
${sit(c, line, { wide: 10, feet: "#ffb3c7", paws: c.fur, toes: false })}
<path d="M100 137 C109 144 110 156 100 162 C90 156 91 144 100 137 Z" fill="#5b4636"/><path d="M100 141 v16 M95.5 146 v9 M104.5 146 v9" stroke="#fff3df" stroke-width="1.7" stroke-linecap="round"/>
<g class="p-head">
  ${ear}<g transform="translate(200 0) scale(-1 1)">${ear}</g>
  <path d="M100 46 C132 46 150 66 154 90 C161 108 154 130 132 131 C118 135 82 135 68 131 C46 130 39 108 46 90 C50 66 68 46 100 46 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.8"/>
  <path d="M100 84 C108 98 122 104 148 104 C154 118 146 128 131 128 C118 132 82 132 69 128 C54 128 46 118 52 104 C78 104 92 98 100 84 Z" fill="${c.light}"/>
  <path d="M100 48 C106 56 105 68 100 76 C95 68 94 56 100 48 Z" fill="${c.dark}" opacity=".6"/>
  ${shine}${blush}
  ${eyes(mood)}
  ${mouth(mood, 113)}
  <ellipse cx="100" cy="108" rx="4.6" ry="3.4" fill="#f47c9d"/>
  ${extra}
</g>`;
    }

    function fox(c, mood, extra) {
        const line = lineOf(c.fur);
        const ear = `<path d="M50 84 C44 60 46 36 52 24 C54 20 59 20 62 23 C74 33 84 42 91 53 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.8" stroke-linejoin="round"/><path d="M47.5 45 C48.5 36 50 29 52.5 25 C54.5 21.5 58.5 21.5 61.5 24 C66 28 70 32 74 36 Z" fill="${c.dark}"/><path d="M57 66 C55 56 56 50 58 47 C65 48 71 51 77 56 Z" fill="${c.light}"/>`;
        return `
<g class="p-tail"><path d="M128 174 C160 184 186 160 178 128 C175 114 164 104 154 104 C158 122 146 134 134 146 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.8" stroke-linejoin="round"/><path d="M178 130 C175 114 164 104 154 104 C156 112 155 119 151 125 C158 122 160 130 166 127 C169 134 174 130 178 130 Z" fill="${c.light}"/></g>
${sit(c, line, { feet: c.dark, paws: c.dark })}
<g class="p-head">
  ${ear}<g transform="translate(200 0) scale(-1 1)">${ear}</g>
  ${head(c, line)}
  <path d="M49 100 C66 86 84 90 100 108 C116 90 134 86 151 100 C150 120 130 130 100 130 C70 130 50 120 49 100 Z" fill="${c.light}"/>
  ${shine}${blush}
  ${eyes(mood)}
  ${mouth(mood, 114)}
  <path d="M93 106 Q100 102 107 106 Q106 113 100 113 Q94 113 93 106 Z" fill="${INK}"/><ellipse cx="98" cy="107" rx="2.3" ry="1.3" fill="#fff" opacity=".7"/>
  ${extra}
</g>`;
    }

    function penguin(c, mood, extra) {
        const line = lineOf(c.fur);
        const flipper = `<path d="M70 132 C52 136 42 152 45 164 C54 166 66 160 72 152 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.6" stroke-linejoin="round"/>`;
        return `
${[82, 118].map(x => `<ellipse cx="${x}" cy="184" rx="14" ry="6" fill="#fbab3c" stroke="#d97f1c" stroke-width="2.2"/>`).join("")}
${flipper}<g transform="translate(200 0) scale(-1 1)">${flipper}</g>
<path d="M100 116 C128 116 142 142 139 162 C137 179 121 184 100 184 C79 184 63 179 61 162 C58 142 72 116 100 116 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.6"/>
<path d="M100 124 C121 124 130 144 128 160 C126 175 114 180 100 180 C86 180 74 175 72 160 C70 144 79 124 100 124 Z" fill="${c.light}"/>
<g class="p-head">
  <path d="M100 50 C94 42 96 34 102 32 C101 38 106 38 110 35 C111 42 108 48 104 50 Z" fill="${c.fur}" stroke="${line}" stroke-width="2.2" stroke-linejoin="round"/>
  ${head(c, line)}
  <path d="M100 82 C108 66 138 68 145 92 C149 116 128 129 100 129 C72 129 51 116 55 92 C62 68 92 66 100 82 Z" fill="${c.light}"/>
  ${shine}${blush}
  ${eyes(mood)}
  ${mood === "happy" || mood === "hungry" ? `<path d="M93 113 q7 13 14 0 Z" fill="#c2415d"/>` : ""}
  <path d="M89 109 Q100 98 111 109 Q100 118 89 109 Z" fill="#fbab3c" stroke="#d97f1c" stroke-width="1.8" stroke-linejoin="round"/>
  ${mood === "sad" ? `<path d="M94 122 q6 -5 12 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` : ""}
  ${extra}
</g>`;
    }

    function panda(c, mood, extra) {
        const line = lineOf(c.fur), dark = lineOf(c.dark);
        const ear = `<circle cx="61" cy="54" r="16" fill="${c.dark}" stroke="${dark}" stroke-width="2.6"/><circle cx="62" cy="56" r="7.5" fill="#fff" opacity=".16"/>`;
        const patch = `<path d="M84 84 C92 92 88 110 76 116 C64 120 55 112 59 100 C62 88 74 78 84 84 Z" fill="${c.dark}"/>`;
        return `
${sit(c, line, { feet: c.dark, paws: c.dark })}
<g class="p-head">
  ${ear}<g transform="translate(200 0) scale(-1 1)">${ear}</g>
  ${head(c, line)}
  ${shine}
  ${patch}<g transform="translate(200 0) scale(-1 1)">${patch}</g>
  <ellipse cx="58" cy="121" rx="8" ry="4.5" fill="#ff8fab" opacity=".6"/><ellipse cx="142" cy="121" rx="8" ry="4.5" fill="#ff8fab" opacity=".6"/>
  ${eyes(mood, { ring: "#ffffff", lid: "#ffffff" })}
  ${mouth(mood, 114)}
  <path d="M93 107 Q100 103 107 107 Q106 113 100 113 Q94 113 93 107 Z" fill="${INK}"/><ellipse cx="98" cy="108" rx="2.3" ry="1.2" fill="#fff" opacity=".7"/>
  ${extra}
</g>`;
    }

    // Capybara nhìn nghiêng quay sang phải, theo dáng thật: thân hạt đậu liền một khối với đầu,
    // mông cao tròn, đầu to vuông nhô ra trước, mõm sẫm, mắt chấm nhỏ nằm cao, tai cục tròn, chân ngắn.
    // Màu phẳng ấm; khối 3D chỉ bằng một vệt sáng trên lưng và bóng mờ dưới bụng, cắt gọn trong dáng bé.
    // Chân chia 2 nhóm so le (p-leg-a / p-leg-b) để CSS cho bước đi khi bé di chuyển.
    const CAPY_SHAPE = "M44 170 C22 160 20 120 44 100 C62 84 96 80 122 88 C134 82 160 80 172 90 C184 98 186 124 178 134 C172 142 156 142 146 138 C142 150 138 160 130 168 C110 176 66 178 44 170 Z";
    function capybara(c, mood, wear, level) {
        const line = lineOf(c.fur);
        // Chân kiểu dễ thương: cục tròn mập ngắn ló ra dưới bụng, đáy bè, có 2 vạch ngón
        const leg = (x, cls, far) => `<g class="p-leg ${cls}">`
            + `<path d="M${x} 156 h20 v16 c0 7 -4 10 -10 10 c-6 0 -10 -3 -10 -10 Z" fill="${far ? c.dark : c.fur}" stroke="${line}" stroke-width="2.4"/>`
            + (far ? "" : `<path d="M${x + 7} 177 v4 M${x + 13} 177 v4" stroke="${c.dark}" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>`)
            + `</g>`;
        let eye;
        if (mood === "ok" || mood === "sleepy") eye = `<path d="M149 100 q5 3 10 0" stroke="${INK}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
        else eye = `<g class="p-eyes"><ellipse cx="153" cy="102" rx="6.5" ry="7.5" fill="${INK}"/><ellipse cx="153" cy="106" rx="4" ry="2.6" fill="#a0654f" opacity=".6"/><circle cx="151" cy="99" r="2.7" fill="#fff"/><circle cx="155.5" cy="104.5" r="1.3" fill="#fff"/></g>`
            + (mood === "sad" ? `<path d="M146 93 l11 -4" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M152 108 q-3 6 0 9 q3 -3 0 -9 Z" fill="#7cc6f5"/>` : "");
        const mouthPath = mood === "happy" ? `<path d="M168 130 q5 5 10 0" stroke="${INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
            : mood === "hungry" ? `<ellipse cx="173" cy="132" rx="3.6" ry="4" fill="${INK}"/>`
            : mood === "sad" ? `<path d="M168 134 q5 -4 10 0" stroke="${INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
            : `<path d="M169 131 q4 2 8 0" stroke="${INK}" stroke-width="2" fill="none" stroke-linecap="round"/>`;

        // Đồ cho bé theo dáng nghiêng; không đội mũ thì đội trái cam
        const orange = `<g class="capy-orange"><circle cx="150" cy="74" r="11" fill="#fb923c"/><path d="M143 70 q2 -4 6 -4" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".6"/>`
            + `<path d="M150 63 q5 -7 11 -4 q-5 4 -11 4 Z" fill="#4ade80"/></g>`;
        const sideHead = wear.phones ? sidePhones(wear.phones) : headwear(wear) && `<g transform="translate(90 53) scale(0.62)">${headwear(wear)}</g>`;
        const onHead = (wear.hat ? `<g transform="translate(50 6)">${hat("capybara")}</g>` : sideHead ? sideHead : level >= 7 ? `<g transform="translate(50 6)">${crown("capybara")}</g>` : orange)
            + (wear.glasses ? `<g fill="rgba(255,255,255,0.25)" stroke="#3b2f2f" stroke-width="2.6"><circle cx="154" cy="100" r="9"/><path d="M145 98 L134 93" fill="none" stroke-linecap="round"/></g>` : "")
            + (wear.hearts ? `<g fill="${tint(wear.hearts)}" fill-opacity=".3" stroke="${tint(wear.hearts)}" stroke-width="3.2" stroke-linejoin="round"><path d="${heart(154, 101, 11)}"/><path d="M143 98 L133 93" fill="none" stroke-linecap="round"/></g>` : "")
            + (wear.bow ? bow("capybara", wear.bow) : "");
        const collarArt = (wear.cape ? sideCape(wear.cape) : "") + (wear.scarf ? sideScarf(wear.scarf) : wear.bowtie ? `<g transform="translate(58 24) scale(0.78)">${bowtie(wear.bowtie)}</g>` : wear.collar ? `<path d="M138 88 C128 106 128 130 136 148" stroke="${WEAR_COLORS[wear.collar] || WEAR_COLORS.do}" stroke-width="6" fill="none" stroke-linecap="round"/>`
            + `<circle cx="132" cy="142" r="5.5" fill="#fbbf24" stroke="#d97706" stroke-width="1.2"/><path d="M129 143.5 h6" stroke="#b45309" stroke-width="1.3" stroke-linecap="round"/>` : "");

        return `<defs><clipPath id="capyClip"><path d="${CAPY_SHAPE}"/></clipPath></defs>
${leg(66, "p-leg-b", true)}${leg(98, "p-leg-a", true)}${leg(48, "p-leg-a", false)}${leg(112, "p-leg-b", false)}
<path d="${CAPY_SHAPE}" fill="${c.fur}" stroke="${line}" stroke-width="2.8"/>
<g clip-path="url(#capyClip)">
  <ellipse cx="90" cy="182" rx="80" ry="22" fill="${c.dark}" opacity=".3"/>
  <ellipse cx="96" cy="160" rx="40" ry="9" fill="${c.light}" opacity=".35"/>
  <ellipse cx="80" cy="92" rx="46" ry="10" transform="rotate(-6 80 92)" fill="${c.light}" opacity=".55"/>
  <path d="M164 86 C182 94 188 124 178 136 C170 144 158 142 150 140 C162 126 166 104 164 86 Z" fill="${c.dark}" opacity=".45"/>
</g>
<ellipse cx="130" cy="88" rx="7" ry="6" fill="${c.dark}"/><ellipse cx="131" cy="89" rx="3.5" ry="2.8" fill="#000" opacity=".2"/>
${collarArt}
<g class="capy-face">
  <ellipse cx="178" cy="106" rx="2" ry="3.2" fill="${INK}" opacity=".85"/>
  ${eye}
  ${mouthPath}
  <ellipse cx="150" cy="119" rx="8" ry="5" fill="#ff8fab" opacity=".6"/>
  ${onHead}
</g>`;
    }

    // ---------- Phụ kiện thêm: vẽ quanh đầu nhìn thẳng (tâm x = 100, đỉnh đầu y = 46) ----------
    const tint = color => WEAR_COLORS[color] || WEAR_COLORS.hong;
    const edge = hex => mix(hex, "#3a1f3a", 0.38);
    const heart = (x, y, r) => `M${x} ${y + r} C${x - r * 1.7} ${y - r * 0.1} ${x - r * 0.9} ${y - r * 1.3} ${x} ${y - r * 0.45} C${x + r * 0.9} ${y - r * 1.3} ${x + r * 1.7} ${y - r * 0.1} ${x} ${y + r} Z`;
    const petals = (x, y, r, fill) => Array.from({ length: 5 }, (_, i) => {
        const a = Math.PI * (i / 2.5 - 0.5);
        return `<circle cx="${(x + Math.cos(a) * r).toFixed(1)}" cy="${(y + Math.sin(a) * r).toFixed(1)}" r="${(r * 0.72).toFixed(1)}" fill="${fill}"/>`;
    }).join("") + `<circle cx="${x}" cy="${y}" r="${(r * 0.6).toFixed(1)}" fill="#fde047"/>`;

    const HEADWEAR = {
        beret(color) {
            const c = tint(color);
            return `<path d="M105 30 q1 -8 7 -9" stroke="${edge(c)}" stroke-width="4.5" fill="none" stroke-linecap="round"/>
<path d="M65 60 C50 44 78 26 108 27 C138 28 150 48 135 60 C116 50 84 50 65 60 Z" fill="${c}" stroke="${edge(c)}" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M76 42 q10 -8 24 -8" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".4"/>`;
        },
        santa: () => `<path d="M66 56 C68 28 98 8 126 19 C143 26 151 40 153 56 C145 47 138 45 130 47 L135 57 Z" fill="#ef4444" stroke="#a82336" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M82 36 q12 -13 30 -11" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".35"/>
<path d="M65 59 Q100 44 135 59" stroke="#c9d3e2" stroke-width="17" fill="none" stroke-linecap="round"/><path d="M65 59 Q100 44 135 59" stroke="#fff" stroke-width="13" fill="none" stroke-linecap="round"/>
<circle cx="154" cy="60" r="9" fill="#fff" stroke="#c9d3e2" stroke-width="2"/>`,
        berry: () => `<path d="M58 66 C54 38 78 22 100 22 C122 22 146 38 142 66 C122 50 78 50 58 66 Z" fill="#fb5571" stroke="#b92d4a" stroke-width="2.6" stroke-linejoin="round"/>
${[[76, 43], [92, 36], [110, 37], [126, 45], [70, 54], [132, 56], [101, 46]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.7" ry="2.7" fill="#fde68a"/>`).join("")}
<path d="M100 29 C92 33 82 31 77 25 C84 23 88 20 92 18 C95 17 98 17 100 14 C102 17 105 17 108 18 C112 20 116 23 123 25 C118 31 108 33 100 29 Z" fill="#4ade80" stroke="#23935a" stroke-width="2.2" stroke-linejoin="round"/>
<path d="M100 17 q0 -7 5 -9" stroke="#23935a" stroke-width="3.6" fill="none" stroke-linecap="round"/>`,
        wreath: () => `<path d="M58 70 Q100 32 142 70" stroke="#3fae6a" stroke-width="5" fill="none" stroke-linecap="round"/>
${[[68, 56, -40], [89, 45, -15], [111, 45, 15], [132, 56, 40]].map(([x, y, a]) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="3.6" transform="rotate(${a} ${x} ${y})" fill="#6ee79a"/>`).join("")}
${petals(60, 68, 6, "#fda4c4")}${petals(78, 54, 6.5, "#ffffff")}${petals(100, 49, 8, "#f9a8d4")}${petals(122, 54, 6.5, "#c4b5fd")}${petals(140, 68, 6, "#ffffff")}`,
        sprout: () => `<path d="M100 48 C101 40 99 34 100 28" stroke="#2f9e5b" stroke-width="4.5" fill="none" stroke-linecap="round"/>
<path d="M100 29 C90 31 77 25 75 12 C90 9 100 17 100 29 Z" fill="#6ee787" stroke="#2f9e5b" stroke-width="2.2" stroke-linejoin="round"/><path d="M100 29 C110 31 123 25 125 12 C110 9 100 17 100 29 Z" fill="#86efac" stroke="#2f9e5b" stroke-width="2.2" stroke-linejoin="round"/>
<path d="M82 17 q9 3 14 9 M118 17 q-9 3 -14 9" stroke="#2f9e5b" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".6"/>`,
        phones(color) {
            const c = tint(color);
            const cup = x => `<rect x="${x - 10}" y="78" width="20" height="33" rx="10" fill="${c}" stroke="${edge(c)}" stroke-width="2.6"/><path d="${heart(x, 94, 5)}" fill="#fff" opacity=".85"/>`;
            return `<path d="M46 84 C44 26 156 26 154 84" stroke="${edge(c)}" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M46 84 C44 26 156 26 154 84" stroke="${c}" stroke-width="6.5" fill="none" stroke-linecap="round"/>${cup(45)}${cup(155)}`;
        }
    };
    const headwear = wear => {
        const slot = Object.keys(HEADWEAR).find(k => wear[k]);
        return slot ? HEADWEAR[slot](wear[slot]) : "";
    };
    function heartGlasses(color) {
        const c = tint(color);
        return `<g fill="${c}" fill-opacity=".3" stroke="${c}" stroke-width="4" stroke-linejoin="round"><path d="${heart(75, 98, 17)}"/><path d="${heart(125, 98, 17)}"/><path d="M93 93 q7 -4 14 0" fill="none" stroke-linecap="round"/></g>`;
    }
    function scarf(color) {
        const c = tint(color), e = edge(c);
        return `<path d="M112 138 L121 164 Q114 168 105 165 L102 140 Z" fill="${c}" stroke="${e}" stroke-width="2.4" stroke-linejoin="round"/><path d="M105 157 l14 -2" stroke="#fff" stroke-width="3.4" opacity=".7"/>
<path d="M71 132 Q100 149 129 132" stroke="${e}" stroke-width="15" fill="none" stroke-linecap="round"/><path d="M71 132 Q100 149 129 132" stroke="${c}" stroke-width="10.5" fill="none" stroke-linecap="round"/>
<path d="M83 134 l-3 8 M100 137 v8 M117 134 l3 8" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>`;
    }
    function bowtie(color) {
        const c = tint(color), e = edge(c);
        return `<path d="M100 141 C92 133 84 131 80 133 C78 138 78 145 80 150 C85 151 93 149 100 141 C107 149 115 151 120 150 C122 145 122 138 120 133 C116 131 108 133 100 141 Z" fill="${c}" stroke="${e}" stroke-width="2.4" stroke-linejoin="round"/><circle cx="100" cy="141" r="5" fill="${c}" stroke="${e}" stroke-width="2.2"/><circle cx="86" cy="139" r="1.5" fill="#fff"/><circle cx="114" cy="139" r="1.5" fill="#fff"/><circle cx="87" cy="145" r="1.5" fill="#fff"/><circle cx="113" cy="145" r="1.5" fill="#fff"/>`;
    }
    // Đồ của capybara nhìn nghiêng
    const sidePhones = color => {
        const c = tint(color), e = edge(c);
        return `<path d="M132 96 C126 66 162 60 168 84" stroke="${e}" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M132 96 C126 66 162 60 168 84" stroke="${c}" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="122" y="84" width="19" height="25" rx="9.5" fill="${c}" stroke="${e}" stroke-width="2.4"/><path d="${heart(131.5, 96, 4.5)}" fill="#fff" opacity=".85"/>`;
    };
    const sideScarf = color => {
        const c = tint(color), e = edge(c), d = "M138 88 C128 106 128 130 137 146";
        return `<path d="M128 134 L118 158 Q126 164 136 160 L139 138 Z" fill="${c}" stroke="${e}" stroke-width="2.4" stroke-linejoin="round"/><path d="M121 152 l15 3" stroke="#fff" stroke-width="3.2" opacity=".7"/><path d="${d}" stroke="${e}" stroke-width="15" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${c}" stroke-width="10.5" fill="none" stroke-linecap="round"/><path d="M129 102 l9 2 M126 118 l9 0 M128 134 l9 -3" stroke="#fff" stroke-width="2.8" stroke-linecap="round" opacity=".7"/>`;
    };
    const sideCape = color => `<path d="M134 88 C104 76 60 80 42 100 C26 118 22 142 26 160 Q38 166 50 160 Q64 168 78 161 Q92 167 104 158 C116 146 128 118 134 88 Z" fill="${tint(color)}" stroke="${edge(tint(color))}" stroke-width="2.6" stroke-linejoin="round"/><path d="M58 96 q22 -11 46 -8" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" opacity=".35"/>`;
    // Bóng bay: x, y là tâm quả bóng; tx, ty là chỗ buộc dây
    function balloon(color, x, y, tx, ty) {
        const c = tint(color), e = edge(c);
        return `<path d="M${x} ${y + 22} C${x - 6} ${y + 50} ${tx - 24} ${ty - 28} ${tx} ${ty}" stroke="#94a3b8" stroke-width="1.8" fill="none"/>
<path d="${heart(x, y, 20)}" fill="${c}" stroke="${e}" stroke-width="2.4" stroke-linejoin="round"/><path d="M${x - 4} ${y + 24} L${x} ${y + 19} L${x + 4} ${y + 24} Z" fill="${c}" stroke="${e}" stroke-width="1.6" stroke-linejoin="round"/><ellipse cx="${x - 9}" cy="${y - 8}" rx="4.5" ry="3" transform="rotate(-35 ${x - 9} ${y - 8})" fill="#fff" opacity=".6"/>`;
    }
    const cape = color => `<path d="M74 124 C54 140 42 166 38 184 Q52 192 68 187 Q84 194 100 189 Q116 194 132 187 Q148 192 162 184 C158 166 146 140 126 124 Z" fill="${tint(color)}" stroke="${edge(tint(color))}" stroke-width="2.6" stroke-linejoin="round"/>`;
    const capeTie = color => `<path d="M76 132 Q100 146 124 132" stroke="${edge(tint(color))}" stroke-width="5" fill="none" stroke-linecap="round"/>${star(100, 140, 8)}`;

    // ---------- Chậu hoa: stage 0 hạt, 1 mầm, 2 nụ, 3 nở ----------
    const FLOWER_COLORS = {
        daisy: { petal: "#ffffff", edge: "#e5e7eb", core: "#facc15" },
        sunflower: { petal: "#fbbf24", edge: "#f59e0b", core: "#7c4a1e" },
        tulip: { petal: "#f43f5e", edge: "#be123c", core: "#fda4af" },
        rose: { petal: "#e11d48", edge: "#9f1239", core: "#fb7185" },
        lotus: { petal: "#f9a8d4", edge: "#db2777", core: "#fde68a" }
    };
    const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((360 / n) * i)).join("");

    function bloom(kind, f) {
        if (kind === "daisy") {
            return ring(12, a => `<ellipse cx="60" cy="30" rx="5" ry="14" transform="rotate(${a} 60 44)" fill="${f.petal}" stroke="${f.edge}" stroke-width="1"/>`)
                + `<circle cx="60" cy="44" r="8" fill="${f.core}"/>`;
        }
        if (kind === "sunflower") {
            return ring(16, a => `<ellipse cx="60" cy="24" rx="6" ry="15" transform="rotate(${a} 60 44)" fill="${f.petal}" stroke="${f.edge}" stroke-width="1"/>`)
                + `<circle cx="60" cy="44" r="13" fill="${f.core}"/>`
                + ring(8, a => `<circle cx="60" cy="38" r="1.6" transform="rotate(${a} 60 44)" fill="#4a2a10"/>`);
        }
        if (kind === "tulip") {
            return `<path d="M42 30 Q40 58 60 62 Q80 58 78 30 L70 40 L60 26 L50 40 Z" fill="${f.petal}" stroke="${f.edge}" stroke-width="1.5"/>`
                + `<path d="M52 40 Q60 56 68 40" stroke="${f.core}" stroke-width="2" fill="none" opacity=".7"/>`;
        }
        if (kind === "rose") {
            return `<circle cx="60" cy="44" r="18" fill="${f.petal}" stroke="${f.edge}" stroke-width="1.5"/>`
                + `<path d="M60 44 m-11 0 a11 11 0 1 1 11 11 M60 44 m-6 -1 a6 6 0 1 1 6 6 M60 44 m-2 0 a2 2 0 1 1 2 2" stroke="${f.edge}" stroke-width="2" fill="none" stroke-linecap="round"/>`
                + `<path d="M43 52 Q36 60 46 62 Q54 60 52 54 Z M77 52 Q84 60 74 62 Q66 60 68 54 Z" fill="${f.core}" opacity=".8"/>`;
        }
        // lotus
        return ring(8, a => `<path d="M60 44 Q52 28 60 14 Q68 28 60 44 Z" transform="rotate(${a} 60 44)" fill="${f.petal}" stroke="${f.edge}" stroke-width="1"/>`)
            + `<circle cx="60" cy="44" r="6" fill="${f.core}"/>`;
    }

    // Gói hạt giống cho Shop: gói giấy màu theo loại hoa, giữa gói in hình bông hoa đó, có vài hạt rơi ra
    const PACKET_BG = { daisy: "#a7d8f0", sunflower: "#86c66b", tulip: "#fde68a", rose: "#fbcfe8", lotus: "#a5e8d8" };
    window.seedPacketSvg = kind => {
        const f = FLOWER_COLORS[kind] || FLOWER_COLORS.daisy;
        const bg = PACKET_BG[kind] || "#e5e7eb";
        const zig = Array.from({ length: 8 }, (_, i) => `L${28 + i * 8 + 4} ${i % 2 ? 22 : 16}`).join(" ");
        return `<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<ellipse cx="62" cy="132" rx="38" ry="5" fill="#000" opacity=".15"/>
<path d="M28 22 ${zig} L92 22 L96 122 Q60 128 24 122 Z" fill="${bg}" stroke="#00000022" stroke-width="1.5"/>
<path d="M28 22 ${zig} L92 22 L92 30 L28 30 Z" fill="#fff" opacity=".35"/>
<rect x="30" y="36" width="60" height="68" rx="12" fill="#fff" opacity=".5"/>
<g transform="translate(60 70) scale(0.95) translate(-60 -44)">${bloom(kind, f)}</g>
<rect x="38" y="109" width="44" height="6" rx="3" fill="#ffffff" opacity=".7"/>
<path d="M30 30 L32 118" stroke="#fff" stroke-width="3" opacity=".35" stroke-linecap="round"/>
<ellipse cx="100" cy="126" rx="3" ry="2" fill="#8b5a2b"/><ellipse cx="108" cy="122" rx="2.6" ry="1.8" fill="#8b5a2b"/><ellipse cx="104" cy="131" rx="2.4" ry="1.7" fill="#8b5a2b"/>
</svg>`;
    };

    window.flowerSvg = (kind, stage) => {
        const f = FLOWER_COLORS[kind] || FLOWER_COLORS.daisy;
        const water = kind === "lotus";
        const pot = water
            ? `<path d="M18 104 L102 104 L94 134 L26 134 Z" fill="#7dd3fc"/><ellipse cx="60" cy="104" rx="42" ry="7" fill="#38bdf8"/><ellipse cx="44" cy="104" rx="14" ry="4" fill="#4ade80"/>`
            : `<path d="M24 104 L96 104 L88 134 L32 134 Z" fill="#c2703d"/><rect x="20" y="98" width="80" height="10" rx="3" fill="#d9894f"/><ellipse cx="60" cy="100" rx="36" ry="4" fill="#5b3a29"/>`;
        let plant = "";
        if (stage === 0) {
            plant = `<ellipse cx="60" cy="98" rx="5" ry="3.5" fill="#8b5a2b"/>`;
        } else {
            const top = stage === 1 ? 80 : 50;
            plant = `<path d="M60 100 L60 ${top}" stroke="#22a34a" stroke-width="4" stroke-linecap="round"/>`
                + `<path d="M60 ${stage === 1 ? 88 : 80} Q44 ${stage === 1 ? 80 : 70} 40 ${stage === 1 ? 84 : 76} Q50 ${stage === 1 ? 92 : 84} 60 ${stage === 1 ? 90 : 82} Z" fill="#4ade80"/>`
                + `<path d="M60 ${stage === 1 ? 84 : 72} Q76 ${stage === 1 ? 76 : 62} 80 ${stage === 1 ? 80 : 68} Q70 ${stage === 1 ? 88 : 76} 60 ${stage === 1 ? 86 : 74} Z" fill="#4ade80"/>`;
            if (stage === 2) plant += `<ellipse cx="60" cy="44" rx="8" ry="12" fill="${f.petal}" stroke="${f.edge}" stroke-width="1.5"/><path d="M52 50 Q60 60 68 50 L60 56 Z" fill="#22a34a"/>`;
            if (stage === 3) plant += `<g class="f-bloom">${bloom(kind, f)}</g>`;
        }
        return `<svg viewBox="0 0 120 140" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${plant}${pot}</svg>`;
    };

    // ---------- Ngoại hình theo cấp ----------
    const spark = (x, y, r, fill) => `<path class="p-spark" d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z" fill="${fill}"/>`;
    const star = (x, y, r) => {
        const pts = Array.from({ length: 10 }, (_, i) => {
            const a = Math.PI * (i / 5 - 0.5), d = i % 2 ? r * 0.48 : r;
            return `${(x + Math.cos(a) * d).toFixed(1)},${(y + Math.sin(a) * d).toFixed(1)}`;
        }).join(" ");
        return `<polygon class="p-spark" points="${pts}" fill="#fbbf24" stroke="#f59e0b" stroke-width="1.5" stroke-linejoin="round"/>`;
    };
    function crown(kind) {
        const y = SPOTS[kind].hatY + 2;
        return `<path d="M78 ${y} L74 ${y - 25} L88 ${y - 13} L100 ${y - 31} L112 ${y - 13} L126 ${y - 25} L122 ${y} Q100 ${y + 7} 78 ${y} Z" fill="#fbbf24" stroke="#d97706" stroke-width="2" stroke-linejoin="round"/>`
            + `<circle cx="74" cy="${y - 26}" r="3.5" fill="#fde68a"/><circle cx="100" cy="${y - 32}" r="4" fill="#fde68a"/><circle cx="126" cy="${y - 26}" r="3.5" fill="#fde68a"/>`
            + `<circle cx="100" cy="${y - 6}" r="4.5" fill="#ec4899"/><circle cx="86" cy="${y - 6}" r="3" fill="#60a5fa"/><circle cx="114" cy="${y - 6}" r="3" fill="#60a5fa"/>`;
    }
    const wing = gold => `<path d="M74 144 C52 98 22 82 4 90 C4 108 12 118 22 122 C14 128 18 140 32 144 C32 154 54 160 74 152 Z" fill="${gold ? "#fff3c4" : "#ffffff"}" stroke="${gold ? "#f5c542" : "#bcd3f5"}" stroke-width="2.5" stroke-linejoin="round"/>`
        + `<path d="M24 121 C40 124 52 132 60 142 M34 143 C46 143 54 146 62 149" stroke="${gold ? "#f5c542" : "#bcd3f5"}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
    const wings = gold => `<g class="p-wing">${wing(gold)}</g><g transform="translate(200 0) scale(-1 1)"><g class="p-wing">${wing(gold)}</g></g>`;
    const pacifier = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="7.5" fill="#7dd3fc" stroke="#38a3d8" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="4" fill="#fff"/><path d="M${x - 5} ${y + 6} a5 5 0 0 0 10 0" stroke="#f9a8d4" stroke-width="3" fill="none"/>`;
    const aura = `<g class="p-aura"><circle cx="100" cy="104" r="94" fill="#fbbf24" opacity=".12"/><circle cx="100" cy="104" r="78" fill="#fde68a" opacity=".16"/><circle cx="100" cy="104" r="60" fill="#fff7d6" opacity=".2"/></g>`;
    function around(level) {
        if (level === 5) return spark(28, 62, 10, "#fde68a") + spark(174, 50, 12, "#f9a8d4") + spark(182, 108, 7, "#c4b5fd");
        if (level >= 6) return star(24, 58, 11) + star(178, 46, 12) + star(186, 100, 7) + spark(16, 92, 7, "#f9a8d4") + spark(154, 22, 8, "#fde68a");
        return "";
    }

    window.PET_COLORS = PALETTES;
    window.WEAR_COLORS = WEAR_COLORS;
    // wear: { bow: 'hong', hat: true, glasses: true, collar: 'do' }
    // Tách mã màu từng SVG vì một bé có thể xuất hiện ở nhiều vị trí.
    let portraitId = 0;
    function paintFur(art, palette) {
        const prefix = 'fur' + (++portraitId);
        let defs = '';
        for (const [key, base] of Object.entries({ coat: palette.fur, shade: palette.dark, cream: palette.light })) {
            const id = prefix + key;
            const light = mix(base, '#fff5da', isDark(base) ? .17 : .39);
            const shadow = mix(base, '#864068', isDark(base) ? .09 : .22);
            defs += `<radialGradient id="${id}" cx=".34" cy=".2" r=".84"><stop stop-color="${light}"/><stop offset=".62" stop-color="${base}"/><stop offset="1" stop-color="${shadow}"/></radialGradient>`;
            art = art.replaceAll('fill="' + base + '"', 'fill="url(#' + id + ')"');
        }
        defs += `<radialGradient id="${prefix}pink"><stop stop-color="#ff7790" stop-opacity=".82"/><stop offset="1" stop-color="#ff9aab" stop-opacity="0"/></radialGradient>
        <linearGradient id="${prefix}iris" x2="0" y2="1"><stop stop-color="#261d37"/><stop offset=".55" stop-color="#462e3e"/><stop offset="1" stop-color="#995c4e"/></linearGradient>`;
        art = art.replaceAll('fill="#ff8fab" opacity=".5"', 'fill="url(#' + prefix + 'pink)"')
            .replaceAll('ry="11" fill="' + INK + '"', 'ry="11" fill="url(#' + prefix + 'iris)"');
        return '<defs>' + defs + '</defs>' + art;
    }
    window.petSvg = (kind, color, level = 4, mood = "ok", wear = {}) => {
        if (!PALETTES[kind]) kind = "dog";
        const palette = PALETTES[kind];
        const key = Object.hasOwn(palette, color) ? color : Object.keys(palette)[0];
        const c = palette[key];
        const s = SCALE[Math.max(0, Math.min(SCALE.length - 1, level))];
        let art;
        if (kind === "capybara") {
            art = capybara(c, mood, wear, level);       // dáng nghiêng tự đặt đồ cho bé
            if (level >= 8) art += `<g transform="translate(22 -34)"><g class="p-wing">${wing(level >= 9)}</g></g>`;
            if (level === 0 && mood !== "hungry") art += pacifier(176, 130);
            if (wear.balloon) art += balloon(wear.balloon, 36, 40, 74, 90);
        } else {
            // Đồ trên đầu nằm trong nhóm đầu để nghiêng theo đầu; vòng cổ nằm ngoài
            const onHead = (wear.glasses ? glasses() : "") + (wear.hearts ? heartGlasses(wear.hearts) : "") + (wear.hat ? hat(kind) : headwear(wear) || (level >= 7 ? crown(kind) : ""))
                + (level === 0 && mood !== "hungry" ? pacifier(100, 116) : "") + (wear.bow ? bow(kind, wear.bow) : "");
            const draw = { dog, cat, rabbit, hamster, fox, penguin, panda }[kind];
            art = draw(c, mood, onHead);
            // Bé nhỏ thì đầu to hơn thân (nhóm đầu luôn vẽ sau cùng nên đóng thêm một thẻ là đủ)
            const big = [1.2, 1.13, 1.06][level];
            if (big) art = art.replace('<g class="p-head">', `<g transform="translate(${100 - 100 * big} ${130 - 130 * big}) scale(${big})"><g class="p-head">`) + "</g>";
            const neck = wear.collar ? collar(wear.collar) : wear.scarf ? scarf(wear.scarf) : wear.bowtie ? bowtie(wear.bowtie) : "";
            art = (level >= 8 ? wings(level >= 9) : "") + (wear.cape ? cape(wear.cape) : "") + art + (wear.cape && !neck ? capeTie(wear.cape) : "") + neck
                + (wear.balloon ? balloon(wear.balloon, 24, 44, 86, 148) : "");
        }
        // Bé nhìn nghiêng có class "pet-side" để phòng nhạc lật hình theo hướng đi
        return `<svg ${kind === "capybara" ? `class="pet-side" ` : ""}viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<ellipse cx="100" cy="188" rx="${54 * s}" ry="${8 * s}" fill="#000" opacity=".18"/>${level >= 9 ? aura : ""}${around(level)}
<g class="p-body" transform="translate(${100 - 100 * s} ${190 - 190 * s}) scale(${s})">${paintFur(art, c)}</g></svg>`;
    };
})();
