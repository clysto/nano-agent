import { useEffect, useState } from "react"

import { ChatPanel } from "@/components/chat-panel"

type ConnectionState = "checking" | "online" | "offline"
const DEFAULT_AGENT_URL = "/api/agent"
const DEFAULT_AGENT_HEALTH_URL = "/api/healthz"

function connectionLabel(state: ConnectionState) {
  if (state === "online") {
    return "Connected"
  }

  if (state === "offline") {
    return "Offline"
  }

  return "Checking"
}

export function App() {
  const [threadId] = useState(() => crypto.randomUUID())
  const [status, setStatus] = useState<ConnectionState>("checking")
  const agentUrl = import.meta.env.VITE_AGENT_URL || DEFAULT_AGENT_URL
  const healthcheckUrl =
    import.meta.env.VITE_AGENT_HEALTH_URL || DEFAULT_AGENT_HEALTH_URL

  useEffect(() => {
    let cancelled = false

    async function checkHealth() {
      try {
        const response = await fetch(healthcheckUrl)
        if (!cancelled) {
          setStatus(response.ok ? "online" : "offline")
        }
      } catch {
        if (!cancelled) {
          setStatus("offline")
        }
      }
    }

    void checkHealth()
    const intervalId = window.setInterval(() => {
      void checkHealth()
    }, 15000)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
    }
  }, [healthcheckUrl])

  return (
    <div className="min-h-screen bg-background">
      <ChatPanel
        agentUrl={agentUrl}
        threadId={threadId}
        connectionLabel={connectionLabel(status)}
      />
    </div>
  )
}

export default App
