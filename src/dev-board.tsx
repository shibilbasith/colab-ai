/* A scratch page for the paste pipeline and the export dialog against the
   real canvas, without the sign-in gate. Open /dev-board.html. */

import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { usePaste } from './interaction/usePaste'
import { useKeyboard } from './interaction/useKeyboard'
import { DEFAULT_STYLE, makeShape, makeSticky } from './state/factories'
import { useStore } from './state/store'
import { useTransient } from './state/transient'
import { ChartPanel } from './ui/ChartPanel'
import { ContextMenu } from './ui/ContextMenu'
import { ExportDialog } from './ui/ExportDialog'
import { FilePickers } from './ui/FilePickers'
import { Toolbar } from './ui/Toolbar'
import { TablePanel } from './ui/TablePanel'
import { MainMenu } from './ui/MainMenu'
import { Scene } from './ui/Scene'

useStore.setState({
  elements: [
    makeSticky(80, 120, 'me', 'Drop the sheet in here →'),
    makeShape('rect', { x: 520, y: 140, w: 180, h: 120 }, DEFAULT_STYLE, 'me'),
    makeShape('arrow', { x: 300, y: 200, w: 120, h: 0 }, DEFAULT_STYLE, 'me', {
      points: [
        [0, 0],
        [120, 0],
      ],
    }),
  ],
  selection: [],
  role: 'owner',
  boardName: 'Paste harness',
  camera: { x: 0, y: 0, zoom: 1 },
})

function Board() {
  useKeyboard()
  usePaste()
  const notice = useTransient((s) => s.notice)

  useEffect(() => {
    useStore.getState().setViewport(window.innerWidth, window.innerHeight)
  }, [])

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--color-shell)]">
      <Scene />
      <div className="absolute top-3 left-3 z-30">
        <MainMenu />
      </div>
      <Toolbar />
      <FilePickers />
      <ChartPanel />
      <TablePanel />
      <ExportDialog />
      <ContextMenu />
      {notice && (
        <div
          id="notice"
          className="island absolute bottom-6 left-1/2 z-30 -translate-x-1/2 px-3.5 py-2 text-[12px]"
        >
          {notice}
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Board />)
