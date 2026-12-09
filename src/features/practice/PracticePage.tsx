import { LinkButton } from '../../ui/Button'
import EmptyState from '../../ui/EmptyState'

export default function PracticePage() {
  return (
    <div className="page">
      <h1 className="page-title">Luyện tập</h1>
      <EmptyState
        title="Tính năng này có ở giai đoạn 3"
        body={<p>Luyện tập tự do không ảnh hưởng lịch ôn sẽ có trong bản cập nhật sau.</p>}
        actions={
          <LinkButton to="/" variant="primary">
            Về Học hôm nay
          </LinkButton>
        }
      />
    </div>
  )
}
