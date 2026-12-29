// Platform SDK surface for feature modules / plugins. Everything a plugin may
// import from the host lives (or is re-exported) here — nothing else under
// src/ is stable API. See docs/design/plugin-architecture.md §8.4.
export * from "./actionBus.js"
export * from "./deepLink.js"
export * from "./permissions.js"
export * from "./pluginApi.js"
export { PluginBoundary } from "./PluginBoundary.jsx"
export * from "./settingsUi.jsx"
export { SettingsForm, SectionFormEditor, SectionJsonEditor, resolveFields, formatDuration } from "./SettingsForm.jsx"

export { createApiClient, buildTablePath, buildTableRecordPath, buildTableMetaPath, toNocoV3Sort } from "@/api.js"
export { GenericTableModule } from "@/modules/GenericTableModule.jsx"
export { FilterPanel } from "@/modules/table/FilterPanel.jsx"
export { SortPanel } from "@/modules/table/SortPanel.jsx"
export { FieldsPanel } from "@/modules/table/FieldsPanel.jsx"
export { TableToolbar } from "@/modules/table/TableToolbar.jsx"
export * from "@/modules/table/filterOps.js"
export { useTableViewState } from "@/modules/table/useTableViewState.js"
export * from "@/modules/table/veilSelect.jsx"
export { IconButton } from "@/components/IconButton.jsx"
export { ConfirmDialog } from "@/components/ConfirmDialog.jsx"
export { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton.jsx"
export { MarkdownText } from "@/components/MarkdownText.jsx"
export * from "@/components/RecordFields.jsx"
export { DateRangeField, DateRangePopover, SingleDatePopover, formatRangeLabel, formatSingleLabel } from "@/components/DateRangePicker.jsx"
export * from "@/lib/styles.js"
export { cn } from "@/lib/utils.js"
export * from "@/utils.js"
export { getStoredToken } from "@/lib/jwt.js"
export { resolveIcon, registerIcons, moduleGroups, APPIA_COMPANIES } from "@/constants.js"
export { TopBarPortal, TopBarSlotContext, useTopBarSlotNode } from "@/components/TopBarSlot.jsx"

// The assistant conversation UI, for plugins that host a conversation of
// their own (secincident's case session): the same chat pane and session
// settings panel as the AI 助手 workbench, pointed at the plugin's routes by a
// `chat` object (contract in modules/assistant/ChatPane.jsx). Plugins must
// reference these rather than keep a chat UI of their own.
export { ChatPane as AssistantChatPane } from "@/modules/assistant/ChatPane.jsx"
export { SessionSettings as AssistantSessionSettings } from "@/modules/assistant/SessionSettings.jsx"
// The user's agent settings (they follow the user, not a conversation): the
// settings half of that `chat` object, and the `settings` field every chat
// request of a plugin-hosted conversation must carry.
export { useAgentSettings } from "@/modules/assistant/useAgentSettings.js"
export { agentTurnSettings } from "@/modules/assistant/agentPrefs.js"
