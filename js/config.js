/**
 * 运行配置
 *
 * apiBase: 你自己部署的歌单代理地址，例如 "https://api.example.com"
 * 留空时，网页只能使用「文本歌单」或内置演示数据。
 *
 * 代理需要提供：
 *   GET {apiBase}/api/playlist?id=<网易云歌单ID>
 *   返回 JSON：
 *   {
 *     "name": "我喜欢的音乐",
 *     "cover": "https://...",                    // 可选，歌单封面
 *     "tracks": [
 *       {
 *         "id": 1401922445,                      // 网易云歌曲 ID
 *         "name": "Blinding Lights",
 *         "artist": "The Weeknd",
 *         "album": "After Hours",
 *         "duration": 200,                       // 秒
 *         "cover": "https://p1.music.126.net/..." // 可选，缺省时自动生成
 *       }
 *     ]
 *   }
 *
 * 说明：浏览器有跨域限制，且网易云接口需要登录态，所以必须由后端代理。
 */
window.VINYL_CONFIG = {
  // 留空 = 同源 /api/playlist（Vercel 项目里自带 api/playlist.js，部署后立即可用）
  // 如果代理部署在别处，填完整地址，例如 "https://api.example.com"
  apiBase: "",

  // 唤起 App 的 URL Scheme，一般不用改
  neteaseScheme: "orpheus://song/{id}",

  // 没装 App 时的网页兜底
  neteaseWebSong: "https://music.163.com/song?id={id}",
  neteaseWebSearch: "https://music.163.com/#/search/m/?s={q}&type=1"
};
