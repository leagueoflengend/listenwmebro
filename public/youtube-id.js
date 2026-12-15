// Lấy mã video từ link YouTube. Dùng chung cho trình duyệt và server.
(function (root) {
    const ID = /^[A-Za-z0-9_-]{11}$/;

    function parseVideoId(input) {
        if (typeof input !== "string") return null;
        let text = input.trim();
        if (!/^https?:\/\//i.test(text)) {
            if (!/^((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(text)) return null;
            text = "https://" + text;
        }
        let url;
        try { url = new URL(text); } catch { return null; }

        const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
        const parts = url.pathname.split("/").filter(Boolean);
        let id = null;
        if (host === "youtu.be") {
            id = parts[0];
        } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
            if (parts[0] === "watch") id = url.searchParams.get("v");
            else if (["shorts", "embed", "live", "v"].includes(parts[0])) id = parts[1];
        }
        return id && ID.test(id) ? id : null;
    }

    const LIST = /^[A-Za-z0-9_-]{10,}$/;
    function parsePlaylistId(input) {
        if (typeof input !== "string") return null;
        let text = input.trim();
        if (!/^https?:\/\//i.test(text)) {
            if (!/^((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(text)) return null;
            text = "https://" + text;
        }
        let url;
        try { url = new URL(text); } catch { return null; }
        const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
        if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
        const parts = url.pathname.split("/").filter(Boolean);
        if (parts[0] !== "playlist") return null;
        const list = url.searchParams.get("list");
        return list && LIST.test(list) ? list : null;
    }

    const api = { parseVideoId, parsePlaylistId, isVideoId: v => typeof v === "string" && ID.test(v) };
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.YouTubeId = api;
})(this);
