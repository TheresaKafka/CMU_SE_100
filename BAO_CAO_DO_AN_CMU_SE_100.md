# BÁO CÁO ĐỒ ÁN MÔN HỌC CMU-SE-100

---

## 1. TRÌNH BÀY — MẪU BÁO CÁO CHUẨN

> **Mẫu trang bìa & cấu trúc trình bày báo cáo đồ án**

```text
================================================================================
                        TRƯỜNG ĐẠI HỌC / KHOA CÔNG NGHỆ THÔNG TIN
                              MÔN HỌC: CMU-SE-100
--------------------------------------------------------------------------------

                                BÁO CÁO ĐỒ ÁN

     ĐỀ TÀI: XÂY DỰNG HỆ THỐNG QUẢN LÝ BÁN HÀNG CÀ PHÊ ĐA KÊNH
       (THE COFFEE LAB — OMNICHANNEL POS, KDS & HQ MANAGEMENT SYSTEM)

   Giảng viên hướng dẫn : [Họ và tên Giảng viên]
   Nhóm / Sinh viên     : [Họ và tên Sinh viên - MSSV]
   Lớp                  : CMU-SE-100
   Kho mã nguồn         : https://github.com/TheresaKafka/CMU_SE_100
   Hệ thống chạy thử    : https://cmu-se-100-production.up.railway.app/
   Tài liệu API Swagger : https://cmu-se-100-production.up.railway.app/api/docs

                             Đà Nẵng, Tháng 12/2026
================================================================================
```

### Quy cách định dạng khuyến nghị khi xuất PDF / Word
- **Khổ giấy:** A4, canh lề Trái `3.0 cm`, Phải `2.0 cm`, Trên `2.0 cm`, Dưới `2.0 cm`.
- **Phông chữ:** Times New Roman / Inter / Plus Jakarta Sans, cỡ `13pt` (tiêu đề Chương `16pt In đậm`, Mục `14pt`, Tiểu mục `13pt`), giãn dòng `1.3 - 1.5`.
- **Đánh số hình, bảng & sơ đồ:** Đánh số theo chương (Ví dụ: *Hình 2.1*, *Bảng 2.1*). Các sơ đồ trong file Markdown này sử dụng cú pháp **Mermaid** để hiển thị trực quan trên GitHub, VS Code hoặc công cụ chuyển đổi PDF/Word.

