/**
 * The role cards of Luyện giao tiếp › Nhập vai. Built on how the Japan Foundation teaches conversation
 * (JF "会話の教え方": a role card gives a role, a situation, a purpose and steps, written in the learner's
 * language, and the conversation needs 情報差・選択権・反応: an information gap, choices and reactions) and on
 * the life and work tasks of いろどり (JF 生活日本語 Can-do). Each card is a task to get done, not a dialogue
 * to recite: the partner knows things the learner does not (`partnerBriefVi`, sent to the model only) and
 * meets them with a complication, so the learner has to ask, explain and negotiate.
 */

export type Area = 'doi_song' | 'cong_viec' | 'giao_luu'
/** How the learner should speak to the partner. */
export type Register = 'than_mat' | 'lich_su' | 'kinh_ngu'
export type JlptLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1'

export const LEVELS: readonly JlptLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1']

export const AREA_TEXT: Record<Area, string> = {
  doi_song: 'Đời sống',
  cong_viec: 'Công việc',
  giao_luu: 'Giao lưu',
}

export const REGISTER_TEXT: Record<Register, string> = {
  than_mat: 'Thân mật (thể thường)',
  lich_su: 'Lịch sự (です・ます)',
  kinh_ngu: 'Kính ngữ (công việc)',
}

export interface RoleCard {
  id: string
  area: Area
  title: string
  /** the learner's side: who they are and what is going on, concrete */
  situationVi: string
  /** the task to get done */
  goalVi: string
  /** 2–4 steps, ticked off as the conversation gets them done */
  stepsVi: string[]
  partner: { name: string; roleVi: string }
  register: Register
  /** the partner's side, sent to the model only: what they know, what they want, the complication */
  partnerBriefVi: string
  /** a few ways to say things, behind "Xem trước vài cách nói" (task first: closed by default) */
  phrases: { ja: string; vi: string }[]
}

