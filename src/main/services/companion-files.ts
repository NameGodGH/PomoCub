/**
 * 小熊番茄 —— 浏览器伴生扩展文件源（统计浏览时长 + 专注期按名单拦截）
 *
 * 扩展不建独立仓库：全部文件以字符串常量内嵌在主进程，
 * CompanionService 注册时写盘到 %APPDATA%/pomocub/ 下的两个目录：
 *   companion-extension/  → 浏览器「加载已解压的扩展程序」指向这里
 *   companion-bridge/     → Native Messaging 主机（host.cmd + host.js + bridge.json + 主机 manifest）
 *
 * 扩展 ID 通过 manifest.key 固定（RSA SPKI 公钥），ID = sha256(SPKI DER) 前
 * 16 字节按 nibble 映射 a-p，永不变化 → 主机 manifest 的 allowed_origins
 * 可以写死，不依赖安装路径哈希。私钥从不落盘（Chrome 只需要公钥）。
 */

/** 桥接端口候选：从前往后挑第一个空闲的写进 bridge.json */
export const COMPANION_PORTS = [46920, 46921, 46922, 46923, 46924, 46925, 46926, 46927, 46928, 46929] as const

export const COMPANION_HOST_NAME = 'com.pomocub.companion'

/** manifest.key：固定 RSA SPKI 公钥（base64 DER）。 */
export const COMPANION_KEY_B64 =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAyycPrU1PJHuvGWFchplYrH9zzb9GwkAlqzyRzAEk0RN6bGxSYyZ4ZEppfxZN9Xe4xkTy+FMO3M8PRh4S+Hb5T2PrPbUW11XVe7TP6EWE1xWVSFwZuUwjh8YypznkqrqrUse5ObuUSH9s3SxZ2/RTqGt9JIA/laoGXlaDbXqAl/kSp0U30MRck+QdDZBKSrMVmq6MZ3eVZUyZ2qZd+7kT7+/O3QsinLCg/B4c/yUsGiRjwVHJj1I7Z12RHstR8xO+JYWgGYvlFhYL2s0eHU1uTU2xi8O46J2H/8EpixhCarvj7QQl58o7/22HqqprJGjOLvfUfEr5z/7aDABF4c+WeQIDAQAB'

/** 由 key 推导出的固定扩展 ID（生成脚本与 sha256 推导双重校验过）。 */
export const COMPANION_EXTENSION_ID = 'fcieaglgjeofeephmdjfenmfcmokeahd'

/** 伴生扩展自身版本（改 background.js 语义时记得同步 bump，提示用户重载扩展） */
export const COMPANION_EXTENSION_VERSION = '1.1.0'

/** 扩展 manifest.json（MV3；key 字段固定 ID） */
export function companionExtensionManifest(): string {
  return JSON.stringify(
    {
      manifest_version: 3,
      name: '小熊番茄伴生',
      version: COMPANION_EXTENSION_VERSION,
      description: '统计网站浏览时长，专注中按名单拦截分心网站（休息自动放行）。数据只存本机。',
      key: COMPANION_KEY_B64,
      permissions: ['tabs', 'idle', 'storage', 'alarms', 'nativeMessaging', 'declarativeNetRequest'],
      web_accessible_resources: [{ resources: ['blocked.html'], matches: ['<all_urls>'] }],
      background: { service_worker: 'background.js' }
    },
    null,
    2
  )
}

