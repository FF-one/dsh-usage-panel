/**
 * 阿里云 BSS OpenAPI（RPC 风格）最小客户端。
 * 只做两件只读的事：查账户余额、查卡券。
 */
import { createHmac, randomUUID } from 'node:crypto'

const ENDPOINT = 'https://business.aliyuncs.com/'

function pct(value) {
  return encodeURIComponent(value)
    .replace(/\+/g, '%20')
    .replace(/\*/g, '%2A')
    .replace(/%7E/g, '~')
}

function timestamp() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export async function callRpc({ accessKeyId, accessKeySecret, action, version, params = {}, timeoutMs = 8000 }) {
  const common = {
    AccessKeyId: accessKeyId,
    Action: action,
    Format: 'JSON',
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: randomUUID(),
    SignatureVersion: '1.0',
    Timestamp: timestamp(),
    Version: version,
  }
  const all = { ...common, ...params }
  const canonical = Object.keys(all)
    .sort()
    .map((key) => `${pct(key)}=${pct(String(all[key]))}`)
    .join('&')
  const stringToSign = `GET&%2F&${pct(canonical)}`
  const signature = createHmac('sha1', `${accessKeySecret}&`).update(stringToSign).digest('base64')
  const url = `${ENDPOINT}?${canonical}&Signature=${pct(signature)}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': 'dsh-usage-panel/0.1' },
      signal: controller.signal,
    })
    const text = await response.text()
    let body
    try {
      body = JSON.parse(text)
    } catch {
      throw new Error(`阿里云返回非 JSON（HTTP ${response.status}）：${text.slice(0, 160)}`)
    }
    const code = body && body.Code != null ? String(body.Code) : ''
    const failed = body && (body.Success === false || (code && code !== '200' && code !== '0' && code !== 'Success'))
    if (failed) throw new Error(`[${code || 'Error'}] ${body.Message || '未知错误'}`)
    return body
  } finally {
    clearTimeout(timer)
  }
}

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/** 账户余额（2017-12-14 QueryAccountBalance）。 */
export async function fetchAccountBalance(creds) {
  const body = await callRpc({ ...creds, action: 'QueryAccountBalance', version: '2017-12-14' })
  const data = body?.Data ?? {}
  return {
    available: num(data.AvailableAmount),
    cash: num(data.AvailableCashAmount),
    credit: num(data.CreditAmount),
    mybankCredit: num(data.MybankCreditAmount),
    currency: data.Currency || 'CNY',
  }
}

/** 代金券/卡券（2017-12-14 QueryCashCoupons，按余额>0 过滤）。 */
export async function fetchCashCoupons(creds) {
  const body = await callRpc({
    ...creds,
    action: 'QueryCashCoupons',
    version: '2017-12-14',
    params: { Status: 'Available', PageSize: 100, PageNum: 1 },
  })
  const list = body?.Data?.CashCoupon ?? body?.Data?.CashCoupons ?? []
  const coupons = (Array.isArray(list) ? list : [])
    .map((item) => ({
      id: String(item.CashCouponNo || item.CashCouponId || item.Id || ''),
      name: item.Description || item.CashCouponName || item.Name || '代金券',
      balance: num(item.Balance),
      amount: num(item.NominalValue ?? item.Amount),
      status: item.Status || '',
      expiry: item.ExpiryTime || '',
    }))
    .filter((item) => item.balance > 0)
    .sort((a, b) => a.expiry.localeCompare(b.expiry))
  return {
    count: coupons.length,
    balance: coupons.reduce((sum, item) => sum + item.balance, 0),
    nextExpiry: coupons[0]?.expiry || '',
    coupons: coupons.slice(0, 8),
  }
}
