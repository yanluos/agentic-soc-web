// 邮件安全网关 (mailgw) plugin — no sidebar module (phase 1): the collector
// writes quarantined mail into the log service, where it is searched under
// 日志检索 (app=mailgw). Contributes the settings section on the 插件管理 page.
import { MailWarning } from "lucide-react"

export default {
  id: "mailgw",
  sdk: "1",
  modules: [],
  hiddenTables: [],
  icon: MailWarning,
  settingsSections: [
    { key: "mailgw", title: "邮件安全网关采集", desc: "定时拉取网关管理台的隔离邮件列表，逐封写入日志服务（日志检索里按 app=mailgw 查询）。只读取，不放行、不删除邮件。热生效。", hot: true,
      fields: [
        { key: "enabled", label: "启用采集", type: "bool", wide: true },
        { key: "base_url", label: "网关管理台地址", placeholder: "https://fangmail-admin.example.com", help: "管理台根地址，不带路径。", wide: true },
        { key: "username", label: "登录账号", help: "建议使用专用的只读审计账号：同一账号在别处登录可能把插件的会话挤掉。" },
        { key: "password", label: "登录密码", type: "secret" },
        { key: "totp_secret", label: "动态口令密钥", type: "secret", help: "管理台开启 Google 动态口令时必填：绑定该账号时显示的 base32 密钥（不是 6 位验证码）。" },
        { key: "sid", label: "会话 sid（备用）", type: "secret", help: "不配置账号密码时，可粘贴浏览器里已登录的会话 sid 临时使用；会话过期后需重新粘贴。", advanced: true },
        { key: "proxy", label: "访问路径", type: "select", options: [
          { value: "direct", label: "直连" },
          { value: "global", label: "经平台代理" },
        ], placeholder: "直连", help: "未选择 = 直连；「经平台代理」= 其他设置里的网络代理。" },
        { key: "ingest_url", label: "日志服务写入地址", placeholder: "http://log-service:8085/ingest", help: "日志服务的 /ingest 端点（开发环境 http://127.0.0.1:8085/ingest）。", wide: true },
        { key: "ingest_token", label: "日志服务写入令牌", type: "secret", help: "须与日志服务设置「HTTP 写入令牌」里登记的某一项相同。" },
        { key: "poll_interval", label: "拉取间隔", type: "duration", optional: true, placeholder: "5m", help: "留空 = 5 分钟，最短 1 分钟。" },
        { key: "backfill_days", label: "首次回补", type: "number", min: 1, unit: "天", optional: true, placeholder: "7", help: "首次同步向前回补的天数；之后只拉增量。", advanced: true },
        { key: "page_size", label: "每页条数", type: "number", min: 10, max: 1000, optional: true, placeholder: "500", advanced: true },
        { key: "timezone", label: "网关时区", optional: true, placeholder: "Asia/Shanghai", help: "网关显示与筛选时间所用的时区。", advanced: true },
      ],
    },
  ],
  sources: [{ label: "邮件安全网关", icon: MailWarning, order: 46 }],
  icons: { MailWarning },
}