/** 扩展 background.js：service worker，分钟切片 + Native Messaging 上报 */
export const COMPANION_BACKGROUND_JS = "/* 小熊番茄伴生扩展 —— 后台 service worker\n * 只做一件事：如实记录「当前标签页是哪个网站、停了多久」，\n * 每分钟通过 Native Messaging 交给桌面端小熊番茄。\n * 立场：小熊是学伴不是监工 —— 无痕模式、非网页、本地地址一律不计。\n */\n'use strict'\n\nvar HOST_NAME = 'com.pomocub.companion'\nvar MAX_SEGMENT_SECONDS = 3600\nvar MAX_BUFFER_ROWS = 2000\nvar FLUSH_BATCH = 200\nvar IDLE_CHECK_SECONDS = 60\nvar DOMAIN_RE = /^[a-z0-9-]+(\\\\.[a-z0-9-]+)+$/\n\nvar seg = null // { domain, startedAt, durationSec }\nvar buffer = []\n\nfunction isIncognito() {\n  try { return chrome.extension.inIncognitoContext === true } catch (e) { return false }\n}\n\nfunction domainOf(url) {\n  var u\n  try { u = new URL(url) } catch (e) { return null }\n  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null\n  var h = u.hostname.toLowerCase().replace(/\\\\.+$/, '')\n  if (!h || h === 'localhost' || /^\\\\d+\\\\.\\\\d+\\\\.\\\\d+\\\\.\\\\d+$/.test(h) || /^[0-9a-f:]+$/.test(h)) return null\n  if (h.indexOf('www.') === 0) h = h.slice(4)\n  if (h.length < 3 || h.length > 100 || !DOMAIN_RE.test(h)) return null\n  return h\n}\n\nfunction save() {\n  return chrome.storage.local.set({ seg: seg, buffer: buffer }).catch(function () {})\n}\n\nfunction load() {\n  return chrome.storage.local.get(['seg', 'buffer']).then(function (d) {\n    seg = d && d.seg ? d.seg : null\n    buffer = d && Array.isArray(d.buffer) ? d.buffer : []\n  }).catch(function () {})\n}\n\nfunction currentUrl() {\n  return chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(function (tabs) {\n    var tab = tabs && tabs[0]\n    if (!tab || tab.incognito) return ''\n    return tab.url || ''\n  }).catch(function () { return '' })\n}\n\nfunction closeSeg() {\n  if (seg && seg.durationSec >= 1) {\n    buffer.push({ domain: seg.domain, startedAt: seg.startedAt, durationSec: Math.round(seg.durationSec) })\n    if (buffer.length > MAX_BUFFER_ROWS) buffer = buffer.slice(buffer.length - MAX_BUFFER_ROWS)\n  }\n  seg = null\n}\n\n/* 让 seg 与「当前聚焦窗口的活动标签页」对齐；没有可计的网页就把 seg 收进 buffer */\nfunction syncSeg() {\n  if (isIncognito()) { closeSeg(); return save() }\n  return currentUrl().then(function (url) {\n    var domain = domainOf(url)\n    if (!domain) { closeSeg(); return }\n    if (!seg || seg.domain !== domain) {\n      closeSeg()\n      seg = { domain: domain, startedAt: new Date().toISOString(), durationSec: 0 }\n    }\n  })\n}\n\nfunction flush() {\n  if (!buffer.length) return Promise.resolve()\n  var rows = buffer.slice(0, FLUSH_BATCH)\n  return chrome.runtime.sendNativeMessage(HOST_NAME, { kind: 'visits', rows: rows }).then(function (res) {\n    if (res && res.ok === true) buffer = buffer.slice(rows.length)\n  }).catch(function () { /* 桌面端没在运行：数据留在 buffer，下轮再试 */ })\n}\n\n/* ===== 网站拦截(v1.1):每分钟拉一次规则载荷,变化才 updateDynamicRules ===== */\nvar RULE_ID_MAX = 200\nvar lastRulesKey = ''\nfunction refreshRules() {\n  return chrome.runtime.sendNativeMessage(HOST_NAME, { kind: 'rules' }).then(function (res) {\n    if (!res || typeof res.enabled !== 'boolean' || !Array.isArray(res.rules)) return\n    var key = res.enabled + ':' + res.rules.map(function (r) { return r.condition.urlFilter }).join(',')\n    if (key === lastRulesKey) return\n    var removeIds = []\n    for (var i = 1; i <= RULE_ID_MAX; i++) removeIds.push(i)\n    var adds = res.enabled ? res.rules : []\n    chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: removeIds, addRules: adds }).then(function () {\n      lastRulesKey = key\n    }).catch(function () {})\n  }).catch(function () { /* 桌面端没在运行:保持现有规则 */ })\n}\nchrome.alarms.create('rules', { periodInMinutes: 1 })\nchrome.runtime.onStartup.addListener(load)\nchrome.runtime.onInstalled.addListener(load)\nload()\n\nchrome.tabs.onActivated.addListener(function () { syncSeg().then(save) })\nchrome.tabs.onUpdated.addListener(function (_tabId, info) { if (info.url) syncSeg().then(save) })\nchrome.windows.onFocusChanged.addListener(function (windowId) {\n  if (windowId === chrome.windows.WINDOW_ID_NONE) { closeSeg(); save() } else { syncSeg().then(save) }\n})\nchrome.idle.onStateChanged.addListener(function (state) {\n  if (state === 'active') syncSeg().then(save)\n  else { closeSeg(); save() }\n})\n\nchrome.alarms.create('tick', { periodInMinutes: 1 })\nchrome.alarms.create('flush', { periodInMinutes: 1 })\nchrome.alarms.onAlarm.addListener(function (alarm) {\n  if (alarm.name === 'tick') {\n    if (!seg) return\n    chrome.idle.queryState(IDLE_CHECK_SECONDS).then(function (state) {\n      if (state === 'active') {\n        seg.durationSec += 60\n        if (seg.durationSec >= MAX_SEGMENT_SECONDS) closeSeg()\n      }\n      save()\n    })\n  } else if (alarm.name === 'flush') {\n    flush().then(save)\n  } else if (alarm.name === 'rules') {\n    refreshRules()\n  }\n})\n"

