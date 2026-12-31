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
    // Chậu mai / đào ngày Tết
    const SPOTS = [[16, 34], [27, 20], [38, 30], [46, 12], [56, 26], [66, 16], [70, 34], [22, 46], [60, 44], [40, 44]];
    const blossomTree = color => `<svg viewBox="0 0 84 100"><path d="M42 84Q40 62 43 48M43 56Q30 46 18 36M43 50Q36 34 28 22M43 48Q46 28 47 14M44 54Q58 42 68 18M46 58Q60 52 70 36" fill="none" stroke="#7c4a2d" stroke-width="3" stroke-linecap="round"/>${SPOTS.map(([x, y], i) => flower(x, y, color, 3.2 + (i % 3) * 0.6)).join("")}<path d="M26 80H58L54 98H30Z" fill="#dc2626"/><rect x="24" y="77" width="36" height="6" rx="3" fill="#f59e0b"/></svg>`;
    const LIGHTS = [[36, 32], [48, 38], [32, 50], [44, 54], [55, 56], [27, 70], [40, 73], [53, 71], [61, 76]];
    const COLORS = ["#fde047", "#f87171", "#60a5fa"];
    const pine = `<svg viewBox="0 0 84 100"><rect x="37" y="82" width="10" height="16" rx="2" fill="#7c4a2d"/><path d="M42 12L64 42H20Z" fill="#22935a"/><path d="M42 28L70 64H14Z" fill="#1c8450"/><path d="M42 46L76 86H8Z" fill="#167544"/><path d="M42 12L49 22Q42 26 35 22ZM20 42Q24 36 27 33Q31 40 36 36Q42 42 48 36Q53 40 57 33L64 42Q58 46 53 42Q47 47 42 42Q36 47 31 42Q26 46 20 42Z" fill="#fff" opacity=".9"/>${LIGHTS.map(([x, y], i) => `<circle class="s-light" cx="${x}" cy="${y}" r="2.6" fill="${COLORS[i % 3]}"/>`).join("")}<path d="M42 2L44.6 8.4L51 9L46 13.2L47.6 20L42 16.2L36.4 20L38 13.2L33 9L39.4 8.4Z" fill="#fcd34d"/></svg>`;

    // items: hình ở hai bên sân; fall: thứ rơi xuống; snow: có tuyết phủ
    const SEASONS = {
        noel: { left: pine, right: "⛄", small: "🎁", fall: ["❄", "❅", "•"], snow: true },
        newyear: { fireworks: true, fall: [] },
        tet: { fireworks: true, left: blossomTree("#fcd34d"), right: blossomTree("#f472b6"), small: "🧧", fall: ["🌸", "🌼"] },
        winter: { right: "⛄", fall: ["❄", "❅", "•"], snow: true },
        spring: { left: "🌷", right: "🌷", fall: ["🌸", "🌸", "🦋"] },
        summer: { left: "🌻", right: "⛱️", fall: [], sun: true },
        autumn: { left: "🍄", right: "🎃", fall: ["🍂", "🍁"] }
    };

    root.seasonOf = seasonOf;
    root.SEASONS = SEASONS;
    if (typeof module !== "undefined") module.exports = { seasonOf, SEASONS };
})(typeof window !== "undefined" ? window : globalThis);
