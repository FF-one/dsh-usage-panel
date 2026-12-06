# 用量与余额

在 DSH 左侧栏加一个常驻入口，把「钱和用量」摊开：

- **阿里云卡券**：可用代金券余额、可用券数量、最近到期，以及今天实际消耗的券额。
- **Token 合计**：今日 / 本月 / 累计，扫描本机会话日志，不联网、不需要密钥。
- **最近 7 天用量**：横向条，一眼看出哪天花得多。
- **按模型**：各模型 token 占比与调用次数。

右上「刷新」会立即重查（包括阿里云余额），不受 20 秒轮询和 60 秒余额缓存限制。

## 数据从哪来

| 数据 | 来源 |
| --- | --- |
| Token 用量 | `%USERPROFILE%\.dsh\sessions\*\session-*\session.v4.jsonl.zstd`，逐帧解压后按事件时间戳聚合 |
| 卡券余额 | 阿里云 BSS OpenAPI `QueryCashCoupons`（只读 AccessKey） |
| 今日券消耗 | 本地每日余额快照相减（`balance-daily.json`），第二天起才准 |

## 配置阿里云（可选）

面板右上「设置」填入 AccessKey ID / Secret，推荐 RAM 子账号，只授这两个只读权限：

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["bss:QueryAccountBalance", "bss:QueryCashCoupons"],
      "Resource": "*"
    }
  ]
}
```

AccessKey 以明文保存在 `%USERPROFILE%\.dsh\usage-panel\config.json`，只在本机使用，不会上传。输入框留空表示不修改；「清除已保存的密钥」可删除。不填也能用，只是少了卡券部分。

## 限制

- 只有卡券余额，不含现金余额与信用额度。
- 金额口径只有「券消耗」一种实测数据；token 本身的单价不参与换算。
- 只测过 Windows 版 DSH 桌面端。
- 轮询：快照 15 秒缓存，面板默认 20 秒刷新一次；余额接口每分钟最多查一次。

## 卸载

在「插件」页关掉或卸载本组合包即可；`%USERPROFILE%\.dsh\usage-panel\` 里的配置和余额快照会保留，想清干净就手动删掉该目录。
