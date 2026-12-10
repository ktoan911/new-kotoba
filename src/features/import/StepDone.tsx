import { useNavigate } from 'react-router-dom'
import { getDb } from '../../db/db'
import { saveSettings } from '../../db/settings'
import Button, { LinkButton } from '../../ui/Button'
import { toast } from '../../ui/toast-store'
import type { DoneResult } from './useImportWizard'

const numberFormat = new Intl.NumberFormat('vi-VN')
const n = (x: number) => numberFormat.format(x)

function resultLines(result: DoneResult): string[] {
  if (result.kind === 'sample') return ['Đã nhập bộ mẫu N5 vào tập "Mẫu N5"']
  const lines: string[] = []
  if (result.created > 0) lines.push(`Đã thêm ${n(result.created)} từ`)
  if (result.updated > 0) lines.push(`Đã cập nhật ${n(result.updated)} từ`)
  if (result.moved > 0) lines.push(`Đã chuyển ${n(result.moved)} từ sang tập này`)
  if (result.skipped > 0) lines.push(`Bỏ qua ${n(result.skipped)} mục`)
  if (result.errors > 0) lines.push(`${n(result.errors)} mục lỗi không được ghi`)
  return lines.length > 0 ? lines : ['Không có từ nào được ghi.']
}

/** Step 4: what was written, then study it or see it in Kho từ (TK §8.6). */
export default function StepDone({ result }: { result: DoneResult }) {
  const navigate = useNavigate()
  const first = result.deckIds[0]

  const studyNow = async () => {
    try {
      if (result.deckIds.length > 0) await saveSettings(getDb(), { selectedDeckIds: result.deckIds })
      navigate('/')
    } catch {
      toast.show({ message: 'Không chọn được tập để học. Hãy thử lại.' })
    }
  }

  return (
    <div className="wizard-body">
      <div role="status">
        <ul className="import-result">
          {resultLines(result).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div className="wizard-actions">
        <Button variant="primary" onClick={studyNow}>
          Học ngay
        </Button>
        <LinkButton to={first === undefined ? '/decks' : `/decks/${first}`}>Xem trong Kho từ</LinkButton>
      </div>
    </div>
  )
}
