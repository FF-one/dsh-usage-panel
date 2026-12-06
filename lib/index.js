/**
 * dsh-usage-panel —— 宿主侧。
 *
 * 职责：
 *  1. 扫描 ~/.dsh/sessions 下所有会话日志（zstd 帧序列），按事件时间聚合 token 用量；
 *  2. 提供 GET /_dsh/usage-panel/snapshot 给左侧面板；
 *  3. 提供 GET/POST /_dsh/usage-panel/config 读写单价与阿里云 AK；
 *  4. 配置了 AK 时顺带查询阿里云账户余额与卡券。
 */
import { readdir, readFile, stat, mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { fetchCashCoupons } from './aliyun.js'

const HOME = homedir()
const SESSIONS_DIR = path.join(HOME, '.dsh', 'sessions')
const CONFIG_DIR = path.join(HOME, '.dsh', 'usage-panel')
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json')
const BALANCE_FILE = path.join(CONFIG_DIR, 'balance-daily.json')

const DEFAULT_CONFIG = {
  prices: { input: 0, cacheRead: 0, output: 0 },
  aliyun: { accessKeyId: '', accessKeySecret: '' },
  pollSeconds: 20,
}

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readConfig() {
  try {
    const parsed = JSON.parse(await readFile(CONFIG_FILE, 'utf8'))
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      prices: { ...DEFAULT_CONFIG.prices, ...(parsed.prices || {}) },
      aliyun: { ...DEFAULT_CONFIG.aliyun, ...(parsed.aliyun || {}) },
    }
  } catch {
    return structuredClone(DEFAULT_CONFIG)
  }
}

async function writeConfig(next) {
  await mkdir(CONFIG_DIR, { recursive: true })
  await writeFile(CONFIG_FILE, JSON.stringify(next, null, 2), 'utf8')
}

/** 会话日志是「每行一个 zstd 帧」的序列，整帧解码后再按行拼接。 */
function decodeLog(buffer) {
  const offsets = []
  let index = buffer.indexOf(ZSTD_MAGIC)
  while (index !== -1) {
    offsets.push(index)
    index = buffer.indexOf(ZSTD_MAGIC, index + 4)
  }
  if (offsets.length === 0) return ''
  const parts = []
  for (let i = 0; i < offsets.length; i += 1) {
    const end = i + 1 < offsets.length ? offsets[i + 1] : buffer.length
    try {
      parts.push(zlib.zstdDecompressSync(buffer.subarray(offsets[i], end)).toString('utf8'))
    } catch {
      // 单个损坏帧不应影响整份日志
    }
  }
  return parts.join('')
}

