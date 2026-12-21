# Spike: MySQL 8.4 → PostgreSQL 17 (và kiểm tra nhanh YugabyteDB)

> **Kết quả:** đã port thật theo [ADR-0004](../adr/0004-postgresql.md). Các script codemod của spike đã áp dụng xong và không còn trong repo; báo cáo này giữ làm hồ sơ quyết định.

- Ngày: 2026-12-21
- Nhánh: `spike/postgresql` (worktree `.claude/worktrees/pg-spike`), gốc `6bf109b` + snapshot M1a (staged, chưa commit)
- Phạm vi: `apps/api` (migration 0001–0007, seed, toàn bộ repository V2, test). Không đụng AI service, infra, docs.

## 1. Kết quả

| Hạng mục | Kết quả |
|---|---|
| Migration 0001–0007 trên PG 17 | Chạy lần đầu: 56 bảng, 117 FK, khớp MySQL |
| Seed chạy 2 lần (idempotent) | OK: 6 roles, 37 permissions, 37 role_permissions, 1 account |
| Cùng schema + seed trên YugabyteDB 2026.1 (PG 15) | OK, không sửa gì; DDL mất ~2 phút (PG: vài giây) |
| `tsc` (tsconfig + strict) | 0 lỗi |
| Test API trên PG | **902 pass, 22 fail, 4 skip / 928, không còn lỗi nào ở code ứng dụng** (lượt đầu: 778 pass / 116 fail) |

Các luồng rủi ro nhất đã pass trên PG: checkout online-pickup, voucher claim (kể cả quota tranh chấp), inventory reservation/consume, transfer approval/reservation, stock request, paid-hold lifecycle, VNPAY attempt, outbox publisher, identity/auth HTTP.

## 2. Lỗi còn lại — đều nằm trong test, không phải code ứng dụng

| Nhóm | Số test | Nguyên nhân | Cách sửa |
|---|---|---|---|
| Kiểm ràng buộc trong 1 transaction (Commerce, Communication, Fulfillment, Inventory) | 9 | Test gọi nhiều câu `rejects` liên tiếp trong cùng một transaction; PG huỷ transaction sau lỗi đầu tiên | Bọc mỗi câu trong savepoint (helper dùng chung) |
| Introspection schema (FullSchema, FullPersistence, Seed) | 7 | Đọc `information_schema` theo kiểu MySQL (`GROUP_CONCAT`, `REFERENCED_TABLE_NAME`, tên kiểu `VARCHAR`), `DATE_FORMAT`, `COUNT` trả chuỗi | Viết lại truy vấn theo catalog PG |
| Unit test migration (6 file) | 6 | Parse text DDL MySQL bằng regex | Viết lại cho DDL PG |

Không có test nào về nghiệp vụ (checkout, voucher, kho, thanh toán, auth) còn lỗi.

## 3. Những gì phải sửa (và đã sửa) trong code ứng dụng

Phần lớn làm bằng codemod của spike (đã áp dụng và xoá khỏi repo):

| Script | Việc |
|---|---|
| `mysql-ddl-to-pg.mjs`, `port-migrations.mjs` | DDL: AUTO_INCREMENT→IDENTITY, ENUM→CHECK (42), TIMESTAMP→TIMESTAMPTZ, JSON→JSONB, thêm 10 index cho FK |
| `port-sql.mjs` | SQL trong chuỗi TS: backtick, `UTC_TIMESTAMP`→`statement_timestamp()` (834), INTERVAL, alias camelCase phải quote (654), mã lỗi MySQL→SQLSTATE… 110 file |
| `manual-fixes.mjs` | 17 nhóm sửa tay, liệt kê bên dưới |
| `test-fixes.mjs` | SQL MySQL trong fixture test |

Các sửa tay đáng chú ý (đây là chỗ codemod không làm được):

1. **Upsert**: `ON DUPLICATE KEY` / `INSERT IGNORE` → `ON CONFLICT (...)` (seed + 6 repository).
2. **Lấy id vừa insert**: `insertId` của mysql2 → `INSERT … RETURNING id` + helper `insertedId()` (8 repository, 11 helper test); `LAST_INSERT_ID()` → `lastval()`.
3. **Savepoint**: PG huỷ cả transaction khi có lỗi. 3 chỗ bắt `23505` bên trong transaction do caller sở hữu (inventory-reservation reserve/consume, transfer-reservation) phải chạy trong savepoint.
4. **Boolean tính toán**: mysql2 trả `0/1`, pg trả `true/false` (voucher `inWindow`, VNPAY `unexpired`). Đây là nguyên nhân `voucher_not_eligible`.
5. **`FOR UPDATE` với `COUNT(*)`**: PG cấm; chuyển sang khoá trong subquery rồi đếm (voucher quota).
6. **Alias trong `HAVING`**: PG không cho dùng alias của SELECT (voucher directory).
7. **Tên constraint khi vi phạm unique**: mysql2 đặt ở `error.fields`, pg ở `error.parent.constraint` → helper `violatedUniqueConstraint()` (đăng ký khách, link employee). Thiếu chỗ này thì đăng ký trùng email trả 503 thay vì 409.
8. **`EXTRACT(EPOCH)`** trả NUMERIC có phần thập phân → cast BIGINT khi so sánh idempotency.
9. **Collation không phân biệt hoa/thường**: MySQL `utf8mb4_unicode_ci` khiến `WHERE code = ?` khớp không phân biệt hoa thường; checkout upper-case mã voucher và dựa vào điều này. Spike dùng `upper(code) = upper(?)`.
10. `transaction-retry` thêm `40001` (serialization failure).

