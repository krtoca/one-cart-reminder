# Phase 184.35 — Final Cart Migration (Replace Existing Carts)
기준: One Storefront Phase 184.34.5 full ZIP, One Cart Reminder onewholesale 프로젝트 첨부 one-cart-reminder-main-20261231-1.zip. 운영 DB 적용은 사용자가 승인했으나 이번 작업 환경에서 운영 DB/Shopify 계정 또는 Render Shell 접근이 없어 실제 적용하지 않음. 아래 운영 절차를 통해 승인된 데이터만 적용한다.

## 변경 및 안전 조건
- Shopify 로그인 Cart Reminder 저장 한도를 50개 상품 행에서 499개로 확대. Headless Cart Reminder capture 200개→499개와 상세 조회/전송 크기도 조정. 기존 상품 행 손실을 복구하는 기능은 아님. 기존 50개 초과 잘린 카트는 합계 검증 후 제외한다. 최신 invalid capture는 빈 INCOMPLETE_CAPTURE marker로 남겨 더 오래된 active record를 이전 대상으로 되살리지 않음.
- 별도의 인증된 POST /api/headless/cart-migration?since=... 읽기 전용 export. 기존 admin bearer token 사용, 별도 임시 source gate 필요. 최근 source record를 고객 ID/이메일별 확인하고 더 새 cleared/ordered/incomplete marker 우선. 정확한 variant ID/qty와 총수량 비교, 중복 variant/모호한 고객/최신 동시간 record/오래된 기록/불완전한 record 제외. 2,000개 카트/100,000 상품 행/20,000 원본 record 상한 초과하면 전체 preview 실패. 30일은 기본 권장, UTC since 지정 가능(최대 366일).
- AbandonedCheckoutReminder는 이전하지 않음. 기존 주문, 결제, 환불, Rewards, Shopify 자체 카트 및 Marketplace는 변경하지 않음.
- Shopify Admin 최신 customer ID/email/wholesale tag 및 last order 확인; Storefront GraphQL에서 실제 variant/handle/재고/CAD 가격 존재 검증. 구매 후 남은 카트나 품절·수량 부족·판매불가 상품이 하나라도 있으면 해당 **카트 전체 제외**, 기존 Headless 유지. 가격은 저장하지 않고 checkout에서 정상 가격 정책으로 재확인. 여러 배송 store를 구분할 소스 정보가 없어 기본 customer GID 카트만 덮어쓰고, 별도 store 키 카트는 절대 수정하지 않음.
- Backend PostgreSQL 전용. target cart 및 checkout queue가 같은 DATABASE_URL인 경우에만 Apply 허용. 대상 주문의 QUEUED/RUNNING/REVIEW_REQUIRED 등 active checkout은 제외하고 apply transaction 안에서 다시 확인. 카트 및 queue 관련 테이블 잠금, revision+rows 재검증, 정확한 기존 rows_json/revision 및 새 rows_json 백업/감사 기록, 실제 변경 결과 readback. 하나라도 실패하면 전부 롤백. 한 번만 최종 apply 가능; 재실행 차단. 기존 cart revision은 +1; 없는 경우 1 생성. 별도 cart db라면 Apply 중단(추가 설계 필요).
- Admin > Cart Reminder 하단 Final Cart Migration은 source completeness preview 및 적용 후 확인/검증 CSV 다운로드. Browser에서는 apply하지 않음. 최종 full Shopify/DB Dry Run 및 Apply는 Render CLI 전용. source preview에는 PII 반환하지 않음. 검증 CSV는 customer GID, 상태, revision, 행 수 및 제외 이유만 포함. 기존/이전 카트 내용은 비공개 DB 백업 테이블에 저장한다. 검증 후 고객이 카트를 수정하면 CHANGED_AFTER_APPLY로 정상 구분한다.
- Cart Reminder는 tracker가 실제 받은 기록만 복원 가능. 직접 방문하지 않아 수집되지 않은 상품, 예전에 잘린 상품 및 삭제·누락된 원본을 추정하지 않는다. 50개 초과로 누락된 카트는 기존 Legacy Shopify 고객 카트 재수집 후 최종 apply 전에 다시 preview. 최초 승인된 snapshot을 적용한 후에는 추가 고객을 자동 적용하지 않음.
- 운영 컷오버 동안 Shopify legacy tracker/cart writes, Headless cart/checkout writers 및 worker를 실제로 정지/드레인해야 함. CLI의 confirm flag는 운영자의 실제 정지 확인이며, 자체적으로 유지보수/worker를 멈추는 기능은 없음. 적용 직전 source 재조회 hash와 target revision을 검사하지만 서로 다른 서비스 간 분산 트랜잭션은 아니므로 운영 정지 필요.

## 1. One Cart Reminder PowerShell
변경 ZIP을 One Cart Reminder 프로젝트 루트에 덮어쓰기 후 (경로가 다르면 실제 경로 사용):
```powershell
cd C:\Users\Jeff\Desktop\shopify\one-cart-reminder
$files = Get-Content .\PHASE18435-CART-REMINDER-CHANGED-FILES.txt
git add -- $files
git diff --cached --stat
git commit -m "Phase 184.35: Complete Cart Capture and Verified Migration Export"
git push origin main
```
Render Cart Reminder 서비스 환경변수 (기존 secret은 유지, 채팅에 붙이지 않음):
```text
HEADLESS_CART_MIGRATION_ENABLED=true
```
기존 HEADLESS_CART_CAPTURE_SHOP 및 HEADLESS_REMINDER_ADMIN_TOKEN 필요(양쪽 기존 admin bearer와 일치). 새 Prisma schema migration 없음. 기존 build/start 방식 유지.

