import Menu, { type MenuItem } from '../../ui/Menu'

export type DeckAction = 'roadmap' | 'edit' | 'newPerDay' | 'merge' | 'archive' | 'exportTsv' | 'exportSeen' | 'import' | 'delete'

interface DeckMenuProps {
  /** Deck path, for the button's accessible name. */
  label: string
  archived: boolean
  onAction: (action: DeckAction) => void
}

function items(archived: boolean): MenuItem<DeckAction>[] {
  return [
    { key: 'roadmap', label: 'Lộ trình học', icon: 'study' },
    { key: 'edit', label: 'Đổi tên, mô tả, màu', icon: 'edit' },
    { key: 'newPerDay', label: 'Từ mới mỗi ngày', icon: 'calendar' },
    { key: 'merge', label: 'Gộp vào…', icon: 'decks' },
    { key: 'archive', label: archived ? 'Bỏ lưu trữ' : 'Lưu trữ', icon: 'storage' },
    { key: 'exportTsv', label: 'Xuất (.tsv)', icon: 'download' },
    { key: 'exportSeen', label: 'Xuất từ đã học (.txt)', icon: 'download' },
    { key: 'import', label: 'Nhập vào tập này', icon: 'upload' },
    { key: 'delete', label: 'Xóa tập', icon: 'trash', danger: true },
  ]
}

/** The "⋯" menu of a deck card. */
export default function DeckMenu({ label, archived, onAction }: DeckMenuProps) {
  return (
    <Menu
      className="deck-menu"
      buttonLabel={`Thao tác với tập ${label}`}
      menuLabel={`Tập ${label}`}
      items={items(archived)}
      onSelect={onAction}
    />
  )
}
