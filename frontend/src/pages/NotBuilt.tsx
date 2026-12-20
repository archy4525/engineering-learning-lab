import { Construction } from 'lucide-react'
import { Link } from 'react-router'

/** Honest placeholder: the feature is scheduled for a later phase; nothing here is simulated. */
export default function NotBuilt({ title, phase }: { title: string; phase?: string }) {
  return (
    <div className="mx-auto max-w-xl p-8">
      <div className="card space-y-3 text-center">
        <Construction className="mx-auto text-amber-300" size={36} />
        <div className="text-lg font-semibold">{title}</div>
        <p className="text-sm text-ink-300">
          {phase ? `這個功能排在 ${phase} 建置，目前尚未完成。` : '這個頁面不存在。'}
          不會顯示假資料或假進度；完成後會出現在這裡。
        </p>
        <div className="flex justify-center gap-2">
          <Link to="/materials" className="btn-ghost">前往教材</Link>
          <Link to="/circuit-lab/levels" className="btn-primary">前往電路實驗室</Link>
        </div>
      </div>
    </div>
  )
}
