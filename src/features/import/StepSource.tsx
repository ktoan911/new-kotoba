import { useId, type ChangeEvent } from 'react'
import Button from '../../ui/Button'
import type { ImportWizard } from './useImportWizard'

/** Step 1: paste text or choose a file; sample files and the bundled N5 set (TK §8.6). */
export default function StepSource({ wizard }: { wizard: ImportWizard }) {
  const { text, setText, sourceError, submitSource, failSource, importSample, busy } = wizard
  const pasteId = useId()
  const hintId = useId()
  const samplesId = useId()

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      // The parsers strip a leading BOM.
      submitSource(await file.text(), file.name)
    } catch {
      failSource(`Không đọc được file "${file.name}". Hãy thử lại.`)
    } finally {
      // Choosing the same file again must fire `change` again.
      input.value = ''
    }
  }

  return (
    <div className="wizard-body">
      <div className="field">
        <label className="field-label" htmlFor={pasteId}>
          Dán văn bản hoặc nội dung file
        </label>
        <textarea
          id={pasteId}
          className="input import-paste"
          rows={10}
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-describedby={hintId}
        />
        <p id={hintId} className="field-hint">
          Văn bản tự do (mỗi dòng một từ, ví dụ <span lang="ja">予防,よぼう</span> phòng ngừa DƯ PHÒNG), JSON hoặc
          CSV. App tự nhận ra định dạng.
        </p>
      </div>
      {sourceError && (
        <p className="form-error" role="alert">
          {sourceError.message}
        </p>
      )}
      <div className="wizard-actions">
        <label className="btn btn-secondary file-pick">
          Chọn file (.txt, .csv, .json)
          <input type="file" accept=".txt,.csv,.json" className="visually-hidden" onChange={pickFile} />
        </label>
        <Button
          variant="primary"
          onClick={() => submitSource(text)}
          disabled={text.trim() === '' || sourceError?.paste === true}
        >
          Tiếp tục
        </Button>
      </div>

      <section className="import-samples" aria-labelledby={samplesId}>
        <h3 id={samplesId}>Chưa có danh sách?</h3>
        <p>Tải file mẫu để xem định dạng, hoặc thử ngay 15 từ N5 có sẵn (nhập thẳng vào tập "Mẫu N5").</p>
        <div className="wizard-actions">
          <a className="btn btn-ghost" href="samples/sample-2.json" download>
            Tải file mẫu JSON (2 từ)
          </a>
          <a className="btn btn-ghost" href="samples/sample-freetext.txt" download>
            Tải mẫu văn bản tự do
          </a>
          <Button onClick={importSample} disabled={busy}>
            Dùng bộ mẫu N5
          </Button>
        </div>
      </section>
    </div>
  )
}
