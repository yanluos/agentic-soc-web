// Remote-entry descriptor for the logs plugin (日志服务). Built by
// vite.remote.config.js (REMOTE_PLUGIN=logs) into log-service/assets/index.js
// and loaded at runtime by the console through the import-map SDK. The backend
// is the log-service remote plugin process (syslog receiver + ClickHouse).
import { Activity, ScrollText } from "lucide-react"
import { LogsModule } from "./LogsModule.jsx"
import { StatusPanel } from "./StatusPanel.jsx"

export default {
  id: "logs",
  sdk: "1",
  icon: "ScrollText",
  modules: [
    { id: "logs", group: "events", label: "日志检索", icon: ScrollText, permission: "logs", component: LogsModule },
  ],
  hiddenTables: ["log_sources"],
  // operational panel on the 插件管理 page (next to the plugin's 健康 tab)
  panels: [{ key: "status", label: "运行状态", icon: Activity, permission: "logs", component: StatusPanel }],
  settingsSections: [
    {
      key: "logs",
      title: "日志服务",
      desc: "日志保留期、磁盘上限、未登记来源策略、静默告警与 HTTP 写入令牌。热生效。",
      hot: true,
      fields: [
        { key: "retention_days", label: "全局保留天数", type: "number", min: 1, unit: "天", help: "来源可在「日志检索 → 来源」里单独设置更长或更短的保留期。" },
        { key: "max_disk_gb", label: "磁盘占用上限", type: "number", min: 0, step: "any", unit: "GB", help: "超过后从最旧的日期分区开始删除；0 = 不限。" },
        {
          key: "unknown_sources",
          label: "未登记来源的日志",
          type: "select",
          options: [
            { value: "accept", label: "接收（accept）" },
            { value: "drop", label: "丢弃（drop）" },
          ],
          help: "平台自身容器的日志始终接收。",
        },
        { key: "silence_warn_minutes", label: "来源静默告警阈值", type: "number", min: 1, unit: "分钟", help: "已登记来源超过该时长没有日志，健康检查告警。" },
        {
          key: "ingest_tokens",
          label: "HTTP 写入令牌",
          type: "secretMap",
          keyLabel: "名称",
          valueLabel: "令牌",
          keyPlaceholder: "如 fw-forwarder",
          valuePlaceholder: "令牌内容",
          addLabel: "添加令牌",
          help: "POST /ingest 时放在 X-Ingest-Token 头里。已保存的令牌不回显；要改名请删除后重新添加。",
        },
        {
          key: "kafka",
          label: "Kafka 接入（预留，尚未启用）",
          type: "object",
          fields: [
            { key: "enabled", label: "启用", type: "bool", wide: true },
            { key: "brokers", label: "Broker 地址", type: "list", placeholder: "host:9092" },
            { key: "topic", label: "Topic" },
            { key: "group", label: "消费组" },
          ],
        },
      ],
    },
    {
      key: "alert_triage",
      title: "告警研判准入",
      desc: "哪些告警日志会被聚合成候选组送给 AI 研判、预筛规则，以及已研判的组多久内不再重复提交。热生效。",
      hot: true,
      fields: [
        { key: "enabled", label: "启用告警聚合研判", type: "bool", wide: true },
        {
          key: "formats",
          label: "纳入的告警来源",
          type: "list",
          suggestions: [
            { value: "skyeye", label: "天眼" },
            { value: "itdr", label: "ITDR" },
            { value: "tianqing", label: "天擎" },
          ],
          help: "留空 = 全部来源。",
        },
        { key: "apps", label: "只纳入的程序（app）", type: "list", help: "在上述来源内进一步限定 app 取值；留空 = 不限。" },
        { key: "window", label: "活跃窗口", type: "duration", help: "窗口内有新日志的组才成为候选。" },
        { key: "lookback", label: "统计回看范围", type: "duration", help: "聚合统计所覆盖的时间跨度。" },
        { key: "min_vendor_severity", label: "最低厂商威胁等级", type: "number", min: 0, max: 10, help: "低于该等级（0–10）的组直接丢弃。" },
        { key: "max_candidates_per_tick", label: "每次最多提交候选", type: "number", min: 1, unit: "组" },
        { key: "attack_result_required", label: "只研判攻击成功的天眼告警", type: "bool", help: "丢弃从未出现「攻击成功」结果的天眼告警组。", wide: true },
        { key: "drop_rules", label: "丢弃规则", type: "list", placeholder: "规则名/事件名关键字，=xxx 表示精确匹配", help: "不区分大小写，匹配规则名、规则 ID、事件名、恶意家族、漏洞名、病毒类型等；命中即不研判。" },
        { key: "ignore_src_cidrs", label: "忽略的攻击源网段", type: "list", placeholder: "如 10.1.2.0/24", help: "漏扫器、安全团队网段等。" },
        { key: "ignore_dst_cidrs", label: "忽略的受害方网段", type: "list", placeholder: "如 10.9.0.0/16" },
        { key: "suppress_hours", label: "噪声抑制时长", type: "number", min: 0, unit: "小时", help: "判为噪声的组在此期间不再提交。" },
        { key: "incident_suppress_days", label: "已建事件抑制时长", type: "number", min: 0, unit: "天", help: "已生成安全事件的组在此期间不再提交。" },
        { key: "judging_lease_minutes", label: "研判租约", type: "number", min: 1, unit: "分钟", help: "候选被领取后多久没有结论会重新放出。" },
        { key: "reescalate_factor", label: "激增再提交倍数", type: "number", min: 0, help: "已研判的组告警量达到当时的 N 倍时提前再次提交；0 = 关闭。" },
      ],
    },
  ],
  sources: [{ label: "日志服务", icon: ScrollText, order: 68 }],
  icons: { ScrollText, Activity },
}
