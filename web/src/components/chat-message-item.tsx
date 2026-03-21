import { lazy, Suspense } from "react"

import { CopyIcon, LoaderCircleIcon, WrenchIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

export type ContentPart =
  | string
  | {
      type?: string
      text?: string
      content?: string
    }

export type ChatMessage = {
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

type ChatMessageItemProps = {
  message: ChatMessage
  isLoading: boolean
  isLastMessage: boolean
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

export function ChatMessageItem({
  message,
  isLoading,
  isLastMessage,
}: ChatMessageItemProps) {
  const text = getMessageText(message)
  const isUser = message.role === "user"
  const isTool = message.role === "tool"
  const isSystem = message.role === "system"
  const isAssistant = message.role === "assistant"

  return (
    <div
      className={cn("flex w-full min-w-0", isUser ? "justify-end" : "justify-start")}
    >
      <div
        className={cn(
          "min-w-0 text-sm leading-7",
          isTool ? "w-full max-w-[44rem]" : "max-w-[44rem]",
          isUser
            ? "rounded-2xl bg-muted px-3 py-2 text-foreground"
            : "px-0 py-0 text-foreground",
          isTool && "text-muted-foreground",
          isSystem && "text-muted-foreground"
        )}
      >
        {text ? (
          isTool ? (
            <details className="w-full min-w-0 max-w-full rounded-xl border border-border/70 px-3 py-2">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground select-none">
                Tool output
              </summary>
              <ScrollArea className="mt-3 h-64 w-full rounded-md">
                <pre className="w-full max-w-full text-xs leading-5 whitespace-pre-wrap break-all text-muted-foreground">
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
