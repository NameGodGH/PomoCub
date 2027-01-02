# 🐻 小熊番茄 PomoCub

**面向高考生的 Windows 桌面番茄钟 + 防分心学习工具** —— 本地单机、无需账号、数据不出本机。

🧸🧸🧸
因本人是高中生，要参加27年高考，近期没有太多时间搞代码，欢迎各位在Issues上提，我有时间会迭代，方便和我一样需要工具来实现自律的人。如果好用，请给我一个star吧！

[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2B-blue)]()
[![Electron](https://img.shields.io/badge/Electron-33-9feaf9)]()
[![Vue](https://img.shields.io/badge/Vue-3-42b883)]()
[![Version](https://img.shields.io/badge/version-0.3.3-ff6b57)]()

> 电脑既是学习工具，也是最大的娱乐入口。小熊番茄为「在电脑前备考」这个场景而生：
> 拦住游戏与视频、放行网课与词典、用一只小熊陪你专注，并用数据帮你发现偏科。

---

## ✨ 功能亮点

| 模块 | 说明 |
|---|---|
| 🍅 **三模式番茄钟** | 标准番茄 / 正计时刷题 / 一次性倒计时；严格（不可暂停）与宽容两档自律模式 |
| 🛡️ **两档防分心**（核心差异） | **温和**：切到黑名单软件小熊提醒并记录；**学霸强拦截**：专注期仅白名单可用，其余全屏遮挡 + 冷静确认 + 如实记录 |
| 📋 **任务级拦截策略** | 每个任务可单独指定档位；按科目自动放行学习软件（数学→计算器/GeoGebra，英语→词典） |
| 🧸 **陪伴式小熊** | 陪学动画、走神提醒、鼓励与安慰、成长里程碑、高考许愿墙——是学伴，不是监工 |
| 📊 **学习统计** | 今日概览、学科时间分布（发现偏科）、7 日趋势、走神分析与误报标记 |
| 🎓 **高考场景** | 高考倒计时常驻（今日页/悬浮窗/托盘）；**自定义考试倒计时**（如浙江首考）；浙江 7 选 3 选科向导 |
| 🪟 **桌面级交互** | 双模式悬浮窗（计时/计划速览、半透明）；**hover 动态点击穿透**（v0.2.3）：移入即可操作、移开自动恢复穿透，网课不挡课件；托盘常驻、任务栏进度、全局快捷键 |
| 💬 **励志名言** | 今日页 50 条名言库，每 30 分钟轮换一条 |
| 🔒 **隐私承诺** | 窗口监测仅记录「进程名 + 时间」，不截屏、不记录输入、不联网上传；全部数据只存本机 |
| 🎵 **白噪音**（v0.2.0） | 专注/休息时可播雨声、白噪、粉噪、棕噪；程序化合成不联网，音量随你调 |
| 📖 **日报周报**（v0.2.0） | 小熊写的每日/每周回顾，一键复制去写日记；只陈述事实，不评判 |
| 🔐 **自律密码**（v0.2.0） | 想放弃番茄得先输密码——防的是三分钟的冲动，不是你 |
| 📝 **模拟考**（v0.2.0） | 45/60/90/120 分钟整卷模拟，强制严格档，考完弹考纪卡 |
| 🌙 **就寝锁**（v0.2.0） | 到点全屏轻提醒该睡觉了，可贪睡 3 次；小熊不锁电脑，只搭提醒的台子 |
| 🗓️ **打卡日历 + 成就墙**（v0.2.4） | 当月热力月历（颜色越深当天专注越久）+ 连续打卡天数；12 枚成就徽章带解锁进度 |
| ☕ **休息提醒**（v0.2.4） | 护眼 20-20-20 / 喝水 / 站立三档，间隔可调；休息中的番茄不提醒 |
| 🎯 **每日专注目标**（v0.2.4） | 今日页进度条 + 悬浮窗头部 🍅x/y + 托盘进度，达成时小熊冒泡庆祝 |
| 📤 **数据导出**（v0.2.4，v0.3.2 补名称与本地时间） | 一键导出番茄记录 / 任务清单 / 分心记录三段 CSV（UTF-8 BOM，Excel 直接打开不乱码）；番茄记录与分心记录都直接给「科目」名称（分心还能顺查番茄），模式/状态/优先级等枚举列一律中文，不用对着 ID 与英文枚举猜，导出即可按科目做透视 |
| 🎯 **科目周目标**（v0.2.5） | 给重点科目定每周番茄数，统计页看进度条，周一自动重开；没达标不焦虑，达标有 🎉 |
| 📦 **数据备份 / 恢复**（v0.2.5） | 一键导出 JSON 全量备份（科目/任务/番茄/走神/速记/设置），换机或误删一键还原 |
| ⏱️ **估时校准**（v0.2.5） | 对比任务预估与实际用时，「实际 ÷ 预估」告诉你该排紧还是排松 |
| 🖼️ **专注分享卡**（v0.2.5） | 一键生成专属学习成就海报，复制到聊天或保存均可 |
| 🌐 **网站使用统计**（v0.2.6） | 配合 Chrome/Edge 伴生扩展，自动记录今天在各个网站花了多少时间，日报一目了然 |
| 🎨 **主题装扮**（v0.2.6） | 5 套配色主题（奶油/樱花/薄荷/海洋/墨色）+ 悬浮窗小熊装扮徽章 |
| 🚫 **网站拦截**（v0.2.7） | 专注中自动拦截名单内网站（去 bilibili.com 之类的域名即可，含全部子域），跳转到小熊提醒页；休息放行、结束专注自动恢复。需 Chrome/Edge 伴生扩展，温和模式即生效 |
| 📈 **高效时段热力图 + 走神来源 Top5**（v0.2.9） | 统计页新增：一眼看清一天中哪个时段最专注、哪些来源最容易让你分心 |
| 🛠️ **稳定性大修**（v0.3.0） | 六轮审计精修：设置读写全字段兜底（坏数据不再弄崩界面）、黑/白名单与悬浮窗坐标加校验、窗口沙箱加固、模拟考真正强制严格档、连续打卡天数与统计页口径统一；启动失败有中文弹窗提示，复制报表失败会提示重试 |
| 🧪 **代码层自查八修**（v0.3.1） | 第七轮逐文件代码自查：连续打卡改用全历史（不再被 14 天截断）、系统深浅色切换真正跟随（主界面 + 悬浮窗）、就寝锁钟点实时走时、放弃番茄重新出现安慰气泡；速记文本加长度上限 |
| 🕗 **导出时间本地化**（v0.3.2） | 导出的 CSV「开始/结束/创建/完成时间」列与诊断文件名一律按本地时区显示（库内仍存 UTC ISO，跨时区与排序不受影响）——东八区不再看到早 8 小时的怪时间 |
| ✏️ **科目重命名**（v0.3.2） | 任务页科目标签双击即改名，Enter 保存 / Esc 取消；名字自动去首尾空格、折叠多余空白、限长 24 字，空名由主进程拒绝——打错科目不用删掉重建，历史归属与任务关联都不丢 |
| 🌅 **跨天自动换天**（v0.3.2） | 电脑整夜开着也不怕：主进程每秒比对本地日期，一过零点就通知所有窗口换天——「今日番茄数」从 0 开始、今日待办按新的一天重取、统计页「今天」高亮与周目标进度跟着走，不用重启程序；任务页「今日」筛选与今日页同一口径（顺延到明天的任务不会两边打架，往天的完成实例也不再堆在「今日」里） |
| ✏️ **专注速记上屏**（v0.3.2） | 专注中按 `Alt+Shift+N` 记下的一行念头，现在直接列在专注页的「✏️ 专注速记」卡里，也能随手补一条（Enter 保存）；速记挂在当前这条番茄记录上，暂停时不丢，结束专注自动收起，导出/备份里都还在；记错的一条可在卡里一键删除（✕） |
| 🔔 **事件订阅可退订**（v0.3.2） | 修掉一处隐性内存泄漏：preload 的事件订阅原来只能加不能退，页面每进一次「专注」就多留一条常驻监听，长时间使用后一次速记会触发多轮数据库查询。现在 `pc.onEvent` 返回退订函数，专注页卸载时成对解绑（并补了退订后不再收事件、二次退订安全的自动化断言） |
| 🗒️ **速记回看**（v0.3.3） | 统计页新增「🗒️ 速记回看」卡：把跨番茄、跨天记下的速记按时间倒序汇总一屏（每条带日期与科目，最近 20 条），记错的直接点 ✕ 删除——专注时随手丢下的一行念头，事后不用再翻回那天的番茄里找 |
| 🔌 **IPC 三层一致性护栏**（v0.3.2） | 清理两条只注册、没人调用的死通道（`pc:stats:records` / `pc:float:toggle`），并新增静态一致性测试：主进程 `ipcMain.handle`、preload 白名单、渲染层 `invoke` 三份源码互相对账，缺注册、留死通道、拼错通道名都会当场测试失败 |

## 📥 下载与运行

**最新版 v0.3.3 直链**：[安装版](https://github.com/NameGodGH/PomoCub/releases/download/v0.3.3/PomoCub-0.3.3-Setup.exe) · [便携版](https://github.com/NameGodGH/PomoCub/releases/download/v0.3.3/PomoCub-0.3.3-Portable.exe)（更新说明见 [Releases](https://github.com/NameGodGH/PomoCub/releases/tag/v0.3.3)）

**方式一：安装版（推荐）**

- 到 **Releases** 页面下载 `小熊番茄安装版-x.y.z.exe`，双击安装到本机用户目录，自动创建桌面与开始菜单快捷方式
- 数据保存在 `C:\Users\<你>\AppData\Roaming\pomocub`，卸载不清数据

**方式二：便携版（免安装）**

- Releases 页面下载 `小熊番茄便携版-x.y.z.exe`，双击即用
- ⚠️ 便携版每次启动需现场解压约 285MB 到临时目录，若杀毒软件实时扫描导致解压失败（报 ENOENT/package.json），请重试一次或将小熊加入杀软白名单；受此影响更推荐安装版
- 系统要求：Windows 10 1809+ / Windows 11（x64）

**方式三：从源码运行**

```bash
git clone https://github.com/<你的用户名>/PomoCub.git
cd PomoCub
npm install      # .npmrc 已配置国内镜像；无需任何 C++ 编译环境
npm run dev      # 开发模式（热重载）
```

## ⌨️ 快捷键

| 键 | 功能 |
|---|---|
| `Alt+Shift+S` | 开始 / 暂停 / 继续 / 跳过休息 |
| `Alt+Shift+Q` | 快速添加任务（全局迷你窗） |
| `Alt+Shift+N` | 专注速记（不打断当前学习） |
| `Alt+Shift+M` | 呼出主界面 |

## 🚀 开发命令

```bash
npm run dev        # 开发（HMR）
npm test           # 单元测试（vitest，317 例：状态机 / 统计 / 监测 / 数据库 / 各新功能）
npm run typecheck  # 类型检查（tsc + vue-tsc）
npm run build      # 生产构建
npm run dist       # 打包双轨 exe（dist/小熊番茄安装版-x.y.z.exe + 小熊番茄便携版-x.y.z.exe）
node scripts/ui-verify.mjs   # CDP 自动化 UI 验证（隔离数据库，不碰真实数据；发版前必跑）
```

> 详细的目录结构说明、架构决策与换机开发步骤见 [开发指南.md](./开发指南.md)。

## 🗺️ 路线图

- [x] MVP：番茄三模式 / 待办与科目 / 两档防分心 / 小熊陪伴 / 基础统计 / 悬浮窗与托盘
- [x] V1.x（v0.2.0 已交付）：白噪音 🎵、日报周报 📖、自律密码 🔐、模拟考 📝、就寝锁 🌙（定时锁机的温和版）
- [x] v0.2.1–v0.2.3：悬浮窗 hover 点击穿透改版（托盘开关）、检查更新（默认关）、安装版/便携版双轨
- [x] V1.x（v0.2.4 已交付）：打卡日历 🗓️、成就徽章 🎖️、休息提醒 ☕、每日专注目标 🎯、数据导出 📤
- [x] V1.x（v0.2.5 已交付）：科目周目标 🎯、数据备份/恢复 📦、估时校准 ⏱️、专注分享卡 🖼️、休眠提醒限流 😴
- [x] V1.x（v0.2.6 已交付）：网站使用统计 🌐、主题装扮 🎨（5 套配色 + 小熊徽章）
- [x] V1.x（v0.2.7 已交付）：网站拦截二期 🚫（专注时温和拦截名单网站）
- [x] V1.x（v0.2.9 已交付）：高效时段热力图 📈 + 走神来源 Top5、安装器焕新；下线艾宾浩斯复习（回归专注本职），三轮审计精修
- [x] V1.x（v0.3.0 已交付）：第六轮全面审计六类缺陷修复——设置归一化全量兜底、名单与悬浮窗 IPC 校验、窗口沙箱加固、模拟考强制严格档、连续打卡口径统一、启动失败弹窗与复制失败提示
- [x] V1.x（v0.3.1 已交付）：第七轮代码层自查八项修复——连续打卡改用全历史（不再被 14 天截断）、系统深浅色跟随生效（主界面与悬浮窗）、就寝锁钟点实时走时、放弃番茄触发安慰气泡、类型补全与 IPC 文本边界
- [x] V1.x（v0.3.2 已交付）：科目重命名（任务页双击内联编辑 + 主进程名规范化：折叠空白/限长 24 字/拒绝空名）
- [x] V1.x（v0.3.2 已交付）：导出时间本地化（CSV 时间列 + 诊断文件名按本地时区，不再直出 UTC）
- [x] V1.x（v0.3.2 已交付）：CSV 导出可读性（番茄给「任务/科目」、分心顺查「科目」，模式/状态/优先级/分心类型等枚举列中文化）
- [x] V1.x（v0.3.2 已交付）：跨天自动换天（主进程检测本地日变化 → 广播 day-changed → 今日数/待办/统计/托盘一起换天，删掉三处页面轮询）
- [x] V1.x（v0.3.2 已交付）：任务页「今日」筛选与主进程同口径（抽 shared/today-list 纯函数：顺延到明天的、往天的完成实例不再混进「今日」；补上 `is_today` 前置条件，并加真实 SQLite 口径一致性测试防漂移）
- [x] V1.x（v0.3.2 已交付）：专注速记上屏（把已落库的速记接回专注页：按当前番茄记录 id 拉取列表、可手动补记、结束专注后收起；`pc:notes:add` 死通道接活）
- [x] v0.3.3 已交付：速记可删除（专注页 `✕` 一键删除 + 新通道 `pc:notes:remove`；顺带修掉速记列表列名未别名导致 `pomodoroId`/`createdAt` 恒为 undefined 的类型谎报）
- [x] v0.3.3 已交付：速记回看（统计页跨番茄跨天汇总最近速记，带日期与科目、可一键删除；新通道 `pc:notes:recent`，LEFT JOIN 番茄取 `day_key`/`subject_id`，没挂番茄的速记也不丢）
- [x] V1.x（v0.3.2 已交付）：事件订阅可退订（preload `onEvent` 返回 disposer，专注页 `onUnmounted` 成对解绑，ui-verify 断言退订后不再收事件）
- [ ] V2.x：桌面宠物、更多陪伴玩法
- 完整规划见 [小熊番茄功能设计-V1.0.md](./小熊番茄功能设计-V1.0.md)

## 📄 文档

- [小熊番茄功能设计-V1.0.md](./小熊番茄功能设计-V1.0.md) —— 产品设计定稿（模块/状态机/分期路线）
- [开发指南.md](./开发指南.md) —— 目录职责 / 换机开发 / 发版流程
- [plans/技术选型论证-2026-11-07.md](./plans/技术选型论证-2026-11-07.md) —— Electron vs Tauri vs WPF 决策矩阵

## 📜 许可证

[MIT License](./LICENSE) © 2026 蔡骐阳

软件内置声明：**作者 蔡骐阳 · 授权高考生免费试用**。

---

# 🐻 PomoCub (English)

**A Windows desktop Pomodoro + anti-distraction study tool for Chinese Gaokao (college entrance exam) students.** Fully offline — no account, no cloud, your data never leaves your PC.

PomoCub addresses a unique pain point: the same PC is both a study tool (online classes, dictionaries, Office) and the biggest source of distraction (games, videos). It ships with:

- 🍅 **3 timer modes** — classic Pomodoro, stopwatch for problem-solving drills, one-shot countdown; strict / lenient discipline modes
- 🛡️ **Two-tier distraction blocking** — *Gentle*: bear reminds you and logs when you switch to blacklisted apps; *Strict Focus*: full-screen shield on anything not whitelisted (online-class, dictionary and Office apps stay available), with a 5-second calm-down confirm and honest logging
- 📋 **Per-task policy** — each task can override the blocking tier; subjects auto-whitelist their tools (Math → calculator/GeoGebra)
- 🧸 **A companion bear** — study animations, gentle nudges, encouragement, milestones and a "dream school" wall; a study buddy, never a warden
- 📊 **Insights** — daily summary, per-subject time distribution (spot weak subjects), 7-day trend, distraction log with false-positive marking
- 🎓 **Gaokao-first** — countdown everywhere (today page / floating widget / tray), custom exam countdown (e.g. Zhejiang first-round exam), Zhejiang 7-choose-3 subject onboarding
- 🪟 **Desktop-native** — dual-mode floating widget (timer / today's plan, translucent, click-through for online classes), tray, taskbar progress, global hotkeys
- 🔒 **Privacy** — window monitoring records only *process name + timestamp*. No screenshots, no keystrokes, no network upload.

- 🗓️ **New in v0.2.4** — check-in calendar with streaks, 12 achievement badges, eye/water/stretch rest reminders, daily focus goal (today page + floating widget + tray), one-click CSV export.
- 🎯 **New in v0.2.5** — per-subject weekly goals, full JSON backup & restore, task-estimate calibration, shareable focus achievement card, sleep-resume reminder throttling.
- 🌐🎨 **New in v0.2.6** — per-website usage stats (via companion extension), 5 color themes + bear badge dress-up for the floating widget.
- 🚫 **New in v0.2.7** — website blocking during focus sessions (gentle mode, companion extension, redirects listed domains to a friendly bear page).
- 📈 **New in v0.2.9** — focus-time heatmap + top-5 distraction sources, refreshed installer wizard; Ebbinghaus review removed (back to core focus).
- 🛠️ **New in v0.3.0** — stability pass from six audit rounds: full-field settings normalization (corrupt data can no longer break the UI), validation on list / floating-widget IPC payloads, window sandbox hardening, exam mode actually enforces strict discipline, unified streak calculation, plus a Chinese startup-failure dialog and clearer clipboard-retry feedback.
- ✏️🔌 **New in v0.3.2** — subject rename (double-click a subject chip, Enter to save, names normalized to 24 chars), readable CSV export (local timestamps, task/subject names, Chinese enum labels), automatic day rollover at midnight without restarting, task-page "today" filter now shares one pure function with the main process (with a real-SQLite parity test), focus-session scratch notes shown on the focus page (`pc:notes:add` revived), `pc.onEvent` now returns an unsubscribe function (fixes a listener leak), plus two dead IPC channels removed and a new static three-layer IPC consistency test.
- 🗒️ **New in v0.3.3** — quick notes get a history view: the stats page now lists recent notes across pomodoros and days (with date + subject), and any mistaken note can be deleted from either the focus page or the history card.
- 🛠️ **New in v0.3.1** — code-level self-audit round seven: the bear-page streak now uses full history (no longer truncated at 14 days), system dark/light changes are actually followed (main window + floating widget), the bedtime shield clock ticks live, abandoning a pomodoro shows the comfort bubble again, plus type completeness and IPC text bounds.

**Download** — grab `PomoCub-0.3.3-Setup.exe` (installer, recommended) or `PomoCub-0.3.3-Portable.exe` from the [Releases page](https://github.com/NameGodGH/PomoCub/releases/tag/v0.3.3) (Windows 10 1809+, x64).

**Develop** — `npm install && npm run dev`. Zero native compilation required. See [开发指南.md](./开发指南.md) (Chinese) for the full architecture guide.

License: [MIT](./LICENSE) © 2026 Cai Qiyang — free for Gaokao students.
