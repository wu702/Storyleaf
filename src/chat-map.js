// Uploaded files have an opaque server filename and a separate original title.
// Use only the current chat's explicitly map-labelled player uploads.
const namedMap=/地图|地圖|平面图|平面圖|路线图|路線圖|楼层图|街区图|(?:^|[^a-z])(?:map|floor[ _-]?plan|site[ _-]?plan|atlas)(?:[^a-z]|$)/iu;
const caption=/^(?:[【\[(（]\s*)?(?:地图|地圖|平面图|平面圖|地图底图|本地地图|区域地图|楼层图|路线图|map|floor[ -]?plan|atlas)(?:\s*[】\])）])?(?:[：:].{0,50}|[。.!！]?)$/iu;
export function chatMap(chat,origin) {
    for(let i=chat.length-1;i>=0;i--) {
        const row=chat[i];
        if (!row?.is_user || row.is_hidden || row.is_system || row.extra?.storyleaf?.partial ||
            row.mes?.includes('[叙笺作者私密]')) continue;
        const files=Array.isArray(row.extra?.media)?row.extra.media:[];
        for(const file of files) {
            if(file?.type!=='image' || file.source!=='upload' || !file.url ||
                !(namedMap.test(file.title||'') || (files.length===1 && caption.test(row.mes?.trim()||'')))) continue;
            let url;
            try {url=new URL(file.url,origin);} catch {continue;}
            if(url.origin!==origin || url.username || url.password || url.search || url.hash || /%(?:2f|5c|25|00)/iu.test(url.pathname) ||
                !/^\/user\/images\/[^?#]*\.(?:png|jpe?g|webp)$/iu.test(url.pathname)) continue;
            return url.pathname;
        }
    }
    return '';
}
