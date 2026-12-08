// Nhận link GIF và tìm GIF qua GIPHY.

// Chỉ hiển thị ảnh từ các máy chủ này, tránh link lạ theo dõi người trong phòng
const MEDIA_HOSTS = /^(media\d?\.giphy\.com|i\.giphy\.com|media1?\.tenor\.com|c\.tenor\.com)$/;

// Trả về link ảnh hợp lệ, hoặc null nếu không phải link GIF
function parseGifUrl(text) {
    if (typeof text !== 'string' || text.length > 500 || /\s/.test(text)) return null;
    let url;
    try { url = new URL(text); } catch { return null; }
    if (url.protocol !== 'https:' || url.port || url.username) return null;

    // Link trang giphy.com/gifs/ten-bai-<mã>
    if (/^(www\.)?giphy\.com$/.test(url.hostname)) {
        const match = url.pathname.match(/^\/(?:gifs|stickers)\/(?:[^/]*-)?([A-Za-z0-9]+)\/?$/);
        return match ? `https://media.giphy.com/media/${match[1]}/giphy.gif` : null;
    }
    if (!MEDIA_HOSTS.test(url.hostname) || !/\.(gif|webp)$/i.test(url.pathname)) return null;
    return url.href;
}

function createGiphySearch(key, fetchImpl = fetch) {
    return async q => {
        const params = new URLSearchParams({ api_key: key, q, limit: '18', rating: 'pg-13' });
        const res = await fetchImpl(`https://api.giphy.com/v1/gifs/search?${params}`, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`GIPHY trả lỗi ${res.status}`);
        const body = await res.json();
        return body.data
            .map(g => parseGifUrl(g.images?.fixed_width?.url))
            .filter(Boolean);
    };
}

module.exports = { parseGifUrl, createGiphySearch };
