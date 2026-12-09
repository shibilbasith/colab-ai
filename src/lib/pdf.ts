/* ------------------------------------------------------------------ *
 * A PDF with one picture per page.
 *
 * Enough of the format for this job and nothing more: each page is a JPEG,
 * drawn edge to edge, on a page the size of the frame it came from. JPEG
 * because PDF can embed it as it is (DCTDecode) — no re-encoding, no
 * library, a few kilobytes of structure around the images.
 * ------------------------------------------------------------------ */

export interface PdfPage {
  jpeg: Uint8Array
  /** Pixel size of the JPEG. */
  width: number
  height: number
  /** Page size in points (1/72 in). */
  pageWidth: number
  pageHeight: number
}

/** The largest page PDF readers are required to open, in points. */
const MAX_PAGE = 14_400

const encoder = new TextEncoder()

export function buildPdf(pages: PdfPage[], title: string): Blob {
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0

  const write = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, body: () => void) => {
    offsets[id] = length
    write(`${id} 0 obj\n`)
    body()
    write('\nendobj\n')
  }

  // Objects: 1 catalog, 2 page tree, 3 info, then three per page.
  const pageIds = pages.map((_, i) => 4 + i * 3)
  write('%PDF-1.4\n%âãÏÓ\n')

  object(1, () => write('<< /Type /Catalog /Pages 2 0 R >>'))
  object(2, () => write(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`))
  object(3, () => write(`<< /Title ${pdfText(title)} /Producer (colab.ai) >>`))

  pages.forEach((page, i) => {
    const [pageId, contentId, imageId] = [pageIds[i], pageIds[i] + 1, pageIds[i] + 2]
    // Oversized frames are shrunk to the largest page every reader opens.
    const fit = Math.min(1, MAX_PAGE / page.pageWidth, MAX_PAGE / page.pageHeight)
    const w = +(page.pageWidth * fit).toFixed(2)
    const h = +(page.pageHeight * fit).toFixed(2)
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`

    object(pageId, () =>
      write(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    )
    object(contentId, () => write(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`))
    object(imageId, () => {
      write(
        `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      )
      write(page.jpeg)
      write('\nendstream')
    })
  })

  const count = 4 + pages.length * 3
  const xref = length
  write(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let id = 1; id < count; id++) write(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' })
}

/** A PDF text string that survives any title: UTF-16BE, as hex. */
function pdfText(text: string): string {
  let hex = 'FEFF'
  for (const unit of text) {
    for (let i = 0; i < unit.length; i++) hex += unit.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()
  }
  return `<${hex}>`
}
