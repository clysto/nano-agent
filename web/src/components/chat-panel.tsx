import {
  startTransition,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react"

import { HttpAgent, type Message } from "@ag-ui/client"
import {
  CheckIcon,
  LoaderCircleIcon,
  SquareIcon,
  WrenchIcon,
  SendHorizonalIcon,
} from "lucide-react"

import {
  ChatMessageItem,
  type ChatMessage,
} from "@/components/chat-message-item"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Textarea } from "@/components/ui/textarea"

type PendingApproval = {
  id: string
  name: string
  arguments?: string
}

type ChatPanelProps = {
  agentUrl: string
  threadId: string
  connectionLabel: string
}

function getPendingApprovals(messages: Message[]) {
  const handledToolCallIds = new Set(
    messages
      .filter(
        (message): message is Message & { role: "tool"; toolCallId: string } =>
          message.role === "tool" && typeof message.toolCallId === "string"
      )
      .map((message) => message.toolCallId)
  )

  return messages.flatMap((message) => {
    if (message.role !== "assistant" || !message.toolCalls?.length) {
      return []
    }

    return message.toolCalls
      .filter(
        (toolCall) =>
          toolCall.function?.name === "run_shell_command" &&
          !handledToolCallIds.has(toolCall.id)
      )
      .map(
        (toolCall): PendingApproval => ({
          id: toolCall.id,
          name: toolCall.function?.name || "tool",
          arguments: toolCall.function?.arguments,
        })
      )
  })
}

export function ChatPanel({
  agentUrl,
  threadId,
  connectionLabel,
}: ChatPanelProps) {
  const agentRef = useRef<HttpAgent | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [draft, setDraft] = useState("")
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const deferredMessages = useDeferredValue(messages)
  const pendingApprovals = getPendingApprovals(deferredMessages)
  const hasPendingApproval = pendingApprovals.length > 0
  const activeApproval = pendingApprovals[0]

  useEffect(() => {
    const agent = new HttpAgent({
      url: agentUrl,
      threadId,
      headers: {
        accept: "text/event-stream",
      },
    })

    agentRef.current = agent
    const subscription = agent.subscribe({
      onMessagesChanged: ({ messages: nextMessages }) => {
        startTransition(() => {
          setMessages([...nextMessages])
        })
      },
    })

    startTransition(() => {
      setMessages([...agent.messages])
    })

    return () => {
      subscription.unsubscribe()
      agent.abortRun()
      agentRef.current = null
    }
  }, [agentUrl, threadId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
  }, [deferredMessages])

  async function submitMessage(content: string) {
    const trimmed = content.trim()
    const agent = agentRef.current

    if (!trimmed || isLoading || !agent || hasPendingApproval) {
      return
    }

    setDraft("")
    agent.addMessage({
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
    })

    startTransition(() => {
      setMessages([...agent.messages])
    })
    setIsLoading(true)

    try {
      await agent.runAgent()
      startTransition(() => {
        setMessages([...agent.messages])
      })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to run agent."

      agent.addMessage({
        id: crypto.randomUUID(),
        role: "system",
        content: `Request failed: ${message}`,
      })
      startTransition(() => {
        setMessages([...agent.messages])
      })
    } finally {
      setIsLoading(false)
    }
  }

  async function respondToApproval(toolCallId: string, approved: boolean) {
    const agent = agentRef.current

    if (!agent || isLoading) {
      return
    }

    setIsLoading(true)

    try {
      await agent.runAgent({
        forwardedProps: {
          deferredToolResults: {
            approvals: {
              [toolCallId]: approved,
            },
          },
        },
      })
      startTransition(() => {
        setMessages([...agent.messages])
      })
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Failed to continue tool approval."

      agent.addMessage({
        id: crypto.randomUUID(),
        role: "system",
        content: `Request failed: ${message}`,
      })
      startTransition(() => {
        setMessages([...agent.messages])
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="mx-auto flex h-screen max-w-3xl flex-col">
      <div className="flex items-center justify-between rounded-b-md border-x-1 border-b-1 px-4 py-3 text-sm text-muted-foreground">
        <span>Nano Agent</span>
        <span>{connectionLabel}</span>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-6 px-4 py-6 [content-visibility:auto]">
          {deferredMessages.map((message) => (
            <ChatMessageItem
              key={message.id}
              message={message as ChatMessage}
              isLoading={isLoading}
              isLastMessage={message.id === deferredMessages.at(-1)?.id}
            />
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="mx-auto flex w-full flex-col gap-3 pb-4">
        {activeApproval ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-border px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm text-foreground">
                <WrenchIcon className="size-4 text-muted-foreground" />
                <span>{activeApproval.name}</span>
              </div>
              {activeApproval.arguments ? (
                <pre className="mt-2 overflow-x-auto text-xs leading-5 break-all whitespace-pre-wrap text-muted-foreground">
                  {activeApproval.arguments}
                </pre>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading}
                onClick={() => void respondToApproval(activeApproval.id, true)}
              >
                Approve
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={isLoading}
                onClick={() => void respondToApproval(activeApproval.id, false)}
              >
                Deny
              </Button>
            </div>
          </div>
        ) : null}
        <div className="z-99 overflow-hidden rounded-xl border-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          <Textarea
            id="draft"
            className="min-h-20 resize-none rounded-none border-0 bg-transparent p-4 focus-visible:ring-0 dark:bg-transparent dark:disabled:bg-transparent"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.key === "Process") {
                return
              }

              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !hasPendingApproval
              ) {
                event.preventDefault()
                void submitMessage(draft)
              }
            }}
            placeholder={
              hasPendingApproval
                ? "Approve or deny the pending tool call to continue…"
                : "Message the agent…"
            }
            disabled={hasPendingApproval}
          />
          <div className="flex items-center justify-between px-4 pb-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {isLoading ? (
                <>
                  <LoaderCircleIcon className="size-3.5 animate-spin" />
                  Running
                </>
              ) : hasPendingApproval ? (
                <>
                  <WrenchIcon className="size-3.5" />
                  Approval required
                </>
              ) : (
                <>
                  <CheckIcon className="size-3.5" />
                  Ready
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isLoading && (
                <Button
                  className="rounded-full"
                  type="button"
                  variant="outline"
                  onClick={() => {
                    agentRef.current?.abortRun()
                    setIsLoading(false)
                  }}
                >
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              )}
              <Button
                className="rounded-full"
                variant="ghost"
                size="icon-lg"
                disabled={!draft.trim() || isLoading || hasPendingApproval}
                onClick={() => void submitMessage(draft)}
              >
                <SendHorizonalIcon />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