/** Native Messaging 主机 host.js：纯 Node 长度帧 ↔ 本机 HTTP 桥 */
export const COMPANION_HOST_JS = "#!/usr/bin/env node\n/* 小熊番茄 Native Messaging 主机（纯 Node，无第三方依赖）\n * stdin/stdout 走 Chrome Native Messaging 4 字节小端长度帧；\n * 收到消息后转发给本机 127.0.0.1:<port> 的桥接 HTTP（token 见 bridge.json）。\n */\n'use strict'\nvar fs = require('fs')\nvar path = require('path')\nvar http = require('http')\n\nvar port = 0\nvar token = ''\ntry {\n  var b = JSON.parse(fs.readFileSync(path.join(__dirname, 'bridge.json'), 'utf8'))\n  port = Number(b.port) || 0\n  token = String(b.token || '')\n} catch (e) { /* bridge.json 不在：稍后以 no-bridge 应答 */ }\n\nfunction send(obj) {\n  var buf = Buffer.from(JSON.stringify(obj), 'utf8')\n  var head = Buffer.alloc(4)\n  head.writeUInt32LE(buf.length, 0)\n  try { process.stdout.write(head); process.stdout.write(buf) } catch (e) { /* 管道关闭 */ }\n}\n\nfunction call(method, reqPath, body) {\n  return new Promise(function (resolve) {\n    var data = body == null ? null : Buffer.from(JSON.stringify(body), 'utf8')\n    var headers = { 'x-pomocub-token': token }\n    if (data) { headers['content-type'] = 'application/json'; headers['content-length'] = data.length }\n    var req = http.request({ host: '127.0.0.1', port: port, path: reqPath, method: method, headers: headers, timeout: 4000 }, function (res) {\n      var chunks = []\n      res.on('data', function (c) { chunks.push(c) })\n      res.on('end', function () {\n        var out = null\n        try { out = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (e) {}\n        resolve({ status: res.statusCode, body: out })\n      })\n    })\n    req.on('error', function (e) { resolve({ status: 0, error: String((e && e.message) || e) }) })\n    req.on('timeout', function () { req.destroy(); resolve({ status: 0, error: 'timeout' }) })\n    if (data) req.write(data)\n    req.end()\n  })\n}\n\nvar queue = Promise.resolve()\nfunction handle(msg) {\n  queue = queue.then(function () { return handleOne(msg) }).catch(function () {})\n}\n\nfunction handleOne(msg) {\n  if (!port) { send({ ok: false, error: 'no-bridge' }); return }\n  if (msg && msg.kind === 'visits' && Array.isArray(msg.rows)) {\n    return call('POST', '/visits', { rows: msg.rows }).then(function (r) {\n      send({ kind: 'visits', ok: r.status === 200, accepted: r.body && r.body.inserted, status: r.status })\n    })\n  }\n  if (msg && msg.kind === 'ping') {\n    return call('GET', '/ping').then(function (r) {\n      send({ kind: 'ping', ok: r.status === 200, status: r.status })\n    })\n  }\n  if (msg && msg.kind === 'rules') {\n    return call('GET', '/rules').then(function (r) {\n      var b = r.body\n      if (r.status === 200 && b && typeof b.enabled === 'boolean' && Array.isArray(b.rules)) {\n        send({ kind: 'rules', ok: true, enabled: b.enabled, rules: b.rules })\n      } else {\n        send({ kind: 'rules', ok: false, status: r.status })\n      }\n    })\n  }\n  send({ ok: false, error: 'unknown-kind' })\n}\n\nvar pending = Buffer.alloc(0)\nprocess.stdin.on('data', function (chunk) {\n  pending = Buffer.concat([pending, chunk])\n  while (pending.length >= 4) {\n    var len = pending.readUInt32LE(0)\n    if (len <= 0 || len > 64 * 1024 * 1024) { process.exit(1) }\n    if (pending.length < 4 + len) break\n    var msg\n    try { msg = JSON.parse(pending.slice(4, 4 + len).toString('utf8')) } catch (e) { process.exit(1) }\n    pending = pending.slice(4 + len)\n    handle(msg)\n  }\n})\nprocess.stdin.on('end', function () { process.exit(0) })\n// 让 Node 心跳不挂死：无输入 10 分钟自动退出（由浏览器按需再拉起）\nsetTimeout(function () { process.exit(0) }, 10 * 60 * 1000).unref()\n"

