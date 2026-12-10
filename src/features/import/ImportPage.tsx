import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import RestoreDialog from '../backup/RestoreDialog'
import StepDone from './StepDone'
import StepPreview from './StepPreview'
import StepSource from './StepSource'
import StepTarget from './StepTarget'
import { useImportWizard, type WizardStep } from './useImportWizard'
import '../deck/deck.css'
import './import.css'

const STEPS: { step: WizardStep; short: string; title: string }[] = [
  { step: 'source', short: 'Nguồn', title: 'Chọn nguồn' },
  { step: 'target', short: 'Đích', title: 'Chọn tập' },
  { step: 'preview', short: 'Xem trước', title: 'Xem trước và sửa' },
  { step: 'done', short: 'Xác nhận', title: 'Kết quả' },
]

/** Nhập từ (TK §8.6): source → target → editable preview → result. `?deck=<id>` preselects that deck. */
export default function ImportPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const wizard = useImportWizard(params.get('deck') ?? undefined)
  const { step } = wizard
  const current = STEPS.findIndex((s) => s.step === step)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const shownStep = useRef(step)

  // Moving to another step replaces the whole body: put focus (and the screen reader) on its heading.
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    headingRef.current?.focus()
  }, [step])

  return (
    <div className="page import-page">
      <h1 className="page-title">Nhập từ</h1>
      <ol className="wizard-steps" aria-label="Các bước nhập">
        {STEPS.map((s, i) => (
          <li
            key={s.step}
            aria-current={i === current ? 'step' : undefined}
            data-done={i < current ? '' : undefined}
          >
            <span className="wizard-step-num">{i + 1}</span>
            {s.short}
          </li>
        ))}
      </ol>
      <h2 ref={headingRef} className="wizard-title" tabIndex={-1}>
        Bước {current + 1}: {STEPS[current].title}
      </h2>

      {step === 'source' && <StepSource wizard={wizard} />}
      {step === 'target' && <StepTarget wizard={wizard} />}
      {step === 'preview' && <StepPreview wizard={wizard} />}
      {step === 'done' && wizard.result && <StepDone result={wizard.result} />}

      {wizard.restoreText !== undefined && (
        <RestoreDialog
          text={wizard.restoreText}
          onClose={wizard.closeRestore}
          onRestored={() => {
            wizard.restored()
            navigate('/decks')
          }}
        />
      )}
    </div>
  )
}
