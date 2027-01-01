# Big Brain Arcade (BBArcade)

Central platform, shared account kit, and deployment pipeline for **ZhapiVille**, **FaceOff**, **BladeShadow**, and **ChangMing**. Backend services (accounts, cloud saves, leaderboards, and multiplayer relays) run on Supabase.

## Automated Deployment

Pushing to `main` automatically builds, tests, and deploys `bbarcade.fun` through GitHub Actions. Keep unfinished work on a branch until verified.

- **Triggers**: Any push or merge to `main`, plus scheduled checks every 10 minutes for new live releases of **FaceOff** and **BladeShadow**.
- **Workflows**:
  - `Deploy BBArcade` (`.github/workflows/deploy.yml`): Builds the site bundle, runs `tests/ci.mjs`, publishes to `gh-pages`, and verifies `bbarcade.fun/deploy.json`.
  - `Sync Integrated Games` (`.github/workflows/faceoff.yml`): Checks for updated FaceOff and BladeShadow releases and triggers `Deploy BBArcade`.
- **Developer Portal Secret**: Set `BB_DEV_KEY` (or pre-hashed `BB_DEV_KEY_HASH`) in repository Actions secrets to inject only a one-way SHA-256 hash at build time. Raw keys are never committed or logged.
- **Rollback**: Open **Actions** → **Deploy BBArcade** → **Run workflow** and enter a previous commit SHA on `main`, or revert the commit on `main`.
- **Database Migrations**: SQL files in `supabase/*.sql` are never executed automatically. Run required migrations before merging dependent changes.
- **Direct `gh-pages` Pushes**: Avoid pushing manually to `gh-pages`; `tools/live.mjs` pauses automatic deployment if unexpected manual edits are detected.

Supporting scripts: `tools/build.mjs`, `tests/ci.mjs`, `tools/live.mjs`, and `tools/set-dev-key.mjs`.

## Versioning And Changelog

