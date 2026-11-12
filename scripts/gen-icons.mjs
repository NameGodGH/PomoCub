/**
 * 生成应用图标（不依赖外部资源）：
 *  - assets/icon-256.png  应用大图标
 *  - assets/icon-32.png   窗口图标
 *  - assets/tray-16.png   托盘图标（含表盘的番茄）
 *  - assets/tray-16-bw.png 灰度托盘图标（空闲状态）
 * 纯 Node 实现 PNG 编码（IHDR + IDAT + IEND，zlib deflate + crc32）。
 */
import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const t = Buffer.alloc(4)
  t.write(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0, 0)
  return Buffer.concat([len, t, data, crc])
}

function makePng(size, draw) {
  const rows = []
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4)
    row[0] = 0 // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = draw(x + 0.5, y + 0.5, size)
      const o = 1 + x * 4
      row[o] = r
      row[o + 1] = g
      row[o + 2] = b
      row[o + 3] = a
    }
    rows.push(row)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const smooth = (d, r, w = 1.2) => clamp((r - d) / w, 0, 1) // 距离场转 alpha

/** 画一只带表盘的番茄 */
function tomato(x, y, s, opts = {}) {
  const cx = s * 0.5
  const cy = s * 0.56
  const r = s * 0.4
  const gray = opts.gray ?? false

  // 番茄圆身
  const bodyA = smooth(Math.hypot(x - cx, y - cy), r)
  // 顶部凹陷（轻微）
  const topCut = smooth(Math.hypot(x - cx, (y - (cy - r)) * 1.8) , s * 0.12)
  let a = bodyA

  // 绿蒂：三片叶
  const stemCy = cy - r + s * 0.04
  let leaf = 0
  leaf = Math.max(leaf, smooth(Math.abs(x - cx) * 1.35 + Math.abs(y - stemCy) * 1.1, s * 0.16) * bodyA * 0)
  // 用简单菱形叶
  const leafShape = (lx, ly, rw, rh) =>
    smooth(Math.abs(x - lx) / rw + Math.abs(y - ly) / rh, 1)
  const leafA = Math.max(
    leafShape(cx, stemCy, s * 0.3, s * 0.1),
    leafShape(cx - s * 0.13, stemCy - s * 0.02, s * 0.16, s * 0.08),
    leafShape(cx + s * 0.13, stemCy - s * 0.02, s * 0.16, s * 0.08)
  )

  // 表盘：白色圆 + 深色指针
  const dx = cx
  const dy = cy + s * 0.04
  const dr = s * 0.24
  const dialA = smooth(Math.hypot(x - dx, y - dy), dr) * bodyA
  // 指针：竖线（分针）与横线（时针）
  const handW = Math.max(1, s * 0.045)
  const handA =
    (y <= dy && y > dy - dr * 0.75 && Math.abs(x - dx) < handW ? 1 : 0) *
      (Math.hypot(x - dx, (dy - y) * 0.6) < dr ? 1 : 0) +
    (x >= dx && x < dx + dr * 0.55 && Math.abs(y - dy) < handW ? 1 : 0)
  const handMask = clamp(handA, 0, 1) * dialA

  let out = [0, 0, 0, 0]
  const body = gray ? [150, 150, 155] : [255, 99, 71] // tomato red
  const leafC = gray ? [120, 120, 125] : [76, 175, 80]
  const dialC = [255, 255, 255]
  const handC = gray ? [80, 80, 85] : [72, 44, 38]

  // 分层合成：body -> leaf -> dial -> hand
  const put = (color, alpha) => {
    out = [
      Math.round(out[0] * (1 - alpha) + color[0] * alpha),
      Math.round(out[1] * (1 - alpha) + color[1] * alpha),
      Math.round(out[2] * (1 - alpha) + color[2] * alpha),
      clamp(out[3] + alpha * (1 - out[3] / 255) , 0, 1)
    ]
  }
  put(body, a)
  put(leafC, leafA * 0.98)
  put(dialC, dialA)
  put(handC, handMask)
  return [out[0], out[1], out[2], Math.round(out[3] * 255)]
}

/** 灰度小番茄（空闲托盘） */
function tomatoIdle(x, y, s) {
  return tomato(x, y, s, { gray: true })
}

const outDir = resolve(__dirname, '../assets')
mkdirSync(outDir, { recursive: true })

writeFileSync(resolve(outDir, 'icon-256.png'), makePng(256, tomato))
writeFileSync(resolve(outDir, 'icon-32.png'), makePng(32, tomato))
writeFileSync(resolve(outDir, 'tray-16.png'), makePng(16, tomato))
writeFileSync(resolve(outDir, 'tray-16-bw.png'), makePng(16, tomatoIdle))
console.log('icons generated at', outDir)
