// Vẽ cây theo cấp (0–6) bằng SVG. Chỉ dùng số liệu cố định, không có dữ liệu người dùng.
(function () {
    const DEFS = `
<defs>
  <linearGradient id="tHill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9be7a8"/><stop offset="1" stop-color="#3fae5d"/></linearGradient>
  <linearGradient id="tSoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6845"/><stop offset="1" stop-color="#5e3b23"/></linearGradient>
  <linearGradient id="tTrunk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5e3a22"/><stop offset=".45" stop-color="#9b6b42"/><stop offset="1" stop-color="#5e3a22"/></linearGradient>
  <radialGradient id="tLeaf" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#b6f5a8"/><stop offset=".5" stop-color="#55d36f"/><stop offset="1" stop-color="#1f9a45"/></radialGradient>
  <radialGradient id="tLeafDark" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#4cc466"/><stop offset="1" stop-color="#16733a"/></radialGradient>
  <radialGradient id="tApple" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ff8a8a"/><stop offset=".6" stop-color="#e5383b"/><stop offset="1" stop-color="#a4161a"/></radialGradient>
  <radialGradient id="tSeed" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#e2b26b"/><stop offset="1" stop-color="#8a5a24"/></radialGradient>
</defs>`;

    const ground = `
<ellipse cx="120" cy="226" rx="118" ry="30" fill="url(#tHill)"/>
<path d="M30 214 q4 -10 8 0 M52 220 q3 -8 6 0 M186 216 q4 -10 8 0 M206 222 q3 -7 6 0" stroke="#2f9150" stroke-width="2" fill="none" stroke-linecap="round"/>
<ellipse cx="120" cy="206" rx="34" ry="8" fill="url(#tSoil)"/>`;

    // Lá hình giọt, gốc ở (x, y), xoay theo góc a
    const leaf = (x, y, a, s = 1) => `
<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">
  <path d="M0 0 C7 -11 23 -12 30 0 C23 12 7 11 0 0 Z" fill="url(#tLeaf)"/>
  <path d="M2 0 L26 0" stroke="#1c8a40" stroke-width="1.2" opacity=".55" stroke-linecap="round"/>
</g>`;

    const stem = d => `<path d="${d}" stroke="#2c9a4b" stroke-width="4" fill="none" stroke-linecap="round"/>`;

    // Tán cây: lớp tối phía sau + lớp sáng + vài đốm sáng
    const crown = circles => {
        const back = circles.map(([x, y, r]) => `<circle cx="${x + 3}" cy="${y + 6}" r="${r + 2}" fill="url(#tLeafDark)"/>`).join("");
        const front = circles.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#tLeaf)"/>`).join("");
        const shine = circles.slice(0, 3).map(([x, y, r]) =>
            `<ellipse cx="${x - r * 0.35}" cy="${y - r * 0.4}" rx="${r * 0.28}" ry="${r * 0.18}" fill="#fff" opacity=".22"/>`).join("");
        return back + front + shine;
    };

    const flower = (x, y) => {
        const petals = [0, 72, 144, 216, 288].map(a => {
            const r = (a * Math.PI) / 180;
            return `<circle cx="${(x + Math.cos(r) * 4).toFixed(1)}" cy="${(y + Math.sin(r) * 4).toFixed(1)}" r="3.6" fill="#ffc2dd"/>`;
        }).join("");
        return `<g class="t-bloom">${petals}<circle cx="${x}" cy="${y}" r="2.4" fill="#ffd84d"/></g>`;
    };

    const apple = (x, y) => `
<g class="t-fruit">
  <path d="M${x} ${y - 7} q1 -5 4 -6" stroke="#6b4226" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M${x + 1} ${y - 9} q6 -4 9 0 q-5 3 -9 0 Z" fill="#3fbf5f"/>
  <circle cx="${x}" cy="${y}" r="7.5" fill="url(#tApple)"/>
  <ellipse cx="${x - 2.6}" cy="${y - 2.8}" rx="2.2" ry="1.4" fill="#fff" opacity=".65"/>
</g>`;

    const trunk = (base, top, height) => {
        const y = 206 - height;
        return `<path d="M${120 - base / 2} 207 C${120 - base / 2 + 2} ${206 - height * 0.5} ${120 - top / 2} ${y + 14} ${120 - top / 2} ${y}
                L${120 + top / 2} ${y} C${120 + top / 2} ${y + 14} ${120 + base / 2 - 2} ${206 - height * 0.5} ${120 + base / 2} 207 Z" fill="url(#tTrunk)"/>`;
    };

    const bigCrown = [[120, 86, 46], [78, 104, 32], [162, 104, 32], [94, 64, 30], [148, 66, 30], [120, 46, 28]];
    const bigTree = () => `
${trunk(26, 12, 100)}
<path d="M114 150 C102 140 92 132 84 118" stroke="#7a5030" stroke-width="7" fill="none" stroke-linecap="round"/>
<path d="M126 140 C138 132 148 126 156 114" stroke="#7a5030" stroke-width="6" fill="none" stroke-linecap="round"/>
${crown(bigCrown)}`;

    const STAGES = [
        // 0. Hạt giống
        () => `
<path d="M92 207 Q120 184 148 207 Z" fill="url(#tSoil)"/>
<g transform="rotate(-18 120 194)">
  <ellipse cx="120" cy="194" rx="9" ry="12.5" fill="url(#tSeed)"/>
  <path d="M120 184 q-3 10 0 20" stroke="#6b4416" stroke-width="1.2" fill="none" opacity=".6"/>
</g>
<path d="M131 180 l3 -6 M137 186 l6 -3 M134 176 l1 -7" stroke="#ffe08a" stroke-width="2" stroke-linecap="round" class="t-sparkle"/>`,
        // 1. Nảy mầm
        () => `
<path d="M96 207 Q120 192 144 207 Z" fill="url(#tSoil)"/>
${stem("M120 203 C120 190 117 182 121 168")}
${leaf(121, 170, -150, 0.95)}${leaf(121, 170, -28, 0.95)}`,
        // 2. Cây con
        () => `
${stem("M120 206 C118 180 124 160 120 128")}
${leaf(119, 184, -160, 0.85)}${leaf(121, 170, -20, 0.9)}
${leaf(120, 152, -158, 0.95)}${leaf(121, 140, -24, 1)}
${leaf(120, 130, -125, 0.85)}${leaf(120, 130, -55, 0.85)}`,
        // 3. Cây nhỏ
        () => `
${trunk(16, 8, 80)}
${crown([[120, 104, 34], [94, 118, 24], [146, 118, 24], [120, 78, 25]])}`,
        // 4. Cây lớn
        bigTree,
        // 5. Ra hoa
        () => bigTree() + [[96, 70], [140, 54], [158, 98], [82, 108], [120, 92], [112, 40], [168, 72], [104, 120], [138, 118], [72, 90]]
            .map(([x, y]) => flower(x, y)).join(""),
        // 6. Kết trái
        () => bigTree() + [[94, 82], [146, 64], [160, 108], [80, 112], [124, 100], [116, 54], [104, 126], [142, 126]]
            .map(([x, y]) => apple(x, y)).join("")
    ];

    window.treeSvg = stage => {
        const draw = STAGES[Math.max(0, Math.min(STAGES.length - 1, stage))];
        return `<svg viewBox="0 0 240 240" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true">${DEFS}${ground}<g class="t-plant">${draw()}</g></svg>`;
    };
})();
