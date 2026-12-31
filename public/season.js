// Mùa của sân thú cưng, tính theo ngày Việt Nam. Hình vẽ chỉ dùng số liệu cố định.
(function (root) {
    // Mùng 1 Tết theo lịch Việt Nam
    const TET = ["2027-02-06", "2028-01-26", "2029-02-13", "2030-02-02", "2031-01-23", "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08", "2036-01-28"];

    // date: "YYYY-MM-DD"
    function seasonOf(date) {
        const tet = TET.find(t => t.slice(0, 4) === date.slice(0, 4));
        const left = tet ? (Date.parse(tet) - Date.parse(date)) / 86400000 : NaN;
        if (left <= 21 && left >= -10) return "tet";            // từ 3 tuần trước Tết tới mùng 11
        const day = date.slice(5);
        if (day >= "12-31" || day <= "01-02") return "newyear";
        if (day >= "12-01") return "noel";
        if (day < "02-01") return "winter";
        if (day < "05-01") return "spring";
        if (day < "09-01") return "summer";
        return "autumn";
    }

    const flower = (x, y, color, r = 3.4) => {
        let petals = "";
        for (let i = 0; i < 5; i++) {
            const a = (i * 72 - 90) * Math.PI / 180;
            petals += `<circle cx="${(x + Math.cos(a) * r).toFixed(1)}" cy="${(y + Math.sin(a) * r).toFixed(1)}" r="${(r * 0.8).toFixed(1)}"/>`;
        }
        return `<g fill="${color}">${petals}</g><circle cx="${x}" cy="${y}" r="${(r * 0.45).toFixed(1)}" fill="${color === "#fcd34d" ? "#ea580c" : "#fef3c7"}"/>`;
    };
    // Cành mai và đào soi gương, giữ nguyên chiều chữ trên hai vế câu đối.
    function festiveCorner(left) {
        const color = left ? "#fcd34d" : "#ff99bf";
        const blooms = [[7,26],[14,11],[25,22],[36,10],[46,18],[58,8],[67,16],[75,11],[10,39]];
        const [x, line1, line2] = left ? [9, "An", "Khang"] : [43, "Thịnh", "Vượng"];
        return `<svg viewBox="0 0 90 92">
            <g transform="${left ? "" : "translate(90 0) scale(-1 1)"}">
                <path d="M-3 44Q10 24 27 19T78 10M17 24L14 10M35 17L38 7M48 17L59 6M8 33L10 41" stroke="#ad6841" stroke-width="3" fill="none"/>
                <path fill="#76be70" d="M16 25q3-11 10-13q-1 11-10 13M45 16q-4-9-12-11q1 10 12 11M64 14q7 8 16 6q-6-9-16-6"/>
                ${blooms.map(([x,y],i)=>flower(x,y,color,2.7+i%3*.65)).join("")}
                <g transform="translate(40 65) rotate(-9 11 11)">
                    <rect x="0" y="3" width="23" height="22" rx="4" fill="#164c37"/>
                    <rect width="23" height="22" rx="4" fill="#4a9d50" stroke="#b5dc67"/>
                    <path d="M1 2L22 20M1 20L22 2" stroke="#23754a" stroke-width="2"/>
                    <path d="M6 0V24M17 0V24M0 6H23M0 16H23" stroke="#fff2ad" stroke-width="1.6"/>
                </g>
            </g>
            <g transform="translate(${x} 31)">
                <path d="M19-10L3 0H35L19-10" fill="none" stroke="#ffd371"/>
                <path d="M2 0H36V47L19 42L2 47Z" fill="#b40f2d" stroke="#ffbd57"/>
                <path d="M5 3H33V43L19 39L5 43Z" fill="#d92032"/>
                <path d="M0 0H38" stroke="#ffda80" stroke-width="3" stroke-linecap="round"/>
                <g font-family="Georgia,serif" font-size="11" font-weight="bold" fill="#fff1ac" text-anchor="middle">
                    <text x="19" y="16">${line1}</text><text x="19" y="30" textLength="32" lengthAdjust="spacingAndGlyphs">${line2}</text>
                </g>
                <path d="M19 34l3 3-3 3-3-3Z" fill="#ffd477"/>
            </g>
        </svg>`;
    }
    const festiveYard = { fireworks: true, left: festiveCorner(true), right: festiveCorner(false), fall: [] };
    const LIGHTS = [[36, 32], [48, 38], [32, 50], [44, 54], [55, 56], [27, 70], [40, 73], [53, 71], [61, 76]];
    const COLORS = ["#fde047", "#f87171", "#60a5fa"];
    const pine = `<svg viewBox="0 0 84 100"><rect x="37" y="82" width="10" height="16" rx="2" fill="#7c4a2d"/><path d="M42 12L64 42H20Z" fill="#22935a"/><path d="M42 28L70 64H14Z" fill="#1c8450"/><path d="M42 46L76 86H8Z" fill="#167544"/><path d="M42 12L49 22Q42 26 35 22ZM20 42Q24 36 27 33Q31 40 36 36Q42 42 48 36Q53 40 57 33L64 42Q58 46 53 42Q47 47 42 42Q36 47 31 42Q26 46 20 42Z" fill="#fff" opacity=".9"/>${LIGHTS.map(([x, y], i) => `<circle class="s-light" cx="${x}" cy="${y}" r="2.6" fill="${COLORS[i % 3]}"/>`).join("")}<path d="M42 2L44.6 8.4L51 9L46 13.2L47.6 20L42 16.2L36.4 20L38 13.2L33 9L39.4 8.4Z" fill="#fcd34d"/></svg>`;

    // items: hình ở hai bên sân; fall: thứ rơi xuống; snow: có tuyết phủ
    const SEASONS = {
        noel: { left: pine, right: "⛄", small: "🎁", fall: ["❄", "❅", "•"], snow: true },
        newyear: festiveYard,
        tet: festiveYard,
        winter: { right: "⛄", fall: ["❄", "❅", "•"], snow: true },
        spring: { left: "🌷", right: "🌷", fall: ["🌸", "🌸", "🦋"] },
        summer: { left: "🌻", right: "⛱️", fall: [], sun: true },
        autumn: { left: "🍄", right: "🎃", fall: ["🍂", "🍁"] }
    };

    root.seasonOf = seasonOf;
    root.SEASONS = SEASONS;
    if (typeof module !== "undefined") module.exports = { seasonOf, SEASONS };
})(typeof window !== "undefined" ? window : globalThis);
