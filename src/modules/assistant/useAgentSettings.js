// The settings half of the `chat` object (contract in ChatPane.jsx) for a
// conversation that is not the personal assistant's — the incident case
// session reaches it through @/platform. Same values, same setters: the
// agent settings follow the user (agentPrefs.js).

import { useEffect, useSyncExternalStore } from "react"
import * as store from "./chatStore.js"

export function useAgentSettings() {
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState)
  useEffect(() => {
    store.refreshModels()
  }, [])
  return {
    models: state.models,
    sessionEngine: state.sessionEngine,
    sessionModel: state.sessionModel,
    sessionEffort: state.sessionEffort,
    sessionConfirm: state.sessionConfirm,
    sessionMaxTurns: state.sessionMaxTurns,
    sessionInstructions: state.sessionInstructions,
    setSessionEngine: store.setSessionEngine,
    setSessionModel: store.setSessionModel,
    setSessionEffort: store.setSessionEffort,
    setSessionConfirm: store.setSessionConfirm,
    setSessionMaxTurns: store.setSessionMaxTurns,
    setSessionInstructions: store.setSessionInstructions,
  }
}
