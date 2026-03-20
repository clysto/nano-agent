import { Streamdown } from "streamdown"

type MarkdownContentProps = {
  content: string
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  return (
    <div className="streamdown">
      <Streamdown>{content}</Streamdown>
    </div>
  )
}
