import katex from 'katex'
import { useMemo } from 'react'

export default function KaTeXMath({ latex, block = false, className = '' }: { latex: string; block?: boolean; className?: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, { throwOnError: false, displayMode: block })
    } catch {
      return latex
    }
  }, [latex, block])
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
}