- **Baseline Version**: `v1.0.0` is the unified SemVer baseline across **Platform**, **ZhapiVille**, **FaceOff**, **BladeShadow**, and **ChangMing** (current release: `v1.2.0`).
- **Daily Release Limit**: Version numbers increment at most once per calendar day (`YYYY-MM-DD`, enforced by `tests/dev-infra.mjs`), consolidating same-day updates under the active release while appending continuous chronological blocks in `site-kit/changelog/changelog.json`.
- **Update Notifications & Taskbar**: The homepage uses a compact top-left floating menu (Changelog History, What's New, Feedback, Language, GitHub) and `buildId`-based update detection that merges multi-deploy changes into a single What's New modal.
- **Centralised Config & Feedback Relay**: Game metadata lives in `site-kit/bb-games.json`, shared version/relay configuration in `site-kit/bb-config.js`, shared UI primitives in `site-kit/bb-ui.css`, and zero-login issue reporting in `worker/feedback-relay/`.
- **Contributor Attribution**: Use GitHub usernames (e.g., `AMFI-Disable`, `AMFI-Quiet`, `LuffyXing55`, `HilbertQiu`) alongside agent/app attribution (e.g., `Antigravity`) in changelog entries while preserving individual color coding and existing Git history.

## 一句话说明

- **账号**：BBArcade 账号就是 FaceOff 账号，同一个 Supabase 项目、同一套用户名规则。FaceOff 的老玩家用原来的用户名和密码直接登录；在 BBArcade 新注册的号也能登录 FaceOff。
- **Supabase 里只加了两张新表**：`cm_saves`（《长明》存档，只有本人读写）和 `cm_board`（英雄榜，谁都能读，只能写自己那一行）。FaceOff 原有的 8 张表、9 个账号和它们的数据都没动。
- **网址**：首页 `bbarcade.fun/`，游戏在 `/changming/`、`/faceoff/`。同一个域名下登录一次，首页和每个游戏都认得。

## 文件

| 文件 | 用处 |
| --- | --- |
| `supabase/schema.sql` | 建两张新表的脚本，已经在 faceoff 项目里执行过（迁移名 `bbarcade_changming_tables`）。文件开头写了怎么撤销。 |
| `site-kit/vendor/supabase.js` | Supabase 官方的浏览器库（2.120.1），放在自己站上，不依赖外部 CDN。 |
| `site-kit/bb-config.js` | 后台地址和公开钥匙（这把钥匙本来就是公开的，权限靠数据库规则管）。 |
| `site-kit/bb-auth.js` | 账号：登录、注册、退出。首页和每个游戏共用。 |
| `site-kit/hub/bb-account.js`、`bb-account.css` | 首页右上角的账号按钮（一枚游戏币）和登录面板。 |
| `hub/` | 首页的源码。 |
| `games/changming/` | 《长明》的源码（2026-12-27 上线的重做版，多个存档位）。 |
| `site-kit/root/` | `CNAME`（域名）和 `.nojekyll`，少了网站就打不开。 |
| `site-kit/changming/cloud-bb.js` | 《长明》的云：存档、榜、对台戏房间，接到 Supabase。 |
| `site-kit/changming/net-bb.js` | 登录状态变了重新取存档；以前没登录时留下的进度，登录或注册后并进账号（局数、胜场相加，最高分取高的），云端收下了才删；每个账号在这台设备上各收各的，换号不会串；退出时先存再清。 |
| `site-kit/changming/gate.js`、`gate.css` | 《长明》的登录页，**必须登录才能玩**（2026-12-25 起，没有游客入口）。没登录、账号文件没加载出来、云端存档没取到，游戏都不开始；玩的时候退出登录（在哪一页退都算）会回到这里。 |
| `site-kit/changming/account-ui.js` | 《长明》戏牌里的账号和退出，用游戏自己的样式。登录和注册在 gate.js。 |
| `site-kit/changming/race-bb.js` | 对台戏走 BBArcade 的通道。 |
| `site-kit/faceoff/hub-link.js` | `/faceoff/` 比 FaceOff 原样多出来的唯一一个文件：第一次来时把老网址上的进度搬过来，和首页共用一个登录。 |
| `site-kit/hub/hub-faceoff.js`、`hub-faceoff.css`、`fo/` | 首页上《对枪 FACEOFF》那台机器和它的画。 |
| `tools/add-faceoff.mjs` | 把 FaceOff 装进拼好的网站，用法见下面「《对枪 FACEOFF》」。 |
| `site-kit/404.html` | 找不到页面时显示的页。 |
| `site-kit/icon/` | 网站图标：一根摇杆，球头是一颗粉色的大脑。首页、《长明》、`/faceoff/` 和 404 页共用；《扎啤小镇》用它自己的。 |
| `tools/build.mjs` | 从这个仓库拼出整站，每一块从哪来写在文件开头。 |
| `tools/add-changming.mjs` | 把《长明》接上账号和登录页，放进网站。`build.mjs` 会带上它。 |
| `tools/live.mjs` | 自动上线的后半段：取 FaceOff 和刃影、发到 `gh-pages`、核对线上。 |
| `tests/ci.mjs` | 上线前要过的全部检查，不用装东西：`node tests/ci.mjs <拼好的文件夹>`。`tests/` 里新加的检查会自动算进来。 |
| `tests/changming/` | 《长明》的检查：乱打、出牌建议（自动上线会跑），登录页和云存档 `gate.mjs`（要装 happy-dom）。 |
| `tools/icon.mjs` | 画 `site-kit/icon/` 里的图标：`node tools/icon.mjs <装有 @resvg/resvg-js 的 node_modules>`。最小的 16 像素那张是一格一格点出来的，不是大图缩的。 |
| `tests/run.mjs`、`tests/fake-supabase.js` | 用假后台把整站跑一遍的检查（要装 jsdom）。其中《长明》的几项是照旧版写的，重做版上线后还没跟着改。 |
| `tests/icon.mjs` | 检查每一页写的图标都找得到、大小对得上：`node tests/icon.mjs <拼好的文件夹>`，不用装东西。 |

## 怎么在自己电脑上拼网站

```
git clone https://github.com/BigBrainDevBros/FaceOff faceoff
git clone --depth 1 https://github.com/BigBrainDevBros/BladeShadow.git bladeshadow
node tools/build.mjs --faceoff faceoff --bladeshadow bladeshadow --out <新的空文件夹>
node tests/ci.mjs <拼好的文件夹>
```

和自动上线用的是同一套，拼出来的和线上一样（线上只多一个 `deploy.json`）。

对《长明》和《扎啤小镇》页面的改动，都由 `tools/add-changming.mjs`、`tools/add-cozyville.mjs` 在拼好的那一份上做，源码不动；每一处按原文找，找不到就停下来报是哪一处，不会改错地方。

## 账号规则（和 FaceOff 的 `src/meta/account.js` 一致，测试里逐个对照过）

- 用户名 1 到 24 个字：字母、数字、下划线、汉字，中间可以隔一个空格、点、间隔号或短横；不分大小写。只差这些间隔的名字（Big Brain Bro 和 BigBrainBro）算同一个，后来的人用不了。换成内部地址时，老写法超过 62 个字符的长名字改用指纹（见 `site-kit/bb-auth.js` 的 `local`），FaceOff 两处要一样。
- 密码至少 6 位。**没有找回密码**（FaceOff 也没有）。
- 玩家只看得到用户名。用户名在后台换成一个内部地址：`p-` + 小写用户名（其他字符写成 `_` + 4 位编码）+ `@bigbraindevbros.github.io`，这个域名被拒时换 `@users.noreply.github.com`。
- 登录状态存在浏览器里，键名 `bb.auth`。FaceOff 用的是另一个键（`faceoff.auth.v1`），由 `hub-link.js` 让两边始终是同一个人。

## 《扎啤小镇》（Zhapiville，/zhapiville/，原名《小城》Cozyville，2026-12-22 改名）

改名只改玩家看得到的地方。文件夹 `site-kit/cozyville/`、文件名、样式名、数据库的 `cz_` 表、浏览器里存东西的键名都还是旧名：动了它们，老玩家的进度就找不到了。
旧地址 `/cozyville/` 是一页转过去的（`site-kit/cozyville/moved.html`），会带上网址后面的邀请参数；那个文件夹里其他旧文件先留着，改名前打开、还没刷新的页面还在用。
游戏源码在 `games/zhapiville/`。标志由 `python3 -I tools/zhapiville-logo.py games/zhapiville site-kit/cozyville/art` 画出来（四个字是按笔画搭的像素字，不是字库里的）。

《扎啤小镇》是像素小镇游戏，页面原样放在 `/zhapiville/`，**必须登录 BBArcade 账号才能玩**，进度存在账号里，换设备登录也在。

| 文件 | 用处 |
| --- | --- |
| `supabase/cozyville.sql` | 建 `cz_saves` 表的脚本（每个账号一行，只有本人读写，不能删），已在 faceoff 项目里执行（迁移名 `bbarcade_cozyville_saves`）。文件开头写了怎么撤销。 |
| `site-kit/cozyville/cloud-save.js` | 云存档。游戏原本把进度写进浏览器，这里换成一个“存到账号里”的存储：进城前先取云上的存档，之后每次改动隔两三秒存一次，关页面时再补一次。 |
| `site-kit/cozyville/gate.js`、`gate.css` | 进城前的登录页，用游戏自己的像素素材。没登录、存档没取到，游戏都不开始。 |
| `site-kit/cozyville/art/` | 登录页的背景、首页机器屏幕里的画和三个小图标，都是用游戏的素材拼的。 |
| `site-kit/hub/hub-cozyville.js`、`hub-cozyville.css` | 首页上《扎啤小镇》那台草绿色的游戏机。 |
| `tools/add-cozyville.mjs` | 把游戏和上面这些装进已经拼好的网站：`node tools/add-cozyville.mjs --game games/zhapiville --site <网站文件夹>`（加 `--no-hub` 就只放游戏、首页不动）。可以重复运行。 |
| `tools/cozyville-art.py` | 重新生成 `art/` 里的图：`python3 -I tools/cozyville-art.py games/zhapiville site-kit/cozyville/art`。 |
| `tests/cozyville.mjs` | 检查（45 项）：`node tests/cozyville.mjs <网站文件夹> <装有 jsdom 的 node_modules>`。 |
| `supabase/cozyville-town.sql` | “城里只有真人”用的表和规矩（`cz_players`、`cz_listings`、`cz_sales`、`cz_stalls`、`cz_gifts`、`cz_notes`、`cz_signs`、`cz_helps`、`cz_wild`，函数 `cz_buy`、`cz_towns`），已在 faceoff 项目里执行（迁移名 `cozyville_town_real_players`）。文件开头写了怎么撤销。 |
| `supabase/zhapiville-long-names.sql`、`supabase/bb-rename.sql` | 名字最长 24 个字；全站一个用户名，自己能改（函数 `bb_rename`，30 天 3 次，旧名字替原主人留 30 天）。按这个顺序在 `zhapiville-names.sql` 之后跑，**先跑脚本再发网页**。各有一份 `-undo.sql`。 |
| `tests/bb-rename.sql`、`tests/rename.mjs` | 改名的检查：前一个只在本机的 Postgres 上跑（跑完自动回滚），后一个用假的 Supabase 走一遍首页、《长明》和镇上的改名。 |
| `supabase/bb-merge.sql` | 合并账号：两个号都用密码登录过才能并，三个游戏的进度合到留下的那个号，30 天内能退回。在 `bb-rename.sql` 之后跑，**先跑脚本再发网页**；没跑的时候首页会说“还没开通”，别的不受影响。撤销用 `bb-merge-undo.sql`（两张记录表留着，免得丢了退路）。 |
| `tests/bb-merge.sql`、`tests/merge.mjs` | 合并账号的检查：前一个只在本机的 Postgres 上跑（跑完自动回滚），后一个用假的 Supabase 把首页面板从头走到尾：`node tests/merge.mjs <网站文件夹> <node_modules> [FaceOff 的 src/meta]`。 |
| `tests/cozyville-town.mjs`、`tests/fake-cz-db.js` | 联网那一面的检查（230 项，用一个照着 SQL 写的假数据库，模拟几个玩家）：`node tests/cozyville-town.mjs games/zhapiville`。不用 jsdom。 |

对游戏页面的改动只有四处，都由 add-cozyville.mjs 在网站那一份上做，原页面不动；页面以后改了、找不到原文，工具会停下来报是哪一处：

1. `index.html`：多加载账号和云存档的 5 个脚本、一份样式；登录页还开着时不报“加载太久”；页面头里加发链接时的预览（标题、一句话、图）。
2. `src/main.js`：先过登录页，再用云存档和账号的连接开游戏（`createGame({ mode: 'local', storage: CZ.storage, live: CZ.live })`）。
3. `src/game.js`：把 `storage` 传给存档层（存档层本来就留了这个口子）。
4. `src/ui/account.js`：账号页里的说明换成“进度跟着账号走”；退出登录前先把进度存上去。

作者署名“作者 Luffy · 与 Claude 协作”有三处：《扎啤小镇》登录页最底下、游戏里账号面板最底下（游戏没有设置面板）、首页最底下（`site-kit/hub/bb-credit.css`）。都由 add-cozyville.mjs 装上。

### 城里只有真人（2026-12-22）

游戏里原来的假邻居（NPC 居民、路人、摊主、交易行里自动来买的“邻居”）都拿掉了，城里只画登录了的真人玩家；没有别人在线，城里就是空的。

- **住进哪座城**：第一次进城时在 `cz_players` 里占一个位置（一座城 10 户）。从邀请链接来的，住进邀请人的城（满了就去别的城）；其余的住进人最多、还没满的城；都满了开一座新城。
- **互相看得见**：同一个地方的人走 Supabase Realtime 的公开频道 `cz:<地方>`（在场 + 位置广播）；Realtime 连不上时退回到隔几秒读一次库。
- **真人之间的事**：交易行（`cz_listings`，买走用 `cz_buy` 一步做完，货款进 `cz_sales` 等卖家上线领）、广场摊位、小镇工程的捐献、留言板、串门留言、帮浇水、野外稀有点先到先得，都是玩家之间的，没有任何自动的买家或捐献者。
- **邀请**：游戏里的“邀请朋友”面板给出 `https://bbarcade.fun/zhapiville/?from=<名字>&u=<账号 id>`。登录页（gate.js）接住这两个参数，显示“某某邀请你来扎啤小镇做邻居”，记在浏览器里（7 天内有效），登录后交给游戏；两个人自动成为好友。没有任何奖励。
- **信任边界**：和云存档一样，玩家自己的进度由自己的浏览器说了算。数据库的规矩只保证“只能改自己的、买卖不会卖重、不能冒充别人”；别人传来的名字、样子、地、家具在显示前都洗一遍。改了自己浏览器的人可以给自己刷东西，这一点没有防。
- 没登录的预览页（claude.ai 上那一页）里没有别的玩家，城里只有自己。

两台设备同时开着同一个账号时，后存的那台会发现云上的进度已经变了，停下来让玩家接着最新的玩，不会互相盖掉。没有网时进度先留在这台设备上，连上网再存。

## 还没有在真环境里验证的

写这些文件的地方连不上 Supabase，所以下面几件事要等网站上线后在浏览器里试一次：

- 用一个 FaceOff 老账号登录；新注册一个号（看 FaceOff 的资料行有没有自动建好）。
- 云存档、英雄榜在真后台上读写（数据库的权限规则已经单独测过：别人的存档读不到、别人的榜改不了、超范围的分数写不进）。
- 对台戏用的是 Supabase 的实时通道，需要项目里“实时”功能开着并允许公开频道（默认是开的）。
- 页面在浏览器里实际的样子，包括首页那枚币和登录面板。
- 页面用了 Google 字体，中国大陆的玩家可能加载不出来，会退回系统字体。

## 已知的限制

- 榜上的分数是玩家自己的浏览器报上来的，数据库只挡超范围的值，挡不住改分。要防作弊得把算分搬到服务器上，这次没做。
- Supabase 是免费版：项目一周没人用会暂停，要手动恢复。

## 《对枪 FACEOFF》（/faceoff/）

游戏的源码在 FaceOff 仓库，这里只放装好的一份，游戏文件一个字不改。老网址 `bigbraindevbros.github.io/FaceOff/` 照常能玩，两边是同一个账号、同一批对手。

```
node tools/add-faceoff.mjs --game <FaceOff 仓库文件夹> --site <拼好的网站>
node tests/faceoff-link.mjs <拼好的网站> <FaceOff 仓库文件夹> <node_modules> rules
node tests/faceoff-link.mjs <拼好的网站> <FaceOff 仓库文件夹> <node_modules> play
```

- FaceOff 发新版后，这里会自动跟上（见「自动上线」）。跟上之前的十几分钟里，两个网址的版本不一样，联机可能对不上。
- 要先装过《扎啤小镇》（`tools/add-cozyville.mjs`），首页的机器排在它后面。
- 老玩家的进度：浏览器按网址分开存东西。玩家第一次来时，`hub-link.js` 会带他去老网址的 `carry.html` 走一趟再回来，不到一秒，段位、战绩、僵尸纪录、设置都带过来。老网址那一份不删不改，登录凭证不带。老网址打不开就先正常玩，下次再搬。
- 所以 FaceOff 仓库根目录的 `carry.html` 不能删，老网址的 GitHub Pages 也不能关。
- FaceOff 改了存档的键名（`src/meta/account.js`、`cloudsave.js`、`cloudacct.js`），`hub-link.js` 要跟着改，再跑上面两套测试。

## 《刃影 BladeShadow》（/bladeshadow/）

游戏的源码在 BladeShadow 仓库，`build.mjs` 会用 `tools/add-bladeshadow.mjs` 把整个游戏放进 `/bladeshadow/`，自动上线也会跟着它的新版走。只放装好的一份（排除 `cloudflare/`、`renying-offline.html`、`src/`、`models/`、`tools/` 与 `docs/`）。独立站点 `bigbraindevbros.github.io/BladeShadow/` 照常游玩；在平台上打开时自动注入 `BB.auth` 与 `bb-link.js` 账号关联桥。

```
node tools/add-bladeshadow.mjs --game <BladeShadow 仓库文件夹> --site <拼好的网站>
node tests/bladeshadow-link.mjs
```

- `site-kit/bladeshadow/bb-link.js`：在 `BB.auth` 与 `CloudSave` 同时登录时，把 BladeShadow 账号与精简战绩摘要写入 Supabase `public.bs_links` 表（建表脚本：`supabase/bladeshadow-link.sql`，撤销脚本：`supabase/bladeshadow-link-undo.sql`）。
- `site-kit/hub/hub-bladeshadow.js`、`site-kit/hub/hub-bladeshadow.css`：首页游戏厅的《刃影》机柜与卡片样式。
- 要先装过《扎啤小镇》（`tools/add-cozyville.mjs`），首页的机器排在它后面；如果只放游戏不改首页，传 `--no-hub`。

## BBArcade 生态层（统一档案、跨游戏等级、挑战与社交）

- `supabase/bb-ecosystem.sql`（撤销脚本：`supabase/bb-ecosystem-undo.sql`）：新增 `bb_profiles`、`bb_daily_xp`、`bb_achievements`、`bb_challenge_progress`、`bb_community_weekly`、`bb_friends`、`bb_activity` 及 RPC `bb_record_activity`、`bb_profile_card`、`bb_leaderboard`。仅奖励平台经验与外观装扮，不打通各游戏内货币。
- `site-kit/bb-eco.js`：共享 SDK（`window.BB.eco`），离线或 SQL 未执行时自动回退至 `localStorage`（`bb.eco.v1`）。
- `site-kit/hub/bb-eco-ui.js`、`site-kit/hub/bb-eco-ui.css`：首页紧凑等级栏、单行「继续游玩」条、机柜进度角标及三个按需弹窗（档案与奖励、每周挑战、好友与统一排行）。
- `tests/bb-ecosystem.mjs`：零依赖单元测试。

## 《长明 ChangMing》（/changming/）

重做版源码已同步到 `games/changming/`，`site-kit/changming/` 保持一致。

```
node tools/add-changming.mjs --game games/changming --site <拼好的网站>
node tests/changming-sync.mjs
```

- 用户名长度统一为 24 个字符（`supabase/schema.sql` `cm_board_name_len`、`hall.js` `#pf-name`、`account-ui.js`、`cloud-bb.js`）。
- 已接入 `BB.eco`（开场记录 `play`、写榜记录 `run`/`daily`，并在名帖显示只读 `Lv N` 角标），独立打开时自动回退本地模式。
