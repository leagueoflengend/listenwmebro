// Vẽ cây theo cấp (0–6) bằng SVG. Chỉ dùng số liệu cố định, không có dữ liệu người dùng.
(function () {
    const DEFS = `
<defs>
  <linearGradient id="tHill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c6eb93"/><stop offset="1" stop-color="#4caa83"/></linearGradient>
  <linearGradient id="tSoil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6845"/><stop offset="1" stop-color="#5e3b23"/></linearGradient>
  <linearGradient id="tTrunk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#78454a"/><stop offset=".45" stop-color="#cf8758"/><stop offset="1" stop-color="#5e3a22"/></linearGradient>
  <radialGradient id="tLeaf" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#e1f69c"/><stop offset=".5" stop-color="#71cf83"/><stop offset="1" stop-color="#25877a"/></radialGradient>
  <radialGradient id="tLeafDark" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#57bf81"/><stop offset="1" stop-color="#185e60"/></radialGradient>
  <radialGradient id="tApple" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ff8a8a"/><stop offset=".6" stop-color="#e5383b"/><stop offset="1" stop-color="#a4161a"/></radialGradient>
  <radialGradient id="tSeed" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#e2b26b"/><stop offset="1" stop-color="#8a5a24"/></radialGradient>
</defs>`;

    const ground = `
<ellipse cx="120" cy="209" rx="77" ry="11" fill="#245b59" opacity=".21"/>
<path d="M68 214l-4-6m4 6 3-8m101 4 2-8m-2 8-4-5" stroke="#2f9150" stroke-width="2" fill="none" stroke-linecap="round"/>
<ellipse cx="120" cy="206" rx="34" ry="8" fill="url(#tSoil)"/>`;

    // Lá hình giọt, gốc ở (x, y), xoay theo góc a
    const leaf = (x, y, a, s = 1) => `
<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">
  <path d="M0 0 C7 -11 23 -12 30 0 C23 12 7 11 0 0 Z" fill="url(#tLeaf)"/>
  <path d="M2 0 L26 0" stroke="#1c8a40" stroke-width="1.2" opacity=".55" stroke-linecap="round"/>
</g>`;

    const stem = d => `<path d="${d}" stroke="#2c9a4b" stroke-width="4" fill="none" stroke-linecap="round"/>`;

    // Tán cây: lớp tối phía sau + lớp sáng + vài đốm sáng
    const crown = circles => circles.map(([x,y,r], i) => {
        const contour = "M-32 1Q-38-14-23-20Q-18-35-3-31Q12-40 21-23Q38-20 33-4Q43 10 28 18Q26 32 11 30Q-2 39-14 29Q-31 32-32 17Q-41 10-32 1Z";
        return `<g transform="translate(${x} ${y}) rotate(${i%2?10:-9}) scale(${(r/32).toFixed(2)})">
            <path d="${contour}" fill="url(#tLeafDark)" transform="translate(1 4)"/>
            <path d="${contour}" fill="url(#tLeaf)"/>
            <path d="M-29-9Q-25-20-17-18Q-16-29-4-27Q6-35 14-24Q6-27 2-21Q-11-25-12-14Q-23-17-29-9Z" fill="#fffbb6" opacity=".46"/>
            <path d="M-20 14q7-2 10 6q-8 2-10-6M-10 20q0-7 7-8q0 7-7 8M15-6q8-5 11-1q-4 6-11 1M15-6q0-7-6-8q-1 7 6 8" fill="#21865f" opacity=".62"/>
            <path d="M-12-8q9 0 11 7q-8 1-11-7M-1-1q1-9 10-10q-1 9-10 10M18 15q1-6 7-7q-1 7-7 7" fill="#d4f696" opacity=".83"/>
            <circle cx="-21" cy="1" r="2" fill="#fff8bd" opacity=".7"/></g>`;
    }).join("");

    const flower = (x, y) => {
        const petals = [0, 72, 144, 216, 288].map(a => {
            const r = (a * Math.PI) / 180;
            return `<circle cx="${(x + Math.cos(r) * 4).toFixed(1)}" cy="${(y + Math.sin(r) * 4).toFixed(1)}" r="3.6" fill="#ffb8d0" stroke="#ffedf1" stroke-width=".7"/>`;
        }).join("");
        return `<g class="t-bloom">${petals}<circle cx="${x}" cy="${y}" r="2.4" fill="#ffd84d"/></g>`;
    };

    const apple = (x, y) => `
<g class="t-fruit">
  <path d="M${x} ${y - 7} q1 -5 4 -6" stroke="#6b4226" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M${x + 1} ${y - 9} q6 -4 9 0 q-5 3 -9 0 Z" fill="#3fbf5f"/>
  <circle cx="${x}" cy="${y}" r="8.2" fill="url(#tApple)"/>
  <ellipse cx="${x - 2.6}" cy="${y - 2.8}" rx="2.2" ry="1.4" fill="#fff" opacity=".65"/>
</g>`;

    const trunk = (base, top, height) => {
        const y = 206 - height;
        return `<path d="M${120 - base / 2} 207 C${120 - base / 2 + 2} ${206 - height * 0.5} ${120 - top / 2} ${y + 14} ${120 - top / 2} ${y}
                L${120 + top / 2} ${y} C${120 + top / 2} ${y + 14} ${120 + base / 2 - 2} ${206 - height * 0.5} ${120 + base / 2} 207 Z" fill="url(#tTrunk)"/>`;
    };

    const bigCrown = [[120, 86, 46], [78, 104, 32], [162, 104, 32], [94, 64, 30], [148, 66, 30], [120, 46, 28]];
    const bigTree = () => `
<path d="M90 210Q112 205 108 175H131Q131 203 151 209L129 207L123 214L114 207Z" fill="url(#tTrunk)"/>
${trunk(26, 12, 100)}
<path d="M114 150 C102 140 92 132 84 118" stroke="#7a5030" stroke-width="7" fill="none" stroke-linecap="round"/>
<path d="M126 140 C138 132 148 126 156 114" stroke="#7a5030" stroke-width="6" fill="none" stroke-linecap="round"/>
<path d="M115 170q7 9 1 27m10-44q-5 17 0 25" stroke="#ffe7a8" stroke-width="2" fill="none" opacity=".4"/>
<path d="M103 207q-22-4-17-17q13 0 17 17q-6-22 3-23q8 11-3 23M137 208q3-19 14-19q2 14-14 19q14-10 23-6q-11 10-23 6" fill="#268569"/>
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
