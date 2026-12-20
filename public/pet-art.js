// Vẽ chó / mèo / thỏ / hamster / cáo / chim cánh cụt / gấu trúc ngồi, đồ cho bé và chậu hoa bằng SVG. Chỉ dùng số liệu cố định trong file, không có dữ liệu người dùng.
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
        }
    };
    const INK = "#2b2430";
    const SCALE = [0.72, 0.86, 1];

    function eyes(mood, cat, c) {
        const ink = cat && c.fur === "#3d3d48" ? "#f6e27a" : INK;       // mèo đen mắt vàng
        if (mood === "happy") {
            return `<path d="M77 92 q7 -9 14 0 M109 92 q7 -9 14 0" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
        }
        const r = cat ? 7.5 : 6.5;
        const pupils = `<circle cx="84" cy="90" r="${r}" fill="${ink}"/><circle cx="116" cy="90" r="${r}" fill="${ink}"/>`
            + (cat && ink !== INK ? `<ellipse cx="84" cy="90" rx="2.2" ry="5.5" fill="${INK}"/><ellipse cx="116" cy="90" rx="2.2" ry="5.5" fill="${INK}"/>` : "")
            + `<circle cx="86.5" cy="87" r="2.4" fill="#fff"/><circle cx="118.5" cy="87" r="2.4" fill="#fff"/>`;
        if (mood === "sad") {
            return pupils + `<path d="M74 78 l14 -5 M126 78 l-14 -5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
                + `<path d="M80 100 q-3 6 0 9 q3 -3 0 -9 Z" fill="#7cc6f5"/>`;
        }
        return pupils;
    }

    function mouth(mood, cat) {
        const y = cat ? 110 : 112;
        if (mood === "happy") {
            const tongue = cat ? "" : `<path d="M95 ${y + 3} q5 12 10 0 Z" fill="#ff7d9a"/>`;
            return `<path d="M90 ${y} q5 6 10 0 q5 6 10 0" stroke="${INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>` + tongue;
        }
        if (mood === "sad") return `<path d="M92 ${y + 5} q8 -7 16 0" stroke="${INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`;
        if (mood === "hungry") return `<ellipse cx="100" cy="${y + 3}" rx="5" ry="6" fill="${INK}"/><ellipse cx="100" cy="${y + 6}" rx="3" ry="2.5" fill="#ff7d9a"/>`;
        return `<path d="M92 ${y} q4 5 8 0 q4 5 8 0" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
    }

    function dog(c, mood, extra) {
        return `
<path class="p-tail" d="M132 160 C150 152 160 136 158 118" stroke="${c.fur}" stroke-width="13" fill="none" stroke-linecap="round"/>
<ellipse cx="100" cy="150" rx="42" ry="34" fill="${c.fur}"/>
<ellipse cx="100" cy="158" rx="24" ry="22" fill="${c.light}"/>
<ellipse cx="83" cy="180" rx="12" ry="7.5" fill="${c.fur}"/><ellipse cx="117" cy="180" rx="12" ry="7.5" fill="${c.fur}"/>
<path d="M79 182 v-4 M85 182 v-4 M113 182 v-4 M119 182 v-4" stroke="${c.dark}" stroke-width="1.6" stroke-linecap="round"/>
<g class="p-head">
  <ellipse cx="62" cy="88" rx="13" ry="27" transform="rotate(18 62 88)" fill="${c.dark}"/>
  <ellipse cx="138" cy="88" rx="13" ry="27" transform="rotate(-18 138 88)" fill="${c.dark}"/>
  <circle cx="100" cy="92" r="40" fill="${c.fur}"/>
  <ellipse cx="100" cy="66" rx="9" ry="6" fill="${c.light}" opacity=".7"/>
  <ellipse cx="100" cy="108" rx="21" ry="16" fill="${c.light}"/>
  <ellipse cx="100" cy="101" rx="7.5" ry="5.5" fill="${INK}"/>
  <ellipse cx="98" cy="99.5" rx="2.2" ry="1.4" fill="#fff" opacity=".7"/>
  ${eyes(mood, false, c)}
  ${mouth(mood, false)}
  <ellipse cx="73" cy="106" rx="7" ry="4" fill="#ff9db5" opacity=".55"/><ellipse cx="127" cy="106" rx="7" ry="4" fill="#ff9db5" opacity=".55"/>
  ${extra}
</g>`;
    }

    function rabbit(c, mood, extra) {
        const teeth = mood === "hungry" || mood === "sad" ? ""
            : `<rect x="96.5" y="113" width="7" height="7" rx="1.5" fill="#fff" stroke="${c.dark}" stroke-width="1"/><path d="M100 113 v7" stroke="${c.dark}" stroke-width="1"/>`;
        return `
<circle class="p-puff" cx="136" cy="166" r="12" fill="${c.light}"/>
<ellipse cx="100" cy="152" rx="38" ry="32" fill="${c.fur}"/>
<ellipse cx="100" cy="160" rx="21" ry="20" fill="${c.light}"/>
<ellipse cx="81" cy="182" rx="15" ry="7" fill="${c.fur}"/><ellipse cx="119" cy="182" rx="15" ry="7" fill="${c.fur}"/>
<g class="p-head">
  <g class="p-ears">
    <ellipse cx="83" cy="44" rx="11" ry="31" transform="rotate(-10 83 72)" fill="${c.fur}"/>
    <ellipse cx="117" cy="44" rx="11" ry="31" transform="rotate(10 117 72)" fill="${c.fur}"/>
    <ellipse cx="83" cy="46" rx="5.5" ry="23" transform="rotate(-10 83 72)" fill="#f9a8c0"/>
    <ellipse cx="117" cy="46" rx="5.5" ry="23" transform="rotate(10 117 72)" fill="#f9a8c0"/>
  </g>
  <circle cx="100" cy="94" r="37" fill="${c.fur}"/>
  <circle cx="94" cy="108" r="7.5" fill="${c.light}"/><circle cx="106" cy="108" r="7.5" fill="${c.light}"/>
  <ellipse cx="100" cy="103" rx="4.5" ry="3.2" fill="#f48aa8"/>
  <path d="M62 103 l20 2 M62 110 l20 -1 M138 103 l-20 2 M138 110 l-20 -1" stroke="${c.dark}" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>
  ${eyes(mood, false, c)}
  ${mood === "ok" || mood === "happy" ? "" : mouth(mood, true)}
  ${teeth}
  <ellipse cx="73" cy="106" rx="7" ry="4" fill="#ff9db5" opacity=".55"/><ellipse cx="127" cy="106" rx="7" ry="4" fill="#ff9db5" opacity=".55"/>
  ${extra}
</g>`;
    }

    // ---------- Đồ cho bé ----------
    const WEAR_COLORS = { hong: "#f472b6", do: "#ef4444", xanh: "#3b82f6" };
    // Chỗ đặt đồ trên đầu theo từng loài
    const SPOTS = {
        dog: { hatY: 56, bow: [70, 62] },
        cat: { hatY: 60, bow: [72, 70] },
        rabbit: { hatY: 60, bow: [78, 66] },
        hamster: { hatY: 60, bow: [72, 66] },
        fox: { hatY: 60, bow: [74, 66] },
        penguin: { hatY: 58, bow: [74, 64] },
        panda: { hatY: 56, bow: [74, 62] }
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
  <circle cx="84" cy="90" r="12"/><circle cx="116" cy="90" r="12"/>
  <path d="M96 89 q4 -3 8 0 M72 88 L62 84 M128 88 L138 84" fill="none" stroke-linecap="round"/>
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
        return `<path d="M74 127 Q100 150 126 127" stroke="${c}" stroke-width="7" fill="none" stroke-linecap="round"/>
<circle cx="100" cy="142" r="6" fill="#fbbf24" stroke="#d97706" stroke-width="1.3"/>
<path d="M96.5 143.5 h7" stroke="#b45309" stroke-width="1.4" stroke-linecap="round"/>`;
    }

    function cat(c, mood, extra) {
        return `
<path class="p-tail" d="M130 168 C160 166 170 140 156 112" stroke="${c.fur}" stroke-width="10" fill="none" stroke-linecap="round"/>
<ellipse cx="100" cy="152" rx="38" ry="32" fill="${c.fur}"/>
<ellipse cx="100" cy="160" rx="21" ry="20" fill="${c.light}"/>
<ellipse cx="85" cy="181" rx="10.5" ry="7" fill="${c.fur}"/><ellipse cx="115" cy="181" rx="10.5" ry="7" fill="${c.fur}"/>
<g class="p-head">
  <path d="M62 76 L68 38 L96 60 Z" fill="${c.fur}"/><path d="M138 76 L132 38 L104 60 Z" fill="${c.fur}"/>
  <path d="M69 68 L72 48 L88 61 Z" fill="#f9a8c0"/><path d="M131 68 L128 48 L112 61 Z" fill="#f9a8c0"/>
  <ellipse cx="100" cy="94" rx="43" ry="37" fill="${c.fur}"/>
  <path d="M92 60 l3 9 M100 58 v10 M108 60 l-3 9" stroke="${c.dark}" stroke-width="2.6" stroke-linecap="round"/>
  <ellipse cx="100" cy="108" rx="15" ry="10" fill="${c.light}"/>
  <path d="M96 103 h8 l-4 4.5 Z" fill="#f48aa8"/>
  <path d="M58 102 l22 2 M58 110 l22 -1 M142 102 l-22 2 M142 110 l-22 -1" stroke="${c.dark === "#24242c" ? "#9a9aa8" : c.dark}" stroke-width="1.5" stroke-linecap="round"/>
  ${eyes(mood, true, c)}
  ${mouth(mood, true)}
  <ellipse cx="72" cy="104" rx="6.5" ry="3.8" fill="#ff9db5" opacity=".5"/><ellipse cx="128" cy="104" rx="6.5" ry="3.8" fill="#ff9db5" opacity=".5"/>
  ${extra}
</g>`;
    }

    const blush = `<ellipse cx="72" cy="106" rx="7" ry="4" fill="#ff9db5" opacity=".55"/><ellipse cx="128" cy="106" rx="7" ry="4" fill="#ff9db5" opacity=".55"/>`;

    function hamster(c, mood, extra) {
        return `
<ellipse cx="100" cy="150" rx="46" ry="36" fill="${c.fur}"/>
<ellipse cx="100" cy="160" rx="28" ry="22" fill="${c.light}"/>
<ellipse cx="80" cy="182" rx="10" ry="6" fill="#f6a9b8"/><ellipse cx="120" cy="182" rx="10" ry="6" fill="#f6a9b8"/>
<ellipse cx="88" cy="146" rx="7" ry="5" fill="#f6a9b8"/><ellipse cx="112" cy="146" rx="7" ry="5" fill="#f6a9b8"/>
<g class="p-head">
  <circle cx="68" cy="62" r="14" fill="${c.fur}"/><circle cx="132" cy="62" r="14" fill="${c.fur}"/>
  <circle cx="68" cy="62" r="8" fill="#f6a9b8"/><circle cx="132" cy="62" r="8" fill="#f6a9b8"/>
  <ellipse cx="100" cy="96" rx="44" ry="38" fill="${c.fur}"/>
  <ellipse cx="70" cy="110" rx="17" ry="14" fill="${c.light}"/><ellipse cx="130" cy="110" rx="17" ry="14" fill="${c.light}"/>
  <path d="M100 62 v12" stroke="${c.dark}" stroke-width="5" stroke-linecap="round" opacity=".6"/>
  <ellipse cx="100" cy="104" rx="4" ry="3" fill="#f48aa8"/>
  ${eyes(mood, false, c)}
  ${mouth(mood, true)}
  ${blush}
  ${extra}
</g>`;
    }

    function fox(c, mood, extra) {
        return `
<path class="p-tail" d="M128 170 C168 172 176 132 150 110 C150 136 140 150 124 156 Z" fill="${c.fur}"/>
<path d="M162 126 C170 138 166 156 154 164 C160 150 160 138 150 124 Z" fill="${c.light}"/>
<ellipse cx="100" cy="152" rx="36" ry="32" fill="${c.fur}"/>
<ellipse cx="100" cy="160" rx="20" ry="21" fill="${c.light}"/>
<ellipse cx="85" cy="181" rx="10" ry="7" fill="${c.dark}"/><ellipse cx="115" cy="181" rx="10" ry="7" fill="${c.dark}"/>
<g class="p-head">
  <path d="M60 80 L64 34 L94 62 Z" fill="${c.fur}"/><path d="M140 80 L136 34 L106 62 Z" fill="${c.fur}"/>
  <path d="M64 34 L70 50 L60 52 Z M136 34 L130 50 L140 52 Z" fill="${c.dark}"/>
  <path d="M68 70 L70 50 L86 63 Z M132 70 L130 50 L114 63 Z" fill="${c.light}"/>
  <path d="M56 92 Q58 58 100 56 Q142 58 144 92 Q140 124 100 132 Q60 124 56 92 Z" fill="${c.fur}"/>
  <path d="M60 98 Q80 100 100 124 Q120 100 140 98 Q136 126 100 134 Q64 126 60 98 Z" fill="${c.light}"/>
  <ellipse cx="100" cy="112" rx="6" ry="4.5" fill="${INK}"/>
  ${eyes(mood, false, c)}
  ${mood === "happy" || mood === "ok" ? `<path d="M94 120 q6 5 12 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` : mouth(mood, false)}
  ${blush}
  ${extra}
</g>`;
    }

    function penguin(c, mood, extra) {
        return `
<ellipse cx="62" cy="146" rx="11" ry="26" transform="rotate(22 62 146)" fill="${c.dark}"/>
<ellipse cx="138" cy="146" rx="11" ry="26" transform="rotate(-22 138 146)" fill="${c.dark}"/>
<ellipse cx="100" cy="150" rx="40" ry="36" fill="${c.fur}"/>
<ellipse cx="100" cy="156" rx="28" ry="28" fill="${c.light}"/>
<ellipse cx="86" cy="184" rx="12" ry="5" fill="#f59e0b"/><ellipse cx="114" cy="184" rx="12" ry="5" fill="#f59e0b"/>
<g class="p-head">
  <circle cx="100" cy="92" r="40" fill="${c.fur}"/>
  <path d="M66 100 Q64 70 88 72 Q100 78 112 72 Q136 70 134 100 Q130 126 100 128 Q70 126 66 100 Z" fill="${c.light}"/>
  <path d="M92 104 L108 104 L100 114 Z" fill="#f59e0b"/>
  ${eyes(mood, false, c)}
  ${mood === "sad" ? `<path d="M94 122 q6 -5 12 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` : ""}
  ${blush}
  ${extra}
</g>`;
    }

    function panda(c, mood, extra) {
        return `
<ellipse cx="100" cy="152" rx="42" ry="34" fill="${c.fur}"/>
<path d="M60 140 Q100 122 140 140 L136 156 Q100 142 64 156 Z" fill="${c.dark}"/>
<ellipse cx="82" cy="180" rx="14" ry="9" fill="${c.dark}"/><ellipse cx="118" cy="180" rx="14" ry="9" fill="${c.dark}"/>
<g class="p-head">
  <circle cx="66" cy="60" r="15" fill="${c.dark}"/><circle cx="134" cy="60" r="15" fill="${c.dark}"/>
  <ellipse cx="100" cy="94" rx="44" ry="39" fill="${c.fur}"/>
  <ellipse cx="83" cy="91" rx="12" ry="15" transform="rotate(25 83 91)" fill="${c.dark}"/>
  <ellipse cx="117" cy="91" rx="12" ry="15" transform="rotate(-25 117 91)" fill="${c.dark}"/>
  <circle cx="84" cy="90" r="8.5" fill="#fff"/><circle cx="116" cy="90" r="8.5" fill="#fff"/>
  <ellipse cx="100" cy="110" rx="16" ry="11" fill="${c.light}"/>
  <ellipse cx="100" cy="104" rx="6" ry="4" fill="${INK}"/>
  ${eyes(mood, false, c)}
  ${mouth(mood, true)}
  ${blush}
  ${extra}
</g>`;
    }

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

    window.PET_COLORS = PALETTES;
    window.WEAR_COLORS = WEAR_COLORS;
    // wear: { bow: 'hong', hat: true, glasses: true, collar: 'do' }
    window.petSvg = (kind, color, level = 2, mood = "ok", wear = {}) => {
        if (!PALETTES[kind]) kind = "dog";
        const palette = PALETTES[kind];
        const c = palette[color] || Object.values(palette)[0];
        const s = SCALE[Math.max(0, Math.min(SCALE.length - 1, level))];
        // Đồ trên đầu nằm trong nhóm đầu để nghiêng theo đầu; vòng cổ nằm ngoài
        const onHead = (wear.glasses ? glasses() : "") + (wear.hat ? hat(kind) : "") + (wear.bow ? bow(kind, wear.bow) : "");
        const draw = { dog, cat, rabbit, hamster, fox, penguin, panda }[kind];
        const art = draw(c, mood, onHead) + (wear.collar ? collar(wear.collar) : "");
        return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<ellipse cx="100" cy="188" rx="${54 * s}" ry="${8 * s}" fill="#000" opacity=".18"/>
<g class="p-body" transform="translate(${100 - 100 * s} ${190 - 190 * s}) scale(${s})">${art}</g></svg>`;
    };
})();
