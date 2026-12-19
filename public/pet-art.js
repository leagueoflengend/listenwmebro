// Vẽ chó / mèo ngồi bằng SVG. Chỉ dùng số liệu cố định trong file, không có dữ liệu người dùng.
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

    function dog(c, mood) {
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
</g>`;
    }

    function cat(c, mood) {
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
</g>`;
    }

    window.PET_COLORS = PALETTES;
    window.petSvg = (kind, color, level = 2, mood = "ok") => {
        const palette = PALETTES[kind] || PALETTES.dog;
        const c = palette[color] || Object.values(palette)[0];
        const s = SCALE[Math.max(0, Math.min(SCALE.length - 1, level))];
        const art = kind === "cat" ? cat(c, mood) : dog(c, mood);
        return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<ellipse cx="100" cy="188" rx="${54 * s}" ry="${8 * s}" fill="#000" opacity=".18"/>
<g class="p-body" transform="translate(${100 - 100 * s} ${190 - 190 * s}) scale(${s})">${art}</g></svg>`;
    };
})();
