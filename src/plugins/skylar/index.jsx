// 奇安信天擎 (skylar, was tianqing) plugin — no sidebar module; contributes the 天擎 ODP
// credentials section (插件管理 page) and the 天擎 tool-source grouping.
import { ShieldCheck, Shield } from "lucide-react"

export default {
  id: "skylar",
  sdk: "1",
  modules: [],
  hiddenTables: [],
  icon: ShieldCheck,
  settingsSections: [
    { key: "tianqing", title: "天擎 ODP 接入", desc: "天擎开放平台端点、App Key/Secret（ZEUS-HMAC）与 CA 证书。凭据热生效，端点改后需重启", hot: false,
      fields: [
        { key: "base_url", label: "ODP 接口地址", placeholder: "https://host:30081", help: "天擎开放平台 grpc-web 端点（30081 端口），不是控制台端口。改后需重启。", wide: true },
        { key: "app_key", label: "App Key", type: "secret" },
        { key: "app_secret", label: "App Secret", type: "secret" },
        { key: "oid", label: "组织 ID（OID）" },
        { key: "asset_id", label: "资产 ID" },
        { key: "proxy_url", label: "代理地址", placeholder: "socks5://host:port", help: "可选的 SOCKS5 代理；留空直连。" },
        { key: "license_warn_days", label: "授权到期预警", type: "number", min: 0, unit: "天", optional: true, placeholder: "30", help: "授权模块剩余天数不超过该值时健康检查告警；留空 = 30。" },
        { key: "ca_cert", label: "CA / 服务器证书", type: "textarea", placeholder: "-----BEGIN CERTIFICATE-----", help: "天擎端点使用私有 CA 时粘贴 PEM；公网证书留空。" },
        { key: "tls_insecure_skip_verify", label: "跳过证书校验（不安全）", type: "bool", help: "完全关闭 TLS 证书校验，仅限临时排障；自签证书请填上面的证书。", wide: true, advanced: true },
      ],
    },
  ],
  sources: [{ label: "天擎", icon: Shield, order: 35 }],
  icons: { ShieldCheck },
}
