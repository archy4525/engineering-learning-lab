import katex from 'katex'
import { useMemo } from 'react'

/** KaTeX rendering with throwOnError=false and trust=false: formula text is treated as untrusted. */
export default function Formula({ tex, block = false }: { tex: string; block?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { displayMode: block, throwOnError: false, trust: false, strict: 'ignore' }), [tex, block])
  return <span className={block ? 'block overflow-x-auto' : ''} dangerouslySetInnerHTML={{ __html: html }} />
}
