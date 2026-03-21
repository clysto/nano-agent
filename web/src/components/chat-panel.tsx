import {
  lazy,
  startTransition,
  Suspense,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react"

import { HttpAgent, type Message } from "@ag-ui/client"
import {
  ArrowUpIcon,
  CheckIcon,
  CopyIcon,
  LoaderCircleIcon,
  SquareIcon,
  WrenchIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

type ContentPart =
  | string
  | {
      type?: string
      text?: string
      content?: string
    }

type ChatMessage = {
  id: string
  role: string
  content?: string | ContentPart[]
  toolCallId?: string
  toolCalls?: Array<{
    id: string
    type?: string
    function?: {
      name?: string
      arguments?: string
    }
  }>
}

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

const MarkdownContent = lazy(async () => {
  const module = await import("@/components/markdown-content")
  return { default: module.MarkdownContent }
})

function getMessageText(message: ChatMessage) {
  const { content } = message
  if (typeof content === "string") {
    return content
  }

  if (!Array.isArray(content)) {
    return ""
  }

  return content
    .map((part) => {
      if (typeof part === "string") {
        return part
      }

      return part.text || part.content || ""
    })
    .join("")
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

function ToolCalls({ message }: { message: ChatMessage }) {
  if (!message.toolCalls?.length) {
    return null
  }

  return (
    <div className="mt-3 flex flex-col gap-2 border-l border-border pl-3">
      {message.toolCalls.map((toolCall) => (
        <div key={toolCall.id} className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <WrenchIcon className="size-3.5" />
            {toolCall.function?.name || "tool"}
          </div>
          {toolCall.function?.arguments && (
            <pre className="overflow-x-auto text-xs leading-5 break-all whitespace-pre-wrap text-muted-foreground">
              {toolCall.function.arguments}
            </pre>
          )}
        </div>
      ))}
    </div>
  )
}

function MessageBubble({
  message,
  isLoading,
  isLastMessage,
}: {
  message: ChatMessage
  isLoading: boolean
  isLastMessage: boolean
}) {
  const text = getMessageText(message)
  const isUser = message.role === "user"
  const isTool = message.role === "tool"
  const isSystem = message.role === "system"
  const isAssistant = message.role === "assistant"

  return (
    <div className={cn("flex min-w-0", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "min-w-0 max-w-[min(44rem,100%)] text-sm leading-7",
          isUser
            ? "rounded-2xl bg-muted px-3 py-2 text-foreground"
            : "px-0 py-0 text-foreground",
          isTool && "text-muted-foreground",
          isSystem && "text-muted-foreground"
        )}
      >
        {text ? (
          isTool ? (
            <details className="min-w-0 max-w-full rounded-xl border border-border/70 px-3 py-2">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground select-none">
                Tool output
              </summary>
              <ScrollArea className="mt-3 h-64 w-full rounded-md">
                <pre className="max-w-full text-xs leading-5 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-muted-foreground">
                  {text}
                </pre>
              </ScrollArea>
            </details>
          ) : isUser ? (
            <Suspense fallback={<p className="whitespace-pre-wrap">{text}</p>}>
              <MarkdownContent content={text} />
            </Suspense>
          ) : (
            <Suspense fallback={<div className="whitespace-pre-wrap">{text}</div>}>
              <MarkdownContent content={text} />
            </Suspense>
          )
        ) : isLoading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" />
            Thinking…
          </div>
        ) : null}
        {isAssistant && text && !(isLoading && isLastMessage) ? (
          <div className="mt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={() => void navigator.clipboard.writeText(text)}
            >
              <CopyIcon data-icon="inline-start" />
              Copy
            </Button>
          </div>
        ) : null}
        {!isUser && !isTool && !isSystem && <ToolCalls message={message} />}
      </div>
    </div>
  )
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
        error instanceof Error ? error.message : "Failed to continue tool approval."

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
    <div className="mx-auto flex h-screen max-w-4xl flex-col">
      <div className="flex items-center justify-between py-3 text-sm text-muted-foreground px-4">
        <span>Nano Agent</span>
        <span>{connectionLabel}</span>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-6 px-4 py-6 [content-visibility:auto]">
          {deferredMessages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message as ChatMessage}
              isLoading={isLoading}
              isLastMessage={message.id === deferredMessages.at(-1)?.id}
            />
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="mx-auto flex w-full flex-col gap-3 py-4 px-4">
        {activeApproval ? (
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-border px-4 py-3">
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
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) {
              return
            }

            if (event.key === "Enter" && !event.shiftKey && !hasPendingApproval) {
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
          className="min-h-20 resize-none px-4 py-4"
        />
        <div className="flex items-center justify-between gap-3">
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
              type="button"
              disabled={!draft.trim() || isLoading || hasPendingApproval}
              onClick={() => void submitMessage(draft)}
            >
              <ArrowUpIcon data-icon="inline-start" />
              Send
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