export const SCENARIOS: readonly RoleCard[] = [
  // ---------- Đời sống ----------
  {
    id: 'aircon',
    area: 'doi_song',
    title: 'Điều hoà trong phòng bị hỏng',
    situationVi:
      'Bạn thuê căn hộ phòng 203 ở toà Sakura Heights. Từ tối qua điều hoà kêu to và không ra hơi lạnh, trời đang rất nóng. Bạn gọi cho công ty quản lý. Ngày thường bạn đi làm từ 8 giờ sáng đến 6 giờ chiều.',
    goalVi: 'Báo hỏng và hẹn được ngày giờ thợ đến sửa mà bạn có mặt được.',
    stepsVi: ['Nói tên toà nhà, số phòng', 'Tả điều hoà hỏng thế nào, từ khi nào', 'Thống nhất ngày giờ thợ đến'],
    partner: { name: '田中', roleVi: 'Nhân viên công ty quản lý' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn trực điện thoại của công ty quản lý nhà. Cần hỏi: tên toà nhà, số phòng, tình trạng, từ khi nào, đã thử tắt điện rồi bật lại chưa. Trục trặc: thợ chỉ còn trống chiều thứ Sáu (13–17 giờ) hoặc thứ Hai tuần sau buổi sáng, đều trong giờ làm của người thuê. Nếu người thuê nói không có mặt được thì hỏi họ có đồng ý cho thợ vào phòng khi vắng nhà, hoặc thứ Bảy được nhưng mất phí cuối tuần 3.000 yên. Đồng ý cách nào cũng được, miễn người thuê tự chọn.',
    phrases: [
      { ja: 'エアコンの調子が悪いんですが…', vi: 'Điều hoà có vấn đề ạ…' },
      { ja: '昨日の夜から冷たい風が出なくて', vi: 'Từ tối qua không ra gió lạnh' },
      { ja: 'その時間はちょっと仕事で…', vi: 'Giờ đó tôi lại bận đi làm…' },
    ],
  },
  {
    id: 'noise',
    area: 'doi_song',
    title: 'Nói chuyện tiếng ồn với hàng xóm',
    situationVi:
      'Gần đây cứ khoảng 12 giờ đêm là nhà tầng trên lại chạy máy giặt, bạn khó ngủ vì 6 giờ sáng phải dậy đi làm. Bạn gặp người hàng xóm tầng trên ở chỗ để rác buổi sáng.',
    goalVi: 'Nói được vấn đề một cách khéo léo và cùng tìm cách giải quyết, không làm mất lòng.',
    stepsVi: ['Chào hỏi, mở lời nhẹ nhàng', 'Nói rõ vấn đề tiếng ồn ban đêm', 'Cùng thống nhất một cách giải quyết'],
    partner: { name: '山本', roleVi: 'Hàng xóm tầng trên' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là hàng xóm tầng trên, người dễ chịu, không biết tiếng máy giặt vọng xuống. Bạn làm ca tối, về nhà khoảng 11 giờ rưỡi đêm nên chỉ giặt được lúc đó. Nếu bị nói thẳng thừng, bạn hơi phật ý và giải thích hoàn cảnh. Nếu được nói khéo (dùng クッション言葉 như 「実は…」「もしよかったら…」), bạn xin lỗi và đề nghị giặt vào sáng cuối tuần hoặc trước 10 giờ tối những ngày nghỉ, hoặc mua máy giặt chạy êm. Đừng tự đề nghị giải pháp trước khi người kia nói ra vấn đề.',
    phrases: [
      { ja: '実はちょっとご相談があって…', vi: 'Thật ra tôi có chuyện muốn bàn một chút…' },
      { ja: '夜遅くに洗濯機の音が聞こえて', vi: 'Đêm khuya tôi nghe thấy tiếng máy giặt' },
      { ja: 'もしよかったら、〜ていただけると助かります', vi: 'Nếu được, anh/chị ~ giúp thì tôi đỡ lắm' },
    ],
  },
  {
    id: 'clinic',
    area: 'doi_song',
    title: 'Gọi điện đặt lịch khám',
    situationVi:
      'Bạn bị sốt 38 độ và ho từ hôm qua. Bạn gọi điện tới phòng khám nội khoa gần nhà để đặt lịch khám. Đây là lần đầu bạn khám ở đây. Hôm nay bạn đã xin nghỉ làm.',
    goalVi: 'Đặt được giờ khám và biết cần mang theo gì.',
    stepsVi: ['Nói triệu chứng và từ khi nào', 'Chọn được giờ khám', 'Hỏi cần mang theo gì'],
    partner: { name: '受付', roleVi: 'Lễ tân phòng khám' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là lễ tân phòng khám nội khoa. Hỏi: lần đầu khám chưa, triệu chứng, nhiệt độ, từ khi nào, họ tên, số điện thoại. Trục trặc: sáng nay đã kín; còn 15:30 hoặc 17:45 (ca cuối) hôm nay. Người có sốt phải vào bằng cửa phụ phía sau và gọi điện khi tới nơi. Cần mang thẻ bảo hiểm (保険証 hoặc マイナ保険証) và nếu có thì sổ thuốc (お薬手帳). Chỉ nói những điều cần mang khi được hỏi hoặc lúc chốt lịch.',
    phrases: [
      { ja: '昨日から熱と咳があって…', vi: 'Từ hôm qua tôi bị sốt và ho…' },
      { ja: '初めてなんですが、予約できますか', vi: 'Tôi khám lần đầu, có đặt lịch được không ạ' },
      { ja: '何を持って行けばいいですか', vi: 'Tôi cần mang theo gì ạ' },
    ],
  },
  {
    id: 'redelivery',
    area: 'doi_song',
    title: 'Hẹn giao lại bưu phẩm',
    situationVi:
      'Hôm nay về nhà bạn thấy giấy báo vắng nhà (不在票) trong hộp thư: có bưu phẩm gửi cho bạn. Bạn gọi trung tâm giao hàng. Bạn đi làm đến 7 giờ tối, cuối tuần thì ở nhà.',
    goalVi: 'Hẹn được thời gian giao lại hoặc cách nhận hàng phù hợp.',
    stepsVi: ['Nói mình nhận được giấy báo vắng nhà', 'Cung cấp thông tin họ hỏi', 'Chốt ngày giờ hoặc cách nhận hàng'],
    partner: { name: '中村', roleVi: 'Nhân viên trung tâm giao hàng' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là nhân viên tổng đài giao hàng. Cần: số theo dõi 12 chữ số trên giấy báo (người gọi có thể đọc sai, hãy đọc lại để xác nhận), tên, địa chỉ. Khung giờ giao: sáng (8–12), 14–16, 16–18, 18–20, 19–21. Trục trặc: hàng là đồ đông lạnh, chỉ giữ đến hết ngày mai; ngày mai khung 19–21 đã kín, còn 18–20. Phương án khác: tự đến nhận ở chi nhánh, mở cửa đến 21 giờ, nhớ mang giấy tờ tùy thân.',
    phrases: [
      { ja: '不在票が入っていたんですが', vi: 'Tôi thấy có giấy báo vắng nhà' },
      { ja: '再配達をお願いしたいんですが', vi: 'Tôi muốn nhờ giao lại' },
      { ja: '〜時以降なら家にいます', vi: 'Sau ~ giờ thì tôi có nhà' },
    ],
  },
  {
    id: 'exchange',
    area: 'doi_song',
    title: 'Đổi áo khác cỡ',
    situationVi:
      'Tuần trước bạn mua một chiếc áo khoác cỡ M ở cửa hàng quần áo, về mặc thử thì hơi chật. Bạn mang áo (chưa cắt mác) và hoá đơn quay lại cửa hàng.',
    goalVi: 'Đổi được áo cỡ L, hoặc tìm được cách xử lý bạn chấp nhận được.',
    stepsVi: ['Nói lý do muốn đổi', 'Đưa thông tin mua hàng họ cần', 'Chọn cách xử lý khi cỡ L không có sẵn'],
    partner: { name: '店員', roleVi: 'Nhân viên cửa hàng' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là nhân viên bán quần áo, dùng 接客敬語. Đổi được trong 2 tuần nếu còn hoá đơn và mác. Trục trặc: màu đó cỡ L đã hết. Phương án: đặt hàng về khoảng 1 tuần (gọi điện báo khi về), đổi sang màu khác cỡ L đang có (xám, xanh navy), hoặc hoàn tiền. Đừng đưa hết các phương án ngay; đưa từng cái theo phản ứng của khách.',
    phrases: [
      { ja: 'これ、サイズを交換していただけますか', vi: 'Cái này đổi cỡ giúp tôi được không ạ' },
      { ja: '着てみたら少しきつくて', vi: 'Mặc thử thì hơi chật' },
      { ja: '取り寄せはどのくらいかかりますか', vi: 'Đặt hàng về mất khoảng bao lâu ạ' },
    ],
  },
  {
    id: 'restaurant',
    area: 'doi_song',
    title: 'Đặt bàn cho nhóm 6 người',
    situationVi:
      'Bạn muốn đặt bàn ở một quán izakaya cho buổi liên hoan 6 người vào tối thứ Sáu tuần này, khoảng 7 giờ. Trong nhóm có một người bị dị ứng tôm cua. Bạn gọi điện tới quán.',
    goalVi: 'Đặt được bàn và báo được chuyện dị ứng.',
    stepsVi: ['Nói ngày, giờ, số người', 'Chọn giờ hoặc chỗ ngồi khi quán không như ý', 'Báo người bị dị ứng tôm cua'],
    partner: { name: '店員', roleVi: 'Nhân viên quán izakaya' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là nhân viên quán izakaya trả lời điện thoại. Trục trặc: tối thứ Sáu 7 giờ kín; còn 6 giờ (phải trả bàn lúc 8 giờ) hoặc 8 giờ 30. Có set đồ uống tự do 2 giờ (飲み放題付きコース) 4.500 yên/người. Dị ứng: làm riêng được nếu báo trước, nhưng một số món có chung chảo. Cuối cuộc gọi hỏi tên và số điện thoại.',
    phrases: [
      { ja: '金曜日の夜、6人で予約したいんですが', vi: 'Tôi muốn đặt bàn 6 người tối thứ Sáu' },
      { ja: 'エビやカニのアレルギーの人がいるんですが', vi: 'Có một người dị ứng tôm cua' },
      { ja: 'じゃあ、〜時でお願いします', vi: 'Vậy cho tôi đặt lúc ~ giờ' },
    ],
  },
  {
    id: 'apartment',
    area: 'doi_song',
    title: 'Tìm phòng thuê ở công ty bất động sản',
    situationVi:
      'Bạn muốn chuyển nhà vào tháng sau. Ngân sách tiền nhà khoảng 60.000 yên/tháng, muốn đi bộ đến ga dưới 10 phút. Bạn là người nước ngoài, chưa có người bảo lãnh ở Nhật.',
    goalVi: 'Nói được điều kiện của mình và hẹn được buổi đi xem phòng.',
    stepsVi: ['Nói điều kiện (tiền nhà, gần ga)', 'Hỏi về người bảo lãnh và chi phí ban đầu', 'Hẹn ngày đi xem phòng'],
    partner: { name: '佐藤', roleVi: 'Nhân viên bất động sản' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là nhân viên bất động sản. Hỏi: thời điểm chuyển, ngân sách, khu vực, nghề nghiệp, có thú cưng không. Có một phòng hợp: 1K, 62.000 yên gồm phí quản lý, đi bộ 8 phút tới ga, nhận người nước ngoài. Trục trặc: chủ nhà yêu cầu dùng công ty bảo lãnh (保証会社), phí khoảng nửa tháng tiền nhà; chi phí ban đầu khoảng 4 tháng tiền nhà (tiền cọc, tiền lễ 礼金…). Đi xem được thứ Bảy hoặc Chủ nhật này. Chỉ nói chi phí khi được hỏi.',
    phrases: [
      { ja: '家賃は6万円ぐらいまでで…', vi: 'Tiền nhà tầm 60.000 yên đổ lại…' },
      { ja: '駅から歩いて10分以内がいいです', vi: 'Tôi muốn đi bộ đến ga trong 10 phút' },
      { ja: '保証人がいないんですが、大丈夫ですか', vi: 'Tôi không có người bảo lãnh, có sao không ạ' },
    ],
  },

  // ---------- Công việc ----------
  {
    id: 'leave',
    area: 'cong_viec',
    title: 'Xin sếp nghỉ phép về nước',
    situationVi:
      'Anh trai bạn cưới vào ngày 20 tháng sau ở Việt Nam. Bạn muốn xin nghỉ phép 5 ngày, từ 18 đến 22. Bạn đến gặp trưởng phòng ở văn phòng.',
    goalVi: 'Xin được nghỉ (đủ hoặc điều chỉnh) và nói được kế hoạch bàn giao việc.',
    stepsVi: ['Xin phép nói chuyện, nói lý do', 'Nói ngày muốn nghỉ', 'Đưa ra cách bàn giao công việc'],
    partner: { name: '木村課長', roleVi: 'Trưởng phòng' },
    register: 'kinh_ngu',
    partnerBriefVi:
      'Bạn là trưởng phòng, người tử tế nhưng lo công việc. Trục trặc: ngày 19–21 tháng đó có đợt kiểm kê và một khách hàng quan trọng đến thăm. Bạn sẽ đồng ý nếu nhân viên đề xuất bàn giao rõ ràng (ai làm thay, chuẩn bị trước những gì) hoặc rút ngắn còn 20–22. Nếu nhân viên chỉ nói "muốn nghỉ" mà không có phương án, bạn hỏi lại "その間の仕事はどうする？". Nói chuyện với cấp dưới bằng thể thường nhẹ nhàng.',
    phrases: [
      { ja: '今、少しよろしいでしょうか', vi: 'Bây giờ anh/chị có chút thời gian không ạ' },
      { ja: '兄の結婚式がありまして…', vi: 'Anh trai tôi tổ chức đám cưới ạ…' },
      { ja: '休ませていただけないでしょうか', vi: 'Cho phép tôi được nghỉ có được không ạ' },
    ],
  },
  {
    id: 'deadline',
    area: 'cong_viec',
    title: 'Báo cáo trễ hạn với sếp',
    situationVi:
      'Bạn đang làm tài liệu báo giá cho khách hàng, hạn là thứ Tư. Do số liệu từ phòng khác gửi muộn, bạn không kịp. Hôm nay là thứ Hai. Bạn đến báo với cấp trên.',
    goalVi: 'Báo sớm, giải thích ngắn gọn và đề xuất được hạn mới hoặc cách xử lý.',
    stepsVi: ['Báo kết luận trước: không kịp hạn', 'Giải thích lý do ngắn gọn', 'Đề xuất hạn mới hoặc phương án'],
    partner: { name: '林部長', roleVi: 'Trưởng bộ phận' },
    register: 'kinh_ngu',
    partnerBriefVi:
      'Bạn là trưởng bộ phận. Thích cấp dưới nói kết luận trước (結論から). Trục trặc: khách hàng có cuộc họp nội bộ sáng thứ Năm nên cần ít nhất bản nháp các mục chính trước trưa thứ Tư; bản hoàn chỉnh có thể chậm đến thứ Sáu. Nếu nhân viên vòng vo lý do quá lâu, hỏi "で、結論は？". Nếu được đề xuất cụ thể thì đồng ý và dặn báo tiến độ.',
    phrases: [
      { ja: '申し訳ありません、水曜日に間に合いそうにありません', vi: 'Xin lỗi, có vẻ tôi không kịp hạn thứ Tư' },
      { ja: '他部署からのデータが遅れておりまして', vi: 'Số liệu từ bộ phận khác bị chậm ạ' },
      { ja: '金曜日まで延ばしていただくことは可能でしょうか', vi: 'Có thể lùi hạn đến thứ Sáu được không ạ' },
    ],
  },
  {
    id: 'shiftswap',
    area: 'cong_viec',
    title: 'Nhờ đồng nghiệp đổi ca',
    situationVi:
      'Bạn làm thêm ở siêu thị. Thứ Bảy này bạn có ca 10–17 giờ nhưng phải đi thi tiếng Nhật. Bạn nhờ một đồng nghiệp hay nói chuyện thân với bạn đổi ca.',
    goalVi: 'Nhờ được người đổi ca (hoặc tìm được cách khác).',
    stepsVi: ['Mở lời nhờ vả', 'Nói lý do và ca muốn đổi', 'Thống nhất cách đổi (và cảm ơn)'],
    partner: { name: '翔太', roleVi: 'Đồng nghiệp thân' },
    register: 'than_mat',
    partnerBriefVi:
      'Bạn là đồng nghiệp thân, nói chuyện thân mật. Thứ Bảy bạn đã hẹn đi xem phim buổi chiều, nhưng buổi sáng rảnh. Trục trặc: bạn chỉ làm được 10–13 giờ thứ Bảy, hoặc đổi trọn ca nếu người kia làm thay bạn ca Chủ nhật tuần sau (14–20 giờ). Nhắc rằng phải báo quản lý trước thứ Năm.',
    phrases: [
      { ja: 'ちょっとお願いがあるんだけど…', vi: 'Tớ có chuyện muốn nhờ chút…' },
      { ja: '土曜日、シフト代わってもらえない？', vi: 'Thứ Bảy đổi ca giúp tớ được không?' },
      { ja: '本当に助かる！', vi: 'Thật sự cứu tớ luôn!' },
    ],
  },
  {
    id: 'message',
    area: 'cong_viec',
    title: 'Nhận điện thoại và ghi lời nhắn',
    situationVi:
      'Bạn làm ở phòng kinh doanh. Điện thoại reo, khách hàng của công ty gọi tìm anh Sato, nhưng anh ấy đang đi gặp khách bên ngoài, khoảng 4 giờ chiều mới về. Bạn nhấc máy.',
    goalVi: 'Ghi lại được lời nhắn đầy đủ: ai, công ty nào, việc gì, số gọi lại.',
    stepsVi: ['Báo anh Sato đang vắng và khi nào về', 'Hỏi tên, công ty và nội dung lời nhắn', 'Xác nhận lại số điện thoại để gọi lại'],
    partner: { name: '森', roleVi: 'Khách hàng (công ty khác)' },
    register: 'kinh_ngu',
    partnerBriefVi:
      'Bạn là ông Mori ở công ty ABC Trading, gọi tìm anh Sato ở phòng kinh doanh (người nghe máy là nhân viên công ty đối tác). Việc: muốn đổi cuộc họp ngày mai từ 2 giờ sang 3 giờ chiều. Nhờ anh Sato gọi lại trước 5 giờ chiều nay. Số: 03-1234-5678 (nói hơi nhanh; nếu được hỏi lại thì đọc chậm). Dùng ngôn ngữ kinh doanh lịch sự. Chỉ nói từng thông tin khi được hỏi.',
    phrases: [
      { ja: '佐藤はただいま外出しております', vi: 'Sato hiện đang ra ngoài ạ' },
      { ja: 'よろしければ、ご伝言を承りましょうか', vi: 'Nếu được, tôi xin nhận lời nhắn ạ' },
      { ja: '念のため、お電話番号をお願いできますか', vi: 'Để chắc chắn, cho tôi xin số điện thoại ạ' },
    ],
  },
  {
    id: 'interview',
    area: 'cong_viec',
    title: 'Phỏng vấn làm thêm ở cửa hàng tiện lợi',
    situationVi:
      'Bạn đi phỏng vấn làm thêm ở một cửa hàng tiện lợi gần trường. Bạn làm được tối thứ Hai, thứ Tư, thứ Sáu và cả ngày Chủ nhật. Trước đây bạn từng làm phục vụ nhà hàng 1 năm ở Việt Nam.',
    goalVi: 'Trả lời phỏng vấn tự tin và hỏi được ít nhất một điều bạn muốn biết.',
    stepsVi: ['Giới thiệu bản thân và kinh nghiệm', 'Trả lời về thời gian làm được', 'Hỏi lại cửa hàng một điều (lương, ca, đào tạo…)'],
    partner: { name: '店長', roleVi: 'Cửa hàng trưởng' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là cửa hàng trưởng, thân thiện. Hỏi lần lượt: giới thiệu bản thân, kinh nghiệm, những ngày làm được, đã ở Nhật bao lâu, visa (du học được làm tối đa 28 giờ/tuần). Trục trặc: cửa hàng đang cần nhất ca đêm thứ Bảy (22–6 giờ). Lương 1.200 yên/giờ, ca đêm 1.500 yên; có 3 buổi đào tạo. Nếu ứng viên không hỏi gì thì cuối buổi hỏi "何か質問はありますか".',
    phrases: [
      { ja: 'ベトナムでレストランで1年働いたことがあります', vi: 'Tôi từng làm ở nhà hàng tại Việt Nam 1 năm' },
      { ja: '月・水・金の夜と、日曜日なら入れます', vi: 'Tối thứ Hai, Tư, Sáu và Chủ nhật thì tôi làm được' },
      { ja: '研修はありますか', vi: 'Có đào tạo không ạ' },
    ],
  },
  {
    id: 'kohai',
    area: 'cong_viec',
    title: 'Hướng dẫn việc cho đàn em mới',
    situationVi:
      'Bạn làm ở xưởng đóng gói được 2 năm. Hôm nay có bạn mới vào, bạn được giao hướng dẫn quy trình kiểm tra hàng: đếm số lượng, xem nhãn, ghi vào phiếu, có lỗi thì báo trưởng ca.',
    goalVi: 'Giải thích được quy trình rõ ràng theo thứ tự và trả lời câu hỏi của đàn em.',
    stepsVi: ['Giải thích các bước theo thứ tự', 'Nói phải làm gì khi có hàng lỗi', 'Kiểm tra lại đàn em đã hiểu chưa'],
    partner: { name: '小林', roleVi: 'Nhân viên mới (đàn em)' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là nhân viên mới, hơi rụt rè, nói です・ます. Hỏi lại khi hướng dẫn mơ hồ: "数はどうやって数えるんですか", "ラベルの何を見ればいいですか". Trục trặc: bạn không biết trưởng ca là ai và ở đâu, và hỏi nếu trưởng ca vắng thì báo ai. Nếu được hỏi "わかりましたか", hãy tóm tắt lại nhưng sai một bước (ví dụ ghi phiếu trước khi đếm) để xem người hướng dẫn có sửa không.',
    phrases: [
      { ja: 'まず、〜。次に、〜。最後に、〜', vi: 'Trước tiên ~. Tiếp theo ~. Cuối cùng ~' },
      { ja: '不良品があったら、すぐ班長に言ってください', vi: 'Nếu có hàng lỗi thì báo trưởng ca ngay nhé' },
      { ja: 'ここまでで、何かわからないことはありますか', vi: 'Đến đây có chỗ nào chưa hiểu không?' },
    ],
  },

  // ---------- Giao lưu ----------
  {
    id: 'meetup',
    area: 'giao_luu',
    title: 'Làm quen ở buổi giao lưu',
    situationVi:
      'Bạn đi một buổi giao lưu quốc tế do thành phố tổ chức. Người ngồi cạnh bạn là một người Nhật trạc tuổi. Bạn thích leo núi và nấu ăn.',
    goalVi: 'Bắt chuyện, tìm được một điểm chung và trao đổi được LINE.',
    stepsVi: ['Bắt chuyện, giới thiệu bản thân', 'Hỏi han để tìm điểm chung', 'Hẹn liên lạc / trao đổi LINE'],
    partner: { name: '彩', roleVi: 'Người Nhật ở buổi giao lưu' },
    register: 'lich_su',
    partnerBriefVi:
      'Bạn là Aya, 27 tuổi, nhân viên văn phòng, cởi mở. Bạn thích leo núi (từng leo núi Takao), từng du lịch Đà Nẵng một lần và rất thích phở. Ban đầu nói です・ます, khi nói chuyện hợp có thể chuyển dần sang thân mật hơn. Đừng tự kể hết; trả lời câu hỏi rồi hỏi lại. Nếu được rủ thì đồng ý trao đổi LINE; nếu người kia không rủ, cuối cùng bạn gợi ý "よかったら今度一緒に山に行きませんか".',
    phrases: [
      { ja: 'お隣、いいですか', vi: 'Tôi ngồi cạnh được không ạ' },
      { ja: '休みの日は何をしているんですか', vi: 'Ngày nghỉ anh/chị thường làm gì?' },
      { ja: 'よかったら、LINE交換しませんか', vi: 'Nếu được, mình trao đổi LINE nhé?' },
    ],
  },
  {
    id: 'fireworks',
    area: 'giao_luu',
    title: 'Rủ bạn đi xem pháo hoa',
    situationVi:
      'Thứ Bảy này có lễ hội pháo hoa ở sông gần nhà, pháo hoa bắt đầu lúc 7 giờ tối. Bạn muốn rủ cô bạn người Nhật thân đi cùng. Bạn nhắn tin/gọi cho bạn ấy.',
    goalVi: 'Rủ được bạn và thống nhất giờ, chỗ hẹn.',
    stepsVi: ['Rủ đi xem pháo hoa', 'Thống nhất giờ và chỗ gặp', 'Bàn thêm một chi tiết (đồ mang theo, yukata, ăn gì…)'],
    partner: { name: 'さくら', roleVi: 'Bạn thân người Nhật' },
    register: 'than_mat',
    partnerBriefVi:
      'Bạn là Sakura, bạn thân, nói thân mật. Trục trặc: thứ Bảy bạn làm thêm đến 6 giờ chiều nên chỉ gặp được từ 6 rưỡi; bạn ghét chỗ quá đông và gợi ý ra bờ sông phía cầu thứ hai cho đỡ đông. Bạn muốn mặc yukata và rủ người kia mặc cùng. Hỏi lại khi kế hoạch mơ hồ.',
    phrases: [
      { ja: '土曜日の花火大会、一緒に行かない？', vi: 'Lễ hội pháo hoa thứ Bảy, đi cùng không?' },
      { ja: '何時にどこで待ち合わせする？', vi: 'Hẹn mấy giờ, ở đâu?' },
      { ja: 'じゃあ、6時半に駅の改札でね', vi: 'Vậy 6 rưỡi ở cửa soát vé ga nhé' },
    ],
  },
  {
    id: 'advice',
    area: 'giao_luu',
    title: 'Nghe bạn tâm sự và cho lời khuyên',
    situationVi:
      'Bạn đi ăn trưa với một người bạn Nhật thân. Dạo này bạn ấy trông mệt mỏi. Bạn hỏi han và nghe bạn ấy kể chuyện.',
    goalVi: 'Lắng nghe (dùng あいづち), hỏi để hiểu chuyện, rồi đưa một lời khuyên phù hợp.',
    stepsVi: ['Hỏi han, mở lời', 'Lắng nghe và hỏi thêm cho rõ', 'Đưa ra lời khuyên hoặc động viên'],
    partner: { name: '大輔', roleVi: 'Bạn thân người Nhật' },
    register: 'than_mat',
    partnerBriefVi:
      'Bạn là Daisuke, bạn thân, nói thân mật. Dạo này bạn tăng ca đến 10 giờ đêm gần như mỗi ngày vì sếp mới giao nhiều việc, cuối tuần cũng mệt không đi đâu được. Bạn ngại nói với sếp. Ban đầu chỉ nói "まあ、ちょっとね…", chỉ kể dần khi được hỏi han và nghe bằng あいづち. Nếu bị khuyên quá nhanh mà chưa được hỏi han, bạn nói "うーん、そう簡単じゃないんだよね". Kết thúc cảm ơn khi nhận được lời khuyên cụ thể và chân thành.',
    phrases: [
      { ja: '最近、元気ないね。何かあった？', vi: 'Dạo này trông cậu mệt nhỉ. Có chuyện gì à?' },
      { ja: 'そうなんだ…それは大変だね', vi: 'Vậy à… vất vả thật đấy' },
      { ja: '一回、上司に相談してみたら？', vi: 'Thử nói chuyện với sếp một lần xem sao?' },
    ],
  },
]

export const findScenario = (id: string) => SCENARIOS.find((s) => s.id === id)
