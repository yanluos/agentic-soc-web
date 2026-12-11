// 奇安信天眼 (skyeye, was probe) plugin — frontend descriptor (旁路阻断 + 天眼检索, merged
// 2026-10-10; the skyeye tools have no UI of their own). Module id stays the historic
// grant "bypass_block"; the 天眼探针 credentials are edited on the 插件管理 page.
import { lazy } from "react"
import { Shield, Network } from "lucide-react"

const BypassBlockModule = lazy(() => import("./BypassBlockModule.jsx").then((m) => ({ default: m.BypassBlockModule })))

export default {
  id: "skyeye",
  sdk: "1",
  modules: [
    { id: "bypass_block", group: "security", label: "旁路阻断", icon: Shield, permission: "bypass_block", component: BypassBlockModule },
  ],
  hiddenTables: ["probe_devices", "bypass_blocks"],
  icon: Network,
  settingsSections: [
    { key: "probe", title: "天眼探针接入", desc: "天眼分析平台登录凭据、证书与代理方式，探针同步/到期检查间隔。凭据/证书/代理热生效；间隔改后需重启", hot: true,
      fields: [
        { key: "analysis_ip", label: "分析平台地址", placeholder: "IP 或主机名", help: "天眼分析平台，用于 SSO 登录与告警/日志检索。" },
        { key: "username", label: "登录用户名" },
        { key: "login_key", label: "登录密钥", type: "secret" },
        { key: "client_id_key", label: "Client ID 密钥", type: "secret" },
        { key: "client_secret_key", label: "Client Secret 密钥", type: "secret" },
        { key: "proxy_url", label: "代理方式", placeholder: "留空 / direct / socks5://host:port", help: "留空沿用全局代理；direct 为直连；或填独立的 socks5:// 地址。热生效。" },
        {
          key: "device_proxy",
          label: "单台探针代理覆盖",
          type: "map",
          keyLabel: "探针名称或 IP",
          valueLabel: "代理方式",
          keyPlaceholder: "如 比特-青岛探针",
          valuePlaceholder: "direct 或 socks5://host:port",
          addLabel: "添加探针",
          help: "只对列出的探针覆盖上面的代理方式（例如只让个别探针走代理）；分析平台登录不受影响。",
        },
        { key: "ca_cert", label: "CA / 服务器证书", type: "textarea", placeholder: "-----BEGIN CERTIFICATE-----", help: "分析平台与探针使用自签证书时在此粘贴 PEM：CA 证书扩展信任链，叶子证书则精确固定该证书（续期后需重新粘贴）。可粘贴多段。" },
        { key: "license_warn_days", label: "授权到期预警", type: "number", min: 0, unit: "天", optional: true, placeholder: "30", help: "探针授权剩余天数不超过该值时健康检查告警；留空 = 30。" },
        { key: "session_ttl", label: "会话有效期", type: "duration", help: "探针登录会话缓存多久后重新登录。改后需重启。" },
        { key: "sync_interval", label: "封禁同步间隔", type: "duration", help: "多久把待下发的封禁推送到探针一次。改后需重启。" },
        { key: "expiry_interval", label: "到期检查间隔", type: "duration", help: "多久检查一次临时封禁是否到期。改后需重启。" },
        { key: "tls_insecure_skip_verify", label: "跳过证书校验（不安全）", type: "bool", help: "完全关闭 TLS 证书校验，仅限临时排障；自签证书请填上面的证书。", wide: true, advanced: true },
        { key: "alarm_list_path", label: "告警检索接口路径", advanced: true, help: "随天眼版本可能不同，默认 /skyeye/v1/alarm/alarm/list。" },
        { key: "log_search_list_path", label: "日志检索接口路径", advanced: true },
        { key: "log_search_branch_id", label: "日志检索本级分支 ID", advanced: true },
        { key: "device_table_slug", label: "探针设备表 slug", advanced: true },
        { key: "block_table_slug", label: "封禁表 slug", advanced: true },
      ],
    },
  ],
  sources: [{ label: "探针", icon: Shield, order: 50 }],
  icons: { Shield, Network },
}
