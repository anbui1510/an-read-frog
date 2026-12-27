import type { RolePlay } from "../lib/lesson/practice.ts"
import type { LessonGroup } from "../lib/lesson/schema.ts"

export interface Situation {
  id: string
  titleVi: string
  group: LessonGroup
  rolePlay: RolePlay
}

/**
 * Ready-made situations for when there is no lesson. They hold no doses, normal values or
 * treatment advice: with no source to check against, the partner may only tell its own story.
 */
function situation(
  id: string,
  group: LessonGroup,
  titleVi: string,
  title: string,
  scenario: RolePlay["scenario"],
  phrases: [en: string, vi: string][],
): Situation {
  return {
    id,
    titleVi,
    group,
    rolePlay: {
      title,
      scenario,
      phrases: phrases.map(([en, vi]) => ({ en, vi })),
      facts: [],
      source: null,
      lessonId: null,
    },
  }
}

export const SITUATIONS: Situation[] = [
  situation(
    "history-fever",
    "clinic",
    "Hỏi bệnh: bé sốt và ho",
    "Taking a history: fever and cough",
    {
      setting:
        "A children's outpatient clinic, mid-morning. The boy is three. He has had a fever since the night before last, a wet cough that is worse at night, and he drinks less than usual. No rash, no vomiting. An older sister had a cold last week.",
      settingVi: "Phòng khám Nhi, giữa buổi sáng. Bé trai 3 tuổi sốt và ho mấy hôm nay.",
      partnerRole: "Mother of the boy, tired and a little worried",
      partnerRoleVi: "Mẹ của bé, mệt và hơi lo",
      learnerRole: "The paediatrician seeing him for the first time",
      learnerRoleVi: "Bác sĩ Nhi khám bé lần đầu",
      openingLine: "Good morning, doctor. My son has been sick for two days.",
      steps: [
        {
          en: "Ask when it started and how it has changed",
          vi: "Hỏi bắt đầu từ khi nào, diễn tiến ra sao",
        },
        { en: "Ask about drinking, sleeping and breathing", vi: "Hỏi về ăn uống, ngủ và thở" },
        { en: "Ask whether anyone at home is sick", vi: "Hỏi trong nhà có ai bệnh không" },
        { en: "Say what you will do next", vi: "Nói bạn sẽ làm gì tiếp theo" },
      ],
    },
    [
      ["When did it start?", "Bắt đầu từ khi nào ạ?"],
      ["Is he drinking as much as usual?", "Bé có uống nhiều như mọi khi không?"],
      ["Is the cough worse at night?", "Ban đêm bé ho nhiều hơn không?"],
      ["Is anyone else at home sick?", "Ở nhà có ai khác bệnh không?"],
      ["Let me listen to his chest now.", "Giờ để tôi nghe phổi cho bé."],
    ],
  ),
  situation(
    "worried-parent",
    "clinic",
    "Trấn an phụ huynh trước khi lấy máu",
    "Calming a parent before a blood test",
    {
      setting:
        "A bedside on the children's ward. A nurse is about to take blood from a five-year-old girl who hates needles. Her father wants to know why it is needed and whether it will hurt.",
      settingVi: "Tại giường bệnh. Điều dưỡng sắp lấy máu cho bé gái 5 tuổi rất sợ kim.",
      partnerRole: "Father of the girl, protective and full of questions",
      partnerRoleVi: "Cha của bé, lo cho con và hỏi nhiều",
      learnerRole: "The ward paediatrician",
      learnerRoleVi: "Bác sĩ Nhi phụ trách buồng bệnh",
      openingLine: "Doctor, does she really need another needle?",
      steps: [
        { en: "Show that you understand the worry", vi: "Cho thấy bạn hiểu nỗi lo" },
        { en: "Explain in simple words what will happen", vi: "Giải thích đơn giản sẽ làm gì" },
        { en: "Say how the father can help her", vi: "Nói người cha có thể giúp con thế nào" },
        { en: "Check that he agrees", vi: "Hỏi xem người cha có đồng ý không" },
      ],
    },
    [
      ["I understand why you are worried.", "Tôi hiểu vì sao anh lo."],
      ["It will take less than a minute.", "Chưa tới một phút là xong."],
      ["You can hold her hand.", "Anh có thể nắm tay bé."],
      ["Do you have any questions?", "Anh có câu hỏi nào không?"],
      ["Is it okay if we start now?", "Mình bắt đầu bây giờ được không ạ?"],
    ],
  ),
  situation(
    "handover",
    "clinic",
    "Giao ban với bác sĩ nội trú mới",
    "Morning handover with a new resident",
    {
      setting:
        "The ward office at the start of the day. A new resident has read the notes but does not know the children yet, and wants to know who to see first.",
      settingVi: "Phòng giao ban đầu ngày. Bác sĩ nội trú mới chưa quen bệnh nhân.",
      partnerRole: "A new resident, keen and polite",
      partnerRoleVi: "Bác sĩ nội trú mới, nhiệt tình và lịch sự",
      learnerRole: "The senior paediatrician",
      learnerRoleVi: "Bác sĩ Nhi đàn anh",
      openingLine: "Good morning. Who should I see first today?",
      steps: [
        { en: "Say who needs to be seen first and why", vi: "Nói cần khám ai trước và vì sao" },
        { en: "Give the resident one clear job", vi: "Giao một việc rõ ràng" },
        { en: "Say when to call you", vi: "Nói khi nào cần gọi bạn" },
      ],
    },
    [
      ["Let's start with bed four.", "Mình bắt đầu từ giường số 4."],
      ["She had a rough night.", "Đêm qua bé không ổn."],
      ["Please repeat her blood test this morning.", "Sáng nay em cho bé xét nghiệm máu lại nhé."],
      ["Call me if anything changes.", "Có gì thay đổi thì gọi tôi."],
    ],
  ),
  situation(
    "before-procedure",
    "cathlab",
    "Phối hợp ekip trước thủ thuật",
    "Team check before a procedure",
    {
      setting:
        "A procedure room, a few minutes before the child arrives. The team goes through who does what and what is still missing.",
      settingVi: "Phòng thủ thuật, vài phút trước khi bé vào. Cả ekip rà lại công việc.",
      partnerRole: "The scrub nurse, organised and direct",
      partnerRoleVi: "Điều dưỡng dụng cụ, ngăn nắp và thẳng thắn",
      learnerRole: "The doctor doing the procedure",
      learnerRoleVi: "Bác sĩ làm thủ thuật",
      openingLine: "Everything is on the table, doctor. Shall we do the check?",
      steps: [
        { en: "Confirm the patient and the plan", vi: "Xác nhận bệnh nhân và kế hoạch" },
        { en: "Ask whether the equipment is ready", vi: "Hỏi dụng cụ đã đủ chưa" },
        { en: "Say what worries you about this case", vi: "Nói điều bạn lo ở ca này" },
        { en: "Tell the team you are ready", vi: "Báo cả ekip là sẵn sàng" },
      ],
    },
    [
      ["Can you confirm the patient's name?", "Chị xác nhận tên bệnh nhân giúp tôi."],
      ["Do we have everything we need?", "Mình có đủ đồ chưa?"],
      ["Let me know if you see anything unusual.", "Thấy gì bất thường thì báo tôi nhé."],
      ["We are ready to start.", "Mình sẵn sàng bắt đầu."],
    ],
  ),
  situation(
    "after-talk",
    "cathlab",
    "Đặt câu hỏi sau bài báo cáo",
    "Asking a question after a talk",
    {
      setting:
        "The break right after a session at an international children's heart meeting. The speaker is standing by the stage, happy to chat.",
      settingVi: "Giờ nghỉ sau một phiên hội nghị quốc tế về tim mạch Nhi.",
      partnerRole: "The speaker, friendly and curious about work in Vietnam",
      partnerRoleVi: "Diễn giả, thân thiện và tò mò về công việc ở Việt Nam",
      learnerRole: "A paediatrician from Vietnam who was in the audience",
      learnerRoleVi: "Bác sĩ Nhi từ Việt Nam vừa nghe báo cáo",
      openingLine: "Hi there. Did you have a question about the talk?",
      steps: [
        { en: "Introduce yourself and thank the speaker", vi: "Tự giới thiệu và cảm ơn diễn giả" },
        { en: "Ask one question", vi: "Hỏi một câu" },
        { en: "Say how things are done at your hospital", vi: "Kể bệnh viện bạn làm thế nào" },
        { en: "Ask to stay in touch", vi: "Xin giữ liên lạc" },
      ],
    },
    [
      ["Thank you for your talk.", "Cảm ơn bài báo cáo của anh."],
      ["I have a quick question.", "Tôi có một câu hỏi nhanh."],
      ["At my hospital, we do it differently.", "Ở bệnh viện tôi làm hơi khác."],
      ["Could I have your email address?", "Cho tôi xin email được không?"],
    ],
  ),
  situation(
    "doctors-lounge",
    "life",
    "Tán gẫu ở phòng nghỉ",
    "Small talk in the doctors' lounge",
    {
      setting:
        "The doctors' lounge, ten minutes before the afternoon starts. Two colleagues are drinking coffee.",
      settingVi: "Phòng nghỉ bác sĩ, mười phút trước ca chiều. Hai đồng nghiệp uống cà phê.",
      partnerRole: "A colleague back from a week off, in a good mood",
      partnerRoleVi: "Đồng nghiệp vừa đi nghỉ một tuần về, đang vui",
      learnerRole: "Yourself",
      learnerRoleVi: "Chính bạn",
      openingLine: "Hey! I'm finally back. How was your week?",
      steps: [
        { en: "Say how your week was", vi: "Kể tuần vừa rồi của bạn" },
        { en: "Ask about the holiday", vi: "Hỏi về kỳ nghỉ" },
        { en: "Talk about a plan for the weekend", vi: "Nói về dự định cuối tuần" },
      ],
    },
    [
      ["It was busy, but not too bad.", "Bận, nhưng cũng ổn."],
      ["How was your trip?", "Chuyến đi thế nào?"],
      ["That sounds great.", "Nghe hay quá."],
      ["I'm going to sleep all weekend.", "Cuối tuần tôi ngủ cho đã."],
    ],
  ),
  situation(
    "coffee-order",
    "life",
    "Mua cà phê trước ca trực",
    "Getting coffee before a shift",
    {
      setting:
        "A busy coffee shop next to the hospital, early morning. One item on the menu has run out.",
      settingVi: "Quán cà phê đông khách cạnh bệnh viện, sáng sớm.",
      partnerRole: "The barista, quick and chatty",
      partnerRoleVi: "Nhân viên pha chế, nhanh nhẹn và thích nói chuyện",
      learnerRole: "A customer with a shift about to start",
      learnerRoleVi: "Khách sắp vào ca trực",
      openingLine: "Morning! What can I get you?",
      steps: [
        { en: "Order a drink the way you like it", vi: "Gọi đồ uống theo ý bạn" },
        { en: "Choose something else if it has run out", vi: "Chọn món khác nếu hết" },
        { en: "Chat for a moment and pay", vi: "Nói chuyện đôi câu và trả tiền" },
      ],
    },
    [
      ["Can I get an iced coffee, please?", "Cho tôi một cà phê đá."],
      ["Less sugar, please.", "Ít đường thôi nhé."],
      ["To go, please.", "Mang đi giúp tôi."],
      ["Can I pay by card?", "Tôi trả bằng thẻ được không?"],
    ],
  ),
  situation(
    "free-talk",
    "life",
    "Nói chuyện tự do",
    "Free talk",
    {
      setting: "A relaxed chat between two people who enjoy each other's company.",
      settingVi: "Trò chuyện thoải mái, không có đề tài định trước.",
      partnerRole:
        "A friendly colleague from another country who is curious about the learner's day",
      partnerRoleVi: "Đồng nghiệp nước ngoài thân thiện, tò mò về ngày của bạn",
      learnerRole: "Yourself",
      learnerRoleVi: "Chính bạn",
      openingLine: "Hi! What's on your mind today?",
      steps: [
        { en: "Choose something to talk about", vi: "Chọn một chuyện để nói" },
        { en: "Tell a short story about it", vi: "Kể một câu chuyện ngắn về nó" },
        { en: "Ask your partner a question", vi: "Hỏi lại người kia một câu" },
      ],
    },
    [
      ["Let me tell you about my day.", "Để tôi kể bạn nghe hôm nay của tôi."],
      ["The funny thing is...", "Buồn cười là..."],
      ["What about you?", "Còn bạn thì sao?"],
      ["How do you say this in English?", "Cái này tiếng Anh nói sao?"],
    ],
  ),
]
