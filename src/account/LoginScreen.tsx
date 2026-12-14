import { useId, useRef, useState, type FormEvent } from 'react'
import Button from '../ui/Button'
import { login, page } from './account'
import './login.css'

/**
 * Đăng nhập (spec 2026-12-15 accounts §5.2): the only screen while signed out. A password is the account:
 * one that has an account signs in; one that has none asks before creating it, so a typo never opens an
 * empty store. Signing in starts the app again on that account's own local database.
 */
export default function LoginScreen({ fetchFn }: { fetchFn?: typeof fetch }) {
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  /** the password has no account: ask before creating one */
  const [asking, setAsking] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const hintId = useId()

  const run = async (create: boolean) => {
    setBusy(true)
    setError(undefined)
    const r = await login(password, create, fetchFn)
    if (r.ok) {
      // Stays busy: the app starts again on the account's database.
      page.reload()
      return
    }
    setBusy(false)
    if (r.reason === 'not_found') {
      setAsking(true)
      return
    }
    setAsking(false)
    setError(r.message)
    inputRef.current?.focus()
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!busy) void run(false)
  }

  const retype = () => {
    setAsking(false)
    setPassword('')
    inputRef.current?.focus()
  }

  return (
    <main className="login">
      <div className="login-card">
        <header className="login-brand">
          <span className="login-logo" lang="ja" aria-hidden="true">
            言
          </span>
          <h1 className="login-title">Kotoba</h1>
          <p className="login-sub">Học từ vựng tiếng Nhật mỗi ngày</p>
        </header>

        <form className="form login-form" onSubmit={submit} noValidate>
          <div className="field">
            <label className="field-label" htmlFor="login-password">
              Mật khẩu
            </label>
            <div className="password-field">
              <input
                ref={inputRef}
                id="login-password"
                className="input"
                type={shown ? 'text' : 'password'}
                autoComplete="current-password"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                value={password}
                disabled={busy}
                aria-invalid={error ? true : undefined}
                aria-describedby={[error ? errorId : '', hintId].filter(Boolean).join(' ')}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setAsking(false)
                  setError(undefined)
                }}
              />
              <button
                type="button"
                className="password-toggle"
                aria-pressed={shown}
                aria-label={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setShown((s) => !s)}
              >
                {shown ? 'Ẩn' : 'Hiện'}
              </button>
            </div>
            {error && (
              <p className="form-error" id={errorId} role="alert">
                {error}
              </p>
            )}
          </div>

          {asking ? (
            <div className="login-ask" role="alert">
              <p className="login-ask-title">Chưa có tài khoản với mật khẩu này.</p>
              <p className="login-ask-text">Tạo tài khoản mới với mật khẩu này, hay nhập lại nếu gõ nhầm?</p>
              <div className="login-ask-actions">
                <Button variant="primary" onClick={() => void run(true)} disabled={busy}>
                  {busy ? 'Đang tạo…' : 'Tạo tài khoản mới'}
                </Button>
                <Button onClick={retype} disabled={busy}>
                  Nhập lại
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="primary" type="submit" className="btn-lg login-submit" disabled={busy}>
              {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </Button>
          )}
        </form>

        <p className="login-hint" id={hintId}>
          Mật khẩu chính là tài khoản: ai biết mật khẩu là vào được, và không có cách lấy lại.
        </p>
      </div>
    </main>
  )
}