Code nền đã chặt sẵn (mọi `COUNT` đều bọc `Number()` + `isSafeInteger`, mọi check-then-insert đều có khoá cha hoặc unique backstop), nên tổng sửa tay chỉ khoảng 60 file `src` (+458/−429 dòng, phần lớn là codemod).

## 4. Thay đổi ngữ nghĩa cần quyết định trước khi port thật

1. **39 unique trên cột text** đang case/accent-insensitive nhờ collation MySQL (email, username, code, slug…). Trên PG chúng thành phân biệt hoa/thường. Phải chọn một trong các cách: chuẩn hoá khi ghi (lower/upper) + unique trên biểu thức, hoặc ICU nondeterministic collation. Email đã được lower-case ở app; voucher code và các code khác thì chưa.
2. **Tranh chấp đồng thời**: MySQL dùng gap lock nên request thứ 2 *chờ*; PG READ COMMITTED không có gap lock nên request thứ 2 nhận `23505` → trả `idempotency_conflict`. Kết quả cuối vẫn đúng (test tranh chấp pass), nhưng thông báo lỗi cho client có thể khác.
3. **Transaction bị huỷ khi lỗi**: mọi chỗ "thử insert, bắt lỗi, làm tiếp" trong transaction phải có savepoint. Đã rà 12 handler `23505`: 9 an toàn, 3 đã sửa.
4. `now()` trong PG là thời điểm bắt đầu transaction → đã dùng `statement_timestamp()` để giữ ngữ nghĩa `UTC_TIMESTAMP()`.

## 5. Bug có sẵn phát hiện được (độc lập với Postgres)

- **Checksum DBML hỏng trên Windows**: target guard băm byte thô của `target-schema.dbml`, mà checkout `autocrlf=true` biến file thành CRLF → `V2_SCHEMA_CHECKSUM_MISMATCH`. Nên băm sau khi chuẩn hoá LF (giống migration manifest).
- **`CAST(x AS CHAR)`** trên PG là `char(1)` và cắt im lặng; trên MySQL hợp lệ. Không gây lỗi hiện tại, nhưng là bẫy khi port.

## 6. YugabyteDB

- Schema + seed chạy nguyên vẹn (56 bảng, 117 FK), cần flag `yb_enable_read_committed_isolation=true`.
- DDL chậm (~2 phút cho 7 migration), và transactional DDL vẫn là technical preview → migration thất bại giữa chừng có thể để lại schema dở dang.
- Không index được trên JSONB/CITEXT (ảnh hưởng nếu chọn CITEXT cho mục 4.1).
- Chưa chạy full test suite trên YB. Đây là bước *sau* khi đã ổn trên PG; không chặn quyết định.

## 7. Chưa port trong spike

AI service (asyncmy/SQLAlchemy, `MYSQL_*`), `cutover-local.ts` (DROP/CREATE DATABASE kiểu MySQL), `validate-schema.cjs` (chỉ nhận MySQL), compose/infra, Dockerfile, docs, đổi tên biến môi trường `MYSQL_*` → `DATABASE_*`, 6 unit test đọc DDL MySQL, test introspection schema (information_schema kiểu MySQL).

## 8. Ước lượng công việc port thật

| Việc | Ước lượng |
|---|---|
| Đưa codemod + sửa tay từ spike thành PR sạch, review | 2–3 ngày |
| Quyết định + làm case-insensitive uniques (39 cột) | 1–2 ngày |
| Viết lại test MySQL-specific (introspection, DDL unit, savepoint trong test) | 1–2 ngày |
| AI service sang asyncpg/psycopg, kiểm truy vấn | 1–2 ngày |
| Infra: compose, Dockerfile, env rename, validator (không cần cutover script) | 1–1,5 ngày |
| ~~Di chuyển dữ liệu, diễn tập cutover, rollback~~: không cần. Dự án chưa có server, chỉ chạy local + Docker và không có dữ liệu thật (xác nhận 2026-12-21) | 0 |
| **Tổng** | **~7–11 ngày công** |

## 9. Đánh giá theo cổng go/no-go

| Điều kiện | Trạng thái |
|---|---|
| Không cần thiết kế lại cơ chế locking | **Đạt**: chỉ cần savepoint ở 3 chỗ + đổi cách đếm có khoá |
| Ước lượng chấp nhận được | **Đạt**: ~2 tuần công, phần lớn rủi ro đã thấy trong spike |
| Biết tình trạng dữ liệu production | **Đạt**: chưa có server production, chỉ chạy local + Docker, không có dữ liệu thật → chỉ cần đổi container DB và chạy migration/seed |

Khuyến nghị: **Go**. Port sang PostgreSQL *trước* M1 multi-store (để migration multi-store viết một lần cho PG). Đây là thời điểm rẻ nhất để đổi: chưa có server, chưa có dữ liệu thật. YugabyteDB/Citus để sau, khi có số liệu tải thật.

Cách xử lý 39 unique case-insensitive (đã chốt trong ADR-0004): khoá hệ thống giữ phân biệt hoa/thường; giá trị đã chuẩn hoá ở application (email, slug → lower; các loại code → upper) có CHECK trong DDL; text tự do cần giữ cách viết (username, SKU, tên size) dùng unique index trên `lower(...)`. Lý do: chạy được cả trên PG lẫn YugabyteDB (YB không index được CITEXT; nondeterministic collation cũng hạn chế LIKE/index), và không cần `upper()` trong mọi truy vấn.

