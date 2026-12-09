import { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'

export default function LookupPage() {
  return (
    <div className="page">
      <h1 className="page-title">Tra từ</h1>
      <EmptyState
        title="Tính năng này có ở giai đoạn 2"
        body={<p>Từ điển offline, tra theo bộ thủ và vẽ chữ để tra sẽ có trong bản cập nhật sau.</p>}
        actions={
          <LinkButton to="/" variant="primary">
            Về Học hôm nay
          </LinkButton>
        }
      />
    </div>
  )
}
