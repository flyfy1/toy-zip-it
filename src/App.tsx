import { useEffect, useRef, useState } from 'react'
import { applyMeta, t } from './i18n'
import { startAnalytics, track } from './analytics'
import { MoreMenu } from './components/MoreMenu'
import { startGame } from './game'

export default function App() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [base, setBase] = useState(false)

  useEffect(() => {
    applyMeta('zip')
    startAnalytics('zip')
    const g = startGame(ref.current!, {
      onFirst() {
        track('play_start')
      },
      onBase(at) {
        setBase(at)
      },
    })
    return () => g.dispose()
  }, [])

  return (
    <>
      <canvas ref={ref} />
      {base && (
        <div className="fixed bottom-3 left-3 z-20 select-none" onPointerDown={(e) => e.stopPropagation()}>
          <button className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#FFD9C9]/40 bg-[#D8432F]/88 px-[16px] text-[15px] font-semibold leading-none text-white shadow-[0_4px_16px_rgba(120,20,10,.35)] backdrop-blur-md active:scale-95">
            {t('zip_mum')}
          </button>
        </div>
      )}
      <MoreMenu current="zip" />
    </>
  )
}
