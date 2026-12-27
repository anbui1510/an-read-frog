import type { Lesson } from "../../lesson/schema.ts"

// Written for these tests. They follow the three layouts the real lessons come in, with
// made-up content, because the real ones are private.

export const DIALOGUE_LESSON = String.raw`# **\[MÃ BÀI HỌC: W20\_D2\] - Post-Op Check: Talking With a Worried Father**

* **Lộ trình:** Tháng 5 — Tuần 20 — Buổi 2
* **Mục tiêu trọng tâm:** Trấn an người nhà bằng câu ngắn.

## **PHẦN 1: BỐI CẢNH LÂM SÀNG / ĐỜI THỰC (CONTEXT & CORE TEXT)**

**Hình thức B: Hội thoại tại giường bệnh (Clinical Ward Dialogue)**

*Bối cảnh:* Bác sĩ gặp cha của một bé 4 tuổi sau mổ ruột thừa.

**Father:** Doctor, his tummy still hurts. Is that normal?

**Paediatrician (You):** Yes, some pain is expected on day 1\. We give him paracetamol 15 mg/kg every 6 hours\.

**Father:** When can he eat?

**Paediatrician (You):** He can start with sips of water today\.

**Bản dịch tiếng Việt súc tích:**

**Người cha:** Bác sĩ ơi, bụng cháu vẫn đau. Vậy có bình thường không?

**Bác sĩ Nhi (Bạn):** Có, ngày đầu đau một chút là bình thường. Chúng tôi cho cháu paracetamol 15 mg/kg mỗi 6 giờ.

**Người cha:** Khi nào cháu ăn được?

**Bác sĩ Nhi (Bạn):** Hôm nay cháu có thể nhấp từng ngụm nước.

## **PHẦN 2: BẢNG TỪ VỰNG & IDIOMS CHỌN LỌC (HIGH-YIELD VOCABULARY)**

| Từ / Cụm từ (Kèm IPA) | Loại từ | Nghĩa tiếng Việt | Câu ví dụ |
| :---- | :---- | :---- | :---- |
| **Sip**/sɪp/ | Noun | Ngụm nhỏ | Take small *sips* of water. |
| **Wound check** (/wuːnd tʃek/) | Noun phrase | Kiểm tra vết mổ | We do a wound check every morning. |

## **PHẦN 3: CẤU TRÚC NGỮ PHÁP & MẪU CÂU PHẢN XẠ (COMMUNICATION PATTERNS)**

### **1\. Trấn an bằng câu ngắn (Short Reassurance)**

* **Mục đích:** Giúp người nhà bớt lo.
* **Cấu trúc:** *\[Symptom\] is expected on day \[number\]\.*
* **Mẫu câu 1:** "Some pain is expected on day one."
* **Mẫu câu 2:** "A low fever is expected tonight."

## **PHẦN 4: BÀI TẬP PHẢN XẠ NÓI 2 PHÚT (2-MINUTE TIMED SPEAKING DRILL)**

**Đề bài phản xạ (Prompt):** *"Explain the first day after surgery to a father."*
`

export const MONOLOGUE_LESSON = `# [MÃ BÀI HỌC: W21_D1] - WEEKEND GARDENING & SLOW MORNINGS

- **Mục tiêu trọng tâm:** Kể chuyện cuối tuần.

# PHẦN 1: BỐI CẢNH LÂM SÀNG / ĐỜI THỰC (CONTEXT & CORE TEXT)

Hình thức A: Đoạn văn tường trình/Độc thoại nội tâm (Narrative Monologue)

"On Saturday I water my tomatoes before breakfast.

Moving on to the herbs: the basil needs shade after ten o'clock."

(Bản dịch tiếng Việt súc tích:)

- **Buổi sáng:** Tưới cà chua trước bữa sáng.

# PHẦN 2: BẢNG TỪ VỰNG & IDIOMS CHỌN LỌC (HIGH-YIELD VOCABULARY)

| Từ / Cụm từ (Kèm IPA) | Loại từ | Nghĩa tiếng Việt | Câu ví dụ |
| --- | --- | --- | --- |
| **Shade** /ʃeɪd/ | Noun | Bóng râm | Basil likes shade. |
`

export const INTERLEAVED_LESSON = `# WEEK 1 - LESSON 2: MORNING TEA WITH A COLLEAGUE

🎯 **Mục tiêu buổi học:** Tán gẫu ngắn.

## PART 1: TEA BREAK (GIAO TIẾP ĐỜI SỐNG)

Bối cảnh: Giờ nghỉ ở phòng nhân viên.

**Dr. Demo:** Morning! Would you like some tea?

Chào chị! Chị uống trà không ạ?

**Nurse Phúc:** Yes, please. No sugar for me.

Có chứ. Cho tôi không đường nhé.

## PART 4: HIGH-YIELD VOCABULARY & IDIOMS (TỪ VỰNG & THÀNH NGỮ)

| Thuật ngữ / Cụm từ | Phiên âm IPA | Ý nghĩa thực chiến | Ví dụ ứng dụng |
| --- | --- | --- | --- |
| **Tea break** | /ˈtiː breɪk/ | Giờ nghỉ uống trà | Let's take a tea break. |
`

const BOOK_PAGES = [
  { book: "Sổ tay mẫu", year: 2020, page: 12, text: "Giữ chân bất động trong 4 giờ." },
  {
    book: "Sổ tay mẫu",
    year: 2020,
    page: 13,
    text: "Cho bé uống nước sau 4 giờ.\nBáo nếu chảy máu.",
  },
]

export const BOOK_LESSON: Lesson = {
  id: "S1_01",
  title: "After the Test: Rest and Water",
  titleVi: "Dặn dò sau thủ thuật",
  group: "clinic",
  situation: "Dặn mẹ của bé 9 tuổi sau thủ thuật.",
  turns: [],
  passages: [],
  vocab: [],
  patterns: [],
  bookPages: BOOK_PAGES,
  raw: BOOK_PAGES.map((page) => page.text).join("\n"),
}

/** Small talk: any number in it is somebody's own, not medicine. */
export const CONVERSATION_LESSON: Lesson = {
  id: "G1_01",
  title: "Tea With a Colleague",
  titleVi: "Uống trà với đồng nghiệp",
  group: "life",
  situation: "Giờ nghỉ ở phòng nhân viên.",
  turns: [{ speaker: "Colleague", isLearner: false, en: "Long day?", vi: "Ngày dài hả?" }],
  passages: [],
  vocab: [],
  patterns: [],
  isConversation: true,
  raw: "Colleague: Long day?",
}
