import { useEffect, useState } from 'react'
import { Download, Printer, X } from 'lucide-react'
import type { jsPDF } from 'jspdf'
import { useTranslation } from '../../i18n'

interface PdfPreviewModalProps {
  doc: jsPDF | null
  filename: string
  title: string
  onClose: () => void
  onDownload: () => void
}

export default function PdfPreviewModal({
  doc,
  filename,
  title,
  onClose,
  onDownload,
}: PdfPreviewModalProps) {
  const { t } = useTranslation()
  const [blobUrl, setBlobUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!doc) {
      setBlobUrl(null)
      return
    }
    const blob = doc.output('blob')
    const url = URL.createObjectURL(blob)
    setBlobUrl(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [doc])

  if (!doc) return null

  const handlePrint = () => {
    if (!blobUrl) return
    const iframe = document.getElementById('curius-pdf-preview-frame') as HTMLIFrameElement | null
    iframe?.contentWindow?.focus()
    iframe?.contentWindow?.print()
  }

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1000 }}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '880px', width: '94vw', height: '86vh', display: 'flex', flexDirection: 'column' }}
        data-testid="pdf-preview-modal"
      >
        <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 className="modal-title" style={{ margin: 0 }}>{title}</h3>
            <span className="text-xs text-tertiary">{filename}</span>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handlePrint}>
              <Printer size={14} /> {t.reports.print}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onDownload} data-testid="pdf-preview-download">
              <Download size={14} /> {t.v3.reports.downloadPdf}
            </button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={t.v3.common.close}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div style={{ flex: 1, backgroundColor: 'var(--bg-elevated)', padding: '10px', minHeight: 0 }}>
          {blobUrl ? (
            <iframe
              id="curius-pdf-preview-frame"
              src={blobUrl}
              title={title}
              style={{ width: '100%', height: '100%', border: '1px solid var(--border-color)', borderRadius: '8px', background: '#ffffff' }}
            />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
              {t.v3.common.loading}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
