import { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'

/** Placeholder until Task 16 builds this screen; keeps Nhập and Giới thiệu reachable meanwhile. */
export default function SettingsPage() {
  return (
    <div className="page">
      <h1 className="page-title">Cài đặt</h1>
      <EmptyState
        title="Màn hình này đang được hoàn thiện"
        body={<p>Các tham số học, sao lưu và nhắc học sẽ hiện ở đây.</p>}
        actions={
          <>
            <LinkButton to="/import">Nhập từ</LinkButton>
            <LinkButton to="/about">Giới thiệu</LinkButton>
          </>
        }
      />
    </div>
  )
}
