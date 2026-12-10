import { getDb } from '../../db/db'
import { setMeta } from '../../db/settings'
import { useLiveQuery } from '../../hooks/useLiveQuery'
import { iosInstallHint, isStandalone, type InstallHint } from '../../pwa/platform'
import Banner from '../../ui/Banner'
import { toast } from '../../ui/toast-store'

const DISMISSED = 'iosInstallHintDismissed'

const TEXT: Record<Exclude<InstallHint, null>, string> = {
  safari: "Cài Kotoba lên màn hình chính: bấm nút Chia sẻ rồi chọn 'Thêm vào Màn hình chính'",
  'open-in-safari': "Cài Kotoba lên màn hình chính: mở trang này bằng Safari, bấm nút Chia sẻ rồi chọn 'Thêm vào Màn hình chính'",
}

/** On iPhone/iPad outside the installed app: how to add Kotoba to the home screen (closable for good). */
export default function IosInstallHint() {
  const dismissed = useLiveQuery(() => getDb().meta.get(DISMISSED).then((row) => row?.value === true), [])
  if (dismissed === undefined) return null
  const hint = iosInstallHint({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: isStandalone(),
    dismissed,
  })
  if (!hint) return null

  const dismiss = () => {
    setMeta(getDb(), DISMISSED, true).catch(() => toast.show({ message: 'Không đóng được lời nhắc. Hãy thử lại.' }))
  }
  return <Banner onDismiss={dismiss}>{TEXT[hint]}</Banner>
}
