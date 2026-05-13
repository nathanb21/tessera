import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface Props {
  children: string
  className?: string
}

/**
 * Project-styled markdown renderer for AI responses.
 * Avoids @tailwindcss/typography to keep the visual restraint tight.
 */
export function Markdown({ children, className = '' }: Props): JSX.Element {
  return (
    <div className={`prose-tessera ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children: c }) => <h1 className="display mb-2 mt-3 text-lg text-navy">{c}</h1>,
          h2: ({ children: c }) => <h2 className="display mb-2 mt-3 text-base text-navy">{c}</h2>,
          h3: ({ children: c }) => (
            <h3 className="mb-1 mt-3 font-semibold text-navy">{c}</h3>
          ),
          h4: ({ children: c }) => <h4 className="mb-1 mt-2 font-medium text-navy">{c}</h4>,
          p: ({ children: c }) => <p className="mb-3 text-sm leading-relaxed text-navy">{c}</p>,
          ul: ({ children: c }) => (
            <ul className="mb-3 ml-5 list-disc space-y-1 text-sm text-navy marker:text-muted">{c}</ul>
          ),
          ol: ({ children: c }) => (
            <ol className="nums mb-3 ml-5 list-decimal space-y-1 text-sm text-navy marker:text-muted">
              {c}
            </ol>
          ),
          li: ({ children: c }) => <li className="leading-relaxed">{c}</li>,
          strong: ({ children: c }) => <strong className="font-semibold text-navy">{c}</strong>,
          em: ({ children: c }) => <em className="italic">{c}</em>,
          code: ({ children: c, className: codeCls }) => {
            const isBlock = (codeCls ?? '').includes('language-')
            if (isBlock) return <code>{c}</code>
            return (
              <code className="rounded-sm bg-paper-deep px-1 py-0.5 font-mono text-[0.85em] text-navy">
                {c}
              </code>
            )
          },
          pre: ({ children: c }) => (
            <pre className="mb-3 overflow-x-auto rounded-sm border border-hairline bg-paper-deep p-3 font-mono text-xs text-navy">
              {c}
            </pre>
          ),
          a: ({ href, children: c }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-navy underline underline-offset-2 hover:text-brand-700"
            >
              {c}
            </a>
          ),
          blockquote: ({ children: c }) => (
            <blockquote className="mb-3 border-l-2 border-navy/30 pl-3 text-sm italic text-navy/80">
              {c}
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-hairline" />,
          table: ({ children: c }) => (
            <div className="mb-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm">{c}</table>
            </div>
          ),
          thead: ({ children: c }) => (
            <thead className="border-b border-hairline bg-paper-deep">{c}</thead>
          ),
          th: ({ children: c }) => (
            <th className="label px-3 py-1.5 text-left">{c}</th>
          ),
          td: ({ children: c }) => (
            <td className="border-b border-hairline px-3 py-1.5 text-navy">{c}</td>
          )
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
