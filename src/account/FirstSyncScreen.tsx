import './login.css'

/** While a new device (or a new account) pulls the account's decks for the first time. */
export default function FirstSyncScreen() {
  return (
    <main className="login">
      <div className="login-card">
        <header className="login-brand">
          <span className="login-logo" lang="ja" aria-hidden="true">
            言
          </span>
          <h1 className="login-title">Kotoba</h1>
          <p className="login-sub" role="status">
            Đang tải dữ liệu của tài khoản…
          </p>
        </header>
      </div>
    </main>
  )
}
