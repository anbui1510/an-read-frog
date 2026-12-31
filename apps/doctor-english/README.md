# Doctor English

App luyện nói tiếng Anh y khoa cho bác sĩ, chạy trên iPhone như một app cài ở màn hình chính. Mỗi bài có bốn bước: nghe và nói theo, phản xạ đếm giờ, đóng vai với AI bằng giọng nói, rồi nói một mình 2 phút.

App không có server. API key, bài học và các cuộc nói chuyện nằm trong máy của bạn; app chỉ gửi lời nói và nội dung bài tới Google Gemini.

## Dùng trên iPhone

1. Mở trang của app bằng Safari, bấm Chia sẻ, chọn Thêm vào MH chính.
2. Mở Doctor English **từ màn hình chính**. iPhone lưu dữ liệu của app này riêng với Safari, nên nhập key và bài học ở đây.
3. Vào Cài đặt, nhập Gemini API key. Tạo key ở [Google AI Studio](https://aistudio.google.com/apikey) và đặt giới hạn chi tiêu cho nó.
4. Vào Bài học, nhập gói bài học (`.json`) hoặc dán nội dung một bài.
5. Vào Cài đặt, bấm Kiểm tra micro.

Đừng nói tên hay thông tin của bệnh nhân thật. Với gói Gemini miễn phí, Google có thể dùng nội dung để cải thiện sản phẩm.

## Các bước luyện

- **Nghe và nói theo:** app đọc một câu, bạn nói lại, app phát lại giọng bạn cạnh câu mẫu. Cuối lượt, Gemini chép lại lời bạn mà không được cho biết câu mẫu; code so hai bên và gạch chân từ không nghe ra.
- **Phản xạ:** nghe 8 câu không có chữ, bắt đầu trả lời trong 5 giây. Kịp từ 6 câu thì lượt sau ngắn đi nửa giây, ngắn nhất 3 giây; kịp dưới 4 câu thì dài ra nửa giây. Làm được với cả các tình huống Nói nhanh, không cần bài học.
- **Đóng vai:** nói chuyện trực tiếp với AI rồi xem nhận xét.
- **Nói 2 phút:** Gemini viết lại đề của bài thành dàn ý vừa mức của bạn. Bạn có 30 giây chuẩn bị, rồi nói liền 2 phút. App đo những chỗ bạn ngừng từ 2 giây.
- **Ôn tập:** câu nên thuộc của bài đã luyện và câu bạn từng nói sai tự thành thẻ. Bạn nói to câu tiếng Anh rồi tự chấm; thư viện [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) tính ngày ôn lại. Mỗi ngày tối đa 20 thẻ, trong đó 8 thẻ mới.
- **Tiến bộ:** biểu đồ thời gian chờ trước khi trả lời, tốc độ nói và số phút nói mỗi tuần, hiện ra từ lượt luyện thứ ba.

Mỗi câu app đọc chỉ xin Gemini một lần rồi lưu trong máy, tối đa khoảng 100 MB. Khi một mô hình đọc hết lượt, app thử các mô hình đọc khác của key (trừ bản Pro, vì đắt hơn). Khi tất cả đều hết, app dùng giọng của iPhone; nếu cũng không được thì hiện chữ.

## Bài từ sách

Gói bài `.json` có thể kèm đoạn sách hoặc phác đồ mà bài dựa vào (`bookPages`: tên sách, năm, trang, đoạn nguyên văn). Khi đó:

- mục Ý y khoa ghi tên sách và số trang của từng ý, bấm vào để đọc câu gốc; mục Trang sách có đủ các đoạn bài dùng;
- mọi phép kiểm tra so với đoạn sách, không so với hội thoại;
- Hôm nay theo dõi từng loại bài riêng, và Bài học có bộ lọc Từ sách.

Gói này mang `"version": 2`, nên bản app cũ từ chối thay vì bỏ mất nguồn. App chưa tự tạo được bài từ ảnh chụp trang sách.

## Bài giao tiếp

Bài có `"isConversation": true` chỉ để nói chuyện với người khác: đồng nghiệp, khách, gia đình bé, đời thường. Bài không nêu ý y khoa nào, nên app không so số bạn nói với bài, và không có mục Ý y khoa hay Bản gốc. Khi đóng vai, AI vẫn không được tự nêu liều, chỉ số hay chỉ định.

Hôm nay đưa bài giao tiếp lên trước, bài theo tuần và bài từ sách nằm ngay dưới. Gói này mang `"version": 3`.

## Cách app giữ chính xác y khoa

- Bài gốc là nguồn duy nhất. Mỗi ý y khoa đưa vào phần đóng vai phải kèm một câu chép nguyên văn từ bài. Code kiểm tra câu đó có thật trong bài và có đủ các con số; ý nào không khớp thì bị bỏ.
- Số có đơn vị phải khớp cả đơn vị: "20 mg" không được chấp nhận chỉ vì bài có "20 tuần", và "5 mg" không được chấp nhận khi bài ghi "5 mg/kg".
- Câu hỏi phản xạ, câu gợi ý, dàn ý, thẻ ôn và câu để nói theo cũng qua phép kiểm tra số này; câu có số lạ bị bỏ.
- Sau khi nói, app chỉ ra những số mà bạn hoặc AI đã nói nhưng bài không ghi như vậy.
- Các phép kiểm tra này chỉ so với bài học. Bài hoặc sách sai thì app không biết. Code cũng không phân biệt "trên 40" với "dưới 40", và Gemini vẫn có thể nói sai những điều không phải con số.

## Giới hạn

- Nhận xét dựa trên lời đã chuyển thành chữ, nên không phải điểm phát âm. Từ bị gạch chân có thể do phát âm, nói nhanh hoặc tiếng ồn.
- Các đoạn thu khi luyện chỉ nằm trong bộ nhớ, gửi Gemini để nhận xét rồi bỏ. App không lưu giọng bạn.
- Thời gian chờ trước khi trả lời được đo trên máy, từ lúc AI nói xong tới lúc bạn bắt đầu nói. Tiếng ồn lớn có thể bị tính là lời nói.

## Phát triển

Cần Node 22 trở lên và pnpm. App có lockfile riêng, tách khỏi tiện ích Read Frog ở thư mục gốc.

```bash
cd apps/doctor-english
pnpm install
pnpm dev
```

Kiểm tra trước khi gửi thay đổi:

```bash
pnpm lint && pnpm test && pnpm build
```

Micro chỉ hoạt động trên `https` hoặc `localhost`. Workflow `.github/workflows/doctor-english.yml` đưa app lên GitHub Pages mỗi khi `main` thay đổi; bật một lần ở Settings, Pages, Source: GitHub Actions.

Không đưa bài học thật vào repo này. Bài mẫu trong `src/lib/__tests__/fixtures` được viết riêng để kiểm thử.

## Giấy phép

GPL-3.0, như [Read Frog](https://github.com/mengxi-ream/read-frog). Nút bấm, bảng trượt và cách mở khóa âm thanh trên Safari phỏng theo mã nguồn của Read Frog; mỗi file có ghi chú. Phông chữ Andika và Be Vietnam Pro dùng giấy phép SIL Open Font License.
