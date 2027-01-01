# Phase 184.35.1 — 상품별 부분 카트 Migration 및 주문 완료 후 Clear
기준: 두 Phase 184.35 전체 ZIP. 기존 Final Migration은 아직 미적용이라는 운영 출력에 근거한다. 이미 적용했다면 같은 migration ID=1이 재적용을 차단한다. Marketplace·Rewards·Shopify 주문/결제/환불은 변경하지 않는다.

## 변경
- 원본의 완전성, customer GID/email/wholesale, 최신 기록, 최신 주문, 주문 진행 여부, 기존 카트 revision 및 원자적 백업 등의 Phase 184.35 보호 유지.
- 완전한 원본에 대해 상품별로 Storefront API 검증. 재고 0, 판매 불가, ID/재고/CAD 가격/메타데이터 미검증 상품 제외. 재고 부족 시 수량만 축소. 하나라도 유효하면 부분 적용, 전부 제외되면 기존 Headless 카트를 변경하지 않는다. 전체 Shopify lookup 오류는 실패 처리. 서로 다른 고객의 카트는 재고 예약이 아니므로 재고를 차감/배분하지 않는다. 실제 주문 시 재고·가격 정상 재검증.
- 적용 hash에 제외/감소 상세 포함. 기존 백업 테이블에 item_adjustments JSONB 추가; 검증 CSV는 고객별 상태와 상품별 requested/migrated quantity, reason 포함. 부분/전체 제외 모두 감사. Summary의 removedLines/reducedLines/excludedQuantity는 검증 처리한 후보에서 집계하며 원본 incomplete 등은 포함하지 않는다.
- Cart Reminder orders/create: 유효한 Shopify order ID/생성 시간과 customer ID를 기준으로 주문 이전 활동만 clear. 지연 웹훅/재전송에 의해 주문 후 새로 추가된 카트 삭제 방지. 주문 marker는 동일 주문 ID로 idempotent하게 기록, 동일 token/상품의 최근 stale recapture 억제. 주문 후 신규 token/다른 상품은 marker로 차단하지 않는다. 실제 구매 이후 자동복원 전 Shopify 확인, 조회 실패시 복원 중단. Reminder 실행에서 주문 확인 시 itemCount/내용도 함께 clear. 고객 ID 없으면 ID가 없는 이메일 일치 기록에만 보수적으로 적용.
- Headless direct/worker: 동일 revision과 variant/quantity 비교 및 CAS clear; JSON key 순서 차이 해결. 완전히 동일한 autosave는 revision을 증가시키지 않음. transient cleanup 오류 재조회 1회. 새 revision은 자동 제거하지 않고 보호. 팀별 카트 기존 clear 경로 유지. 과거 주문/잔존 카트를 임의로 삭제하는 일괄 작업은 없음.
- Shopify 자체 카트, 재고, abandoned checkout 제품, 누락/불완전 캡처를 강제로 복원하지 않는다. 로그/소스가 없는 기록은 복원 불가. Admin의 source preview는 원본 완전성만, CLI는 실제 Shopify 영업 및 대상 DB 검증까지 수행.

## 배포 1 — One Cart Reminder
변경 ZIP을 프로젝트 루트에 덮어쓴 후:
```powershell
cd C:\Users\Jeff\Desktop\shopify\one-cart-reminder
$files = Get-Content .\PHASE184351-CART-REMINDER-CHANGED-FILES.txt
git add -- $files
git diff --cached --stat
git commit -m "Phase 184.35.1: Safe Order Cart Clearing and Restore Protection"
git push origin main
```
실제 로컬 경로가 다르면 조정. Render 배포 성공 확인. 기존 HEADLESS_CART_MIGRATION_ENABLED=true, HEADLESS_CART_CAPTURE_SHOP, HEADLESS_REMINDER_ADMIN_TOKEN 유지. 신규 Prisma migration 없음. 기존 orders/create webhook 구독 및 read_orders/read_customers 권한을 유지하고 실제 운영 환경에서 전달 여부 확인.

