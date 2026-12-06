# 用量与余额（dsh-usage-panel）

给 **DeepSeek Harness** 桌面端加一个左侧常驻面板：一眼看到 **阿里云卡券余额**，以及 **今天 / 本月 / 累计** 的 token 用量。

数据全部来自本机（本地会话日志 + 你自己的阿里云只读 AccessKey），不上传到任何服务器。

![面板预览](preview.jpg)

---

## 一、装它（人照着点，30 秒）

1. 打开 DSH，左侧点 **「插件」**。
2. 右上角点 **「+ 添加插件」**。
3. 把下面这一整行粘进输入框，点 **「安装」**：

```text
https://raw.githubusercontent.com/FF-one/dsh-usage-panel/main/dsh-usage-panel-0.2.1.tgz
```

4. 等几秒，左侧栏会多出 **「用量与余额」**，点开就是面板。

> 第 3 步如果报错 / 下载下来是个网页，说明 `raw.githubusercontent.com` 被挡住了，把地址换成：
> `https://github.com/FF-one/dsh-usage-panel/raw/main/dsh-usage-panel-0.2.1.tgz`

装完是这个样子（带图片的完整说明：[使用说明.html](使用说明.html)）：

---

## 二、让 AI 帮你装（把这一整节丢给 AI）

> 如果你不想自己找按钮：把下面这段原样发给任意 AI 助手，或者让 DSH 读这个文件，它就知道该怎么做。

```text
任务：在 DeepSeek Harness 桌面端安装插件 dsh-usage-panel（v0.2.1），让它出现在左侧栏。

安装包地址：
https://raw.githubusercontent.com/FF-one/dsh-usage-panel/main/dsh-usage-panel-0.2.1.tgz
备用地址（上面打不开时用）：
https://github.com/FF-one/dsh-usage-panel/raw/main/dsh-usage-panel-0.2.1.tgz

步骤：
1. 让用户在 DSH 里打开「插件」页；
2. 点右上角「+ 添加插件」；
3. 把安装包地址粘进输入框；
4. 点「安装」，等待安装完成（不需要重启，插件会自动加载）；
5. 让用户看左侧栏：出现「用量与余额」即安装成功，点开能看到「阿里云卡券」和「今日 / 本月 / 累计」三行 token 数。

失败处理：
- 报 ERR_PNPM_TARBALL_EXTRACT 或下载到的是网页 → 地址被重定向，改用备用地址；
- 左侧栏没有新条目 → 让用户完全退出 DSH 再打开；
- 面板显示「未配置」→ 属正常：阿里云数据需要用户自己的只读 AccessKey（见第三节），token 数据装好就有。

命令行方式（机器上装了 dsh CLI 时）：
dsh plugin --profile desktop add https://raw.githubusercontent.com/FF-one/dsh-usage-panel/main/dsh-usage-panel-0.2.1.tgz
```

---

## 三、接上阿里云（可选，5 分钟）

不填 AccessKey 也能用，只是看不到卡券余额。要显示余额，需要一个**只读**的 AccessKey。

**完整图文步骤见 [docs/ALIYUN.md](docs/ALIYUN.md)**，这里是要点：

1. **建子用户**：打开 [RAM 控制台 → 用户](https://ram.console.aliyun.com/users) → 创建用户 → 勾选 **「使用永久 AccessKey 访问」**。
   > 不要用主账号 AccessKey：主账号是“万能钥匙”，泄露能改配置、能花钱。
2. **只给两条只读权限**：新建自定义策略（脚本编辑），粘下面的 JSON，然后授权给这个用户：

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "bss:QueryAccountBalance",
        "bss:QueryCashCoupons"
      ],
      "Resource": "*"
    }
  ]
}
```

   > `Resource` 必须写 `*`，这两个账单接口不支持按资源授权。也可以直接给系统策略 `AliyunBSSReadOnlyAccess`。授权后等 1~2 分钟生效。
3. **填进面板**：面板右上 **「设置」** → 「阿里云 AccessKey ID」和「阿里云 AccessKey Secret」各贴一个 → **「保存」**。
4. 卡片从「未配置」变成「已同步」，显示可用券张数、卡券余额、今日券消耗（第二天起才准）。

常见报错对照：`NotAuthorized` = 策略没挂上或没生效；`InvalidAccessKeyId` = ID 粘错或 AK 已删除。换 AK 直接重填保存（留空 = 不修改）；不想留了就点「清除已保存的密钥」。

> 密钥只存在本机 `%USERPROFILE%\.dsh\usage-panel\config.json`，不会同步、不会上传。别把 `config.json` 发到网上或提交到 Git。Secret 泄露就去 RAM 控制台删掉这个 AccessKey 重开一个。

---

## 四、数字怎么看

| 显示 | 含义 |
| --- | --- |
| 卡券余额（可用） | 阿里云代金券余额合计，只统计代金券、不含现金 |
| 今日券消耗（实测） | 以昨天 24:00 的结余为基准，取当前结余之差；当天还没数据时，第二天才有 |
| 今日 / 本月 / 累计 token | 本机会话日志按天聚合；本月按日历月，累计为全部历史 |
| 最近 7 天 / 按模型 | 按天汇总的 token 用量，以及各模型的调用次数 |
| 刷新 | 点一下立刻重扫（正常 20 秒自动刷新一次） |

---

## 五、常见问题

- **左侧没有「用量与余额」？** 先看「插件」页里 dsh-usage-panel 是否已安装、是否启用；再重启一次 DSH。
- **余额一直是「未配置」？** 说明还没填 AccessKey，或填的 AK 没有 `bss:QueryCashCoupons` 权限。
- **今日券消耗显示「暂无」？** 当天还没有两次有意义的结余对比（跨天基准），等第二天或明天再看。
- **想换地址重装？** 先在插件页卸载，再用新地址安装。

---

## 六、结构

```text
package.json          DSH bundle + client 声明
cordis.patch.yml      bundle 注册
lib/index.js          宿主侧：读会话日志、汇总 token、查阿里云
lib/aliyun.js         阿里云 RPC 签名（HMAC-SHA1）
lib/client.js         左侧栏入口 + 面板界面（React，无构建）
locale/*.json         中英文文案
assets/icon.svg       图标
docs/DETAIL.md        实现细节
docs/ALIYUN.md        阿里云只读 AccessKey 完整申请步骤
使用说明.html          带图版说明（可直接发给别人）
dsh-usage-panel-0.2.1.tgz  安装包本体
```

MIT License