/** Native Messaging 主机 host.cmd：用小熊番茄自带的 Electron 运行时以 node 模式跑 host.js */
export function companionHostCmd(exePath: string, hostJsPath: string): string {
  // cmd.exe 按系统 ANSI 代码页（中文 Windows = GBK）解析 .cmd 文件，直接写
  // UTF-8 的 exe 路径会把「小熊番茄」读成乱码 → 找不到可执行文件，桥接全断。
  // 首行 @echo off 是纯 ASCII（GBK 兼容），chcp 65001 切到 UTF-8 之后，后续
  // 行按 UTF-8 解码，中文 exe 路径得以直写。文件须以 UTF-8 无 BOM + CRLF 落盘。
  // 不用 PowerShell -EncodedCommand 包装：实测 PS 中转在管道直通场景下不可
  // 靠（孙进程 stdin/stdout 丢失），而 native messaging 的帧恰恰走这两根
  // 管道。chcp 输出必须 >nul 吞掉——stdout 是 4 字节长度帧管道，杂字节即毁帧。
  return [
    '@echo off',
    'chcp 65001 >nul',
    'set "ELECTRON_RUN_AS_NODE=1"',
    '"' + exePath + '" "' + hostJsPath + '"',
    ''
  ].join('\r\n')
}

/** Native Messaging 主机 manifest（写注册表的 /ve 指向它；hostCmdPath 必须绝对路径） */
export function companionNativeHostManifest(hostCmdPath: string): string {
  return JSON.stringify(
    {
      name: COMPANION_HOST_NAME,
      description: '小熊番茄伴生桥接',
      path: hostCmdPath,
      type: 'stdio',
      allowed_origins: ['chrome-extension://' + COMPANION_EXTENSION_ID + '/']
    },
    null,
    2
  )
}

/** 被拦提示页（专注中小熊拦住了分心网站） */
export const COMPANION_BLOCKED_HTML = [
'<!DOCTYPE html>',
'<html lang="zh-CN">',
'<head>',
'<meta charset="UTF-8">',
'<title>小熊在专注中等你</title>',
'<style>',
'body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#fff6e8,#ffe8d9);font-family:system-ui,sans-serif;color:#5a4632}',
'.box{text-align:center;padding:48px 56px;background:#fffdf9;border-radius:24px;box-shadow:0 12px 40px rgba(180,120,60,.18)}',
'.bear{font-size:64px;line-height:1}',
'h1{font-size:22px;margin:16px 0 8px}',
'p{font-size:14px;margin:4px 0;color:#8a7156}',
'.hint{margin-top:18px;font-size:13px;color:#b09a80}',
'</style>',
'</head>',
'<body>',
'<div class="box">',
'<div class="bear">🐻</div>',
'<h1>这个网站先放一放</h1>',
'<p>小熊把它拦在了专注时间外面</p>',
'<p>完成眼前的番茄，休息时随时回来看～</p>',
'<div class="hint">名单与开关在「小熊番茄 → 设置 → 防分心」里</div>',
'</div>',
'</body>',
'</html>',
''
].join('\n')

/** 扩展目录里的中文安装说明 */
export const COMPANION_EXTENSION_README = "小熊番茄伴生扩展（Beta）\n================================\n\n这是「小熊番茄」桌面应用的浏览器伴生扩展，用于把各网站的浏览时长\n写进每日专注日报，并在专注时间拦住名单上的分心网站（休息自动放行）。\n不上传任何数据——一切只存在你自己的电脑上。\n\n安装方法（Chrome / Edge 通用）：\n1. 打开浏览器的扩展管理页：地址栏输入 chrome://extensions（Edge 输入 edge://extensions）\n2. 右上角打开「开发者模式」\n3. 点「加载已解压的扩展程序」，选择本目录（companion-extension）\n4. 回到「小熊番茄」桌面应用 → 设置 → 浏览器伴生，点「重新注册」\n5. 在扩展管理页里对「小熊番茄伴生」点一次「重新加载」（如有报错）\n\n说明：\n- 无痕模式窗口、浏览器内置页面、本地地址不计入统计\n- 想停止统计：在浏览器里停用本扩展即可，桌面端数据不变\n- 卸载：扩展管理页移除 + 桌面端设置里点「取消注册」清理注册表\n"
