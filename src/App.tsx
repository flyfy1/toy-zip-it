import { useEffect, useRef, useState } from 'react'
import { applyMeta, t, tx } from './i18n'
import { startAnalytics, track } from './analytics'
import { MoreMenu } from './components/MoreMenu'
import { Hint } from './components/Hint'
import { live, sharePeak, stats, trackLanding } from './share'
import { type GameApi, type LineId, startGame } from './game'

const Q = new URLSearchParams(location.search)
const SHOT = import.meta.env.DEV && Q.has('shot')
const OG = SHOT && Q.get('shot') === 'og'

type Line = { text: string; id: number }

export default function App() {
  const ref = useRef<HTMLCanvasElement>(null)
  const api = useRef<GameApi | null>(null)
  const [touched, setTouched] = useState(false)
  const [base, setBase] = useState(false)
  const [runs, setRuns] = useState(0)
  const [line, setLine] = useState<Line | null>(null)
  const lineTimer = useRef<number | undefined>(undefined)
  const lastLine = useRef(-1e9)

  useEffect(() => {
    applyMeta('zip')
    startAnalytics('zip')
    trackLanding()
    const say = (id: LineId) => {
      // one deadpan line per 8 s at most
      const now = performance.now()
      if (now - lastLine.current < 8000) return
      lastLine.current = now
      setLine({ text: t(id), id: now })
      window.clearTimeout(lineTimer.current)
      lineTimer.current = window.setTimeout(() => setLine(null), id === 'zip_base' ? 5200 : 3400)
    }
    const g = startGame(ref.current!, {
      onFirst() {
        setTouched(true)
        track('play_start')
      },
      onBase(at) {
        setBase(at)
      },
      onRuns(n) {
        stats.n = n
        setRuns(n)
      },
      onLine: say,
      onPeak(quiet) {
        sharePeak('zip', { snap: g.snap(), data: g.data() }, quiet)
      },
    })
    api.current = g
    live.snap = () => (g.data().l >= 4 ? g.snap() : null)
    live.data = () => g.data()
    return () => g.dispose()
  }, [])

  return (
    <>
      <canvas ref={ref} />
      {OG && (
        <div className="pointer-events-none fixed inset-y-0 left-0 flex w-[42%] flex-col justify-center gap-3 pl-[5%] text-white">
          <div className="text-[64px] font-extrabold leading-none tracking-tight drop-shadow-[0_2px_8px_rgba(0,0,0,.5)]">{t('name_zip')}</div>
          <div className="max-w-[18ch] text-[24px] leading-snug text-white/85 drop-shadow-[0_1px_6px_rgba(0,0,0,.6)]">{t('hint_zip')}</div>
          <div className="mt-2 font-mono text-[18px] text-[#FFD9C9]">zip.integ.life</div>
        </div>
      )}
      {!SHOT && runs > 0 && (
        <div className="pointer-events-none fixed inset-x-0 top-[6px] z-10 flex justify-center select-none">
          <span className="rounded-full border border-white/15 bg-black/25 px-3 py-[5px] text-[13px] font-medium leading-none text-white/80 tabular-nums backdrop-blur-sm">
            {runs === 1 ? t('zip_count_one') : tx('zip_count', { n: runs })}
          </span>
        </div>
      )}
      {!SHOT && line && (
        <div key={line.id} className="knock-toast pointer-events-none fixed inset-x-0 top-14 z-10 flex justify-center px-6 select-none">
          <span className="max-w-[340px] rounded-2xl bg-[#1B1614]/70 px-3.5 py-2 text-center text-[15px] font-medium leading-snug text-white/92 backdrop-blur-sm">{line.text}</span>
        </div>
      )}
      {base && (
        <div className="fixed bottom-3 left-3 z-20 select-none" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => api.current?.mum()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#FFD9C9]/40 bg-[#D8432F]/88 px-[16px] text-[15px] font-semibold leading-none text-white shadow-[0_4px_16px_rgba(120,20,10,.35)] backdrop-blur-md active:scale-95"
          >
            {t('zip_mum')}
          </button>
        </div>
      )}
      {!SHOT && <Hint text={t('hint_zip')} hidden={touched} toy="zip" />}
      {!OG && <MoreMenu current="zip" />}
    </>
  )
}