### Mục Lục
1. [Giới thiệu](#2a-giới-thiệu)
2. [Chương 1: Software Requirements](#2b-chương-1-software-requirements)
3. [Chương 2: Phân tích và thiết kế hệ thống](#2c-chương-2-phân-tích-và-thiết-kế-hệ-thống)
   - [i. Mô hình chức năng (Use Case)](#i-mô-hình-chức-năng-use-case)
   - [ii. Các quy trình nghiệp vụ](#ii-các-quy-trình-nghiệp-vụ)
   - [iii. Mô hình dữ liệu](#iii-mô-hình-dữ-liệu)
   - [iv. Thiết kế các thuật toán, kiến trúc hệ thống và Sequence Diagram](#iv-thiết-kế-các-thuật-toán-kiến-trúc-hệ-thống-và-sequence-diagram)
   - [v. Thiết kế giao diện](#v-thiết-kế-giao-diện)
4. [Chương 3: Xây dựng hệ thống — Task List](#2d-chương-3-xây-dựng-hệ-thống)

---

## 2. NỘI DUNG

### 2.a. Giới thiệu

#### 1. Lý do chọn đề tài
Trong vận hành chuỗi cửa hàng cà phê và F&B hiện đại, các quy trình thủ công bằng giấy hoặc phần mềm rời rạc thường gặp nhiều vấn đề nghiêm trọng:
- **Độ trễ thông tin giữa quầy thu ngân (POS) và quầy pha chế (Barista):** Thu ngân ghi tay hoặc in bill giấy dễ thất lạc, nhầm topping/lượng đá/độ ngọt, không theo dõi được thời gian chờ từng ly (SLA).
- **Sai lệch tồn kho nguyên vật liệu:** Không tự động khấu trừ theo công thức (BOM - Bill of Materials) ngay khi bán hàng, dẫn đến thất thoát nguyên liệu hoặc nhận đơn khi nguyên liệu đã hết.
- **Thanh toán chuyển khoản thủ công chậm và dễ gian lận:** Thu ngân phải kiểm tra ảnh chụp màn hình chuyển khoản của khách, gây ùn tắc giờ cao điểm.
- **Nghẽn cổ chai khi thanh toán:** Nếu các tác vụ hậu kiểm (trừ kho, đồng bộ bếp, cập nhật trạng thái) chạy đồng bộ trong cùng một luồng HTTP, chỉ cần một bước chậm sẽ làm gián đoạn trải nghiệm thanh toán tại quầy.

Đề tài **The Coffee Lab (Omnichannel Coffee POS & Management System)** được xây dựng nhằm giải quyết trọn vẹn các bài toán trên trên một nền tảng Web thống nhất thời gian thực.

#### 2. Mục tiêu của hệ thống
- Số hóa toàn bộ chu trình bán hàng tại quầy (**POS**): quản lý sơ đồ bàn, chọn món kèm tùy biến (Size, Đường, Đá, Sữa), giảm giá, ghi chú món, tách hóa đơn (Split Bill), tính tiền thối, in hóa đơn nhiệt K80 và hỗ trợ lưu nháp giỏ hàng khi mất mạng tạm thời (Offline Draft).
- Đồng bộ đơn hàng tức thời tới màn hình bếp/pha chế (**KDS**) qua WebSockets (`/kds`) có xác thực JWT, phân trạm tự động (`Hot Bar`, `Cold Bar`, `Bếp Bánh`), cảnh báo SLA theo thời gian chờ và sắp xếp đa chiều (bao gồm gom cột dọc theo từng bàn).
- Tự động hóa thanh toán chuyển khoản động **VietQR / SePay IPN** và tách luồng xử lý hậu thanh toán qua **Kafka Event Bus** (`pos.payment.completed`) kèm cơ chế retry & Dead-Letter Queue (`DLQ`) giúp thanh toán không bị gián đoạn.
- Bảo mật xác thực đa phương thức: Tài khoản/Mật khẩu, Mã PIN POS tốc độ cao và **OTP Gmail** kiểm soát qua **RabbitMQ** (hiệu lực 5 phút, chờ 30 giây gửi lại, chỉ giữ OTP mới nhất), giới hạn phiên JWT 24 giờ.
- Kiểm soát chặt chẽ kho nguyên liệu theo **BOM** (`RecipeItem` & `ModifierRecipeItem`), phiếu nhập kho **Purchase Order (PO)**, nhật ký biến động kho và đối soát chốt ca (**Z-Report & Cash Variance**).

#### 3. Phạm vi và đối tượng sử dụng
| Đối tượng (Actor) | Vai trò trong hệ thống | Phân hệ sử dụng chính |
| :--- | :--- | :--- |
| **Thu ngân (Cashier)** | Mở/chốt ca, nhận đơn tại bàn/mang đi, xử lý thanh toán tiền mặt/thẻ/QR, chuyển/tách bàn, in bill K80 | `login.html`, `pos.html` |
| **Pha chế (Barista)** | Theo dõi đơn theo trạm pha chế, xem ghi chú/modifier, cập nhật trạng thái chế biến và tra cứu lịch sử | `login.html`, `kds.html` |
| **Quản lý / Quản trị (Manager / Admin)** | Xem báo cáo doanh thu HQ, quản lý thực đơn, công thức BOM, phiếu nhập kho PO, ca làm việc, nhân viên & PIN/Gmail | `login.html`, `admin.html` |
| **Cổng SePay (External System)** | Gửi Webhook IPN khi khách hàng chuyển khoản thành công qua VietQR | `POST /api/v1/payments/sepay-webhook` |

#### 4. Công nghệ sử dụng
- **Backend Framework:** NestJS 12 (`@nestjs/common`, `@nestjs/core`, `@nestjs/websockets`, `@nestjs/jwt`, `@nestjs/swagger`) trên Node.js ESM (`TypeScript ~5.8`).
- **ORM & Cơ sở dữ liệu:** Prisma 8 (`@prisma/orm-postgres`) với PostgreSQL trên Supabase (Database Contract `prisma/contract.prisma`).
- **Real-time & Event-Driven Messaging:**
  - **Socket.IO (`4.8.4`):** Truyền tải sự kiện thời gian thực giữa POS và KDS (`/kds` namespace).
  - **Apache Kafka (`kafkajs`):** Xử lý bất đồng bộ quy trình hậu thanh toán (trừ kho BOM & phát tín hiệu `order.paid`) với cơ chế retry và Dead-Letter Queue (`pos.payment.completed.dlq`).
  - **RabbitMQ (`amqplib`) & Nodemailer:** Điều phối hàng đợi gửi OTP Gmail và tự động hủy OTP hết hạn sau 5 phút qua Dead-Letter Exchange (`x-message-ttl: 300000`).
- **Frontend:** HTML5, TailwindCSS CDN, FontAwesome 6.5, SweetAlert2, Chart.js, Canvas-Confetti, phông chữ Plus Jakarta Sans & JetBrains Mono.
- **Triển khai (Deployment):** Docker (`Dockerfile`, `docker-compose.yml`) và Railway Cloud (`https://cmu-se-100-production.up.railway.app/`).

---

### 2.b. Chương 1: Software Requirements

#### 1. Yêu cầu chức năng (Functional Requirements)

| Mã | Nhóm chức năng | Mô tả yêu cầu chi tiết |
| :--- | :--- | :--- |
| **FR-01** | **Xác thực & Phân quyền (Auth & RBAC)** | - Hỗ trợ 3 hình thức đăng nhập: Username/Password, Mã PIN POS (4–6 số), và OTP Gmail 6 số.<br>- OTP Gmail gửi từ `truongminhhuy2@dtu.edu.vn` tới Gmail nhân viên, kiểm soát bởi RabbitMQ: hiệu lực **5 phút**, cooldown **30 giây** giữa 2 lần gửi lại, gửi lại sẽ hủy OTP cũ và **chỉ giữ OTP mới nhất**.<br>- Cấp JWT Access Token thời hạn **24 giờ (1 ngày)**; hết hạn tự động đăng xuất và yêu cầu đăng nhập lại trên POS, KDS và Admin.<br>- Phân quyền RBAC (`ADMIN`, `MANAGER`, `CASHIER`, `BARISTA`) qua `JwtAuthGuard` và `RolesGuard`. |
| **FR-02** | **Quản lý Ca làm việc & Z-Report** | - Thu ngân phải mở ca (`startingCash`) trước khi tạo đơn.<br>- Thống kê doanh thu tạm tính trong ca theo từng kênh (`CASH`, `QR`, `CARD`).<br>- Chốt ca nhập `actualEndingCash`, tự động tính tiền mặt kỳ vọng (`startingCash + cashRevenue`) và độ chênh lệch (`discrepancy`) phục vụ báo cáo Z-Report. |
| **FR-03** | **Bán hàng tại quầy (POS)** | - Hiển thị thực đơn theo danh mục, tìm kiếm món, chọn tùy biến (`ProductOption` bắt buộc hoặc tùy chọn như Size, Đường, Đá, Topping) kèm ảnh sản phẩm.<br>- Hỗ trợ giảm giá (`%` hoặc `VNĐ`) kèm lý do, ghi chú từng món và ghi chú toàn đơn hàng.<br>- Chọn phục vụ tại bàn (`DINE_IN`) hoặc mang đi (`TAKE_AWAY`); chuyển bàn/ghép bàn (`POST /tables/transfer`) và tách đơn (`POST /orders/:id/split`).<br>- Tính tiền khách đưa (`cashReceived`) và tiền thối (`changeAmount`), hiển thị đầy đủ trên hóa đơn nhiệt K80.<br>- Lưu nháp giỏ hàng vào `localStorage` (`pos_cart_draft`) và cảnh báo khi mất kết nối mạng. |
| **FR-04** | **Thanh toán đa kênh & Kafka** | - Hỗ trợ Tiền mặt (`CASH`), Quẹt thẻ (`CARD`) và VietQR động (`QR` qua SePay).<br>- Sinh mã QR kèm nội dung chuyển khoản duy nhất `DH<8-ký-tự-UUID>`.<br>- Tiếp nhận SePay Webhook IPN (có cơ chế Idempotent tránh xử lý trùng).<br>- Tách quy trình thanh toán qua Kafka topic `pos.payment.completed`: bước xác nhận `PAID` phản hồi ngay lập tức; bước trừ kho BOM và bắn `order.paid` chạy bất đồng bộ có retry 3 lần + DLQ. |
| **FR-05** | **Màn hình Pha chế KDS Real-time** | - Kết nối WebSocket `/kds` có xác thực JWT.<br>- Nhận đơn mới tức thì (`order.created`), phát âm thanh thông báo (Web Audio API).<br>- Phân trạm tự động (`HOT_BAR`, `COLD_BAR`, `WARMING_STATION`, `BAR`) và bộ lọc loại đơn (`Tất cả`, `Tại bàn`, `Mang đi`).<br>- 5 chế độ sắp xếp: *Chờ lâu nhất*, *Mới nhất*, *Theo bàn* (xếp hóa đơn cùng bàn theo cột dọc), *Đang pha trước*, *Nhiều món nhất*.<br>- Theo dõi SLA đổi màu theo phút chờ, hiển thị ghi chú đơn/món, chuyển trạng thái `PROCESSING` → `COMPLETED` và lưu tab Lịch sử. |
| **FR-06** | **Quản lý Kho, BOM & Phiếu nhập PO** | - Quản lý nguyên vật liệu (`Ingredient`) với `currentStock`, `safetyStock`, `costPrice`.<br>- Thiết lập định mức công thức món (`RecipeItem`) và định mức modifier (`ModifierRecipeItem`).<br>- Tự động trừ kho theo BOM khi đơn thanh toán, kiểm tra âm kho và ghi `InventoryLog` (`ORDER_USAGE`).<br>- Tạo và xác nhận phiếu nhập kho (`PurchaseOrder`: `DRAFT` → `COMPLETED`), tự động cộng tồn kho và ghi log `PURCHASE_RECEIPT`.<br>- Cảnh báo nguyên liệu dưới ngưỡng an toàn (`INV-04`). |
| **FR-07** | **Quản trị HQ & Báo cáo** | - Dashboard tổng hợp doanh thu, phân bổ theo kênh thanh toán (`QR`, `CASH`, `CARD`), Top 5 món bán chạy (lọc theo khoảng ngày `fromDate`, `toDate`, không giới hạn 200 đơn).<br>- Quản lý sản phẩm, danh mục, khu vực, bàn và nhân viên (cấp tài khoản, đổi mã PIN, gán Gmail, khóa/mở tài khoản). |

#### 2. Yêu cầu phi chức năng (Non-Functional Requirements)

| Mã | Nhóm yêu cầu | Tiêu chuẩn áp dụng |
| :--- | :--- | :--- |
| **NFR-01** | **Bảo mật & Chống SQL Injection** | - 100% truy vấn dùng Prisma 8 ORM parameterized queries, không ghép chuỗi SQL thô.<br>- Bật `ValidationPipe` toàn cục (`whitelist: true`, `forbidNonWhitelisted: true`) chặn dữ liệu rác.<br>- Mật khẩu băm bằng `bcryptjs` (10 salt rounds); xác thực WebSocket KDS qua JWT.<br>- Chuẩn hóa chữ ký đơn hàng chống double-submit trong 4 giây (`inFlightOrders` + `recentOrderCache`). |
| **NFR-02** | **Độ tin cậy & Tính toàn vẹn (ACID)** | - Các thao tác tạo đơn, tách đơn, chuyển bàn, nhập kho, chốt ca thực thi trong `prisma.transaction`.<br>- Xử lý hậu thanh toán qua Kafka đảm bảo **Idempotency** (kiểm tra `InventoryLog` theo `referenceId` trước khi trừ kho) và không mất sự kiện nhờ DLQ. |
| **NFR-03** | **Hiệu năng & Thời gian thực** | - Độ trễ truyền sự kiện WebSocket POS → KDS dưới `500ms`.<br>- Phản hồi HTTP thanh toán không bị chặn bởi tác vụ trừ kho/email nhờ Kafka và RabbitMQ.<br>- Graceful fallback cho cả Kafka và RabbitMQ giúp hệ thống khởi động ổn định ngay cả khi broker chưa khả dụng. |
| **NFR-04** | **Khả năng bảo trì & Tài liệu** | - Kiến trúc Modular Monolith của NestJS, phân tách rõ `Controller`, `Service`, `DTO`, `Gateway`, `Consumer`.<br>- Tích hợp Swagger OpenAPI tự động tại `/api/docs`. |

---

### 2.c. Chương 2: Phân tích và thiết kế hệ thống

#### i. Mô hình chức năng (Use Case)

```mermaid
flowchart LR
    Admin["Quản lý / Admin"]
    Cashier["Thu ngân (Cashier)"]
    Barista["Pha chế (Barista)"]
    SePay["Cổng SePay IPN"]

    subgraph System["Hệ thống The Coffee Lab POS & KDS"]
        UC1["UC01: Đăng nhập (Mật khẩu / PIN / OTP Gmail)"]
        UC2["UC02: Mở ca & Chốt ca Z-Report"]
        UC3["UC03: Tạo đơn, Ghi chú, Giảm giá & In K80"]
        UC4["UC04: Quản lý Bàn, Chuyển/Ghép & Tách đơn"]
        UC5["UC05: Thanh toán Tiền mặt / Thẻ / VietQR"]
        UC6["UC06: Xác nhận Webhook IPN & Trừ kho Kafka"]
        UC7["UC07: Nhận đơn & Điều phối KDS Real-time"]
        UC8["UC08: Quản lý Thực đơn, Công thức BOM"]
        UC9["UC09: Nhập kho PO & Xem Nhật ký kho"]
        UC10["UC10: Quản lý Nhân viên, PIN, Gmail & Báo cáo HQ"]
    end

    Cashier --> UC1
    Cashier --> UC2
    Cashier --> UC3
    Cashier --> UC4
    Cashier --> UC5

    Barista --> UC1
    Barista --> UC7

    Admin --> UC1
    Admin --> UC2
    Admin --> UC8
    Admin --> UC9
    Admin --> UC10

    SePay --> UC6
    UC5 --> UC6
```

**Bảng đặc tả một số Use Case trọng tâm:**

| Mã UC | Tên Use Case | Tác nhân | Luồng xử lý chính | Điều kiện tiên quyết |
| :--- | :--- | :--- | :--- | :--- |
| **UC01** | Đăng nhập OTP Gmail | Cashier, Barista, Admin | Nhập Gmail -> Hệ thống kiểm tra user & cooldown 30s -> Đẩy RabbitMQ gửi OTP 6 số (TTL 5p) -> Nhập OTP -> Xác thực và cấp JWT 24h | Tài khoản `ACTIVE` đã gán Gmail trong bảng `users` |
| **UC03** | Tạo đơn POS & Tính tiền thối | Cashier | Chọn món, modifier, ghi chú, giảm giá -> Chọn Tiền mặt/Thẻ/QR -> Nhập tiền khách đưa -> Tính tiền thối -> Lưu DB & đẩy KDS + Kafka -> In K80 | Đã đăng nhập và đang có `Shift` trạng thái `OPEN` |
| **UC04** | Tách đơn (Split Bill) | Cashier | Chọn bàn `OCCUPIED` -> Chọn đơn `PENDING` có >= 2 món -> Tick các món tách sang hóa đơn mới -> Cập nhật lại tổng tiền cả 2 đơn | Đơn gốc ở trạng thái `PENDING` |
| **UC07** | Điều phối KDS Real-time | Barista | Kết nối `/kds` bằng JWT -> Lọc trạm / Sắp xếp theo bàn cột dọc -> Bắt đầu pha (`PROCESSING`) -> Hoàn thành (`COMPLETED`) | Có JWT hợp lệ thuộc vai trò hợp lệ |
| **UC09** | Nhập kho theo phiếu (PO) | Admin, Manager | Tạo PO (`DRAFT`) với danh sách nguyên liệu & đơn giá -> Xác nhận nhận hàng (`POST /receive`) -> Cộng `currentStock` & ghi `InventoryLog` | Tài khoản có quyền `ADMIN` hoặc `MANAGER` |

---

#### ii. Các quy trình nghiệp vụ

##### 1. Quy trình Bán hàng & Thanh toán đa kênh (kèm Kafka)
1. Thu ngân mở ca làm việc (`OPEN`) với số tiền mặt đầu ca (`startingCash`).
2. Thu ngân chọn hình thức **Tại bàn** (chọn bàn trên sơ đồ) hoặc **Mang đi**, chọn món và các tùy biến (Size, Đường, Đá, Sữa), nhập ghi chú từng món/toàn đơn và áp dụng giảm giá (`%` hoặc `VNĐ`).
3. Hệ thống chống thao tác đúp cả ở giao diện (khóa nút checkout) và backend (`buildOrderFingerprint` cache 4 giây).
4. **Trường hợp Tiền mặt / Thẻ:** Thu ngân nhập tiền khách đưa (hỗ trợ nút nhanh 50k/100k/200k), hệ thống tính tiền thối, lưu đơn `PAID` và phát sự kiện `order.created` tới KDS + đẩy `pos.payment.completed` vào Kafka.
5. **Trường hợp VietQR SePay:** Hệ thống tạo đơn `PENDING`, gọi `POST /orders/:id/generate-qr` sinh ảnh VietQR động nội dung `DH<8-ký-tự>`. Khi khách chuyển khoản, SePay gọi Webhook IPN `POST /payments/sepay-webhook`, backend đối chiếu số tiền, cập nhật đơn `PAID`, giải phóng bàn nếu hết đơn `PENDING`, và đẩy event sang Kafka.
6. **Worker Kafka (`PaymentEventsConsumer`):** Nhận event `pos.payment.completed`, kiểm tra idempotency trong `inventory_logs`, thực hiện trừ kho BOM và bắn `order.paid` tới KDS/POS.

##### 2. Quy trình Pha chế KDS Real-time
1. Màn hình KDS xác thực JWT hợp lệ khi tải trang; nếu token quá 24h tự động chuyển về trang đăng nhập.
2. Kết nối Socket.IO `/kds` bằng JWT token, đồng bộ danh sách đơn đang hoạt động và lịch sử.
3. Khi có đơn mới từ POS, KDS phát chuông báo, hiển thị thẻ đơn theo trạm (`Hot Bar`, `Cold Bar`, `Bếp Bánh`) và sắp xếp theo 5 chế độ (trong đó chế độ **Theo bàn** gom các đơn cùng bàn theo cột dọc).
4. Barista bấm **Bắt đầu pha chế** (`PROCESSING`) -> **Đã hoàn thành** (`COMPLETED`), hệ thống đồng bộ real-time sang lịch sử KDS và POS.

##### 3. Quy trình Quản lý Kho BOM & Nhập kho theo phiếu (PO)
1. Admin/Manager khai báo danh mục nguyên liệu (`Ingredient`) cùng tồn kho an toàn (`safetyStock`).
2. Thiết lập công thức tiêu hao nguyên liệu cho từng món (`RecipeItem`) và từng modifier (`ModifierRecipeItem`).
3. Khi nhập hàng mới từ nhà cung cấp, Admin tạo Phiếu nhập kho (`DRAFT`), kiểm đếm và xác nhận nhận hàng (`COMPLETED`): hệ thống tự động cộng `currentStock`, cập nhật `costPrice` và lưu vết `PURCHASE_RECEIPT` vào `inventory_logs`.
4. Khi bán hàng, worker trừ kho theo BOM và ghi log `ORDER_USAGE`. Nếu tồn kho `currentStock <= safetyStock`, hệ thống phát cảnh báo trên Admin Dashboard.

##### 4. Quy trình Đăng nhập OTP Gmail kiểm soát qua RabbitMQ
1. Nhân viên chọn tab **OTP Gmail**, nhập email đã liên kết trong DB (ví dụ: `gmhuy2004@gmail.com`).
2. Backend kiểm tra tài khoản `ACTIVE` và kiểm tra `lastSentAt`: nếu chưa đủ **30 giây** từ lần gửi trước thì từ chối yêu cầu.
3. Sinh mã OTP 6 số ngẫu nhiên (`crypto.randomInt`), ghi đè bản ghi duy nhất theo `email` trong `email_otps` với `expiresAt = now + 5 phút` (đảm bảo **chỉ giữ lại OTP mới nhất**).
4. Đẩy job sang **RabbitMQ**: queue `auth.otp.send` để Nodemailer gửi Gmail từ `truongminhhuy2@dtu.edu.vn`, và queue `auth.otp.ttl` (`messageTtl = 300.000ms`) trỏ vào Dead-Letter Exchange `auth.otp.dlx` → `auth.otp.expired` để tự động dọn OTP khi hết hạn 5 phút.
5. Nhân viên nhập OTP 6 số để xác thực; hệ thống đối chiếu, xóa OTP đã dùng và cấp JWT Access Token 24h.

---

#### iii. Mô hình dữ liệu

##### 1. Mô hình quan hệ (E-R) Entity Relationship / Class Diagram

**a. Sơ đồ quan hệ thực thể đầy đủ 19 bảng (Full Entity-Relationship Diagram)**

```mermaid
erDiagram
    Role ||--o{ User : "1:N"
    User ||--o{ Shift : "1:N"
    User ||--o{ Order : "1:N"
    Category ||--o{ Category : "1:N parent"
    Category ||--o{ Product : "1:N"
    Product ||--o{ ProductOption : "1:N"
    ProductOption ||--o{ ProductOptionValue : "1:N"
    Area ||--o{ Table : "1:N"
    Table ||--o{ Order : "1:N"
    Shift ||--o{ Order : "1:N"
    Order ||--o{ OrderItem : "1:N"
    Product ||--o{ OrderItem : "1:N"
    OrderItem ||--o{ OrderItemModifier : "1:N"
    ProductOptionValue ||--o{ OrderItemModifier : "1:N"
    Product ||--o{ RecipeItem : "1:N"
    Ingredient ||--o{ RecipeItem : "1:N"
    ProductOptionValue ||--o{ ModifierRecipeItem : "1:N"
    Ingredient ||--o{ ModifierRecipeItem : "1:N"
    Ingredient ||--o{ InventoryLog : "1:N"
    PurchaseOrder ||--o{ PurchaseOrderItem : "1:N"
    Ingredient ||--o{ PurchaseOrderItem : "1:N"

    Role {
        uuid id PK
        string name UK
        json permissions
    }
    User {
        uuid id PK
        uuid role_id FK
        string username UK
        string email UK
        string password_hash
        varchar pos_pin
        enum status
        datetime created_at
        datetime updated_at
    }
    EmailOtp {
        uuid id PK
        string email UK
        string otp_code
        datetime expires_at
        datetime last_sent_at
        datetime created_at
    }
    Category {
        uuid id PK
        uuid parent_id FK
        string name
        int sort_order
    }
    Product {
        uuid id PK
        uuid category_id FK
        string name
        numeric base_price
        string image_url
        boolean is_active
    }
    ProductOption {
        uuid id PK
        uuid product_id FK
        string option_name
        boolean is_required
        int max_choices
    }
    ProductOptionValue {
        uuid id PK
        uuid option_id FK
        string value_name
        numeric price_adjustment
    }
    Area {
        uuid id PK
        string name
        int sort_order
    }
    Table {
        uuid id PK
        uuid area_id FK
        string table_number
        int capacity
        enum status
    }
    Shift {
        uuid id PK
        uuid cashier_id FK
        datetime start_time
        datetime end_time
        numeric starting_cash
        numeric actual_ending_cash
        enum status
    }
    Order {
        uuid id PK
        uuid cashier_id FK
        uuid shift_id FK
        uuid table_id FK
        enum order_type
        enum status
        enum payment_method
        numeric subtotal
        numeric discount_amount
        string discount_note
        numeric total_amount
        numeric cash_received
        numeric change_amount
        string note
        datetime created_at
        datetime updated_at
    }
    OrderItem {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        int quantity
        numeric unit_price
        numeric total_price
        string note
    }
    OrderItemModifier {
        uuid id PK
        uuid order_item_id FK
        uuid option_value_id FK
        numeric price_adjustment
    }
    Ingredient {
        uuid id PK
        string name UK
        string unit
        numeric current_stock
        numeric safety_stock
        numeric cost_price
        datetime created_at
        datetime updated_at
    }
    RecipeItem {
        uuid id PK
        uuid product_id FK
        uuid ingredient_id FK
        numeric quantity_required
    }
    ModifierRecipeItem {
        uuid id PK
        uuid option_value_id FK
        uuid ingredient_id FK
        numeric quantity_required
    }
    InventoryLog {
        uuid id PK
        uuid ingredient_id FK
        numeric change_amount
        numeric balance_after
        enum type
        uuid reference_id
        string reason
        datetime created_at
    }
    PurchaseOrder {
        uuid id PK
        string supplier
        numeric total_amount
        enum status
        datetime created_at
    }
    PurchaseOrderItem {
        uuid id PK
        uuid purchase_order_id FK
        uuid ingredient_id FK
        numeric quantity
        numeric unit_price
        numeric total_price
    }
```

**b. Sơ đồ Lớp (Domain Class Diagram)**

```mermaid
classDiagram
    class User {
        +Uuid id
        +String username
        +String email
        +String posPin
        +UserStatus status
        +login()
        +posLogin()
        +verifyEmailOtp()
    }
    class Role {
        +Uuid id
        +String name
        +Json permissions
    }
    class EmailOtp {
        +Uuid id
        +String email
        +String code
        +DateTime expiresAt
        +DateTime lastSentAt
        +isExpired() bool
        +canResendAfter30s() bool
    }
    class Shift {
        +Uuid id
        +Numeric startingCash
        +Numeric actualEndingCash
        +ShiftStatus status
        +openShift()
        +closeShift()
        +calcDiscrepancy() Numeric
    }
    class Order {
        +Uuid id
        +OrderType orderType
        +OrderStatus status
        +PaymentMethod paymentMethod
        +Numeric subtotal
        +Numeric discountAmount
        +Numeric totalAmount
        +Numeric cashReceived
        +Numeric changeAmount
        +String note
        +createOrder()
        +payOrder()
        +splitOrder()
        +cancelOrder()
    }
    class OrderItem {
        +Uuid id
        +Int quantity
        +Numeric unitPrice
        +Numeric totalPrice
        +String note
    }
    class Product {
        +Uuid id
        +String name
        +Numeric basePrice
        +String imageUrl
        +Boolean isActive
    }
    class Table {
        +Uuid id
        +String tableNumber
        +Int capacity
        +TableStatus status
        +transferTable()
    }
    class Ingredient {
        +Uuid id
        +String name
        +String unit
        +Numeric currentStock
        +Numeric safetyStock
        +Numeric costPrice
        +isSafetyAlert() bool
    }
    class PurchaseOrder {
        +Uuid id
        +String supplier
        +Numeric totalAmount
        +PurchaseOrderStatus status
        +createPO()
        +receivePO()
    }
    class InventoryLog {
        +Uuid id
        +Numeric changeAmount
        +Numeric balanceAfter
        +InventoryLogType type
        +Uuid referenceId
    }

    Role "1" --> "*" User : assigns
    User "1" ..> "0..1" EmailOtp : authenticates
    User "1" --> "*" Shift : manages
    User "1" --> "*" Order : creates
    Shift "1" --> "*" Order : groups
    Table "0..1" --> "*" Order : serves
    Order "1" *-- "1..*" OrderItem : contains
    Product "1" --> "*" OrderItem : references
    Product "1" --> "*" Ingredient : BOM RecipeItem
    Ingredient "1" --> "*" InventoryLog : audits
    PurchaseOrder "1" *-- "1..*" Ingredient : imports
```

**c. Sơ đồ Luồng Dữ Liệu (Data Flow Diagram — DFD Level 0 & Level 1)**

*Sơ đồ ngữ cảnh (DFD Level 0):*

```mermaid
flowchart LR
    Cashier["Thu ngân (POS)"]
    Barista["Pha chế (KDS)"]
    Admin["Quản trị (HQ Admin)"]
    SePay["Cổng SePay VietQR"]
    Gmail["Hệ thống Gmail SMTP"]

    Core(("0.0 Hệ thống POS & KDS The Coffee Lab"))

    Cashier -->|"Đơn hàng, Tiền mặt, Chuyển/Tách bàn"| Core
    Core -->|"Hóa đơn K80, Trạng thái bàn, Mã VietQR"| Cashier

    Barista -->|"Cập nhật chế biến (PROCESSING/COMPLETED)"| Core
    Core -->|"Đơn mới real-time, Ghi chú, SLA"| Barista

    Admin -->|"Menu, BOM, Phiếu nhập PO, Nhân viên/PIN/Gmail"| Core
    Core -->|"Báo cáo doanh thu HQ, Z-Report, Cảnh báo kho"| Admin

    SePay -->|"Webhook IPN biến động số dư"| Core
    Core -->|"Yêu cầu tạo ảnh QR động"| SePay

    Core -->|"Gửi OTP 6 số (truongminhhuy2)"| Gmail
    Gmail -->|"Chuyển OTP tới nhân viên (gmhuy2004)"| Cashier
```

*Sơ đồ phân rã luồng dữ liệu chi tiết (DFD Level 1):*

```mermaid
flowchart TD
    Staff["Nhân viên / Thu ngân / Barista / Admin"]
    SePay["Cổng SePay"]
    Gmail["Gmail SMTP"]

    P1(("1.0 Xác thực & RabbitMQ OTP"))
    P2(("2.0 Bán hàng POS & Quản lý Bàn"))
    P3(("3.0 Thanh toán & Kafka Pipeline"))
    P4(("4.0 Điều phối KDS WebSocket"))
    P5(("5.0 Kho BOM & Nhập kho PO"))
    P6(("6.0 Ca làm việc & Báo cáo HQ"))

    D1[("D1: users, roles, email_otps")]
    D2[("D2: products, options, tables")]
    D3[("D3: orders, order_items")]
    D4[("D4: ingredients, recipes, logs, po")]
    D5[("D5: shifts")]

    Staff -->|"Username/PIN/Gmail OTP"| P1
    P1 <--> D1
    P1 -->|"Queue auth.otp.send + ttl 5m"| Gmail
    P1 -->|"JWT Token 24h"| Staff

    Staff -->|"Chọn món, modifier, tách/chuyển bàn"| P2
    P2 <--> D2
    P2 -->|"Ghi đơn PENDING/PAID"| D3
    P2 -->|"order.created"| P4

    Staff -->|"Thanh toán Cash/Card/QR"| P3
    SePay -->|"IPN Webhook"| P3
    P3 <--> D3
    P3 -->|"Kafka pos.payment.completed"| P5
    P3 -->|"order.paid"| P4

    P4 <--> D3
    P4 -->|"Real-time tickets & Lịch sử"| Staff

    P5 <--> D4
    Staff -->|"Tạo & Nhận phiếu nhập PO"| P5

    Staff -->|"Mở/Chốt ca & Xem báo cáo"| P6
    P6 <--> D5
    P6 -->|"Analytics & Z-Report"| Staff
```

##### 2. Cấu trúc dữ liệu (Data Dictionary theo `prisma/contract.prisma`)

| Bảng (`@@map`) | Cột chính | Kiểu dữ liệu & Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| **`roles`** | `id`, `name`, `permissions` | `Uuid` PK, `String` Unique, `Json` | Lưu vai trò (`ADMIN`, `MANAGER`, `CASHIER`, `BARISTA`) và quyền |
| **`users`** | `id`, `role_id`, `username`, `email`, `password_hash`, `pos_pin`, `status`, `created_at`, `updated_at` | `Uuid` PK, `role_id` FK, `username` Unique, `email` Nullable Unique, `VarChar(6)` PIN, `UserStatus` (`ACTIVE`/`INACTIVE`) | Tài khoản nhân viên, mã PIN POS và Gmail nhận OTP |
| **`email_otps`** | `id`, `email`, `otp_code`, `expires_at`, `last_sent_at`, `created_at` | `Uuid` PK, `email` Unique, `String`, `DateTime` | Lưu OTP mới nhất của mỗi Gmail kèm hạn 5 phút và mốc chống spam 30s |
| **`categories`** | `id`, `parent_id`, `name`, `sort_order` | `Uuid` PK, `parent_id` Self-FK, `Int` | Danh mục món ăn/đồ uống phân cấp |
| **`products`** | `id`, `category_id`, `name`, `base_price`, `image_url`, `is_active` | `Uuid` PK, `category_id` FK, `Numeric(10,2)`, `String?`, `Boolean` | Thực đơn sản phẩm, giá gốc và URL hình ảnh |
| **`product_options`** | `id`, `product_id`, `option_name`, `is_required`, `max_choices` | `Uuid` PK, `product_id` FK (Cascade) | Nhóm tùy chọn (Size, Đá, Đường, Topping) |
| **`product_option_values`** | `id`, `option_id`, `value_name`, `price_adjustment` | `Uuid` PK, `option_id` FK (Cascade), `Numeric(10,2)` | Giá trị tùy biến và phụ thu giá |
| **`areas`** | `id`, `name`, `sort_order` | `Uuid` PK, `String`, `Int` | Khu vực quán (Tầng trệt, Sân vườn...) |
| **`tables`** | `id`, `area_id`, `table_number`, `capacity`, `status` | `Uuid` PK, `Unique(area_id, table_number)`, `TableStatus` (`EMPTY`/`OCCUPIED`/`RESERVED`) | Bàn phục vụ tại chỗ |
| **`shifts`** | `id`, `cashier_id`, `start_time`, `end_time`, `starting_cash`, `actual_ending_cash`, `status` | `Uuid` PK, `cashier_id` FK, `Numeric(10,2)`, `ShiftStatus` (`OPEN`/`CLOSED`) | Ca làm việc và dữ liệu đối soát két tiền |
| **`orders`** | `id`, `cashier_id`, `shift_id`, `table_id`, `order_type`, `status`, `payment_method`, `subtotal`, `discount_amount`, `discount_note`, `total_amount`, `cash_received`, `change_amount`, `note`, `created_at`, `updated_at` | `Uuid` PK, FKs tới `users`/`shifts`/`tables`, `OrderStatus` (`PENDING`/`PAID`/`PROCESSING`/`COMPLETED`/`CANCELLED`), `PaymentMethod` (`CASH`/`QR`/`CARD`), `Numeric(10,2)` | Đơn hàng tổng hợp đầy đủ chiết khấu, tiền thối và ghi chú |
| **`order_items`** | `id`, `order_id`, `product_id`, `quantity`, `unit_price`, `total_price`, `note` | `Uuid` PK, `order_id` FK (Cascade), `Int`, `Numeric(10,2)`, `String?` | Chi tiết từng món trong hóa đơn và ghi chú riêng |
| **`order_item_modifiers`** | `id`, `order_item_id`, `option_value_id`, `price_adjustment` | `Uuid` PK, FKs | Các tùy chọn đi kèm từng món |
| **`ingredients`** | `id`, `name`, `unit`, `current_stock`, `safety_stock`, `cost_price`, `updated_at` | `Uuid` PK, `name` Unique, `Numeric(10,2)` | Nguyên vật liệu tồn kho và ngưỡng cảnh báo |
| **`recipe_items`** | `id`, `product_id`, `ingredient_id`, `quantity_required` | `Uuid` PK, `Unique(product_id, ingredient_id)` | Công thức BOM chuẩn cho 1 đơn vị món |
| **`modifier_recipe_items`** | `id`, `option_value_id`, `ingredient_id`, `quantity_required` | `Uuid` PK, `Unique(option_value_id, ingredient_id)` | Định mức nguyên liệu cộng thêm theo modifier |
| **`inventory_logs`** | `id`, `ingredient_id`, `change_amount`, `balance_after`, `type`, `reference_id`, `reason`, `created_at` | `Uuid` PK, `InventoryLogType` (`ORDER_USAGE`/`PURCHASE_RECEIPT`/`WASTE`/`ADJUSTMENT`) | Nhật ký kiểm toán mọi biến động kho |
| **`purchase_orders`** | `id`, `supplier`, `total_amount`, `status`, `created_at` | `Uuid` PK, `PurchaseOrderStatus` (`DRAFT`/`COMPLETED`/`CANCELLED`) | Phiếu nhập kho từ nhà cung cấp |
| **`purchase_order_items`** | `id`, `purchase_order_id`, `ingredient_id`, `quantity`, `unit_price`, `total_price` | `Uuid` PK, `Numeric(10,2)` | Chi tiết nguyên liệu nhập theo phiếu PO |

---

#### iv. Thiết kế các thuật toán, kiến trúc hệ thống và Sequence Diagram

##### 1. Kiến trúc hệ thống tổng thể (System Architecture)

```mermaid
flowchart TD
    subgraph Clients["Tầng Giao diện (Web Clients)"]
        POS["POS Quầy Thu Ngân (/pos.html)"]
        KDS["KDS Pha Chế (/kds.html)"]
        Admin["HQ Admin Dashboard (/admin.html)"]
        Login["Đăng nhập (/login.html)"]
    end

    subgraph Backend["Tầng Ứng dụng (NestJS 12 Modular Monolith)"]
        API["REST Controllers + ValidationPipe + JWT/Roles Guard"]
        GW["KdsGateway (/kds Socket.IO + JWT Auth)"]
        AuthSvc["AuthService + MailService"]
        OrderSvc["OrdersService + PaymentsService"]
        InvSvc["InventoryService + ShiftsService"]
    end

    subgraph Brokers["Message Brokers & Event Bus"]
        Kafka["KafkaService (Topic: pos.payment.completed + DLQ)"]
        Rabbit["RabbitMqService (Queues: auth.otp.send + auth.otp.ttl 5m -> DLX)"]
    end

    subgraph Infra["Hạ tầng Lưu trữ & Dịch vụ ngoài"]
        PG["Supabase PostgreSQL (Prisma 8 ORM)"]
        Gmail["Gmail SMTP (truongminhhuy2@dtu.edu.vn)"]
        SePay["SePay VietQR & IPN Webhook"]
    end

    POS -->|HTTP REST| API
    Admin -->|HTTP REST| API
    Login -->|HTTP REST| API
    KDS <-->|WebSocket JWT| GW
    POS <-->|WebSocket JWT| GW
    SePay -->|IPN Webhook| API

    API --> AuthSvc
    API --> OrderSvc
    API --> InvSvc

    OrderSvc -->|Publish| Kafka
    Kafka -->|Consume + Retry 3x| InvSvc
    Kafka -->|Emit order.paid| GW

    AuthSvc -->|Publish 5m TTL| Rabbit
    Rabbit -->|Send OTP| Gmail
    Rabbit -->|Cleanup expired| AuthSvc

    AuthSvc --> PG
    OrderSvc --> PG
    InvSvc --> PG
```

##### 2. Thiết kế các thuật toán quan trọng

**a. Thuật toán tính giá động, chiết khấu và chống double-submit (`OrdersService.createOrder`)**
1. Xây dựng chữ ký đơn hàng (`fingerprint`) gồm: `cashierId`, `shiftId`, `tableId`, `orderType`, `paymentMethod` và danh sách `(productId, quantity, sortedModifiers)`.
2. Kiểm tra `recentOrderCache` (TTL `4000ms`) và `inFlightOrders`: nếu trùng yêu cầu đang chạy hoặc vừa tạo trong 4 giây, trả về ngay kết quả cũ (ngăn lỗi thu ngân chạm đúp nhảy 2 đơn).
3. Trong `prisma.transaction`: xác nhận `Shift.status === 'OPEN'`, khóa/chuyển trạng thái `Table -> OCCUPIED` nếu là `DINE_IN`.
4. Với mỗi món trong `dto.items`, truy vấn `Product` + `ProductOptionValue` từ DB để tránh giả mạo giá từ client: kiểm tra `isRequired` (tự gán giá trị mặc định phụ thu `0đ` nếu client bỏ sót) và `maxChoices`, tính `unitPrice = basePrice + sum(priceAdjustment)`.
5. Tính `subtotal`, khấu trừ `discountAmount`, tính `totalAmount = subtotal - discountAmount` và `changeAmount = cashReceived - totalAmount`.
6. Lưu `Order`, `OrderItem`, `OrderItemModifier` và phát WebSocket `order.created` tới KDS.

**b. Thuật toán xử lý thanh toán bất đồng bộ & chịu lỗi bằng Kafka (`KafkaService` & `PaymentEventsConsumer`)**
1. Tách thanh toán làm 2 pha:
   - **Pha đồng bộ (Fast Commit):** Cập nhật `Order.status = PAID`, lưu `paymentMethod`, `cashReceived`, `changeAmount`, kiểm tra nếu bàn không còn đơn `PENDING` khác thì chuyển `Table.status = EMPTY`. Trả HTTP `200/201` ngay lập tức.
   - **Pha bất đồng bộ (Kafka Pipeline):** Publish message `{ orderId, paymentMethod, status, paidAt, source }` vào topic `pos.payment.completed`.
2. Consumer `PaymentEventsConsumer` thực thi:
   - **Idempotency Guard:** Truy vấn `InventoryLog` với `{ referenceId: orderId, type: 'ORDER_USAGE' }`. Nếu đã tồn tại thì bỏ qua, đảm bảo không bao giờ trừ kho 2 lần khi retry/replay.
   - Chạy `deductInventoryForOrder(orderId, tx)` (tổng hợp nhu cầu từ `RecipeItem` và `ModifierRecipeItem`, kiểm tra `totalRequired <= currentStock` để bảo vệ ACID, cập nhật `Ingredient` và ghi log).
   - Phát sự kiện WebSocket `order.paid` xuống KDS & POS.
3. Nếu xử lý thất bại, `dispatchWithRetry` thử lại tối đa 3 lần (backoff `300ms * attempt`); nếu vẫn lỗi sẽ đẩy sang Dead-Letter Topic `pos.payment.completed.dlq`. Khi `KAFKA_BROKERS` chưa cấu hình, `KafkaService` dùng `setImmediate` làm Event Bus dự phòng không chặn luồng HTTP.

**c. Thuật toán kiểm soát OTP Gmail bằng RabbitMQ (`AuthService` & `RabbitMqService`)**
1. **Chống spam 30 giây:** So sánh `now - existing.lastSentAt`; nếu `< 30.000ms` trả lỗi kèm số giây cần chờ còn lại.
2. **Chỉ giữ OTP mới nhất:** Bảng `email_otps` đặt ràng buộc `UNIQUE(email)`. Mỗi lần gửi/gửi lại đều ghi đè trực tiếp `code`, `expiresAt = now + 5 phút`, `lastSentAt = now` -> mã OTP cũ lập tức hết hiệu lực.
3. **Kiểm soát TTL 5 phút qua RabbitMQ DLX:** Publish message vào `auth.otp.ttl` (`x-message-ttl: 300000`) liên kết tới `auth.otp.dlx` -> `auth.otp.expired`. Sau 5 phút, consumer nhận sự kiện hết hạn và kiểm tra điều kiện `current.code === payload.code` trước khi xóa bản ghi (tránh trường hợp sự kiện hết hạn của OTP cũ xóa nhầm OTP mới vừa gửi lại).

**d. Thuật toán sắp xếp và gom nhóm cột KDS (`public/kds.html`)**
- Hỗ trợ 5 chế độ: `OLDEST` (chờ lâu nhất lên đầu), `NEWEST`, `TABLE` (gom các đơn cùng bàn thành 1 cột dọc qua `renderGroupedTableColumns`), `PROCESSING_FIRST`, `MOST_ITEMS` (tổng số lượng ly).
- Với chế độ `TABLE`, hệ thống trích xuất số bàn bằng regex và gom vào `Map` theo khóa `table:<tableNumber>` hoặc `takeaway`, hiển thị thành từng cột dọc cuộn ngang giúp Barista pha gộp các món cùng bàn dễ dàng.

---

##### 3. Sequence Diagrams cho những tính năng quan trọng

**Sequence 1: Tạo đơn & Thanh toán (Tiền mặt / VietQR SePay) qua Kafka**

```mermaid
sequenceDiagram
    actor Cashier as Thu ngân (POS)
    participant OrderCtrl as OrdersController / Service
    participant DB as PostgreSQL (Supabase)
    participant SePay as SePay VietQR / IPN
    participant Kafka as Kafka (pos.payment.completed)
    participant Worker as PaymentEventsConsumer
    participant KDS as KdsGateway & Barista

    Cashier->>OrderCtrl: POST /orders (items, discount, cashReceived, note)
    OrderCtrl->>OrderCtrl: Kiem tra fingerprint (chong double-submit 4s)
    OrderCtrl->>DB: Transaction: Check Shift, Lock Table, Calc Prices, Save Order
    DB-->>OrderCtrl: Order saved
    OrderCtrl->>KDS: emit order.created (kem item/order note)

    alt Thanh toan Tien mat / The ngay
        OrderCtrl->>Kafka: publish pos.payment.completed
        OrderCtrl-->>Cashier: 201 Created (kem cashReceived, changeAmount)
    else Thanh toan VietQR SePay
        OrderCtrl-->>Cashier: 201 Created (PENDING)
        Cashier->>SePay: POST /orders/:id/generate-qr -> Hien thi VietQR
        SePay->>OrderCtrl: POST /payments/sepay-webhook (IPN)
        OrderCtrl->>DB: Transaction: Update Order=PAID, Release Table
        OrderCtrl->>Kafka: publish pos.payment.completed
        OrderCtrl-->>SePay: 200 OK
    end

    Kafka->>Worker: Consume message (Retry 3x / DLQ)
    Worker->>DB: Check Idempotency Log -> Deduct BOM Inventory (ACID)
    Worker->>KDS: emit order.paid -> Cap nhat POS & KDS
```

**Sequence 2: Đăng nhập OTP Gmail kiểm soát bằng RabbitMQ**

```mermaid
sequenceDiagram
    actor Staff as Nhân viên (Login UI)
    participant Auth as AuthController / Service
    participant DB as PostgreSQL (users, email_otps)
    participant RMQ as RabbitMQ (send + ttl 5m -> dlx)
    participant Gmail as Gmail SMTP (truongminhhuy2)

    Staff->>Auth: POST /auth/otp/request { email: gmhuy2004@gmail.com }
    Auth->>DB: Check User by email & ACTIVE
    Auth->>DB: Check email_otps.lastSentAt
    alt Chua du 30 giay
        Auth-->>Staff: 400 Bad Request ("Vui long doi Xs")
    else Hop le (>= 30s)
        Auth->>DB: Upsert email_otps (ghi de OTP moi nhat, expiresAt = +5p)
        Auth->>RMQ: Publish auth.otp.send & auth.otp.ttl (TTL 300s)
        Auth-->>Staff: 200 OK (Dem nguoc 30s gui lai, hieu luc 5p)
        RMQ->>Gmail: Consumer gui email OTP 6 so
    end

    alt Sau 5 phut khong xac thuc
        RMQ->>Auth: Dead-letter auth.otp.expired
        Auth->>DB: Xoa EmailOtp neu code trung khop
    else Nhan vien nhap OTP trong 5 phut
        Staff->>Auth: POST /auth/otp/verify { email, otp }
        Auth->>DB: Kiem tra code == newest & expiresAt >= now
        Auth->>DB: Delete EmailOtp (dung 1 lan)
        Auth-->>Staff: 200 OK + JWT Access Token (24h)
    end
```

**Sequence 3: Điều phối KDS Real-time & Xác thực JWT WebSocket**

```mermaid
sequenceDiagram
    actor Barista as Barista (kds.html)
    participant Auth as Login / JWT Check
    participant GW as KdsGateway (/kds)
    participant DB as PostgreSQL

    Barista->>Auth: Kiem tra localStorage auth_token (exp < 24h)
    alt Thieu hoac het han token
        Auth-->>Barista: Redirect /login.html?redirect=/kds.html
    else Token hop le
        Barista->>GW: Socket connect { auth: { token } }
        GW->>GW: jwtService.verifyAsync(token)
        alt Token sai / het han
            GW-->>Barista: emit auth_error & disconnect -> Redirect Login
        else Xac thuc thanh cong
            Barista->>GW: emit order.update-status (PROCESSING / COMPLETED)
            GW->>GW: Check Role (BARISTA/CASHIER/MANAGER/ADMIN)
            GW->>DB: Update Order status
            GW-->>Barista: Broadcast order.status-updated
        end
    end
```

**Sequence 4: Tách đơn hàng (Split Bill)**

```mermaid
sequenceDiagram
    actor Cashier as Thu ngân (pos.html)
    participant Ctrl as OrdersController
    participant Svc as OrdersService
    participant DB as PostgreSQL

    Cashier->>Ctrl: POST /orders/:id/split { itemIds: [...] }
    Ctrl->>Svc: splitOrder(orderId, itemIds)
    Svc->>DB: Begin Transaction
    Svc->>DB: Check Order.status === PENDING & >= 1 item con lai
    Svc->>DB: Create new Order (PENDING, cung ban/ca)
    Svc->>DB: Move selected OrderItems -> newOrderId
    Svc->>DB: Recalculate subtotal & totalAmount cho ca 2 don
    DB-->>Svc: Commit Transaction
    Svc-->>Cashier: 200 OK (originalOrderTotal, newOrderId, newOrderTotal)
```

---

#### v. Thiết kế giao diện

Hệ thống áp dụng ngôn ngữ thiết kế **Warm Flat Craft & High-Contrast Operations** (phông chữ *Plus Jakarta Sans* cho giao diện chung và *JetBrains Mono* cho số liệu thời gian/tiền tệ):

| Màn hình | Tệp giao diện | Phong cách & Bố cục chính |
| :--- | :--- | :--- |
| **Portal Điều hướng** | [index.html](file:///e:/CMU-SE-100/public/index.html) | Nền sáng ấm `#FAF8F5`, viền phẳng `#E6E1D8`, gồm 3 thẻ điều hướng trực tiếp tới POS, KDS, Admin và liên kết Swagger API Docs. |
| **Đăng nhập Đa phương thức** | [login.html](file:///e:/CMU-SE-100/public/login.html) | Card trung tâm 3 tab chuyển đổi nhanh: **Mật khẩu**, **Mã PIN POS** (bàn phím số cảm ứng), **OTP Gmail** (nút gửi kèm bộ đếm 30s và bộ đếm hiệu lực 5 phút). |
| **POS Thu ngân** | [pos.html](file:///e:/CMU-SE-100/public/pos.html) | Bố cục 2 cột: bên trái chuyển đổi *Thực đơn* / *Sơ đồ bàn* (chuyển/ghép bàn, tách đơn); bên phải là *Giỏ hàng* có chọn Tại bàn/Mang đi, ghi chú từng món, giảm giá `%`/`₫`, ghi chú đơn hàng, nút thanh toán Tiền mặt (modal tính tiền thối), Quét QR SePay và Quẹt thẻ; kèm mẫu **Hóa đơn K80** và banner **Offline Draft**. |
| **KDS Pha chế** | [kds.html](file:///e:/CMU-SE-100/public/kds.html) | Giao diện Dark Mode tương phản cao (`#0C0C0B` / `#141413`) giảm mỏi mắt cho quầy bar; thanh trạng thái Real-time/Hết phiên, tab Đang Chế Biến/Lịch Sử, bộ lọc trạm, 5 chế độ sắp xếp (bao gồm cột dọc theo bàn), thanh cảnh báo SLA theo phút và nút thao tác 1 chạm. |
| **HQ Admin Dashboard** | [admin.html](file:///e:/CMU-SE-100/public/admin.html) | Sidebar Espresso tối (`#1C1917`) gồm 8 phân hệ: *Báo Cáo Doanh Thu* (biểu đồ Chart.js), *Quản Lý Món & Menu* (có URL ảnh), *Kho & Định Mức BOM*, *Khu Vực & Bàn*, *Lịch Sử Đơn Hàng*, *Phiếu Nhập & Nhật Ký Kho*, *Chốt Ca & Z-Report*, *Nhân Viên & PIN/Gmail*. |

---

### 2.d. Chương 3: Xây dựng hệ thống

#### i. Task List

| STT | Giai đoạn / Phân hệ | Công việc cụ thể (Task) | Thành phần / File chính | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **Khởi tạo & Kiến trúc** | Thiết lập NestJS 12 ESM, ValidationPipe, Global Filter/Interceptor, Swagger OpenAPI | [main.ts](file:///e:/CMU-SE-100/src/main.ts), [app.module.ts](file:///e:/CMU-SE-100/src/app.module.ts) | Hoàn thành |
| 2 | **Cơ sở dữ liệu (Prisma 8)** | Thiết kế `contract.prisma` (19 models), emit `contract.json`/`contract.d.ts`, migrate lên Supabase PostgreSQL | [contract.prisma](file:///e:/CMU-SE-100/prisma/contract.prisma), [prisma.service.ts](file:///e:/CMU-SE-100/src/common/prisma/prisma.service.ts) | Hoàn thành |
| 3 | **Auth, RBAC & OTP Gmail** | Đăng nhập Password/PIN, JWT 24h & auto re-login khi hết hạn; tích hợp RabbitMQ TTL 5p + cooldown 30s + Nodemailer gửi từ `truongminhhuy2@dtu.edu.vn` tới `gmhuy2004@gmail.com`; CRUD nhân viên | [auth.service.ts](file:///e:/CMU-SE-100/src/modules/auth/auth.service.ts), [mail.service.ts](file:///e:/CMU-SE-100/src/modules/auth/mail.service.ts), [rabbitmq.service.ts](file:///e:/CMU-SE-100/src/common/rabbitmq/rabbitmq.service.ts) | Hoàn thành |
| 4 | **Menu, Khu vực & Bàn** | CRUD Danh mục, Sản phẩm (kèm `imageUrl`), Modifiers; CRUD Khu vực, Bàn & Chuyển/Ghép bàn transactional | [products.service.ts](file:///e:/CMU-SE-100/src/modules/products/products.service.ts), [tables.controller.ts](file:///e:/CMU-SE-100/src/modules/tables/tables.controller.ts) | Hoàn thành |
| 5 | **Orders & POS** | Tạo đơn transactional chống double-submit, giảm giá, ghi chú món/đơn, tiền khách đưa & tiền thối, tách đơn (Split Bill), tối ưu `getOrderAnalytics()` | [orders.service.ts](file:///e:/CMU-SE-100/src/modules/orders/orders.service.ts), [orders.controller.ts](file:///e:/CMU-SE-100/src/modules/orders/orders.controller.ts) | Hoàn thành |
| 6 | **Thanh toán SePay & Kafka** | Tạo mã VietQR động, xử lý SePay Webhook IPN; tách luồng hậu thanh toán qua Kafka (`pos.payment.completed`, retry 3x + DLQ, idempotency trừ kho) | [payments.service.ts](file:///e:/CMU-SE-100/src/modules/payments/payments.service.ts), [kafka.service.ts](file:///e:/CMU-SE-100/src/common/kafka/kafka.service.ts), [payment-events.consumer.ts](file:///e:/CMU-SE-100/src/modules/payments/payment-events.consumer.ts) | Hoàn thành |
| 7 | **KDS WebSocket Real-time** | Gateway `/kds` xác thực JWT & phân quyền; 5 chế độ sắp xếp, gom cột dọc theo bàn, phân trạm, cảnh báo SLA, âm thanh & tab lịch sử | [kds.gateway.ts](file:///e:/CMU-SE-100/src/modules/kds/kds.gateway.ts), [kds.html](file:///e:/CMU-SE-100/public/kds.html) | Hoàn thành |
| 8 | **Kho BOM, PO & Ca làm việc** | Định mức BOM (`RecipeItem`, `ModifierRecipeItem`), trừ kho tự động, phiếu nhập kho PO (`DRAFT` -> `COMPLETED`), lịch sử `InventoryLog`, mở/chốt ca Z-Report | [inventory.service.ts](file:///e:/CMU-SE-100/src/modules/inventory/inventory.service.ts), [shifts.controller.ts](file:///e:/CMU-SE-100/src/modules/shifts/shifts.controller.ts) | Hoàn thành |
| 9 | **Giao diện Web (UI/UX)** | Thiết kế & hoàn thiện 5 trang web Responsive, hóa đơn K80, hỗ trợ Offline Draft giỏ hàng trên POS | [index.html](file:///e:/CMU-SE-100/public/index.html), [login.html](file:///e:/CMU-SE-100/public/login.html), [pos.html](file:///e:/CMU-SE-100/public/pos.html), [admin.html](file:///e:/CMU-SE-100/public/admin.html) | Hoàn thành |
| 10 | **Đóng gói & Triển khai** | Cấu hình Docker, Docker Compose (Kafka + RabbitMQ), tối ưu `.dockerignore` và triển khai production trên Railway | [Dockerfile](file:///e:/CMU-SE-100/Dockerfile), [docker-compose.yml](file:///e:/CMU-SE-100/docker-compose.yml), [railway.json](file:///e:/CMU-SE-100/railway.json) | Hoàn thành |

