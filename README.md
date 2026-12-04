# 唱片架 · Vinyl Shelf

手机网页版的「3D 黑胶唱片架」：把歌单变成一条可以上下滑动、带惯性翻动的唱片架。点开一张唱片，它会从架子上弹出来给正视图，再跳到网易云。

![preview](preview.png)

## 目录

```
vinyl-shelf/
├─ index.html
├─ api/
│  └─ playlist.js   # Vercel 函数：/api/playlist
├─ css/style.css
├─ js/
│  ├─ config.js     # apiBase / 深链配置
│  ├─ covers.js     # canvas 生成封面
│  ├─ data.js       # 演示歌单
│  └─ app.js        # 3D 布局、手势、详情、导入
├─ manifest.webmanifest
├─ icon.svg
└─ preview.png
```

## 运行

**方式一：直接打开**

双击 `index.html` 就能看（`file://` 下演示数据、3D、详情都正常，只有「读剪贴板」会走兼容实现）。

**方式二：本地静态服务**

```bash
npx serve .
# 或
python -m http.server 8080
```

**手机预览**

电脑和手机连同一个 Wi-Fi，手机访问 `http://<电脑局域网IP>:8080`。

想真正测试「跳转网易云 App」，建议把整个目录部署到 HTTPS 静态托管（Vercel / Netlify / Cloudflare Pages），或者用 ngrok 之类的隧道。微信里打开会拦截 scheme，页面会自动提示「在浏览器打开」。

## 交互

| 操作 | 效果 |
|---|---|
| 上下拖拽 | 翻动唱片架，松手按速度惯性 + 吸附 |
| 轻点唱片 | 选中 → 弹出到正前方 → 打开详情 |
| 详情页按钮 | 去网易云 / 复制歌名 |
| 右上角「导入歌单」 | 粘贴链接或文本 |
| 桌面端 | 滚轮、方向键、Enter |

## 导入歌单

### 文本导入（开箱即用）

每行一首：

```
Blinding Lights - The Weeknd
晴天 - 周杰伦
```

也支持粘贴 JSON（`{ name, tracks: [...] }` 或数组）。

### 网易云链接导入（项目已自带代理）

`api/playlist.js` 就是代理，部署到 Vercel 后自动变成 `/api/playlist`，前端同源调用，**不需要配置 `apiBase`**。

> 本地静态服务（`npx serve` / 直接打开文件）没有这个接口，本地只能文本导入；链接导入要在部署后测试。

如果代理部署在别处，在 `js/config.js` 里填：

```js
window.VINYL_CONFIG = {
  apiBase: "https://api.your-domain.com"
};
```

接口契约：

```
GET /api/playlist?id=123456
GET /api/playlist?code=abc123      // 163cn.tv 短链
```

返回：

```json
{
  "name": "我喜欢的音乐",
  "cover": "https://...",
  "count": 50,
  "tracks": [
    {
      "id": 1401922445,
      "name": "Blinding Lights",
      "artist": "The Weeknd",
      "album": "After Hours",
      "year": 2020,
      "duration": 200,
      "cover": "https://p1.music.126.net/xxx.jpg"
    }
  ]
}
```

`id` 是网易云歌曲 ID，有它才能走 `orpheus://song/{id}` 唤起 App。`cover` 可以不给，前端会用 canvas 生成封面。

## 部署到 Vercel（推荐）

1. 把 `vinyl-shelf` 目录推到 GitHub
2. Vercel → Add New Project → 选仓库 → **Root Directory** 选 `vinyl-shelf`（如果仓库根目录就是它，留空）
3. Framework Preset 选 **Other**，不需要 Build Command，直接 Deploy
4. 打开分配到的域名 → 右上角「导入歌单」→ 粘贴歌单链接
5. 函数报错可以在 Vercel 项目的 **Functions / Logs** 里看

`api/playlist.js` 用的是 Node 18+ 的全局 `fetch`，Vercel 默认运行时即可，不需要 `package.json`。

**注意**：Vercel 默认走海外节点，网易云可能对海外 IP 做风控（返回空数据或验证页）。如果链接导入不稳定，把 `apiBase` 指向部署在国内服务器上的同一接口——这个文件也可以直接放进任意 Node 服务或云函数里用。

## 跳转播放

- 有 `neteaseId` 且是移动端：先尝试 `orpheus://song/{id}`，1.3 秒内页面没被切走就回落到网页版歌曲页
- 没有 `neteaseId`（演示数据）：打开网易云网页搜索
- 微信内置浏览器拦截自定义 scheme，页面顶部会提示到浏览器打开
- iOS 首次唤起可能弹一次「是否打开网易云音乐」，属正常现象

## 调参

`js/app.js` 顶部：

```js
var SPACING   = 150;  // 唱片之间的纵向间距
var DEPTH     = 42;   // 每张唱片的 Z 轴进退
var BASE_TILT = 60;   // 基础倾角（越大越"平躺"）
var TILT_STEP = 2;    // 越远倾角增量
var Y_OFFSET  = -160; // 整条架子相对舞台中心上移
```

`css/style.css` 里 `--card: min(68vw, 370px)` 控制唱片尺寸。

## 已知限制

- **不播放音频**。只做可视化与跳转，规避版权和平台限制。
- 演示封面是 canvas 生成的抽象封面，不是真实专辑图。
- 链接导入需要部署到 Vercel（或自建代理）；文本导入永远可用。
- 单个歌单最多渲染 150 首，超出会截断。
- 手势使用 Pointer Events，需要 iOS 13+ / 现代 Android 浏览器。

## 下一步可以做

- Service Worker 离线缓存
- 歌单封面作为第 0 张唱片
- 长按唱片快速预览
- 分享海报（canvas 导出）
- 接入真实专辑封面 + 模糊占位图
