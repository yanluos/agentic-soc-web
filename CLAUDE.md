# CLAUDE.md — `soc-web-shadcn`

The SOC admin SPA, built exclusively with **shadcn/ui** components. (Originally a
clean-room rewrite of the legacy `soc-web/` frontend, which has since been
removed — this is now the only frontend.) All modules (Overview / Tickets 工单 /
Bypass Block / Workflow Viz / AI Models / MCP 能力 / 技能与知识库 / Health / Settings /
User Management + AI 助手 workbench + Floating AI) are implemented. (The DLP
and 周报服务 modules were removed when the Feilian DLP API was shut down.)

## Tech Stack

- **Vite** + **React 19** (JSX, not TSX)
- **Tailwind v4** (config-less, all theming via CSS variables in `src/index.css`)
- **shadcn/ui** with `radix` base, `nova` style, `neutral` palette, `lucide` icons, `geist` font
- **radix-ui** (the unified v1.x package)
- Path alias: `@/` → `src/`

## Commands

```bash
cd /Users/yanluo/dev/agentic-soc/soc-web-shadcn
npm run dev        # dev server on 127.0.0.1:9200 (proxies to backends)
npm run build      # production build to dist/ — only correctness gate
npm run preview    # serve built dist/
npm run format     # prettier --write
```

## Backend / Proxy

The dev server proxies to the existing backends. **No backend code lives in this
project.** Run the backends separately on the standard ports:

| Prefix | Target | Service |
|--------|--------|---------|
| `/api/v1/workflows`, `/api/v1/ai/models`, `/api/v1/ai/health`, `/api/v1/mcp`, `/agent`, `/mcp` | `http://localhost:8081` | soc-ai |
| `/api/v1` (rest), `/health` | `http://localhost:8080` | soc-server |
| `/auth`, `/users`, `/invites` | `http://localhost:8090` | soc-auth |

The AI-specific prefixes must precede the catch-all `/api/v1` in `vite.config.js`
(more specific routes first).

## Project Structure

