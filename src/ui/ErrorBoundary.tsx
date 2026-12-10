import { Component, type ReactNode } from 'react'
import Button from './Button'

interface Props {
  children: ReactNode
  /** Shown instead of the plain message (the root boundary offers ways to recover the data). */
  fallback?: ReactNode
}

interface State {
  failed: boolean
}

/** Catches render errors (and failed lazy chunks) and shows a plain Vietnamese message, never a stack. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    return (
      <div className="error-state" role="alert">
        <p>Đã có lỗi xảy ra. Hãy tải lại trang.</p>
        <Button variant="primary" onClick={() => window.location.reload()}>
          Tải lại
        </Button>
      </div>
    )
  }
}
