// Cùng một danh sách cho bộ chọn trên trình duyệt và kiểm tra dữ liệu trên máy chủ.
(function () {
    const scenes = [
        ["default", "Mặc định", "off"], ["auto", "Theo tâm trạng", "off"],
        ["rain", "Mưa đêm", "rain"], ["sunset", "Hoàng hôn", "off"],
        ["stars", "Trời sao", "stars"], ["snow", "Tuyết rơi", "snow"],
        ["tet", "Tết", "off"]
    ];
    const moods = ["🎧 Đang chill", "💻 Đang làm việc", "💭 Đang nhớ", "😴 Buồn ngủ", "☕ Nghỉ giải lao"];
    const effects = ["off", "snow", "rain", "stars"];
    function select(choice, status, light) {
        const key = choice === "auto"
            ? ["stars", "rain", "sunset", "snow", "sunset"][moods.indexOf(status)] || "default"
            : choice;
        const scene = scenes.find(([id]) => id === key);
        return scene && { choice, key, light, effect: scene[2] };
    }
    function restore(saved) {
        const initial = select("default", "", false);
        if (!saved || typeof saved.light !== "boolean" || !effects.includes(saved.effect)) return initial;
        const {choice, key, light, effect} = saved;
        if (key === "auto" || !scenes.some(([id]) => id === key)) return initial;
        if (choice !== key && choice !== "auto") return initial;
        return { choice, key, light, effect };
    }
    const theme = { scenes, moods, effects, select, restore };
    if (typeof module !== "undefined") module.exports = theme;
    else window.RoomTheme = theme;
})();
