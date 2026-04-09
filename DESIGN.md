# Interior Quote Platform Design (v1)

## 1) Goal
- 인테리어 견적 사이트를 `견적 -> 계약 -> 공정 -> 정산 -> 사후관리`의 단일 흐름으로 연결한다.
- 현재 코드베이스(프록시형 Express + 다중 정적 페이지)를 유지하면서, 기능 누락과 페이지별 불일치를 줄인다.

## 2) External Pattern Research (2026-04-09)
- 바로냄 App Store 설명: 견적 자동화, 계약 관리, 완공 현장 기록, 공정표, 정산/수익 분석을 핵심으로 제시.
- 오늘의집 인테리어: 맞춤 견적, 온라인 계약/일정, 사후관리(A/S) 단계를 명시.
- ArchLink: 프로젝트 등록 -> 제안/견적 -> 계약 -> 협의의 엔드투엔드 흐름을 강조.
- Buildertrend/Houzz Pro: 변경주문(Change Order), 클라이언트 승인, 견적-정산-청구 연계가 핵심 패턴.

## 3) Product Information Architecture
- 프로젝트
- 고객
- 견적서
- 계약서
- 변경주문(Change Order)
- 자재
- 협력업체
- 공정 일정
- 정산/청구
- 문서/첨부
- 활동로그

현재 코드와의 매핑:
- 견적/계약: `index.html`, `contract.html`
- 자재: `materials.html`
- 일정: `schedule.html`
- 정산: `calculate.html`
- 협력업체: `vendor.html`
- 계정: `mypage.html`
- 상세 원문 페이지 프록시: `subpage.html`

## 4) Core User Flows
1. 견적 생성
- 템플릿/기존 견적 복사 -> 항목 편집 -> 고객 공유/발송

2. 계약 전환
- 견적 승인 -> 계약서 생성 -> 계약 상태 갱신 -> 일정 생성

3. 공사 진행
- 공정 항목/기간/담당 지정 -> 협력업체 배정 -> 변경주문 발생 시 금액/일정 반영

4. 정산/청구
- 실비/자재/노무 반영 -> 청구서 생성 -> 수금 상태 추적

5. 완료/사후
- 완공 기록(자재, 사이즈, 이슈) -> 하자/A/S 이력 추적

## 5) Data Domain Model (Logical)
- Project(id, title, customerId, address, area, status, createdAt)
- Customer(id, name, phone, email, memo)
- Estimate(id, projectId, version, status, total, directCost, indirectCost)
- EstimateLine(id, estimateId, category, item, qty, unit, unitCost, margin, amount)
- Contract(id, projectId, estimateId, status, signedAt, total)
- ChangeOrder(id, projectId, contractId, reason, deltaCost, deltaDays, status, approvedAt)
- Material(id, name, spec, purchaseCost, sellPrice, marginRate, active)
- Vendor(id, name, phone, trade, rating, active)
- ScheduleTask(id, projectId, phase, startDate, endDate, assigneeVendorId, status)
- Invoice(id, projectId, contractId, amount, dueDate, paidAt, status)
- ActivityLog(id, actor, entityType, entityId, action, payload, createdAt)

## 6) API Boundary Design (BFF)
- 원칙: 프론트는 원격 legacy DOM 구조를 모르게 하고, 서버가 정규화한다.
- 현재 방식 유지: Express BFF가 `balonaem.com` 응답 HTML을 파싱/정규화 후 JSON 제공.
- 단기 표준:
  - list 응답: `{ ok, query, totalItems, headerHtml, rows }`
  - mutation 응답: `{ ok, check, reason, info }` + 표준 오류 `{ ok:false, reason, code }`
  - 인증 오류: HTTP 401 + `reason`
- 중기 개선:
  - `headerHtml/rows` 중심에서 점진적으로 `rows[].fields` 구조로 전환
  - 프론트 렌더러를 도메인 컴포넌트화

## 7) Frontend Structure
- 공통 모듈
  - auth: `health -> login -> retry`
  - api: fetch wrapper + error mapping
  - sidebar: 접힘 상태, 메뉴 확장
  - pager: 페이지 계산/이동
- 페이지 모듈
  - estimate-list
  - contract-list
  - materials
  - vendor
  - schedule
  - settlement
  - mypage
- 공통 UX 규칙
  - 변경 작업은 낙관적 UI 금지, 서버 성공 후 목록 갱신
  - 401 발생 시 1회 재로그인 후 자동 재시도
  - inline onclick/jQuery 의존식은 서버에서 제거/치환

## 8) Workflow State Machine
- Estimate: `draft -> reviewed -> sent -> contracted -> on-hold -> deleted`
- Contract: `pending -> active -> completed -> archived`
- ChangeOrder: `requested -> quoted -> approved/rejected -> applied`
- ScheduleTask: `planned -> in-progress -> done -> delayed`
- Invoice: `issued -> partial -> paid -> overdue -> canceled`

## 9) Non-Functional Requirements
- 신뢰성: 원격 서버 타임아웃/5xx/세션만료를 사용자에게 명확히 안내
- 감사추적: 삭제/수정/상태변경 로그 보존
- 성능: 목록 응답 목표 p95 2s 이내(원격 의존 제외)
- 보안: 세션 쿠키 HttpOnly, 입력값 검증, 서브페이지 대상 경로 화이트리스트

## 10) Implementation Plan
1. 안정화(완료/진행중)
- inline 핸들러 호환, 401 재시도, 서브페이지 링크 치환, 세션 청소

2. 공통 모듈화
- 각 페이지의 중복 `api/ensureLogin/sidebar/pagination` 코드 통합

3. 도메인 고도화
- Change Order 화면/엔드포인트 도입
- 고객/프로젝트 단위 뷰 추가

4. 정산 완결
- 견적/계약/변경주문과 정산 데이터 연결
- 청구 상태(발행/수금) 트래킹

5. 운영 품질
- 페이지별 E2E 스모크 테스트
- 주요 실패 케이스(401, 502, 빈목록, 삭제충돌) 회귀 테스트

## 11) Reference Links
- 바로냄 App Store: https://apps.apple.com/kr/app/%EB%B0%94%EB%A1%9C%EB%83%84/id6740518068
- 오늘의집 인테리어 도배 서비스: https://contents.ohou.se/projects/163099
- 오늘의집 스탠다드 안내: https://ohou.se/advices/10011
- ArchLink: https://www.archlink.co.kr/
- Buildertrend Estimate Overview: https://buildertrend.com/help-article/estimate-overview/
- Buildertrend Change Order Overview: https://buildertrend.com/help-article/change-order-overview/
- Houzz Pro Cost Management: https://pro.houzz.co.uk/for-pros/software-construction-cost-management
- Houzz Pro Invoicing: https://pro.houzz.com/for-pros/software-construction-billing-invoicing

