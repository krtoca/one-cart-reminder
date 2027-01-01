# Phase 185.4 — Cart Reminder 실제 Cart 조회 정합성
기준: onewholesale-phase1853-full.zip + one-cart-reminder-phase184351-full.zip.
운영 확인 (사용자 제공, 2027-01-01): Migration VERIFIED, eligible=128/matched=128/changed=0, migrated quantity=2,521. Storefront 총 132 / nonempty 130 / empty 2 / product lines 1,439. 기존 Cart Reminder는 별도 HeadlessCartPilot 2개만 표시.

## 수정
- Storefront Admin Cart Reminder의 Headless 목록·상세·금액을 실제 PostgreSQL customer_draft_cart에서 읽는다. 별도 snapshot의 누락이 화면 집계에 영향 주지 않는다. 직접 조회는 read-only connection, 2,000 Cart 한도, 결과 초과/DB 오류는 명시적 503. 데이터 이동/수정/삭제 없음.
- 기존 /admin/api/cart-reminder 세션·origin 검증 유지. 고객 GID+store ID별 구분, 숫자 key alias와 canonical GID가 중복될 때 GID 우선 및 경고. 상품 수량 그대로, 이름·email·가격은 Shopify Admin API로 읽기. 가격/권한/조회 실패는 금액 미확인 또는 부분 조회 경고 (0원 대체 금지).
- Checkout Started는 기존 capture snapshot의 customer/store/revision/상품 및 수량이 정확히 일치하고 checkout 시간이 저장 이후일 때만 표시. capture API 장애 시 checkout은 unknown 상태, actual cart 목록은 유지하고 이메일 설정/테스트 disabled. 새 자동 이메일, webhook, 재시도 worker, 주문 완료 clear, 제품/결제/재고 정책 변경 없음.
- 최근 30분 Cart 업데이트를 따로 표시. 실제 온라인 고객 존재 여부는 측정하지 않음. 조회는 Refresh 로 수동 갱신하며 고객 쇼핑 경로에 추가 요청/비용이 없다.
- Final Cart Migration 기록의 historical count 표시. 현재 Cart와 합산하지 않는다.
- Shopify carts 탭: 별도 One Cart Reminder에서 최근 30일 latest capture 기준 비어 있지 않은 주문 미처리 기록, 추적된 email/customer ID/수량/캡처 금액/상품을 검색·페이지 조회. 새 비어 있음/cleared/incomplete 기록이 이전 positive cart를 되살리지 않음. 기존 Shopify와 Headless 동일 고객의 Cart는 별도 source이며 합산하지 않음. 이메일만 있고 고객 ID가 모호한 기록은 제외. 실제 Shopify 사이트의 capture 설정·앱 embed·사용자 로그인에 의존한다.
- 고객 이메일/상품 가격은 실운영 credentials로 검증되지 않음. 실제 live DB/API/브라우저 테스트, 실시간 온라인 추적, 리마인더 발송 테스트는 수행하지 않았다. Headless 자동 이메일 OFF 유지; 기존 Shopify 이메일 settings 동작은 보존한다.
- 신규 Prisma schema/migration, SQL 적용, 환경변수 추가 불필요. 기존 Cart Migration 재실행 금지.

## 적용 순서
1. one-cart-reminder-phase1854-changed.zip을 **One Cart Reminder** 루트에 적용.
2. onewholesale-phase1854-changed.zip을 **Storefront Phase 185.3 적용 완료된 루트**에 덮어쓰기.
3. 각각 아래 명령으로 확인. Phase1853 미커밋 변경 사항이 있으면 함께 검토(특히 scripts/preview-server.mjs 공유 파일). ZIP에는 이번 단계 변경 파일만 포함.

### One Cart Reminder
```powershell
cd "$HOME\desktop\shopify\one-cart-reminder"
npm ci
npx prisma generate
npm run typecheck
node --test tests/*.test.mjs
npm run build
git status --short
$files = Get-Content .\PHASE1854-CHANGED-FILES.txt
git add -- $files
git diff --cached --stat
git commit -m "Phase 185.4: Read-only legacy cart monitoring"
git push origin main
```
Render 배포 정상 완료 확인 이후 Storefront 배포.
### One Storefront
```powershell
cd "$HOME\desktop\shopify\onewholesale-storefront"
npm ci
node --test tests/cart-monitor-1854.test.mjs
npm test
git status --short
$files = Get-Content .\PHASE1854-CHANGED-FILES.txt
git add -- $files
git diff --cached --stat
git commit -m "Phase 185.4: Authoritative Storefront Cart Reminder monitoring"
git push origin main
```
Phase1853 이전 미커밋 파일이 있을 경우 별도 목록도 검토·포함해야 함(1854 ZIP만으로 1853 변경 전체를 적용하지는 않음).
Storefront package.json에는 별도의 typecheck/build script가 없음. Node 구문 및 전체 테스트로 검증.
### 배포 후
- Storefront Admin > Cart Reminder > Headless carts, Ctrl+F5 및 Refresh. DB가 그대로라면 130 active / 2 empty; 실제 고객 활동으로 숫자가 달라질 수 있다.
- Imported history 128 VERIFIED, Cart 상세에서 수량/상품/금액, Shopify carts 탭 확인. Shopify Cart와 Headless Cart는 합계로 계산하지 않는다.
- 기존 고객을 재로그인하거나 기존 Cart를 재Import할 필요 없음. 새 상품 추가 및 제거/주문 후 clear 검증은 테스트 계정으로만 실시.
- Capture 상태 ON은 server configuration 표시이며 브라우저 추적 성공 자체는 보장하지 않음. Shopper 실제 온라인 여부나 이메일 수신 여부를 주장하지 않는다.
- 오류 시 Render 로그와 기존 read-only verify 명령; DB 수정/재Import는 하지 않는다.