## 배포 2 — One Storefront
변경 ZIP을 프로젝트 루트에 덮어쓴 후:
```powershell
cd C:\Users\Jeff\Desktop\shopify\onewholesale-storefront
$files = Get-Content .\PHASE184351-STOREFRONT-CHANGED-FILES.txt
git add -- $files
git diff --cached --stat
git commit -m "Phase 184.35.1: Partial Stock-Verified Cart Migration"
git push origin main
```
Storefront Render Shell:
```bash
cd ~/project/src
git log -1 --oneline
psql "${OW_CART_DATABASE_URL:-$DATABASE_URL}" -X -v ON_ERROR_STOP=1 -f sql/cart-migration-18435.sql
psql "${OW_CART_DATABASE_URL:-$DATABASE_URL}" -X -v ON_ERROR_STOP=1 -f sql/cart-migration-184351.sql
node scripts/check-checkout-worker-155.mjs
node scripts/check-order-change-all-customers-18433.mjs
```
Worker readiness true, workerFresh true 확인. SQL은 감사 테이블만 변경.

## 3 — Read-only Preview
기존 비교 기준 UTC를 그대로 사용한다.
```bash
cd ~/project/src
SINCE="2026-12-02T04:02:19.000Z"
set -o pipefail
node scripts/cart-migration-18435.mjs --since "$SINCE" |
node -e '
const d=JSON.parse(require("fs").readFileSync(0,"utf8"));
delete d.skipped; delete d.eligibleSample; delete d.itemAdjustments;
console.log(JSON.stringify(d,null,2));
'
```
summary.eligible, partialCarts, removedLines, reducedLines, excludedQuantity 및 skippedByReason 확인. 이전 81 eligible 기준보다 많을 수 있지만 운영 원본/주문/재고가 바뀌면 더 적을 수도 있다. 이 단계는 DB 쓰기 없음. 세부 검토는 전체 CLI 출력(고객 ID 포함; 비공개 유지).

## 4 — 최종 Apply (운영 검토 승인 이후에만)
원본 Shopify legacy cart/Cart Reminder capture, Headless cart/checkout writer를 실제로 정지하고 worker를 drain. 신규 주문 및 결제 진행 중에는 실행 금지. source export 및 CLI 조회는 유지. confirm flag 자체는 시스템을 정지하지 않음.
```bash
umask 077
mkdir -p "$HOME/cart-migration"
pg_dump "${OW_CART_DATABASE_URL:-$DATABASE_URL}" --data-only --table=customer_draft_cart --file="$HOME/cart-migration/pre-cart-backup-184351.sql"
node scripts/cart-migration-18435.mjs --since "$SINCE"
read -r -p "Final review SHA-256: " REVIEW
OW_CART_MIGRATION_APPLY_ENABLED=true node scripts/cart-migration-18435.mjs \
 --since "$SINCE" --review-sha256 "$REVIEW" \
 --apply --confirm-writers-paused --accept-skipped
```
--accept-skipped는 부분 이전에서 제거/축소한 상품 및 건너뛴 카트를 승인하는 의미. hash 변경·source 변경·동시 cart 변경 시 중단, 최신 Preview 재검토. 외부 백업 실패하면 Apply 전 점검. Transaction 내 기존 카트 백업은 필수이고 한번만 적용 가능.
```bash
node scripts/cart-migration-18435.mjs --verify
node scripts/cart-migration-18435.mjs --verify --csv "$HOME/cart-migration/one-cart-migration-verification-184351.csv"
```
VERIFIED와 matched=eligible 확인. CHANGED_AFTER_APPLY는 이후의 변경, VERIFY_REQUIRED는 원인 확인 필요. 검증 후 정상 writer/worker 재개 및 source migration gate false. 기존 Rewards migration 재실행 금지.
운영 고객/재고, 실제 주문 webhook 전달 및 실제 PostgreSQL DB 적용은 이 개발 환경에서 실행하지 않았다. 기존 주문 때문에 남아 있는 카트는 원본 검증과 Shopify 주문 조회에서 보호적으로 제외하되 과거 불완전 기록을 복원하지 않는다.
