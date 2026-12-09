/* ------------------------------------------------------------------ *
 * The two file pickers the board can open.
 *
 * A file input cannot be opened from code without being in the document,
 * so the buttons that want one — the image tool, the import row in the
 * analytics menu and in the main menu — ask by event and this answers.
 * Keeping both inputs together also keeps the accepted types in one place,
 * next to the drop handler that has to agree with them.
 * ------------------------------------------------------------------ */

import { useEffect, useRef } from 'react'
import { pasteTable } from '../interaction/usePaste'
import { looksTabular } from '../lib/csv'
import { placeImageFile, placeTextContent } from '../state/insert'
import { useTransient } from '../state/transient'

/** What the import picker will offer, and what a drop will read. */
export const DATA_TYPES = '.csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain'

export function FilePickers() {
  const imageRef = useRef<HTMLInputElement>(null)
  const dataRef = useRef<HTMLInputElement>(null)
  /** Where the block goes; null means wherever there is room in view. */
  const at = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const pickImage = (e: Event) => {
      const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail
      at.current = { x, y }
      imageRef.current?.click()
    }

    // The import button has no click to place against — the file decides how
    // big the table is, so it lands wherever it fits.
    const pickData = () => {
      at.current = null
      dataRef.current?.click()
    }

    window.addEventListener('colab:pick-image', pickImage)
    window.addEventListener('colab:import-data', pickData)
    return () => {
      window.removeEventListener('colab:pick-image', pickImage)
      window.removeEventListener('colab:import-data', pickData)
    }
  }, [])

  return (
    <>
      <input
        ref={imageRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) placeImageFile(file, at.current)
          // Cleared so picking the same file twice fires the change again.
          e.target.value = ''
        }}
      />

      <input
        ref={dataRef}
        type="file"
        accept={DATA_TYPES}
        className="hidden"
        data-testid="import-data"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void importDataFile(file, at.current)
          e.target.value = ''
        }}
      />
    </>
  )
}

/**
 * A picked file, read as a table. Unlike a drop — where text arriving as
 * text is unremarkable — this was asked for by a button that said
 * spreadsheet, so a file that is not one has to say what became of it.
 */
async function importDataFile(file: File, at: { x: number; y: number } | null) {
  const text = await file.text()
  const title = file.name.replace(/\.[^.]+$/, '')

  if (!text.trim()) {
    useTransient.getState().setNotice(`“${file.name}” is empty.`)
    return
  }

  if (looksTabular(text)) {
    pasteTable(text, at, { title, verb: 'Imported' })
    return
  }

  placeTextContent(text, at)
  useTransient
    .getState()
    .setNotice(`“${file.name}” did not read as rows and columns, so it came in as text.`)
}