## 2. One Storefront PowerShell
변경 ZIP을 One Storefront 프로젝트 루트에 덮어쓰기:
```powershell
cd C:\Users\Jeff\Desktop\shopify\onewholesale-storefront
$files = Get-Content .\PHASE18435-STOREFRONT-CHANGED-FILES.txt
git add -- $files
git diff --cached --stat
git commit -m "Phase 184.35: Final Cart Migration with Backup and Verification"
git push origin main
```
배포 후 Storefront Render Shell:
```bash
cd ~/project/src
git log -1 --oneline
psql "${OW_CART_DATABASE_URL:-$DATABASE_URL}" -X -v ON_ERROR_STOP=1 -f sql/cart-migration-18435.sql
node scripts/check-checkout-worker-155.mjs
node scripts/check-order-change-all-customers-18433.mjs
```
SQL은 감사/백업 테이블만 생성, 기존 카트 변경 없음. 기존 OW_CART_REMINDER_URL, OW_CART_REMINDER_ADMIN_TOKEN, SHOPIFY_SHOP_DOMAIN/Shopify API credentials 필요. 적용 gate는 평소 false 또는 미설정.

## 3. 실제 운영 Dry Run
Storefront Render Shell:
```bash
cd ~/project/src
# 아래는 예시 30일 activity cutoff. 운영 목적에 맞게 고정 UTC since를 사용.
SINCE="$(date -u -d '30 days ago' '+%Y-%m-%dT%H:%M:%S.000Z')"
printf '%s\n' "$SINCE"
node scripts/cart-migration-18435.mjs --since "$SINCE"
```
이 명령은 운영 카트에 쓰지 않는다. summary.eligible, overwrite, newCarts, lines, quantity, skipped, skippedByReason 및 reviewSha256 확인. 173건/CAD97,013.96은 과거 화면의 단순 기록 수/금액이므로 실제 eligible 수와 같지 않을 수 있다. Admin의 source completeness preview와 달리 CLI는 현재 Shopify와 target까지 검증한다. 누락/품절/다중 고객/주문 및 source 실패는 건너뛰거나 오류로 중단. 모든 누락 카트를 재수집 가능하면 먼저 재수집 후 적용한다.

## 4. 실제 덮어쓰기 — 사용자 승인, 안전 확인 후
- Legacy Shopify 고객의 카트 수정/추가 및 tracker capture를 정지. Headless 고객 cart/checkout 쓰기 및 worker도 정지/드레인. 기존 ADMIN 유지보수 기능을 사용하되 운영자 Shell/source export는 살아 있어야 한다. 사용자 주문 진행 중에는 실행하지 않는다.
- 선택적 별도 운영 백업(민감 데이터, private filesystem에만 저장):
```bash
umask 077
mkdir -p "$HOME/cart-migration"
pg_dump "${OW_CART_DATABASE_URL:-$DATABASE_URL}" --data-only --table=customer_draft_cart --file="$HOME/cart-migration/pre-cart-backup.sql"
```
내장 DB backup은 Apply transaction에서 필수로 작성된다. 외부 pg_dump 명령을 지원하는 환경인 경우 추가 백업도 권장.
- 정지 후 같은 SINCE로 Dry Run을 **다시** 실행하여 최종 reviewSha256 확인. 아래 read 프롬프트에는 출력된 최신 reviewSha256만 붙여넣는다. --accept-skipped는 제외 고객을 그대로 보존한다는 승인이다.
```bash
node scripts/cart-migration-18435.mjs --since "$SINCE"
read -r -p "Final review SHA-256: " REVIEW
OW_CART_MIGRATION_APPLY_ENABLED=true node scripts/cart-migration-18435.mjs \
  --since "$SINCE" --review-sha256 "$REVIEW" \
  --apply --confirm-writers-paused --accept-skipped
```
FINAL_CART_MIGRATION_APPLIED 확인. 해시가 변하면 종료되며 최신 dry run을 다시 검토한다. 예외 처리로 DB를 강제 변경하거나 SQL로 상태를 조작하지 않는다.

## 5. 적용 직후 검증 및 CSV
```bash
node scripts/cart-migration-18435.mjs --verify
umask 077
mkdir -p "$HOME/cart-migration"
node scripts/cart-migration-18435.mjs --verify --csv "$HOME/cart-migration/one-cart-migration-verification.csv"
```
CSV 경로에 파일이 이미 있으면 덮어쓰지 않음. 새 파일명을 지정한다. VERIFIED 및 matched=eligible 확인 후 Headless 구매 및 worker 정상 resume. 이후 고객 수정은 CHANGED_AFTER_APPLY로 구분된다. Admin > Cart Reminder 하단 Refresh verification / Download migration verification CSV. 운영자 승인 후 Cart Reminder의 HEADLESS_CART_MIGRATION_ENABLED를 false로 복귀. 기존 주문·결제·Refund·Rewards Migration 재실행 금지.
