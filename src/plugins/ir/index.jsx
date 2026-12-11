// 应急响应 (ir) plugin — frontend descriptor. Full-custom module: case list +
// per-case analysis views over /api/v1/ir (soc-server plugins/ir). Both
// backing tables are write-guarded and hidden from the sidebar.
import { lazy } from "react"
import { Siren, Bug } from "lucide-react"

const IRModule = lazy(() =>
  import("./IRModule.jsx").then((m) => ({ default: m.IRModule }))
)

export default {
  id: "ir",
  sdk: "1",
  modules: [
    {
      id: "ir",
      group: "security",
      label: "应急响应",
      icon: Siren,
      permission: "ir",
      component: IRModule,
    },
  ],
  hiddenTables: ["ir_cases", "ir_findings"],
  icon: Siren,
  settingsSections: [
    {
      key: "ir",
      title: "应急响应",
      desc: "采集包存储目录、上传大小上限、采集令牌有效期、自动研判工作流名、发现物化最低分；改后需重启",
      hot: false,
      fields: [
        { key: "public_base_url", label: "采集端访问平台的地址", placeholder: "https://soc.example.com", help: "写进安装命令与上传地址；留空依次取工作流的平台对外地址、当前请求的 Host。", wide: true },
        { key: "install_insecure_tls", label: "安装命令跳过证书校验", type: "bool", help: "平台使用自签证书时打开（curl -k / agentic-ir -insecure）。一次性采集令牌仍是唯一凭据。", wide: true },
        { key: "token_ttl_hours", label: "采集令牌有效期", type: "number", min: 1, unit: "小时" },
        { key: "max_upload_mb", label: "采集包大小上限", type: "number", min: 1, unit: "MB" },
        { key: "finding_min_score", label: "发现入库最低分", type: "number", min: 0, help: "评分不低于该值的对象才物化为「发现」。" },
        { key: "auto_triage_workflow", label: "自动研判工作流", help: "采集包入库后自动启动的工作流名称；留空不自动研判。" },
        { key: "watch_disabled", label: "禁用实时监控", type: "bool", help: "打开后采集端只做单次采集，不建立监控会话。" },
        { key: "no_live_triage", label: "实时证据不触发研判", type: "bool", help: "关闭「命中告警指标 / 高分事件自动重跑研判」。" },
        { key: "watch_max_hours", label: "前台监控最长时长", type: "number", min: 0, unit: "小时", help: "0 = 默认 24。" },
        { key: "agent_max_hours", label: "服务方式监控最长时长", type: "number", min: 0, unit: "小时", help: "0 = 默认 72。" },
        { key: "agent_poll_seconds", label: "进程/连接轮询间隔", type: "number", min: 0, unit: "秒", help: "0 = 默认 2。" },
        { key: "retriage_minutes", label: "重新研判最小间隔", type: "number", min: 0, unit: "分钟", help: "实时证据触发研判的折叠窗口；0 = 默认 15（指标命中 5）。" },
        { key: "event_sink_url", label: "全量事件转发地址", placeholder: "http://log-service:8085/ingest", help: "把完整实时事件流转发到日志服务的写入接口；留空只保留重要事件。", wide: true },
        { key: "event_sink_token", label: "事件转发令牌", type: "secret", help: "日志服务的一个写入令牌。" },
        { key: "storage_dir", label: "采集包存储目录", advanced: true, wide: true },
        { key: "dist_dir", label: "采集端二进制目录", advanced: true, wide: true, help: "一行安装所分发的 agentic-ir 二进制所在目录；留空自动探测。" },
        { key: "watch_poll_seconds", label: "旧版监控轮询间隔", type: "number", min: 0, unit: "秒", advanced: true, help: "已被「进程/连接轮询间隔」取代。" },
      ],
    },
  ],
  sources: [{ label: "应急响应", icon: Siren, order: 65 }],
  icons: { Siren, Bug },
}
