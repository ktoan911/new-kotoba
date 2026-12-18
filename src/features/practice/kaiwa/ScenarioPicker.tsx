import { useId, useState } from 'react'
import { customCardTask, CUSTOM_MAX } from '../../../ai/kaiwa'
import { AREA_TEXT, LEVELS, REGISTER_TEXT, SCENARIOS, type Area, type JlptLevel, type RoleCard } from '../../../ai/kaiwaScenarios'
import Button from '../../../ui/Button'
import Icon from '../../../ui/icons'
import { BusyLine, ErrorLine, useAiRequest } from './shared'

type Filter = Area | 'all'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'doi_song', label: AREA_TEXT.doi_song },
  { value: 'cong_viec', label: AREA_TEXT.cong_viec },
  { value: 'giao_luu', label: AREA_TEXT.giao_luu },
]

/**
 * Step 1 of Nhập vai: the learner's level, then a role card from the library (by area) or one built by the AI
 * from a line of Vietnamese ("Tự tạo tình huống").
 */
export default function ScenarioPicker({
  online,
  level,
  onLevel,
  onPick,
}: {
  online: boolean
  level: JlptLevel
  onLevel: (l: JlptLevel) => void
  onPick: (card: RoleCard) => void
}) {
  const ids = useId()
  const [filter, setFilter] = useState<Filter>('all')
  const [chosen, setChosen] = useState<string>(SCENARIOS[0].id)
  const [idea, setIdea] = useState('')
  const ai = useAiRequest()
  const shown = SCENARIOS.filter((s) => filter === 'all' || s.area === filter)

  const next = () => {
    if (chosen !== 'custom') {
      const card = SCENARIOS.find((s) => s.id === chosen)
      if (card) onPick(card)
      return
    }
    const text = idea.trim()
    if (!text || [...text].length > CUSTOM_MAX) {
      ai.setError(`Hãy ghi tình huống (tối đa ${CUSTOM_MAX} ký tự).`)
      return
    }
    void ai.run(() => customCardTask(text, level), onPick)
  }

  return (
    <section className="practice-panel panel" aria-labelledby={`${ids}-title`}>
      <h2 className="section-title" id={`${ids}-title`}>
        <span className="section-icon">
          <Icon name="chat" />
        </span>
        Nhập vai
      </h2>
      <p className="field-hint kaiwa-intro">
        Mỗi buổi là một việc thật cần làm xong bằng tiếng Nhật. Nhân vật biết những điều bạn chưa biết và sẽ có trục trặc: hãy hỏi lại, giải
        thích, thương lượng. Sai nhỏ không sao, xong việc là chính. Bí thì cứ gõ tiếng Việt.
      </p>

      <fieldset className="segmented">
        <legend className="field-label">Cấp tiếng Nhật của bạn</legend>
        <div className="segmented-track">
          {LEVELS.map((l) => (
            <label key={l} className="segment">
              <input type="radio" name={`${ids}-lvl`} checked={level === l} onChange={() => onLevel(l)} />
              {l}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="segmented">
        <legend className="field-label">Lĩnh vực</legend>
        <div className="segmented-track">
          {FILTERS.map((f) => (
            <label key={f.value} className="segment">
              <input type="radio" name={`${ids}-area`} checked={filter === f.value} onChange={() => setFilter(f.value)} />
              {f.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="choices kaiwa-scenarios">
        <legend className="field-label">Tình huống</legend>
        {shown.map((s) => (
          <label key={s.id} className="choice kaiwa-scenario">
            <input type="radio" name={`${ids}-scn`} checked={chosen === s.id} onChange={() => setChosen(s.id)} />
            <span>
              <span className="kaiwa-scenario-title">{s.title}</span>
              <span className="choice-note">
                {s.goalVi} · {REGISTER_TEXT[s.register]}
              </span>
            </span>
          </label>
        ))}
        <label className="choice kaiwa-scenario">
          <input type="radio" name={`${ids}-scn`} checked={chosen === 'custom'} onChange={() => setChosen('custom')} />
          <span>
            <span className="kaiwa-scenario-title">Tự tạo tình huống</span>
            <span className="choice-note">Gõ một dòng, AI dựng thẻ vai có mục tiêu và trục trặc</span>
          </span>
        </label>
        {chosen === 'custom' && (
          <input
            className="input roleplay-custom"
            aria-label="Tình huống tự nhập"
            placeholder="đi cắt tóc, muốn cắt ngắn nhưng giữ phần mái"
            maxLength={CUSTOM_MAX}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
          />
        )}
      </fieldset>

      {!online && chosen === 'custom' && <p className="practice-offline">Mất kết nối. Kết nối mạng để dựng thẻ vai.</p>}
      <ErrorLine error={ai.error} />
      {ai.busy ? (
        <BusyLine label="Đang dựng thẻ vai…" onStop={ai.stop} />
      ) : (
        <div className="practice-actions">
          <Button variant="primary" onClick={next} disabled={chosen === 'custom' && !online}>
            {chosen === 'custom' ? 'Dựng thẻ vai' : 'Xem thẻ vai'}
          </Button>
        </div>
      )}
      {chosen === 'custom' && <p className="field-hint">Gửi tới DeepInfra: dòng tình huống và cấp của bạn.</p>}
    </section>
  )
}