const localDateKey = (ms) => {
  const d = new Date(ms)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** 单文件扫描缓存：key = 文件路径，value = {size, mtimeMs, events} */
const fileCache = new Map()

async function scanFile(file) {
  let info
  try {
    info = await stat(file)
  } catch {
    return []
  }
  const cached = fileCache.get(file)
  if (cached && cached.size === info.size && cached.mtimeMs === info.mtimeMs) return cached.events

  let text = ''
  try {
    text = decodeLog(await readFile(file))
  } catch {
    return []
  }
  const events = []
  for (const line of text.split('\n')) {
    if (!line) continue
    let record
    try {
      record = JSON.parse(line)
    } catch {
      continue
    }
    if (record?.type !== 'assistant/message') continue
    const usage = record?.data?.usage
    if (!usage) continue
    const input = Number(usage.inputTokens) || 0
    const output = Number(usage.outputTokens) || 0
    const cacheRead = Number(usage.cacheReadTokens) || 0
    if (input + output + cacheRead === 0) continue
    const source = record?.data?.message?.source || record?.data?.source
    events.push({
      time: Number(record.time) || 0,
      date: localDateKey(Number(record.time) || Date.now()),
      input,
      output,
      cacheRead,
      model: source?.model || '',
      provider: source?.provider || '',
    })
  }
  fileCache.set(file, { size: info.size, mtimeMs: info.mtimeMs, events })
  return events
}

async function listLogs() {
  const logs = []
  let workspaces = []
  try {
    workspaces = await readdir(SESSIONS_DIR, { withFileTypes: true })
  } catch {
    return logs
  }
  for (const workspace of workspaces) {
    if (!workspace.isDirectory()) continue
    const workspacePath = path.join(SESSIONS_DIR, workspace.name)
    let sessions = []
    try {
      sessions = await readdir(workspacePath, { withFileTypes: true })
    } catch {
      continue
    }
    for (const session of sessions) {
      if (!session.isDirectory()) continue
      const dir = path.join(workspacePath, session.name)
      let files = []
      try {
        files = await readdir(dir)
      } catch {
        continue
      }
      for (const name of files) {
        if (!name.endsWith('.jsonl.zstd')) continue
        logs.push({ file: path.join(dir, name), workspace: workspace.name, session: session.name })
      }
    }
  }
  return logs
}

let snapshotCache = { at: 0, value: null }

function emptyTotals() {
  return { input: 0, output: 0, cacheRead: 0, total: 0, requests: 0 }
}

function addTo(totals, event) {
  totals.input += event.input
  totals.output += event.output
  totals.cacheRead += event.cacheRead
  totals.total += event.input + event.output + event.cacheRead
  totals.requests += 1
}

function costOf(totals, prices) {
  return (
    (totals.input / 1e6) * (Number(prices.input) || 0) +
    (totals.cacheRead / 1e6) * (Number(prices.cacheRead) || 0) +
    (totals.output / 1e6) * (Number(prices.output) || 0)
  )
}

async function buildUsage(config) {
  const logs = await listLogs()
  const todayKey = localDateKey(Date.now())
  const monthKey = todayKey.slice(0, 7)
  const today = emptyTotals()
  const month = emptyTotals()
  const total = emptyTotals()
  const byDay = new Map()
  const byModel = new Map()
  const seen = new Set()
  let newest = 0

  for (const log of logs) {
    seen.add(log.file)
    const events = await scanFile(log.file)
    for (const event of events) {
      if (event.date === todayKey) addTo(today, event)
      if (String(event.date).slice(0, 7) === monthKey) addTo(month, event)
      addTo(total, event)
      const day = byDay.get(event.date) || emptyTotals()
      addTo(day, event)
      byDay.set(event.date, day)
      const key = event.model || '未知模型'
      const model = byModel.get(key) || emptyTotals()
      addTo(model, event)
      byModel.set(key, model)
      if (event.time > newest) newest = event.time
    }
  }

  // 会话被 DSH 清理后，对应的解码缓存也一起丢掉，避免内存只增不减。
  for (const file of fileCache.keys()) {
    if (!seen.has(file)) fileCache.delete(file)
  }

  const days = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, totals]) => ({ date, ...totals, cost: costOf(totals, config.prices) }))

  const promptTokens = total.input + total.cacheRead
  return {
    today: { date: todayKey, ...today, cost: costOf(today, config.prices) },
    month: { key: monthKey, ...month, cost: costOf(month, config.prices) },
    total: { ...total, cost: costOf(total, config.prices) },
    cacheHitRate: promptTokens > 0 ? total.cacheRead / promptTokens : 0,
    todayCacheHitRate:
      today.input + today.cacheRead > 0 ? today.cacheRead / (today.input + today.cacheRead) : 0,
    days,
    models: [...byModel.entries()]
      .map(([model, totals]) => ({ model, ...totals, cost: costOf(totals, config.prices) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6),
    sessions: logs.length,
    lastEventAt: newest,
    scannedAt: Date.now(),
  }
}

let aliyunCache = { at: 0, key: '', value: null }

const round2 = (value) => Math.round(Number(value) * 100) / 100
const pad2 = (value) => String(value).padStart(2, '0')
const ymd = (time) => {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

async function readBalanceHistory() {
  try {
    const parsed = JSON.parse(await readFile(BALANCE_FILE, 'utf8'))
    if (parsed && parsed.days && typeof parsed.days === 'object') return parsed
  } catch {
    /* 首次运行没有历史文件 */
  }
  return { days: {} }
}

/** 记录当天余额快照，用来算「今日消耗券多少」。 */
async function recordBalance(total) {
  const now = Date.now()
  const today = ymd(now)
  const yesterday = ymd(now - 86_400_000)
  const history = await readBalanceHistory()
  const entry = history.days[today] || (history.days[today] = { first: round2(total), last: round2(total), at: now })
  entry.last = round2(total)
  const dates = Object.keys(history.days).sort()
  while (dates.length > 60) delete history.days[dates.shift()]
  await mkdir(CONFIG_DIR, { recursive: true })
  await writeFile(BALANCE_FILE, JSON.stringify(history, null, 2), 'utf8')
  const hasYesterday = Boolean(history.days[yesterday])
  const baseline = hasYesterday ? history.days[yesterday].last : entry.first
  return {
    today,
    baseline: round2(baseline),
    baselineAt: hasYesterday ? `${yesterday} 24:00` : `${today} ${String(new Date(entry.at || now).getHours()).padStart(2, '0')}:${String(new Date(entry.at || now).getMinutes()).padStart(2, '0')}`,
    hasYesterday,
    current: round2(total),
    spentToday: Math.max(0, round2(baseline - total)),
    days: Object.keys(history.days)
      .sort()
      .slice(-14)
      .map((date) => ({ date, balance: history.days[date].last })),
  }
}

async function buildAliyun(config, { fresh = false } = {}) {
  const { accessKeyId, accessKeySecret } = config.aliyun
  if (!accessKeyId || !accessKeySecret) {
    return { configured: false, coupons: null, error: null }
  }
  const cacheKey = `${accessKeyId}:${accessKeySecret.slice(-6)}`
  if (!fresh && aliyunCache.value && aliyunCache.key === cacheKey && Date.now() - aliyunCache.at < 60_000) {
    return aliyunCache.value
  }
  // 只认卡券：查不到就如实报错，绝不把「查失败」当成余额 0 记进历史（否则今日消耗会被算成几百元）。
  let coupons = null
  let error = null
  try {
    coupons = await fetchCashCoupons({ accessKeyId, accessKeySecret })
  } catch (reason) {
    error = String(reason?.message || reason)
  }
  const value = {
    configured: true,
    coupons,
    error,
    fetchedAt: Date.now(),
  }
  if (coupons) {
    value.total = round2(coupons.balance)
    try {
      value.history = await recordBalance(value.total)
    } catch (historyError) {
      value.history = { error: String(historyError?.message || historyError) }
    }
  } else if (aliyunCache.value?.history) {
    // 本次查询失败：沿用上一次的历史，界面仍能看到「上次记录」，但不会写入假数据。
    value.history = aliyunCache.value.history
  }
  aliyunCache = { at: Date.now(), key: cacheKey, value }
  return value
}

async function snapshot({ fresh = false } = {}) {
  if (!fresh && snapshotCache.value && Date.now() - snapshotCache.at < 15_000) return snapshotCache.value
  const config = await readConfig()
  const usage = await buildUsage(config)
  const aliyun = await buildAliyun(config, { fresh })
  const value = {
    usage,
    aliyun,
    prices: config.prices,
    pollSeconds: config.pollSeconds,
    configPath: CONFIG_FILE,
    hasAccessKey: Boolean(config.aliyun.accessKeyId && config.aliyun.accessKeySecret),
    accessKeyIdMasked: config.aliyun.accessKeyId
      ? `${config.aliyun.accessKeyId.slice(0, 6)}…${config.aliyun.accessKeyId.slice(-4)}`
      : '',
  }
  snapshotCache = { at: Date.now(), value }
  return value
}

const isSameOrigin = (req) => {
  const site = String(req.headers?.['sec-fetch-site'] ?? '')
  return !site || site === 'same-origin' || site === 'none'
}

export { buildUsage, buildAliyun, readConfig, snapshot }

export function apply(ctx) {
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: '/_dsh/usage-panel/snapshot',
          handler: async (req, res) => {
            if (req.method !== 'GET') {
              res.setHeader('Allow', 'GET')
              res.writeHead(405)
              res.end()
              return
            }
            try {
              const url = new URL(req.url || '/', 'http://127.0.0.1')
              json(res, 200, await snapshot({ fresh: url.searchParams.get('fresh') === '1' }))
            } catch (error) {
              json(res, 500, { error: String(error?.message || error) })
            }
          },
        }),
      'usage-panel: snapshot route',
    )

    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'exact',
          path: '/_dsh/usage-panel/config',
          handler: async (req, res) => {
            if (req.method === 'GET') {
              const config = await readConfig()
              json(res, 200, {
                prices: config.prices,
                pollSeconds: config.pollSeconds,
                hasAccessKey: Boolean(config.aliyun.accessKeyId && config.aliyun.accessKeySecret),
                accessKeyIdMasked: config.aliyun.accessKeyId
                  ? `${config.aliyun.accessKeyId.slice(0, 6)}…${config.aliyun.accessKeyId.slice(-4)}`
                  : '',
                configPath: CONFIG_FILE,
                defaults: DEFAULT_CONFIG,
              })
              return
            }
            if (req.method !== 'POST') {
              res.setHeader('Allow', 'GET, POST')
              res.writeHead(405)
              res.end()
              return
            }
            if (!isSameOrigin(req)) {
              json(res, 403, { ok: false, error: 'cross-origin request rejected' })
              return
            }
            const chunks = []
            for await (const chunk of req) chunks.push(chunk)
            let body = {}
            try {
              body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
            } catch {
              json(res, 400, { ok: false, error: '请求体不是合法 JSON' })
              return
            }
            const config = await readConfig()
            if (body.prices && typeof body.prices === 'object') {
              for (const key of ['input', 'cacheRead', 'output']) {
                if (body.prices[key] !== undefined) {
                  const value = Number(body.prices[key])
                  if (Number.isFinite(value) && value >= 0) config.prices[key] = value
                }
              }
            }
            if (body.aliyun && typeof body.aliyun === 'object') {
              if (body.aliyun.clear === true) {
                config.aliyun = { accessKeyId: '', accessKeySecret: '' }
              } else {
                // 空字符串代表「没改这一项」，避免点一次保存就把已存的密钥清空。
                if (typeof body.aliyun.accessKeyId === 'string' && body.aliyun.accessKeyId.trim()) {
                  config.aliyun.accessKeyId = body.aliyun.accessKeyId.trim()
                }
                if (typeof body.aliyun.accessKeySecret === 'string' && body.aliyun.accessKeySecret.trim()) {
                  config.aliyun.accessKeySecret = body.aliyun.accessKeySecret.trim()
                }
              }
            }
            if (Number.isFinite(Number(body.pollSeconds))) {
              config.pollSeconds = Math.min(300, Math.max(5, Number(body.pollSeconds)))
            }
            await writeConfig(config)
            snapshotCache = { at: 0, value: null }
            aliyunCache = { at: 0, key: '', value: null }
            json(res, 200, { ok: true })
          },
        }),
      'usage-panel: config route',
    )
  })
}
