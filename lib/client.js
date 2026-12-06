window.__ModuleLoader__.load({
  id: 'dsh-usage-panel',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const C = {
      border: 'var(--dsw-alias-border-l2)',
      text: 'var(--dsw-alias-label-primary)',
      dim: 'var(--dsw-alias-label-secondary)',
      cap: 'var(--dsw-alias-label-caption, var(--dsw-alias-label-secondary))',
      bg: 'var(--dsw-alias-bg-layer-1)',
      bgSoft: 'var(--dsw-alias-bg-module-platform)',
      hover: 'var(--dsw-alias-interactive-bg-hover)',
      accent: 'var(--dsw-alias-state-business-primary, #4d7cff)',
      brand: 'var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4d7cff)',
      radius: 'var(--dsw-radius-lg, 12px)',
      radiusSm: 'var(--dsw-radius-md, 8px)',
      mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      font: 'var(--dsw-font-family, inherit)',
    }

    const fmtTokens = (n) => {
      const v = Number(n) || 0
      if (v >= 1e8) return `${(v / 1e8).toFixed(2)} 亿`
      if (v >= 1e4) return `${(v / 1e4).toFixed(2)} 万`
      return String(Math.round(v))
    }
    const fmtMoney = (n) => {
      const v = Number(n) || 0
      if (!v) return '¥0.00'
      if (v < 0.01) return `¥${v.toFixed(4)}`
      if (v < 1000) return `¥${v.toFixed(2)}`
      return `¥${v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
    }
    const fmtPct = (n) => `${((Number(n) || 0) * 100).toFixed(1)}%`
    const fmtTime = (ms) => {
      if (!ms) return '—'
      const d = new Date(ms)
      const pad = (x) => String(x).padStart(2, '0')
      return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    }

    function Card({ title, badge, children, style }) {
      return h(
        'section',
        {
          style: {
            border: `1px solid ${C.border}`,
            borderRadius: C.radius,
            background: C.bg,
            padding: '16px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            ...style,
          },
        },
        h(
          'header',
          { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
          h('div', { style: { fontSize: 13, fontWeight: 600, color: C.text } }, title),
          badge ? h('div', { style: { fontSize: 11, color: C.dim } }, badge) : null,
        ),
        children,
      )
    }

    function Stat({ label, value, sub, strong }) {
      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
        h('div', { style: { fontSize: 11, color: C.cap } }, label),
        h(
          'div',
          {
            style: {
              fontSize: strong ? 26 : 16,
              fontWeight: strong ? 650 : 550,
              color: C.text,
              fontFamily: C.mono,
              lineHeight: 1.15,
              whiteSpace: 'nowrap',
            },
          },
          value,
        ),
        sub ? h('div', { style: { fontSize: 11, color: C.dim } }, sub) : null,
      )
    }

    function Row({ label, value }) {
      return h(
        'div',
        {
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            fontSize: 12,
            color: C.dim,
            padding: '3px 0',
          },
        },
        h('span', null, label),
        h('span', { style: { fontFamily: C.mono, color: C.text } }, value),
      )
    }

    function Bars({ days }) {
      const list = days.slice(-7)
      const max = Math.max(1, ...list.map((d) => d.total))
      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 } },
        list.map((d) =>
          h(
            'div',
            { key: d.date, style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: C.cap } },
            h('span', { style: { width: 42, flexShrink: 0, fontFamily: C.mono } }, d.date.slice(5)),
            h(
              'div',
              { style: { flex: 1, height: 8, borderRadius: 4, background: C.bgSoft, overflow: 'hidden' } },
              h('div', {
                style: {
                  width: `${Math.max(2, (d.total / max) * 100)}%`,
                  height: '100%',
                  borderRadius: 4,
                  background: C.brand,
                  opacity: d.date === list[list.length - 1].date ? 1 : 0.45,
                },
              }),
            ),
            h('span', { style: { width: 76, flexShrink: 0, textAlign: 'right', color: C.text } }, fmtTokens(d.total)),
          ),
        ),
      )
    }

    function Field({ label, hint, children }) {
      return h(
        'label',
        { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: C.cap } },
        h('span', null, label),
        children,
        hint ? h('span', { style: { color: C.dim } }, hint) : null,
      )
    }

    const inputStyle = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '6px 8px',
      fontSize: 12,
      fontFamily: C.mono,
      color: C.text,
      background: C.bgSoft,
      border: `1px solid ${C.border}`,
      borderRadius: C.radiusSm,
      outline: 'none',
    }

    function Settings({ data, onSaved, onClose }) {
      const [prices, setPrices] = useState(data.prices || { input: 0, cacheRead: 0, output: 0 })
      const [akId, setAkId] = useState('')
      const [akSecret, setAkSecret] = useState('')
      const [saving, setSaving] = useState(false)
      const [message, setMessage] = useState('')

      const save = async () => {
        setSaving(true)
        setMessage('')
        try {
          // 只提交用户真正填写的字段：AK 输入框留空 ≠ 清空已保存的密钥。
          const aliyun = {}
          if (akId.trim()) aliyun.accessKeyId = akId.trim()
          if (akSecret.trim()) aliyun.accessKeySecret = akSecret.trim()
          const payload = { prices }
          if (Object.keys(aliyun).length) payload.aliyun = aliyun
          const response = await fetch('/_dsh/usage-panel/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
          const result = await response.json()
          if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`)
          setMessage('已保存')
          setAkSecret('')
          onSaved()
        } catch (error) {
          setMessage(`保存失败：${error.message}`)
        } finally {
          setSaving(false)
        }
      }

      const clearCredentials = async () => {
        if (!window.confirm('清除本机保存的阿里云 AccessKey？清除后不再显示卡券余额。')) return
        setSaving(true)
        setMessage('')
        try {
          const response = await fetch('/_dsh/usage-panel/config', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ aliyun: { clear: true } }),
          })
          const result = await response.json()
          if (!response.ok || !result.ok) throw new Error(result.error || `HTTP ${response.status}`)
          setAkId('')
          setAkSecret('')
          setMessage('已清除')
          onSaved()
        } catch (error) {
          setMessage(`清除失败：${error.message}`)
        } finally {
          setSaving(false)
        }
      }

      return h(
        Card,
        { title: '面板设置', badge: data.aliyun?.configured ? '阿里云已连接' : '阿里云未连接' },
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 } },
          h(
            Field,
            { label: '输入单价（¥/百万 tokens）' },
            h('input', {
              style: inputStyle,
              type: 'number',
              step: '0.01',
              min: '0',
              value: prices.input,
              onChange: (e) => setPrices({ ...prices, input: Number(e.target.value) }),
            }),
          ),
          h(
            Field,
            { label: '缓存命中单价（¥/百万）' },
            h('input', {
              style: inputStyle,
              type: 'number',
              step: '0.01',
              min: '0',
              value: prices.cacheRead,
              onChange: (e) => setPrices({ ...prices, cacheRead: Number(e.target.value) }),
            }),
          ),
          h(
            Field,
            { label: '输出单价（¥/百万 tokens）' },
            h('input', {
              style: inputStyle,
              type: 'number',
              step: '0.01',
              min: '0',
              value: prices.output,
              onChange: (e) => setPrices({ ...prices, output: Number(e.target.value) }),
            }),
          ),
        ),
        h(
          Field,
          {
            label: '阿里云 AccessKey ID',
            hint: data.hasAccessKey
              ? `已保存 ${data.accessKeyIdMasked} · 留空表示不修改`
              : '只读权限：bss:QueryAccountBalance、bss:QueryCashCoupons',
          },
          h('input', {
            style: inputStyle,
            value: akId,
            placeholder: data.accessKeyIdMasked || 'LTAI…',
            onChange: (e) => setAkId(e.target.value),
          }),
        ),
        h(
          Field,
          { label: '阿里云 AccessKey Secret', hint: '留空表示不修改已保存的密钥' },
          h('input', {
            style: inputStyle,
            type: 'password',
            value: akSecret,
            placeholder: '••••••••',
            onChange: (e) => setAkSecret(e.target.value),
          }),
        ),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 } },
          h(
            'button',
            {
              onClick: save,
              disabled: saving,
              style: {
                padding: '7px 14px',
                fontSize: 12,
                fontWeight: 600,
                color: '#fff',
                background: C.accent,
                border: 'none',
                borderRadius: C.radiusSm,
                cursor: saving ? 'default' : 'pointer',
                opacity: saving ? 0.6 : 1,
              },
            },
            saving ? '保存中…' : '保存',
          ),
          h(
            'button',
            {
              onClick: onClose,
              style: {
                padding: '7px 12px',
                fontSize: 12,
                color: C.text,
                background: 'transparent',
                border: `1px solid ${C.border}`,
                borderRadius: C.radiusSm,
                cursor: 'pointer',
              },
            },
            '收起',
          ),
          data.hasAccessKey
            ? h(
                'button',
                {
                  onClick: clearCredentials,
                  disabled: saving,
                  style: {
                    padding: '7px 4px',
                    fontSize: 11,
                    color: C.dim,
                    background: 'transparent',
                    border: 'none',
                    cursor: saving ? 'default' : 'pointer',
                    textDecoration: 'underline',
                  },
                },
                '清除已保存的密钥',
              )
            : null,
          message ? h('span', { style: { fontSize: 11, color: C.dim } }, message) : null,
        ),
        h(
          'div',
          { style: { fontSize: 11, color: C.dim, lineHeight: 1.6 } },
          '单价只影响“金额估算”，token 数直接来自本地会话日志。配置文件：',
          h('code', { style: { fontFamily: C.mono } }, data.configPath || '~/.dsh/usage-panel/config.json'),
        ),
      )
    }

    function UsagePanelPage() {
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [showSettings, setShowSettings] = useState(false)
      const [refreshing, setRefreshing] = useState(false)
      const timer = useRef(null)

      const load = useCallback(async (fresh) => {
        try {
          const suffix = fresh === true ? '?fresh=1' : ''
          const response = await fetch(`/_dsh/usage-panel/snapshot${suffix}`, { cache: 'no-store' })
          const body = await response.json()
          if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`)
          setData(body)
          setError(null)
        } catch (e) {
          setError(e.message)
        }
      }, [])

      const refresh = useCallback(() => {
        setRefreshing(true)
        load(true).finally(() => setRefreshing(false))
      }, [load])

      useEffect(() => {
        load(false)
        return () => timer.current && clearInterval(timer.current)
      }, [load])

      useEffect(() => {
        if (timer.current) clearInterval(timer.current)
        const seconds = Math.max(5, Number(data?.pollSeconds) || 20)
        timer.current = setInterval(() => load(false), seconds * 1000)
        return () => clearInterval(timer.current)
      }, [data?.pollSeconds, load])

      const usage = data?.usage
      const aliyun = data?.aliyun

      return h(
        'div',
        {
          style: {
            padding: '22px 26px 40px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            maxWidth: 900,
            fontFamily: C.font,
            color: C.text,
          },
        },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 } },
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
            h('div', { style: { fontSize: 17, fontWeight: 650 } }, '用量与余额'),
            h(
              'div',
              { style: { fontSize: 11, color: C.dim } },
              usage
                ? `本地 ${usage.sessions} 个会话日志 · 最近事件 ${fmtTime(usage.lastEventAt)} · 每 ${Math.max(5, Number(data.pollSeconds) || 20)} 秒刷新`
                : '正在读取会话日志…',
            ),
          ),
          h(
            'div',
            { style: { display: 'flex', gap: 8 } },
            h(
              'button',
              {
                onClick: refresh,
                disabled: refreshing,
                style: {
                  padding: '6px 12px',
                  fontSize: 12,
                  color: C.text,
                  background: 'transparent',
                  border: `1px solid ${C.border}`,
                  borderRadius: C.radiusSm,
                  cursor: refreshing ? 'default' : 'pointer',
                  opacity: refreshing ? 0.6 : 1,
                },
              },
              refreshing ? '刷新中…' : '刷新',
            ),
            h(
              'button',
              {
                onClick: () => setShowSettings((v) => !v),
                style: {
                  padding: '6px 12px',
                  fontSize: 12,
                  color: C.text,
                  background: showSettings ? C.hover : 'transparent',
                  border: `1px solid ${C.border}`,
                  borderRadius: C.radiusSm,
                  cursor: 'pointer',
                },
              },
              '设置',
            ),
          ),
        ),
        error
          ? h(
              'div',
              {
                style: {
                  fontSize: 12,
                  color: C.text,
                  border: `1px solid ${C.border}`,
                  borderRadius: C.radiusSm,
                  padding: '8px 10px',
                  background: C.bgSoft,
                },
              },
              `读取失败：${error}`,
            )
          : null,
        showSettings && data ? h(Settings, { data, onSaved: load, onClose: () => setShowSettings(false) }) : null,
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 } },
          h(
            Card,
            {
              title: '阿里云卡券',
              badge: aliyun?.configured ? (aliyun.coupons ? '已同步' : '同步失败') : '未配置',
            },
            aliyun?.configured
              ? h(
                  React.Fragment,
                  null,
                  h(Stat, {
                    label: '卡券余额（可用）',
                    value: aliyun.total != null ? fmtMoney(aliyun.total) : '—',
                    sub: aliyun.coupons
                      ? `${aliyun.coupons.count} 张可用券 · 只统计代金券，不含现金`
                      : '本次没取到卡券数据，下方为上一次的记录',
                    strong: true,
                  }),
                  h(Stat, {
                    label: aliyun.history?.spentToday < 0 ? '今日券余额增加' : '今日券消耗（实测）',
                    value:
                      aliyun.history?.spentToday != null
                        ? `${aliyun.history.spentToday < 0 ? '+' : '-'} ${fmtMoney(Math.abs(aliyun.history.spentToday))}`
                        : '—',
                    sub: aliyun.history?.spentToday != null
                      ? `以${aliyun.history.hasYesterday ? '昨天' : '今天首次记录'}的结余 ${fmtMoney(aliyun.history.baseline)} 为基准`
                      : '第一次读取，明天起才能算出「今日消耗」',
                  }),
                  h(Row, { label: '可用券数量', value: aliyun.coupons ? String(aliyun.coupons.count) : '—' }),
                  h(Row, { label: '最近到期', value: aliyun.coupons?.nextExpiry ? aliyun.coupons.nextExpiry.slice(0, 10) : '—' }),
                  aliyun.history?.days && aliyun.history.days.length > 1
                    ? h(
                        'div',
                        { style: { marginTop: 6, fontSize: 10, color: C.cap, display: 'flex', flexWrap: 'wrap', gap: '2px 10px' } },
                        aliyun.history.days.slice(-7).map((d) =>
                          h('span', { key: d.date }, `${d.date.slice(5)} · ${fmtMoney(d.balance)}`),
                        ),
                      )
                    : null,
                  aliyun.error ? h(Row, { label: '同步失败', value: aliyun.error }) : null,
                )
              : h(
                  'div',
                  { style: { fontSize: 12, color: C.dim, lineHeight: 1.7 } },
                  '还没接入。点右上「设置」填入阿里云 AccessKey（只读权限即可），就能显示卡券余额。',
                  h('br'),
                  '没有 AccessKey 时，也可以先用下方的本地用量数据。',
                ),
          ),
          h(
            Card,
            { title: 'Token 合计', badge: usage ? usage.today.date : '—' },
            h(Stat, {
              label: '今日',
              value: fmtTokens(usage?.today.total || 0),
              sub: `${(usage?.today.total || 0).toLocaleString('zh-CN')} tokens · ${usage?.today.requests || 0} 次请求`,
              strong: true,
            }),
            h(Stat, {
              label: '本月',
              value: fmtTokens(usage?.month?.total || 0),
              sub: `${(usage?.month?.total || 0).toLocaleString('zh-CN')} tokens · ${usage?.month?.key || ''}`,
            }),
            h(Stat, {
              label: '累计',
              value: fmtTokens(usage?.total.total || 0),
              sub: `${(usage?.total.total || 0).toLocaleString('zh-CN')} tokens · ${usage?.sessions || 0} 个会话`,
            }),
          ),
        ),
        usage && usage.days.length
          ? h(
              Card,
              { title: '最近 7 天用量', badge: `累计 ${fmtTokens(usage.total.total)} tokens · ${fmtMoney(usage.total.cost)}` },
              h(Bars, { days: usage.days }),
            )
          : null,
        usage && usage.models.length
          ? h(
              Card,
              { title: '按模型' },
              usage.models.map((m) =>
                h(
                  Row,
                  {
                    key: m.model,
                    label: `${m.model} · ${m.requests} 次`,
                    value: `${fmtTokens(m.total)} tokens · ${fmtMoney(m.cost)}`,
                  },
                ),
              ),
            )
          : null,
      )
    }

    function UsagePanelIcon(props) {
      const size = Number(props && props.size) || 18
      const active = Boolean(props && props.active)
      const color = active ? C.text : C.dim
      return h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          stroke: color,
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', { d: 'M4 19V9' }),
        h('path', { d: 'M10 19V5' }),
        h('path', { d: 'M16 19v-7' }),
        h('path', { d: 'M2 19h20' }),
        h('circle', { cx: 19, cy: 6, r: 2.4 }),
      )
    }

    const PANEL_ID = 'usage-panel'

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () =>
          ctx.slots.register(
            { name: 'main', key: PANEL_ID, order: 60, label: () => '用量与余额' },
            UsagePanelPage,
          ),
        )
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 12, label: () => '用量与余额' },
            UsagePanelIcon,
          ),
        )
      },
    }
  },
})
