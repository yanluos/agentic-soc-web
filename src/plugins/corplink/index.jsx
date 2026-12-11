// 飞连身份 (corplink, was feilian) plugin — no sidebar module; contributes the 飞连 tenant
// credentials section (插件管理 page) and the 飞连 tool-source grouping.
import { Send, KeyRound } from "lucide-react"

import { cn } from "@/lib/utils"

// 飞连的纸飞机机头朝左上 — lucide 的 Send 机头朝右上，水平镜像它。
function FeilianIcon({ className, ...props }) {
  return <Send {...props} className={cn("-scale-x-100", className)} />
}

export default {
  id: "corplink",
  sdk: "1",
  modules: [],
  hiddenTables: [],
  icon: FeilianIcon,
  settingsSections: [
    { key: "feilian", title: "飞连租户凭据", desc: "飞连多租户身份接入 AK/SK 与私有 CA 证书。热生效（令牌到期后重取）", hot: true,
      fields: [
        {
          key: "tenants",
          label: "飞连租户",
          type: "objects",
          itemLabel: "租户",
          fields: [
            { key: "name", label: "租户名称", placeholder: "如 ssc", help: "身份查询结果里用它标识来源租户。" },
            { key: "base_url", label: "开放接口地址", placeholder: "https://host:port" },
            { key: "access_key_id", label: "Access Key ID" },
            { key: "access_key_secret", label: "Access Key Secret", type: "secret" },
            { key: "expires_in", label: "令牌有效期", type: "number", min: 0, unit: "秒", help: "向飞连申请访问令牌时请求的有效期。" },
            { key: "query_params", label: "附加查询参数", type: "map", keyLabel: "参数名", valueLabel: "参数值", addLabel: "添加参数", help: "每次日志查询都会带上的额外参数；一般留空。" },
            { key: "ca_cert", label: "CA / 服务器证书", type: "textarea", placeholder: "-----BEGIN CERTIFICATE-----", help: "租户端点使用私有 CA 时粘贴 PEM（CA 证书或叶子证书）；公网证书留空。" },
          ],
        },
      ],
    },
  ],
  sources: [{ label: "飞连", icon: FeilianIcon, order: 10 }],
  icons: { KeyRound },
}