```
src/
├── App.jsx                          — root: state, routing, auth, AI dispatcher
├── main.jsx                         — ThemeProvider + TooltipProvider + Toaster (imports sdk.js first)
├── sdk.js                           — 远程插件 SDK 桥:把宿主的 React/ReactDOM/jsx-runtime、
│                                      @/platform 与 shadcn ui 组件挂到 window.__SOC_SDK__;
│                                      public/sdk/{react,jsx-runtime,react-dom,platform,ui}.js
│                                      是 import map 垫片(index.html <script type=importmap>),
│                                      远程 ESM 里的 `react`/`@soc/platform`/`@soc/ui` 解析到
│                                      宿主同一实例(hooks 可用)。App 对 enabled 且带
│                                      frontend.remote_entry、无编译描述符的插件做
│                                      import(/plugins/<id>/assets/index.js)(vite 代理 /plugins
│                                      → soc-server → 插件进程),描述符并入 registry
│                                      (buildRegistry(plugins, remoteDescs))
├── index.css                        — tailwind v4 + shadcn tokens (do not hand-edit theme)
├── constants.js                     — module groups/registry, SUBJECTS, icon resolver
├── api.js                           — createApiClient + path builders
├── utils.js                         — NocoDB helpers, date/format helpers
├── lib/utils.js                     — cn() (do not edit)
├── lib/workflowEvents.js            — 工作流实时变更流:单例 SSE(fetch+Bearer,
│                                      GET /api/v1/workflows/events),首个订阅者建连、
│                                      最后一个退订断开,断线指数退避重连,每次(重)连上
│                                      发 {kind:"resync"} 让订阅者补拉;401/403 不重试。
│                                      WorkFlow 页(运行行原地更新/新 run 置顶/详情与
│                                      定义列表去抖重拉,编辑中不替换 selected)与审批铃铛共用
├── hooks/
│   ├── use-mobile.js                — useIsMobile (do not edit)
│   └── use-autofill-sync.js         — 让受控 input 接住密码管理器的自动填充:
│                                      受控 input 上 React 装了自己的 value
│                                      setter + value tracker,填充器直接
│                                      `el.value=...` 再派发 input 事件时会被
│                                      合成 onChange 判定「没变化」而吞掉 ——
│                                      DOM 里有密码、state 还是空,提交报「请输入
│                                      用户名和密码」。hook 用原生 addEventListener
│                                      绕开合成事件层,并给出 fieldValue(ref, state)
│                                      让提交以 DOM 为真值(兜住只写 value、
│                                      不发事件的填充器)。所有凭据输入框
│                                      (登录/两步验证/修改密码)都必须用它
├── components/
│   ├── ui/                          — shadcn primitives (do not hand-edit, re-add via CLI)
│   ├── theme-provider.jsx           — dark/light/system toggle (custom, not next-themes)
│   ├── Layout.jsx                   — AppSidebar + TopBar + ModuleHeader + UserMenu + ChangePasswordDialog
│   ├── LoginOverlay.jsx             — login Card (Field/Input/ToggleGroup)
│   ├── ConfirmDialog.jsx            — 统一确认弹窗(AlertDialog, async onConfirm 带加载态);
│   │                                  只留给需要附加选项的确认(如插件卸载的「同时删表」)
│   ├── ConfirmDeleteButton.jsx      — 行内确认删除:点垃圾桶原位展开 ✅/❌ 两键(不弹窗),
│   │                                  ✅ 执行 async onConfirm(带加载态),❌/Esc/点外面/
│   │                                  焦点离开/6s 收回;默认 IconButton 形态(variant/size 透传),
│   │                                  传 children 变 destructive 文字按钮;根元素 data-state
│   │                                  =idle|confirm|pending(group-hover 隐藏的按钮加
│   │                                  data-[state=confirm]:opacity-100)。所有「删除」入口
│   │                                  统一用它(通用表/工单/事件/探针/MCP/模型/用户/
│   │                                  知识库/会话/工作流/扫描字典);经 @/platform 导出
│   ├── ListRail.jsx                 — 平台标准左栏列表(RailCard/RailBody/RailList/
│   │                                  RailGroup/RailRow/RailMessage/RailLoading):从工作流
│   │                                  模块「定义」卡抽出的样式——cardHover 卡片 + text-sm
│   │                                  标题/计数/蓝色 IconButton 主动作 + p-0 滚动列表,行用
│   │                                  lib/styles 的 rowActive/rowHover 浮起芯片(text-xs、
│   │                                  Badge text-[10px]),可折叠 Folder 分组。插件管理、
│   │                                  技能与知识库、AI 助手会话栏的左栏用它;工作流列表
│   │                                  因拖放保留内联副本,调样式时两处同步
│   ├── CopyText.jsx                 — 点击即复制的行内文字按钮(自带 toast;非 https 局域网
│   │                                  origin 下 navigator.clipboard 不存在,回退 execCommand)。
│   │                                  安全事件/工单卡片折叠态可见的标题、ID、人名、公司、
│   │                                  资产、IOC、时间都用它;展开区暂不用
│   ├── TopBarSlot.jsx               — 顶栏插槽(前进/后退按钮 2026-10-12 删除后的位置):
│   │                                  模块用 TopBarPortal 把自己的标题/工具栏 portal 进顶栏,
│   │                                  滚动时常驻。GenericTableModule 工具栏默认进(toolbarInTopBar);
│   │                                  带标签页的模块把「标题+TabsList+子插槽」放进去,再用
│   │                                  TopBarSlotContext.Provider 包住标签内容,标签内的工具栏
│   │                                  落进子插槽(旁路阻断/主动探测;forceMount 的非活动标签传
│   │                                  hidden)。经 @/platform 导出;远程插件包里的副本复用
│   │                                  window.__SOC_SDK__.platform.TopBarSlotContext 才进得了顶栏
│   ├── InlineRename.jsx             — 行内改名小输入框(替代 window.prompt):挂载即聚焦全选,
│   │                                  Enter/失焦提交、Esc 取消,只回调一次;h-6 text-xs 嵌在
│   │                                  RailRow 里原位替换名字,事件不冒泡给宿主行。AI 助手会话
│   │                                  栏用它(铅笔或双击进入)
│   ├── FloatingAi.jsx               — floating AI quick panel (renders messages via
│   │                                  modules/assistant/ChatMessage.jsx; hidden while
│   │                                  the assistant workbench module is open)
│   ├── DateRangePicker.jsx          — Calendar + TimeRow
│   └── SubjectToggle.jsx            — ToggleGroup multi-select
└── modules/
    ├── assistant/                   — AI 助手全页工作台 (module id "assistant"):
    │   ├── AssistantModule.jsx      — 三栏:会话列表 | 聊天流 | 本轮活动
    │   ├── ChatPane.jsx             — 平台唯一的聊天界面:消息流 + 输入区(重发横幅/附件/输入/发送停止/
    │   │                              设置摘要/上下文占用),只读一份 `chat` 对象(约定写在文件头),不关心
    │   │                              背后路由。工作台直接用;插件经 @/platform 的 AssistantChatPane 引用
    │   │                              (安全事件案件会话)。聊天交互的改动都加在这里,各入口自动一致
    │   ├── chatStore.js             — 单例聊天 store(React 之外):sessions CRUD +
    │   │                              /agent/chat SSE 流 + 附件 + in-flight 轮次记账。
    │   │                              轮次按会话记账(turns Map),多个会话可并行对话;
    │   │                              streaming 是派生值=当前会话在流,streamingIds
    │   │                              列出所有在流会话(会话栏转圈)。工作台与
    │   │                              FloatingAi 共用,切模块不中断对话;完成时若
    │   │                              没人在看该会话弹 toast 可点回;登出 reset 全中断
    │   ├── useAgentChat.js          — 上述 store 的 useSyncExternalStore 薄绑定
    │   │                              ({onAction,surface,visible})
    │   ├── ChatMessage.jsx          — 共享消息渲染(FloatingAi 也用它)
    │   ├── ToolCallCard.jsx         — 工具卡片(start/result 配对、折叠、JSON 美化)
    │   ├── ThinkingBlock.jsx        — 思考块(默认折叠,流式 tail 预览)
    │   ├── Attachment.jsx           — 附件展示:图片经 /agent/download 带 JWT 取 blob 出缩略图
    │   │                              (读不到则退回文件名徽标),其余为徽标;pastedFiles(e) 取粘贴的文件
    │   ├── ContextMeter.jsx         — 上下文占用条(store 的 contextTokens/contextWindow,≥80% 变红)
    │   ├── SessionSettings.jsx      — 会话设置 Popover(对话框右上角齿轮,工作台聊天卡与 FloatingAi 头部共用):
    │   │                              Agent/模型/思考强度/审批/最大轮数/补充指令,全部存在会话上
    │   │                              (store 的 setSession*,PATCH /agent/sessions/{id});
    │   │                              sessionSettingsSummary(chat) = 输入框下那行生效设置摘要
    │   │                              经 @/platform 注册为 AssistantSessionSettings;案件会话以 shared
    │   │                              模式引用(审批固定逐次确认,回答中禁用)
    │   └── toolMeta.js              — 工具名 → 中文名/图标/语义色
    │                                  2026-12-28:会话设置收进右上角齿轮(SessionSettings),输入组下方
    │                                  只留生效设置摘要+上下文占用;输入框回答进行中不禁用;粘贴图片走 addPastedFiles;
    │                                  被中断的最后一轮在用户气泡下出「编辑并重新提交」→ store.beginRetry
    │                                  把提问与附件放回输入区(retrying),发送时带 retry:true 替换那一轮;
    │                                  右栏「本轮活动」= 可展开的 ToolCallCard/ApprovalCard
    ├── KnowledgeModule.jsx          — 技能与知识库 (module id "knowledge"):双 tab
    │                                  共用一个两栏管理器(左:ListRail 卡片=搜索+按分类
    │                                  折叠的列表+启用开关,右:编辑器 + 编辑/预览 Markdown
    │                                  切换;整页 h-[calc(100svh-6rem)] 两栏各自滚动,同工作流),
    │                                  直连 soc-ai /agent/skills 与 /agent/knowledge
    │                                  (带 JWT 的裸 fetch,不走 apiClient)。
    │                                  AI 助手 header 的 BookOpen 按钮跳转到本模块
    │                                  2026-12-15:非管理员保存知识库 = 提交审核(202,「待审核」
    │                                  徽标);管理员在编辑区通读提交内容后「通过并生效/驳回」;
    │                                  启停/删除仅管理员;技能页对非管理员只读。
    │                                  助手确认卡片:assistant/ToolCallCard.jsx 的 ApprovalCard
    │                                  (事件 approval_request/approval_resolved,chatStore 与
    │                                  secincident/caseChatStore 的 decideApproval)。
    ├── GenericTableModule.jsx       — meta-driven table primitive; list mode via
    │                                  renderItem/renderCreate(+ renderAside:列表左侧
    │                                  可选侧栏,拿到 columns/reloadToken/patchRecord/
    │                                  refreshRecord/deleteRecord/searchWhere/setSearchWhere,
    │                                  安全事件的待办栏用它;searchWhere = 模块自带快速搜索
    │                                  的额外 where,与筛选面板条件 AND,不入表视图存储,
    │                                  与卡片共用同一套原地改写;有侧栏时列表模式变成钉在
    │                                  视口高 h-[calc(100svh-6rem)] 的双栏,侧栏与卡片列
    │                                  各自 overflow-y-auto 独立滚动;此时无限滚动哨兵必须
    │                                  在卡片栏末尾且以卡片栏为 IntersectionObserver root
    │                                  ——放在双栏外会恒在视口内,连续翻页拉光全表把页面拖卡); patchPath /
    │                                  deletePath props 把 PATCH/DELETE 改道到业务
    │                                  端点(工单用)。这不是可选优化:后端给
    │                                  tickets/bypass_blocks/probe_devices 等表加了
    │                                  write_guard,通用 records 路由对它们只读,
    │                                  不传 override 就会拿到 405(见根 CLAUDE.md
    │                                  「Generic Table API」)
    ├── TicketItem.jsx               — 工单卡片(照 SecIncidentItem 布局): 优先级/
    │                                  类型/来源 badges + 状态 pill 流转 + 描述模态
    │                                  编辑;展开区=基本信息行内编辑(左) + 处理记录
    │                                  时间线/追加备注(右)。编辑经 patchPath →
    │                                  /api/v1/tickets/{id},时间线服务端留痕
    ├── TicketCreate.jsx             — 新建工单 Dialog(POST /api/v1/tickets)
    ├── HealthModule.jsx             — 健康面板:并列渲染 soc-server /api/v1/health/
    │                                  checks 与 soc-ai /api/v1/ai/health/checks
    │                                  (凭据/服务探测,分组卡片+可展开明细) +
    │                                  工作流失败历史表;挂载即自动检查,按钮手动刷新
    ├── PluginsModule.jsx            — 插件管理 (module id "plugins", settings 权限):
    │                                  左栏 ListRail 插件列表(sticky,有远程插件时按内置/
    │                                  远程折叠分组;行=图标+名称+版本+状态 Badge+启停开关,
    │                                  POST /api/v1/plugins/{id}/enable|disable,成功后经
    │                                  PluginContext.reloadPlugins 刷新侧栏;「+」下拉=安装
    │                                  远程插件/开发规范),右栏标签页 概览/设置/插件面板/工具/健康。
    │                                  「设置」按 manifest settings_sections 渲染,插件描述符
    │                                  的 settingsEditors[section] 提供结构化编辑器,否则用
    │                                  platform/SettingsForm 的 SectionFormEditor(通用表单,
    │                                  不再有 JSON 文本框):settingsSections[].fields 给出
    │                                  每个键的中文标签/说明/控件(text|secret|number|bool|
    │                                  duration|textarea|select|list|secretList|map|secretMap|
    │                                  object|objects,advanced 折叠进「高级选项」),未声明的键
    │                                  按值类型自动推断控件;密钥只写不回显,密钥列表发
    │                                  `__SET__#<原索引>`、对象列表项带 `__from` 原索引,
    │                                  由 soc-server settings 合并时对回已存密钥;「健康」调
    │                                  /api/v1/health/checks?ids=<health_checks>
    ├── NotificationSettings.jsx     — 核心通知通道卡片(SMTP + 钉钉,共享一份表单、
    │                                  全量 PUT /api/v1/settings/notification),渲染在其他设置
    ├── SettingsModule.jsx           — 系统代理 / 其他设置(核心分区 + 通知通道 + 前端连接)
    ├── UserManagementModule.jsx
    ├── AiModelsModule.jsx           — AI 模型注册 + 网关卡片;「筛选」= 平台 FilterPanel
    │                                  (名称/默认模型/端点/网关/协议/已启用/默认标记),列表
    │                                  整份在前端,筛选树用 filterOps.matchTree 内存求值
    │                                  (不发 where;列可带 get(row) 取派生值)
    ├── McpModule.jsx                — MCP 能力,三个 Tab:「对外服务」= 自行组装的
    │                                  对外 MCP 组(/api/v1/mcp/groups,按来源分组的
    │                                  工具勾选器;接入配置弹窗上=mcpServers 配置、
    │                                  下=密钥区,密钥仅生成/重置时展示一次,之后只有
    │                                  尾号+重置按钮);「工具目录」= catalog 按来源
    │                                  (飞连/天眼/天擎/…)分组浏览;「接入管理」=
    │                                  系统内置 + 第三方外部 MCP 原有 CRUD
    ├── WorkflowVizModule.jsx
    ├── BypassBlockModule.jsx
    ├── OverviewModule.jsx           — 概览 = 值班工作台(2026-12-28 重做,原 4 张 KPI 是写死占位符):
    │                                  问候条带一句话结论+刷新;四张可点计数卡(待跟进事件 高/中/低、
    │                                  待审批、未关闭工单、今日工作流/失败数,有需优先处理项时数值
    │                                  变 destructive 色);左列 待审批(前 8 条,在铃铛里决定)/
    │                                  未关闭工单,右列 安全运营周期面板(周六→周五)。面板口径照
    │                                  平台技能 soc-weekly-report(安全运营周报),改口径时两边同步:
    │                                  按产品线(天擎=天擎/EDR/系统防护/病毒查杀、天眼、ITDR、
    │                                  邮件安全网关)列 告警(/api/v1/logs/stats 的 source_types,
    │                                  邮件用 app=mailgw 的 total)/深入跟进(周期内按 CreatedAt
    │                                  创建的 secincident,不限状态;ITDR 不展示)/安全事件(其中
    │                                  处置状态=已处置),下方列已处置事件(点击经深链
    │                                  #/secincident/<id> 弹详情)。告警数查询失败/无 logs 权限/
    │                                  周期超出日志保留期显示「—」并注明,不当作 0;同一事件多条
    │                                  记录的合并不在前端做。各块按 hasModule(table:secincident /
    │                                  tickets / workflow_viz / logs) 取数,无权限或失败的块隐藏;
    │                                  计数一律 limit=1 读 pageInfo.totalRows;60s 轮询(后台标签页
    │                                  跳过)+工作流事件流触发。不在概览跑健康检查(探测耗配额)
    ├── table/                       — table sub-modules
    └── workflow/                    — WorkflowEditor (React Flow) + parseWorkflow autoLayout
src/platform/                        — 插件唯一可 import 的 SDK 面(barrel index.js):
                                       AssistantChatPane/AssistantSessionSettings/MAX_SESSION_TURNS(助手聊天界面与
                                       会话设置,插件要嵌对话就引用这里注册的,不得自带一份或深引 modules/assistant) +
                                       actionBus/permissions/pluginApi/PluginBoundary +
                                       settingsUi.jsx(GroupCard/SubSection/SaveButton/
                                       ConfiguredBadge/useSection) + SettingsForm.jsx(SettingsForm/
                                       SectionFormEditor,SectionJsonEditor 仅作旧名别名)
vite.remote.config.js                — 远程插件前端 lib 构建(npm run build:remote = scan,
                                       npm run build:remote:logs = logs;REMOTE_PLUGIN=<id>
                                       选 src/plugins/<id>/remote-entry.jsx,输出目录按表
                                       scan→../fscan-runner/assets、logs→../log-service/assets,
                                       或 REMOTE_OUT_DIR 覆盖):打成自包含 ESM
                                       输出到 <plugin>/assets/index.js,只把
                                       react/react-dom/react-jsx-runtime/sonner 设为
                                       external(经宿主 index.html import map 共享同一实例),
                                       其余(shadcn ui/@/platform/lucide/GenericTableModule…)
                                       全部打入;不产 CSS(scan 的 tailwind 类已在宿主样式表)。
                                       scan 前端不再进主包,运行时由 soc-server 代理
                                       /plugins/scan/assets/* 加载(见根 CLAUDE.md 远程插件)
src/plugins/logs/                    — 日志服务远程插件前端(remote-entry.jsx + LogsModule
                                       检索/来源/解析规则三标签页 + StatusPanel「运行状态」挂在插件
                                       管理页 panels;远程包里 usePluginApi 读不到宿主
                                       context,用 props 的 plugin.api / prefixedApi(apiClient,
                                       "logs") 打 /api/v1/logs/*;检索页=分面栏(/stats 计数,
                                       多值 IN;「字段」分面展开键取值,field=k=v)+直方图放大+
                                       行抽屉 kv 表逐值筛选;RulesTab=规则列表+编辑器+未保存
                                       规则即测+解析测试框(POST /parse/test);无 index.jsx,不进
                                       主包,只经 build:remote:logs 打包;Tailwind 类因在 src/
                                       下仍被宿主样式表扫描——新增工具类后宿主要重新 build,
                                       开发态要重启 Vite)
src/plugins/secincident/             — 安全事件表渲染器:QuickSearch.jsx = 顶栏快速搜索(描述符 renderSearch → GenericTableModule → TableToolbar searchSlot,工具栏右侧组最左、刷新按钮前,w-44;⌘K 或 / 聚焦;关键字按空白拆词,词间 AND、每词在 id/标题/威胁指标/涉事资产/责任员工/责任人邮箱/前台公司/组织架构/来源/告警类型 间 OR 做 like 模糊匹配,ASCII 括号换成 `_` 因为后端 leaf 解析遇 `)` 截断;输入即筛选:停顿 300ms(回车立即)经 setSearchWhere 直接筛主列表,无下拉;Esc/X 清空);SecIncidentItem 紧凑卡片(整卡点击打开时间线;右端按钮=案件会话入口,无会话灰/有会话蓝/AI 回复中绿色呼吸,点开会话页)
                                       → SecIncidentDetail 覆盖式 Dialog(h-[88vh] w-[1200px]:左栏
                                       告警信息/人员信息/研判与处置可编辑,右栏事件时间线);timeline.js
                                       纯函数拼时间线(跟进记录 `#### 时间 · 跟进 #n|工单|结案|复发|建议|处置|应急|备注（actor）` 解析;左栏「案件纪要（AI）」按小节只读展示;右栏 ToggleGroup 切 事件时间线 | 案件会话
                                       (CaseChat.jsx:/agent/cases/{id}/session|chat 共享会话;2026-12-28 起没有自己的
                                       聊天界面与设置面板,只把案件路由 + caseChatStore 适配成 `chat` 对象交给
                                       @/platform 注册的 AssistantChatPane / AssistantSessionSettings,用户消息带发言人;需 assistant+
                                       table:secincident,canUseCaseChat 读 JWT 判定;AI 写回后重拉时间线),标签→节点 kind,
                                       同一分钟内按写入顺序;ir_cases/bypass_blocks 按「关联事件」挂节点,
                                       复发自 显示在入库节点;告警发生节点默认展开「告警详情」= AlertDetail.jsx 解析研判证据的【告警日志聚合证据】段(样本/聚合键 JSON→中文标签键值表,攻击类型/杀伤链/ATT&CK 去编码,攻击结果按族译成功/未清除/已放行,时间本地化;无事件发生时间时挂入库节点),研判结论节点的折叠「研判证据」只剩其余段(【AI 研判】即研判结论不重复);
                                       workflow_runs 行归一、跟进↔run#合并、研判结论挂研判运行);
                                       shared.jsx = StatusPicker/变体色/工单预填/责任人定位工作流查找。
                                       运行按 (input,like,%"record_id":"<id>"%) 经通用表路由读取(fields
                                       投影不拉 definition),步骤经 GET /api/v1/workflows/runs/{id};
                                       lib/workflowEvents 订阅实时刷新。TodoRail = renderAside 挂的待办栏:
                                       六条独立折叠栏上下纵向叠放(近期活动 + 最近打开 + 高危/中危/低危/误报待办;近期活动=案件会话最近有 AI 回答的事件(所有值班人员的,GET /agent/cases/recent,无案件会话权限时隐藏,案件回合结束即重查,方卡时间=回复时间、底行=提问人+回复摘要);最近打开=本浏览器打开过详情的事件,最近在前、不限状态,recentOpened.js 在 SecIncidentDetailDialog 打开时 markOpened 写 localStorage secincident:recent-opened 最多 30 条,展开按 (id,in,…) 拉取、已删除的自动剔除,方卡多显示风险徽标),折叠态=w-9 窄条
                                       (下箭头+图标+计数徽标+竖排名称;有一条展开时其余折叠条横排成 w-48 标题行),点开变 w-48 方卡列(该等级下 处置状态
                                       待跟进|跟进中,待跟进在前、最新在前,一次拉 500 条全部铺开,列高随内容
                                       撑开,在左栏自己的滚动容器里滚,与右侧列表互不影响),手风琴:一次只开一条;默认全部折叠,
                                       开着的等级存 localStorage secincident:todo-rail-open;折叠条只拉
                                       limit=1 取 pageInfo.totalRows 计数,展开才拉方卡;60s 轮询+随主列表
                                       刷新;方卡点开同一个详情模态框,编辑经宿主 patchRecord 再重查。截图验证时可预置 localStorage
                                       tableview:secincident = {"sort":"-CreatedAt"} 让最新事件排前
src/plugins/ir/                      — 应急响应。案例页（CaseDetail.jsx）分三组，把两类数据从分组层面隔开
                                       （2026-11-19 重排，此前 14 个标签平铺，实时数据与采集包数据混在一起）：
                                       概览 = 研判 + 主机与案例，下面两张摘要卡各对应一个数据源并可跳转；
                                       实时监控 = agent 当前看到的主机状态；取证快照 = 上传的采集包（固定在
                                       采集那一刻），顶部说明条 + 上传采集包/下载报告/原始采集包三个动作，
                                       二级导航 = 发现 + 11 个分析视图。两组的二级导航都用 outline
                                       ToggleGroup，案例头部只留案例级动作（AI 研判/生成工单/更多）。
                                       「实时监控」= LiveConsole.jsx（火绒剑式控制台）：
                                       agent 在主机上维护进程/连接/启动项状态并实时上报，平台镜像这份状态
                                       （GET /api/v1/ir/cases/{id}/live/*）。面板：进程（按 ppid 现拼的树，
                                       子树按最高风险默认展开，新出现的行绿色淡底 6 秒）/ 网络（点远端地址
                                       反查相关进程，命中告警指标的连接标红）/ 启动项 / 事件流（after 游标
                                       增量拉取，客户端最多留 2000 条；平台重启后环形缓冲清空，last_id 回退
                                       时前端清空重来）/ 告警关联（关联安全事件的 IP、哈希指标与命中事件）/
                                       已存事件（MonitorTab embedded，入库的重要事件）。监控中每 2 秒轮询，
                                       结束后显示最后状态。TokenReveal 三种方式：实时监控·服务（默认）/
                                       实时监控·前台 / 单次采集。ScoringGuide.jsx = 评分标准文档（分值手写，
                                       与 soc-ir/internal/analyze 同步）
src/plugins/<id>/index.jsx           — 插件前端描述符(极小,eager glob 进主包):
                                       { id, sdk, icon?, modules[], hiddenTables,
                                         tableRenderers{slug:{renderItem,renderCreate,renderAside?,renderSearch?,patchPath?,deletePath?}},
                                         settingsSections[{key,title,desc,hot,fields?}], settingsEditors{section: lazy},
                                         panels[{key,label,icon,permission?,component}], sources, icons }
                                       启用与权限以后端 GET /api/v1/plugins 为准(registry.js);
                                       appia/ 提供 AppiaAccountsEditor(appia 分区)与
                                       AppiaSubscriptionsPanel(监听订阅)
```

## shadcn Rules (do not violate)

1. Components come from `npx shadcn@latest add <name>` — **never hand-write** files in `src/components/ui/`.
2. `className` is for layout only — never override component colors/typography.
3. Use semantic tokens: `bg-background`, `text-muted-foreground`, etc. — never `bg-blue-500` or `text-white`.
4. Forms use `FieldGroup` + `Field` + `FieldLabel` + `FieldDescription`. Never raw `div + space-y-*`.
5. `InputGroup` requires `InputGroupInput` / `InputGroupAddon` — never raw `Input` inside.
6. Use `ToggleGroup` for 2–7 option sets, not loops of `Button`.
7. Dialog / Sheet / Drawer **must** have a Title (a11y).
8. Button loading: `Spinner` + `data-icon` + `disabled` — **no** `isLoading` prop.
9. `TabsTrigger` must be inside `TabsList`.
10. `Avatar` must have `AvatarFallback`.
11. Use `Alert` for callouts, `Empty` for empty states, `sonner` for toast, `Separator` for `<hr>`, `Skeleton` for loading, `Badge` for status pills.
12. Icons in `Button` / `DropdownMenuItem` use `data-icon="inline-start"` — never add `size-4` or `mr-2`.
13. Use `cn()` for conditional classes — never template-literal ternaries.
14. Triggers use `asChild` (radix) — never `render={<Button />}`.
15. Never `space-x-*` / `space-y-*` — use `flex` + `gap-*`.
16. Never manual `z-index` on overlay components.
17. Validation: `data-invalid` on `Field`, `aria-invalid` on the control.

## Theming

Do not edit colors directly in component `className`. Edit `src/index.css` `:root`
and `.dark` blocks. To swap palettes, run `npx shadcn@latest apply <preset-code>`.

**配色（与明暗正交）**：用户菜单「外观」里除明暗外还有「配色」——默认黑白（neutral）/
纸面（paper）。`theme-provider.jsx` 把选择存 localStorage `palette`，落在
`<html data-palette>`；`useTheme()` 多出 `palette`/`setPalette`。纸面配色的令牌在
`src/index.css`「纸面配色」段（`:root[data-palette="paper"]` 与
`.dark[data-palette="paper"]`），只换颜色令牌，投影/圆角/组件不动；色值与 AI 导出 HTML
模板（仓库根 `docs/templates/report-template.html`）同源，改色两边同步。砖红 = 强调色 =
destructive，用在侧栏选中条；`--ai` 固定墨色（`.ibtn-ai` 在该配色下改读 `--ai`）。
新增配色照此加一段 `[data-palette="<名>"]` 并登记到 `PALETTE_VALUES` 与 `ModeToggle.jsx`。

**对话配色**：AI 对话框与 `MarkdownText` 正文比其余界面更有颜色，样式集中在
`src/index.css`「对话配色」段，令牌分 默认/暗色/纸面/纸面暗色 四档。代码块 `.soc-md-pre`
是暖色面（橙/红调）、工具指令/结果框 `.soc-term` 与代码块同一套暖色面（都不用黑/灰底，代码一律暖色，语法高亮也取红/橙系）；代码块经 `rehype-highlight` 语法高亮
（`.hljs-*` 用 `--hl-*` 令牌上色，不引 highlight.js 主题）；行内代码 `.soc-md-code` 是彩色
小块（react-markdown v10 不再传 `inline`，行内/块级靠 CSS 区分）。工具卡片
`.soc-tool[data-color]` 按 `toolMeta.js` 的语义色名分类，但色相一律映射到暖色族
（`--wt-*`：cyan→琥珀、blue→赤陶、purple→玫红、未登记→珊瑚色，orange/red 不变；与 IconButton
的 `--ib-*` 不再同色）染底 + 左侧色条，失败时转红；确认卡片 `.soc-approval[data-status]`
待确认橙/已允许暖金/已拒绝红；思考块 `.soc-think` 玫红。对话里不出现青/蓝/灰等冷色。
新增工具在 `toolMeta.js` 里给 `color` 即可。

**按钮立体感（纯色面 + 卡片投影）**：设计规范在仓库根
`design/agentic-soc-icon-buttons.html`。有背景面的 Button variant（default/outline/
secondary/destructive）的立体感在 `src/index.css` 末段「按钮立体感」——非 layer
CSS 按 `data-slot`/`data-variant` 命中（`ui/` 保持 CLI 原样）。面色是 variant
自身底色的纯色（无渐变/内高光）；投影与模块卡片同一套（`lib/styles.js`
cardHover：亮色 shadow-sm → hover shadow-lg，暗色黑影 + 顶缘 inset 微光晕）；
字面立体感在文字/图标浮雕（text-shadow / svg drop-shadow：深面浅字描暗影、
浅面深字垫白凹版）。box-shadow 列表并入 `--tw-ring-offset-shadow`/
`--tw-ring-shadow` 变量，focus 环与 aria-invalid 环叠加显示不被覆盖。
**ghost 是 chrome 层**：全局规则与 `.ibtn-ghost` 灰完全等价——静止透明中性
灰字，悬停以灰浅底 + 同一套卡片投影「显形」，按下加深收拢，字面浮雕常驻。
`ui/` 内部按钮（对话框/抽屉关闭 X、日历导航、侧栏）和 `InputGroupButton`
（密码眼睛、复制）都是 `data-variant="ghost"`，被统一命中，无需改 JSX；
link 纯文字不参与。`--btn-drop-*`/
`--btn-text-shadow-*`/`--btn-glyph-*` token 分明暗两套。

**小号输入框（无边框浮起）**：h-6/h-7 的小号输入控件不描边，用 bg-background
面 + rowActive 同款两层投影撑边缘，且**不留聚焦环**（这类字段存在期间几乎一直
聚焦，ring 会读成边框）。实现是 `src/index.css`「小号输入框立体感」一段非 layer
CSS：`[data-slot=select-trigger][data-size=sm]` 全局命中（shadcn 小号下拉，
`ui/` 不动），Input/InputGroup 在调用点加 `soc-field-sm`（`lib/styles.js`
`fieldRaised` 就是这个类名；现有位置：筛选面板、记录/工单行内编辑、单元格编辑、
日期时间小时分钟框、会话行内改名 InlineRename）。默认尺寸 h-8 的表单输入框和
Button 形态的触发器（日期 Popover）不参与。aria-invalid 仍红边，disabled 去投影。

**选中态浮起**：小组件的「选中/打开」靠加强投影浮起来标识，不靠填充色。`src/index.css` 末段
「选中态浮起」按 `data-slot` 全局命中 ToggleGroup/Toggle 的 `[data-state=on]` 项，以及打开了
Popover 的 ghost 图标按钮（`.ibtn-ghost[data-state=open]`）：bg-background 面 + `--field-raised`
（rowActive 同款两层投影）。新写带选中态的小组件（分段按钮、可选芯片）沿用这一套，列表行用
`lib/styles.js` 的 rowActive、卡片用 cardLifted。

**语义色图标按钮**：`components/IconButton.jsx`（非 shadcn 组件，样式在
index.css「语义色图标按钮」段）。7 色 × solid/soft/ghost × xs/sm/md/lg，
颜色即语义：red=破坏性(删除/封禁) green=确认执行 blue=同步/新增 orange=通知
告警 purple=AI cyan=查询/导出 gray=中性。三档强调：工具栏主动作用实心，
表格行内动作用 `variant="soft"`，`variant="ghost"` 静止透明、悬停以语义色
浅底显形（自定义组件里的安静语义动作用它）；既有纯 chrome（折叠箭头/翻页/
关闭 X）继续用 ghost Button，由全局 CSS 统一显形。必须带 `aria-label`。

## Adding a shadcn Component

```bash
npx shadcn@latest add <component-name>
```

After install, **read the generated file** to verify:
- `base: "radix"` (this project uses radix)
- `iconLibrary: "lucide"` (this project uses lucide-react)
- `asChild` on triggers (radix pattern, not `render`)
- The component is in JSX (not TSX)

## Verification

The only correctness gate is `npm run build`. There is no lint or test setup.
Run it after every change.

```bash
npm run build
```

To exercise the app end-to-end, start the three Go backends first (see root
`/Users/yanluo/dev/agentic-soc/CLAUDE.md` for the soc-server / soc-ai / soc-auth start
commands), then `npm run dev` and open `http://127.0.0.1:9200`.
