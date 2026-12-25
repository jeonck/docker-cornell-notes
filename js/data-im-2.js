/* Docker 코넬 노트 데이터 (im2) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "im-multistage",
 "s": "im",
 "area": "Dockerfile 작성",
 "title": "멀티 스테이지 빌드와 최소 이미지",
 "kw": [
  "멀티 스테이지 빌드",
  "COPY --from",
  "--target",
  "scratch",
  "distroless",
  "CGO_ENABLED=0",
  "정적 링크",
  "테스트 스테이지"
 ],
 "cues": [
  [
   "멀티 스테이지 빌드(multi-stage build)의 정의와 해결하려는 문제는?",
   "하나의 Dockerfile에 FROM을 여러 번 써서 스테이지를 나누고, 최종 스테이지에는 COPY --from으로 산출물만 가져오는 빌드 방식이다. ① 컴파일러·패키지 관리자·소스·캐시가 런타임 이미지에 남는 문제(크기·공격 면) ② 빌드용/배포용 Dockerfile 2개와 셸 스크립트로 산출물을 옮기던 \"빌더 패턴\"의 번거로움을 해결한다. Docker 17.05에서 도입되었다."
  ],
  [
   "COPY --from과 --target은 각각 무엇을 하는가?",
   "COPY --from=<스테이지명 또는 인덱스 또는 이미지 참조>는 다른 스테이지(또는 외부 이미지, 예: COPY --from=busybox)의 파일시스템에서 파일을 복사한다. docker build --target <스테이지>는 그 스테이지까지만 빌드해 결과로 삼으므로 test·debug·dev 스테이지를 같은 Dockerfile에서 골라 만들 수 있다."
  ],
  [
   "Go 바이너리를 scratch에 담으려면 왜 CGO_ENABLED=0이 필요한가?",
   "cgo를 쓰면 net·os/user 패키지 등이 glibc(또는 musl)에 동적 링크되어 ELF에 인터프리터(/lib64/ld-linux-x86-64.so.2)가 기록되고, 라이브러리가 없는 scratch에서는 \"no such file or directory\"로 실행이 실패한다. CGO_ENABLED=0이면 순수 Go 구현으로 정적 링크된다. 참고로 Go 1.20부터 C 컴파일러가 없는 환경(golang:alpine)에서는 기본값이 0이다."
  ],
  [
   "scratch와 distroless static의 차이는? 무엇을 언제 쓰나?",
   "scratch는 빈 이미지(레이어 0개)라 /etc/passwd·CA 인증서·tzdata가 없어 USER nonroot 같은 이름 지정, HTTPS 호출, 시간대 처리를 직접 해결해야 한다. distroless static은 셸·패키지 관리자는 없지만 passwd(nonroot=65532)·ca-certificates·tzdata·os-release와 dpkg 상태(스캐너용)를 담고 있어 정적 바이너리의 기본 선택으로 적합하다."
  ],
  [
   "BuildKit에서 멀티 스테이지 빌드의 테스트 스테이지를 쓸 때의 함정과 대응은?",
   "BuildKit은 최종 타깃이 의존하지 않는 스테이지를 건너뛰므로, test 스테이지를 만들어도 기본 빌드(final)에서는 테스트가 실행되지 않는다. 대응: ① CI에서 docker build --target test를 별도 단계로 실행 ② final이 test의 산출물(예: 보고서 파일)을 COPY --from=test로 참조해 의존성을 만든다 ③ bake 그룹으로 test와 final을 함께 빌드한다."
  ],
  [
   "최소 이미지(scratch·distroless)의 장점과 운영상 한계는?",
   "장점: 크기·풀 시간 감소, 패키지 수가 적어 CVE 노출과 탈취 후 활용 도구(셸·curl) 부족, 불변성 강화. 한계: 셸이 없어 docker exec 디버깅 불가 → 디버그 태그(:debug), 같은 PID·네트워크 네임스페이스를 공유하는 사이드 컨테이너(--pid=container:), 쿠버네티스 임시 컨테이너로 보완해야 하며, 스캐너가 패키지 메타데이터가 없는 scratch 바이너리의 구성요소를 놓칠 수 있어 SBOM을 빌드 시 생성해야 한다."
  ]
 ],
 "notes": "## 1. 정의와 등장 배경\n- **멀티 스테이지 빌드**: 한 Dockerfile 안에 FROM을 여러 번 써서 빌드 단계(스테이지)를 나누고, 최종 스테이지에는 **COPY --from**으로 필요한 산출물만 복사하는 방식(Docker 17.05 도입).\n- 이전에는 \"빌더 패턴\"(Dockerfile.build로 컴파일 → docker cp로 꺼냄 → Dockerfile로 다시 빌드)을 셸 스크립트로 이어 붙였다. 멀티 스테이지는 이를 **하나의 빌드 그래프**로 합쳐, 빌드 도구(컴파일러·헤더·패키지 캐시·소스)와 런타임을 분리한다.\n- 핵심 효과: 이미지 크기 ↓, 패키지 수 ↓ → 취약점 노출(공격 면) ↓, 빌드 재현성 ↑(빌드 환경도 이미지로 고정).\n\n## 2. 구성과 원리\n~~~text\n FROM golang:1.25-alpine AS build ──(go build, CGO_ENABLED=0)──▶ /out/app\n        │                                                         │\n        └─ FROM build AS test ──(go test ./...)                   │ COPY --from=build\n                                                                   ▼\n FROM scratch AS final ─────────────────────────────▶  /app (단일 레이어)\n docker build --target test  → test 스테이지까지만 / 기본(마지막 스테이지) → final\n~~~\n- **스테이지 참조**: 이름(AS build), 0부터 세는 인덱스, 외부 이미지(COPY --from=busybox:latest /bin/busybox /). FROM build처럼 앞 스테이지를 **베이스로 상속**할 수도 있다.\n- **--target**: 지정 스테이지를 결과로 삼는다. BuildKit은 그 타깃에 필요한 스테이지만 계산하므로 test·debug 스테이지는 지정할 때만 실행된다(상세는 BuildKit 아키텍처 주제).\n- **정적 링크**: Go는 CGO_ENABLED=0이면 libc 없이 정적 바이너리를 만든다. cgo가 켜져 있으면 ELF에 동적 링커 경로가 기록되어 scratch에서 실행되지 않는다. Rust는 musl 타깃(x86_64-unknown-linux-musl), C/C++은 -static으로 같은 효과를 낸다.\n- **-trimpath, -ldflags=\"-s -w\"**: 빌드 경로 제거(재현성), 심볼·DWARF 제거(크기). 디버깅 정보가 필요하면 -s -w를 빼고 별도 아티팩트로 보관한다.\n\n## 3. 최종 스테이지 베이스 비교\n| 구분 | scratch | distroless static | alpine | debian-slim |\n|---|---|---|---|---|\n| 내용 | 없음(레이어 0) | passwd·CA·tzdata·os-release | busybox·apk·musl | dpkg·apt·glibc·bash |\n| 크기(이 환경 압축 해제) | 바이너리만 | 약 6MB | 약 13MB | 약 114MB |\n| 셸·패키지 관리자 | 없음 | 없음(:debug 태그에 busybox) | 있음 | 있음 |\n| nonroot 사용자 | 직접 숫자 UID | nonroot=65532 내장 | adduser 필요 | useradd 필요 |\n| 스캐너 인식 | 패키지 정보 없음 | dpkg status.d 제공 | apk DB | dpkg DB |\n| 적합 | 정적 바이너리 극한 최소화 | 정적 바이너리 기본값 | 셸 필요한 소형 이미지 | glibc 의존 런타임 |\n\n## 4. 실행 예시 ① Go 정적 바이너리 → scratch, 테스트 스테이지\n~~~go\n// file: main.go\npackage main\n\nimport (\n\t\"fmt\"\n\t\"runtime\"\n)\n\nfunc Greet(name string) string { return \"hello, \" + name }\n\nfunc main() {\n\tfmt.Printf(\"%s (%s/%s)\\n\", Greet(\"scratch\"), runtime.GOOS, runtime.GOARCH)\n}\n~~~\n~~~go\n// file: main_test.go\npackage main\n\nimport \"testing\"\n\nfunc TestGreet(t *testing.T) {\n\tif got := Greet(\"x\"); got != \"hello, x\" {\n\t\tt.Fatalf(\"got %q\", got)\n\t}\n}\n~~~\n~~~text\n# file: go.mod\nmodule demo\n\ngo 1.25\n~~~\n~~~dockerfile\n# file: Dockerfile\nFROM golang:1.25-alpine AS build\nWORKDIR /src\nCOPY go.mod *.go ./\nRUN CGO_ENABLED=0 go build -trimpath -ldflags=\"-s -w\" -o /out/app .\n\nFROM build AS test\nRUN go test ./...\n\nFROM scratch AS final\nCOPY --from=build /out/app /app\nUSER 65532:65532\nENTRYPOINT [\"/app\"]\n~~~\n~~~sh\ndocker build -q -t \"$TID-app\" . >/dev/null                    # 기본 = 마지막 스테이지(final)\ndocker build -q --target build -t \"$TID-build\" . >/dev/null\ndocker run --rm \"$TID-app\"                                    # → hello, scratch (linux/amd64)\napp=$(docker image inspect \"$TID-app\" --format '{{.Size}}')\nbld=$(docker image inspect \"$TID-build\" --format '{{.Size}}')\n[ $((app * 50)) -lt \"$bld\" ] && echo \"final은 build 스테이지의 1/50 미만\"   # → final은 build 스테이지의 1/50 미만\ndocker run --rm --entrypoint go \"$TID-build\" version -m /out/app | awk '/CGO_ENABLED|trimpath/{print $2}'\n# → -trimpath=true\n# → CGO_ENABLED=0\ndocker build -q --target final -o type=tar,dest=- . | tar -t   # → app   (이미지 안 파일은 바이너리 하나)\ndocker run --rm --entrypoint sh \"$TID-app\" 2>/dev/null || echo \"셸 없음: exec 디버깅 불가\"   # → 셸 없음: exec 디버깅 불가\n# 테스트 스테이지: --no-cache-filter로 test만 캐시 무효화해 매번 실제 실행\ndocker build --target test --no-cache-filter test --progress=plain . 2>&1 | grep -oE 'ok\\s+demo' | tr -s ' \\t' ' '   # → ok demo\nsed -i 's/\"hello, x\"/\"bye, x\"/' main_test.go                  # 테스트를 깨뜨린다\ndocker build -q --target test --no-cache-filter test . >/dev/null 2>&1 || echo \"test 타깃: 실패 → 빌드 중단\"   # → test 타깃: 실패 → 빌드 중단\ndocker build -q . >/dev/null && echo \"final 타깃: 성공(테스트 스테이지를 실행하지 않음)\"   # → final 타깃: 성공(테스트 스테이지를 실행하지 않음)\ndocker rmi \"$TID-app\" \"$TID-build\" >/dev/null\n~~~\n- 마지막 두 줄이 실무 함정이다: BuildKit은 final이 의존하지 않는 test 스테이지를 건너뛰므로, CI에서 **--target test를 별도 단계**로 돌리거나 final이 test 산출물을 COPY --from=test로 참조하게 해야 테스트가 강제된다.\n\n## 5. 실행 예시 ② scratch vs distroless: 사용자·CA 인증서\n~~~dockerfile\n# file: Dockerfile\nARG BASE=scratch\nFROM golang:1.25-alpine AS build\nWORKDIR /src\nCOPY <<'EOF' main.go\npackage main\n\nimport (\n\t\"fmt\"\n\t\"os\"\n)\n\nfunc main() {\n\t_, err := os.Stat(\"/etc/ssl/certs/ca-certificates.crt\")\n\tfmt.Printf(\"uid=%d ca-certs=%v\\n\", os.Getuid(), err == nil)\n}\nEOF\nRUN CGO_ENABLED=0 go build -o /app main.go\n\nFROM ${BASE}\nCOPY --from=build /app /app\nENTRYPOINT [\"/app\"]\n~~~\n~~~sh\ndocker build -q -t \"$TID-s\" . >/dev/null\ndocker build -q -t \"$TID-d\" --build-arg BASE=gcr.io/distroless/static-debian12 . >/dev/null\ndocker run --rm \"$TID-s\"                       # → uid=0 ca-certs=false\ndocker run --rm \"$TID-d\"                       # → uid=0 ca-certs=true\ndocker run --rm --user nonroot \"$TID-s\" 2>/dev/null || echo \"scratch: passwd가 없어 사용자 이름 해석 실패\"   # → scratch: passwd가 없어 사용자 이름 해석 실패\ndocker run --rm --user nonroot \"$TID-d\"        # → uid=65532 ca-certs=true\ns=$(docker build -q -o type=tar,dest=- . | tar -t | grep -vc '/$')\nd=$(docker build -q --build-arg BASE=gcr.io/distroless/static-debian12 -o type=tar,dest=- . | tar -t | grep -vc '/$')\n[ \"$s\" -eq 1 ] && [ \"$d\" -gt 100 ] && echo \"파일 수: scratch 1개, distroless 100개 이상\"   # → 파일 수: scratch 1개, distroless 100개 이상\ndocker rmi \"$TID-s\" \"$TID-d\" >/dev/null\n~~~\n- 두 이미지 모두 USER를 지정하지 않았으므로 root(uid=0)로 돈다. 최소 이미지라도 **USER 65532(또는 nonroot)**를 Dockerfile에 명시해야 한다. distroless는 :nonroot 태그가 이를 기본값으로 둔다.\n\n## 6. 설계 패턴\n- **병렬 스테이지**: 프런트엔드 빌드(node)와 백엔드 빌드(go)를 서로 독립 스테이지로 두면 BuildKit이 동시에 실행한다. 최종 스테이지가 두 산출물을 모은다.\n- **의존성 레이어 분리**: COPY go.mod go.sum → go mod download → COPY 소스 순서로 캐시 적중률을 높이고, RUN --mount=type=cache로 모듈·컴파일 캐시를 레이어 밖에 둔다(상세는 RUN --mount 주제).\n- **debug 스테이지**: FROM final AS debug + COPY --from=busybox:latest /bin/busybox /busybox 처럼 같은 산출물에 도구만 얹은 타깃을 따로 둔다.\n- **외부 이미지에서 복사**: COPY --from=다이제스트 고정 이미지로 정적 도구(예: tini, CA 번들)를 가져올 때도 다이제스트를 고정한다.\n\n## 7. 한계·실무 연결·최신 동향\n- 스캐너는 scratch 안 바이너리의 구성요소를 패키지 DB 없이 판별해야 하므로 누락 위험이 있다 → Go는 바이너리에 모듈 정보(go version -m)가 남아 Syft·Trivy가 읽을 수 있으나, 빌드 시 SBOM 증명(--sbom=true)을 붙이는 것이 정석(상세는 SBOM·서명 주제).\n- 디버깅은 컨테이너 밖에서: docker run --pid=container:<대상> --network=container:<대상> 로 도구 컨테이너를 붙이거나, 쿠버네티스에서는 kubectl debug의 임시 컨테이너(ephemeral container)가 같은 역할을 한다.\n- 최근 경향은 \"최소 이미지를 직접 만들기\"에서 **관리형 최소 베이스**(distroless, Docker Hardened Images, Chainguard)로 이동 중이다(베이스 이미지 선택 전략 주제).\n\n> 기술사 포인트: 정의(빌드·런타임 분리) → 구조도(스테이지 DAG, COPY --from, --target) → 최종 베이스 비교표 → 정적 링크 조건(CGO_ENABLED=0) → 함정(BuildKit의 test 스테이지 건너뛰기, nonroot 미지정, 디버깅·스캔 공백) → 견해(관리형 최소 베이스 + 빌드 시 SBOM) 순으로 쓰면 25점형 답안이 된다.",
 "sum": "멀티 스테이지 빌드는 빌드 도구와 런타임을 스테이지로 분리하고 COPY --from으로 산출물만 최종 이미지에 담아 크기와 공격 면을 줄인다. 정적 링크(CGO_ENABLED=0) 바이너리는 scratch·distroless static에 담을 수 있으며, --target으로 test·debug 스테이지를 골라 빌드한다. BuildKit은 최종 타깃이 의존하지 않는 스테이지를 건너뛰므로 테스트는 별도 타깃으로 강제하고, 최소 이미지의 디버깅·스캔 공백은 사이드 컨테이너와 빌드 시 SBOM으로 메운다.",
 "essay": {
  "q": "컨테이너 이미지 최소화에 대하여 가. 멀티 스테이지 빌드의 원리와 구성(COPY --from, --target) 나. scratch·distroless·alpine·debian-slim 최종 베이스 비교 다. 최소 이미지 도입 시 운영상 한계(디버깅·취약점 스캔·테스트 누락)와 대응 방안을 설명하시오.",
  "intro": "이미지에 남은 빌드 도구와 패키지는 크기·풀 시간뿐 아니라 CVE 노출과 침해 후 활용 도구를 늘리므로, 빌드와 런타임의 분리가 공급망 보안의 출발점이다.",
  "body": [
   "멀티 스테이지 원리: FROM 여러 개로 스테이지 DAG 구성, COPY --from으로 산출물만 복사, --target으로 test·debug 타깃 선택, 정적 링크(CGO_ENABLED=0) 조건",
   "최종 베이스 비교표: scratch(빈 이미지, passwd·CA 없음)·distroless static(nonroot 65532, CA, tzdata)·alpine(musl, apk, 셸)·debian-slim(glibc, apt) — 크기·셸·사용자·스캐너 인식",
   "운영 한계와 대응: 셸 부재 → :debug 태그·--pid=container: 사이드 컨테이너·임시 컨테이너, 스캐너 누락 → 빌드 시 SBOM 증명, BuildKit 스테이지 생략으로 테스트 누락 → --target test CI 단계 또는 COPY --from=test 의존",
   "적용 절차: 의존성 레이어 분리·캐시 마운트, USER nonroot 명시, 다이제스트 고정, 크기·CVE 수 지표화"
  ],
  "concl": "최소화는 \"작게 만들기\"가 아니라 \"필요한 것만 증명 가능하게 담기\"이며, 관리형 최소 베이스와 빌드 시 SBOM·서명을 조합해 플랫폼 표준(골든 패스)으로 제공하는 것이 바람직하다.",
  "kw": [
   "멀티 스테이지",
   "COPY --from",
   "--target",
   "정적 링크",
   "scratch",
   "distroless",
   "nonroot",
   "SBOM",
   "디버그"
  ]
 },
 "rel": [
  "im-base-image",
  "im-buildkit",
  "im-image-size"
 ]
},
{
 "id": "im-base-image",
 "s": "im",
 "area": "Dockerfile 작성",
 "title": "베이스 이미지 선택 전략",
 "kw": [
  "Docker Official Images",
  "Docker Hardened Images",
  "distroless",
  "Wolfi",
  "musl",
  "glibc",
  "다이제스트 고정",
  "골든 이미지"
 ],
 "cues": [
  [
   "베이스 이미지 선택 시 평가해야 할 기준 6가지는?",
   "① 출처 신뢰(공식 이미지·Verified Publisher·서명·출처 증명) ② libc 호환성(glibc/musl) ③ 크기·패키지 수(공격 면, 풀 시간) ④ 패치 주기·지원 기간(EOL)과 CVE 대응 SLA ⑤ 디버깅·운영 편의(셸, 패키지 관리자, dev 변형) ⑥ 라이선스·비용과 메타데이터(SBOM·VEX 제공 여부)."
  ],
  [
   "musl(alpine)과 glibc(debian) 차이로 생기는 대표 함정 3가지는?",
   "① 바이너리 호환: glibc에 동적 링크된 바이너리는 ELF 인터프리터 /lib64/ld-linux-x86-64.so.2가 없어 alpine에서 \"not found\"로 실패하며, manylinux 휠 대신 musllinux 휠이나 소스 빌드가 필요하다 ② DNS: musl은 nsswitch를 쓰지 않고 search·ndots 처리 방식이 다르며, 큰 응답의 TCP 폴백은 musl 1.2.4(2023)에서야 추가되었다 ③ 성능: malloc 구현 차이로 다중 스레드 할당이 많은 워크로드에서 성능 저하가 보고된다(워크로드별 측정 필요)."
  ],
  [
   "Docker Hub의 신뢰 콘텐츠(trusted content) 범주는?",
   "① Docker Official Images: Docker가 큐레이션하는 공식 저장소(library/ 네임스페이스, 예: alpine, python) ② Docker Hardened Images: Docker가 유지하는 최소·보안 강화 베이스·앱 이미지 ③ Verified Publisher: Docker가 검증한 상용 게시자 이미지 ④ Docker-Sponsored Open Source: Docker가 후원하는 오픈소스 프로젝트 이미지."
  ],
  [
   "Docker Hardened Images(DHI)의 특징(2025년 12월 기준 공식 발표)은?",
   "2025-12-17 발표로 1,000개 이상 카탈로그를 Apache 2.0으로 무료 공개했다. Debian·Alpine 기반(glibc·musl 변형), 기본 non-root, dev/runtime 변형, 서명된 SBOM·VEX, SLSA Build Level 3 출처 증명을 제공하며 dhi.io와 Docker Hub에서 받는다. 7일 내 CVE 수정 SLA, FIPS·STIG, 맞춤화, EOL 이후 연장 지원(ELS)은 유료 등급(Select·Enterprise)이다."
  ],
  [
   "태그 대신 다이제스트로 베이스를 고정하는 이유와, 고정 후 갱신은 어떻게 자동화하나?",
   "태그(alpine:3.22)는 가변 포인터라 같은 Dockerfile이 시점에 따라 다른 베이스로 빌드된다. FROM alpine:3.22@sha256:... 로 고정하면 재현성·감사 추적이 보장되지만 보안 패치도 자동 반영되지 않는다. 그래서 Renovate(pinDigests)나 Dependabot이 새 다이제스트로 PR을 올리고 CI(빌드·테스트·스캔)를 통과하면 병합하는 방식으로 \"고정 + 자동 갱신\"을 운영한다."
  ],
  [
   "사내 골든 이미지(golden base image) 운영 체계의 구성 요소는?",
   "① 승인된 상위 베이스 목록과 다이제스트 미러링(사내 레지스트리) ② 표준 레이어(CA 인증서, 시간대, nonroot 사용자, 보안 설정) 추가 빌드 ③ 정기 재빌드와 스캔·서명·SBOM 발행 ④ 정책 집행(허용 레지스트리·서명 검증 admission, Docker의 Image Access Management 등) ⑤ 소유권·EOL 공지와 하위 이미지 재빌드 트리거."
  ]
 ],
 "notes": "## 1. 개념\n- **베이스 이미지**: FROM이 가리키는 상위 이미지. 그 위의 모든 레이어가 베이스의 libc·패키지·사용자·CA 번들·취약점을 **상속**한다. 따라서 베이스 선택은 크기 문제가 아니라 **호환성·보안·운영 책임의 경계**를 정하는 결정이다.\n- **신뢰 출처**(Docker Hub trusted content): Docker Official Images(library/ 네임스페이스), Docker Hardened Images, Verified Publisher(검증된 상용 게시자), Docker-Sponsored Open Source.\n\n## 2. 후보 비교\n| 구분 | debian-slim / ubuntu | alpine | distroless | Wolfi(Chainguard) | Docker Hardened Images |\n|---|---|---|---|---|---|\n| libc | glibc | musl | glibc(Debian 기반) | glibc | glibc·musl 변형(Debian·Alpine 기반) |\n| 패키지 관리자 | apt·dpkg | apk | 없음(빌드 도구 Bazel) | apk(Wolfi 저장소) | runtime 변형 없음, dev 변형 있음 |\n| 셸 | bash/dash | busybox sh | 없음(:debug만) | 이미지별 | runtime 변형 최소화 |\n| 크기(이 환경 측정) | debian:bookworm-slim 약 114MB | alpine:3.22 약 13MB | static-debian12 약 6MB | (이 환경에서 받지 않음) | (이 환경에서 받지 않음) |\n| 강점 | 호환성·문서·디버깅 | 작고 셸 있음 | 공격 면 최소, nonroot 65532 | 빠른 패치, glibc 최소 이미지 | SBOM·VEX·SLSA L3 증명, 기본 non-root |\n| 주의 | 패키지 수·CVE 수 많음 | musl 호환성·DNS | 디버깅 어려움 | 무료 범위·태그 정책 변동 (확인 필요) | 유료 등급(SLA·FIPS·ELS) 구분 |\n\n- **Docker Hardened Images(DHI)**: 2025-12-17 발표로 1,000개 이상 카탈로그를 **Apache 2.0으로 무료** 공개(dhi.io와 Docker Hub). 7일 내 Critical/High CVE 수정 SLA, FIPS·STIG 변형, 맞춤화, EOL 이후 연장 지원(ELS)은 유료 등급(Select·Enterprise).\n- **distroless**(GoogleContainerTools): static(정적 바이너리용), base(glibc·libssl), cc(libgcc), 언어별(java, python3, nodejs) 이미지. 태그 latest·nonroot·debug·debug-nonroot. 이 환경에서 static-debian13 인덱스도 레지스트리에 존재함을 확인했다.\n- **Wolfi**: Chainguard가 만든 컨테이너 전용 \"undistro\". 커널 없이 glibc·apk 형식을 쓰며 Chainguard 이미지의 기반이다.\n\n## 3. musl vs glibc 함정\n- **바이너리 호환**: glibc에 동적 링크된 ELF는 인터프리터 /lib64/ld-linux-x86-64.so.2를 요구한다. alpine에는 /lib/ld-musl-x86_64.so.1만 있어 파일이 있는데도 \"not found\"가 난다(아래 실행). Python은 manylinux 휠 대신 musllinux 휠이 없으면 소스 빌드가 일어나 빌드 시간이 늘어난다.\n- **DNS**: musl은 /etc/nsswitch.conf를 읽지 않고, search 도메인 처리 방식이 glibc와 다르다. 큰 응답의 TCP 폴백은 **musl 1.2.4(2023-05)**에서 추가되었다(이 환경 alpine:3.22는 musl 1.2.5). 쿠버네티스의 ndots:5 환경에서 해석 지연·실패 사례가 자주 보고된다.\n- **성능**: musl의 malloc은 다중 스레드 할당이 많은 워크로드에서 느릴 수 있어 jemalloc·mimalloc을 붙이기도 한다. 수치는 워크로드별로 직접 측정해야 한다.\n\n## 4. 실행 예시 ① 크기·패키지 수·libc 비교\n~~~sh\nsize() { docker image inspect \"$1\" --format '{{.Size}}'; }\nst=$(size gcr.io/distroless/static-debian12); al=$(size alpine:3.22)\nde=$(size debian:bookworm-slim); py=$(size python:3.13-slim)\n[ \"$st\" -lt \"$al\" ] && [ \"$al\" -lt \"$de\" ] && [ \"$de\" -lt \"$py\" ] \\\n  && echo \"크기: distroless static < alpine < debian-slim < python-slim\"   # → 크기: distroless static < alpine < debian-slim < python-slim\nna=$(docker run --rm alpine:3.22 sh -c 'apk info 2>/dev/null | wc -l')\nnd=$(docker run --rm debian:bookworm-slim sh -c 'dpkg-query -W | wc -l')\n[ \"$na\" -lt \"$nd\" ] && echo \"패키지 수: alpine < debian-slim\"           # → 패키지 수: alpine < debian-slim\ndocker run --rm alpine:3.22 sh -c 'ldd 2>&1 | head -1'                  # → musl libc (x86_64)\ndocker run --rm debian:bookworm-slim getconf GNU_LIBC_VERSION           # → glibc 2.36\ndocker run --rm python:3.13-slim python -c 'import platform; print(platform.libc_ver()[0])'   # → glibc\n~~~\n- 크기 값 자체는 베이스 갱신마다 바뀌므로 **순서 관계만** 검증했다. python:3.13-slim은 상위 Debian 버전 위에 인터프리터가 얹혀 debian-slim보다 크다.\n\n## 5. 실행 예시 ② glibc 바이너리를 alpine에 넣으면\n~~~dockerfile\n# file: Dockerfile\nFROM debian:bookworm-slim AS glibc\nFROM alpine:3.22\nCOPY --from=glibc /usr/bin/stat /usr/local/bin/stat-glibc\n~~~\n~~~sh\ndocker build -q -t \"$TID-mix\" . >/dev/null\ndocker run --rm \"$TID-mix\" sh -c 'stat-glibc --version 2>&1; true'   # → sh: stat-glibc: not found\ndocker run --rm \"$TID-mix\" cat /usr/local/bin/stat-glibc | grep -aom1 '/lib64/ld-linux-x86-64\\.so\\.[0-9]'   # ELF 인터프리터 경로 → /lib64/ld-linux-x86-64.so.2\ndocker run --rm \"$TID-mix\" sh -c 'ls /lib64/ld-linux-x86-64.so.2 2>/dev/null || echo \"glibc 동적 링커 없음\"; ls /lib/ld-musl-*'\n# → glibc 동적 링커 없음\n# → /lib/ld-musl-x86_64.so.1\ndocker rmi \"$TID-mix\" >/dev/null\n~~~\n- 파일은 존재하지만 커널이 ELF의 PT_INTERP(동적 링커)를 찾지 못해 execve가 ENOENT를 돌려주고, 셸은 이를 \"not found\"로 보고한다. gcompat·libc6-compat은 일부만 메워 주므로 근본 해법은 **빌드와 런타임의 libc 일치** 또는 정적 링크다.\n\n## 6. 실행 예시 ③ 다이제스트 고정과 레이어 상속\n~~~dockerfile\n# file: Dockerfile\nARG BASE\nFROM ${BASE}\nRUN echo pinned > /pinned.txt\n~~~\n~~~sh\nref=$(docker image inspect alpine:3.22 --format '{{index .RepoDigests 0}}')\ncase \"$ref\" in alpine@sha256:*) echo \"고정 참조 형식: alpine@sha256:<64자리>\";; esac   # → 고정 참조 형식: alpine@sha256:<64자리>\n[ \"${ref#alpine@}\" = \"$(docker image inspect alpine:3.22 --format '{{.Id}}')\" ] \\\n  && echo \"containerd 저장소: 이미지 ID = 인덱스 다이제스트\"   # → containerd 저장소: 이미지 ID = 인덱스 다이제스트\ndocker build -q --build-arg BASE=\"$ref\" -t \"$TID-pin\" . >/dev/null\nb=$(docker image inspect alpine:3.22 --format '{{index .RootFS.Layers 0}}')\nc=$(docker image inspect \"$TID-pin\" --format '{{index .RootFS.Layers 0}}')\nn=$(docker image inspect \"$TID-pin\" --format '{{len .RootFS.Layers}}')\n[ \"$b\" = \"$c\" ] && echo \"첫 레이어(diff_id) 동일 → 베이스를 그대로 상속, 레이어 수 $n\"   # → 첫 레이어(diff_id) 동일 → 베이스를 그대로 상속, 레이어 수 2\ndocker rmi \"$TID-pin\" >/dev/null\n~~~\n- 베이스의 취약점은 이 첫 레이어와 함께 상속된다. 그래서 베이스가 패치되면 **하위 이미지를 모두 재빌드**해야 하고, 다이제스트 고정은 이 재빌드 시점을 명시적으로 통제하는 수단이다.\n\n## 7. 운영 전략: 고정 + 자동 갱신 + 골든 이미지\n- **다이제스트 고정**: FROM image:tag@sha256:... (태그는 사람이 읽기 위한 주석 역할, 실제 해석은 다이제스트). Renovate(pinDigests)·Dependabot이 새 다이제스트 PR을 만들고 CI가 빌드·테스트·스캔을 통과하면 병합한다.\n- **사내 골든 이미지**: 승인된 상위 베이스를 사내 레지스트리로 미러링 → CA·시간대·nonroot·보안 설정을 얹은 표준 베이스 → 정기 재빌드·서명·SBOM → 허용 레지스트리·서명 검증 정책(쿠버네티스 admission, Docker Business의 Image Access Management 등)으로 집행.\n- **선택 가이드**: 정적 바이너리 → distroless static·scratch / glibc 런타임(JVM·Python·Node) → debian-slim·distroless 언어별·DHI / 셸 필요한 소형 유틸 → alpine(musl 검증 후) / 규제 산업·SLA 필요 → 상용 등급(DHI Enterprise, Chainguard 등) 검토.\n\n## 8. 실무 연결·최신 동향\n- 스캐너의 \"CVE 수\"는 베이스 선택의 결과 지표다. 스캔 결과 분류와 VEX는 이미지 취약점 스캔 주제, 서명·출처 증명 검증은 SBOM·서명 주제 참고.\n- 2025년 이후 Docker(DHI 무료화), Chainguard, Google(distroless) 등 **관리형 최소 베이스** 경쟁이 본격화되어, 플랫폼 팀의 역할이 \"베이스를 직접 만들기\"에서 \"공급자를 평가·미러링·정책 집행하기\"로 이동하고 있다.\n\n> 기술사 포인트: 평가 기준(출처·libc·크기·패치 SLA·디버깅·메타데이터) → 후보 비교표 → musl/glibc 함정의 원리(PT_INTERP, DNS, malloc) → 다이제스트 고정 + 자동 갱신 → 골든 이미지 거버넌스 → 견해(관리형 최소 베이스 + 정책 집행) 순으로 구조화한다.",
 "sum": "베이스 이미지는 libc·패키지·취약점·사용자 설정을 하위 이미지에 그대로 상속시키므로 출처 신뢰, libc 호환성, 크기·패키지 수, 패치 SLA, 디버깅 편의, SBOM·VEX 제공을 기준으로 고른다. musl(alpine)은 glibc 바이너리 실행 불가·DNS·malloc 함정이 있고, distroless·Wolfi·Docker Hardened Images 같은 관리형 최소 베이스가 대안으로 자리 잡았다. 다이제스트로 고정하고 Renovate·Dependabot으로 자동 갱신하며, 사내 골든 이미지와 정책 집행으로 거버넌스를 완성한다.",
 "essay": {
  "q": "컨테이너 베이스 이미지 전략에 대하여 가. 베이스 이미지 평가 기준과 후보(debian-slim·alpine·distroless·Wolfi·Docker Hardened Images) 비교 나. musl과 glibc 차이로 인한 장애 유형과 원리 다. 다이제스트 고정·자동 갱신·골든 이미지를 포함한 기업 운영 체계를 설명하시오.",
  "intro": "컨테이너 취약점의 상당 부분은 애플리케이션이 아니라 상속받은 베이스 레이어에서 오므로, 베이스 선택과 갱신 체계는 공급망 보안의 1차 통제점이다.",
  "body": [
   "평가 기준: 신뢰 출처(Official·Verified Publisher·DHI), libc, 크기·패키지 수, 패치 SLA·EOL, 디버깅 편의(dev 변형), SBOM·VEX·SLSA 출처 증명",
   "후보 비교표: debian-slim(glibc·apt), alpine(musl·apk·busybox), distroless(셸 없음·nonroot 65532), Wolfi(glibc·apk), DHI(Apache 2.0 무료, SBOM·VEX·SLSA L3, 유료 SLA·FIPS·ELS)",
   "musl/glibc 장애: PT_INTERP 동적 링커 부재로 not found, 휠 호환(manylinux/musllinux), DNS(nsswitch 미사용, search·ndots, TCP 폴백 1.2.4), malloc 성능",
   "운영 체계: FROM tag@sha256 고정, Renovate·Dependabot 자동 PR과 CI 게이트, 사내 미러·골든 이미지·정기 재빌드·서명, 허용 레지스트리·서명 검증 정책 집행"
  ],
  "concl": "베이스는 \"가장 작은 것\"보다 \"패치 책임과 증명이 분명한 것\"을 고르고, 고정·자동 갱신·재빌드 트리거를 플랫폼 표준으로 만들어 개별 팀의 판단 부담을 없애는 것이 바람직하다.",
  "kw": [
   "베이스 이미지",
   "musl",
   "glibc",
   "distroless",
   "Docker Hardened Images",
   "다이제스트 고정",
   "Renovate",
   "골든 이미지",
   "SBOM"
  ]
 },
 "rel": [
  "im-multistage",
  "im-tagging",
  "op-image-scan"
 ]
},
{
 "id": "im-buildkit",
 "s": "im",
 "area": "BuildKit·빌드 최적화",
 "title": "BuildKit 아키텍처",
 "kw": [
  "BuildKit",
  "LLB",
  "프런트엔드",
  "dockerfile.v0",
  "솔버",
  "docker-container 드라이버",
  "--output",
  "레거시 빌더"
 ],
 "cues": [
  [
   "BuildKit의 구성 요소(프런트엔드·LLB·솔버·워커·익스포터)를 흐름 순으로 설명하면?",
   "① 프런트엔드(Dockerfile은 dockerfile.v0, # syntax로 외부 이미지 지정 가능)가 빌드 정의를 LLB로 변환 ② LLB는 콘텐츠 주소 기반 정점(source·exec·file·merge 등)으로 된 DAG ③ 솔버가 DAG를 캐시 키로 평가해 적중은 건너뛰고 나머지를 병렬 스케줄링 ④ 워커(OCI/runc 또는 containerd)가 스냅샷 위에서 실행 ⑤ 익스포터가 image·local·tar·oci·docker 형식으로 결과를 내보낸다."
  ],
  [
   "레거시 빌더 대비 BuildKit의 핵심 차이 5가지는?",
   "① 불필요한 스테이지 생략 ② 독립 스테이지 병렬 실행 ③ 변경된 컨텍스트 파일만 전송(증분 전송) ④ 콘텐츠 주소 캐시와 원격 캐시 import/export ⑤ RUN --mount(cache·secret·ssh), 플러그형 프런트엔드, 다양한 출력 형식. 레거시 빌더는 Dockerfile을 위에서부터 한 단계씩 컨테이너 커밋으로 실행한다."
  ],
  [
   "LLB(Low-Level Build definition)는 무엇이며 왜 중요한가?",
   "BuildKit의 중간 표현으로, 각 연산과 입력의 체크섬으로 식별되는 콘텐츠 주소 의존성 그래프다. 캐시 판정이 이미지 비교 휴리스틱이 아니라 정점의 다이제스트로 이뤄져 정확하고, Dockerfile 외의 형식(Buildpacks, 사용자 정의 프런트엔드)도 LLB만 만들면 같은 엔진·캐시를 쓸 수 있다."
  ],
  [
   "# syntax=docker/dockerfile:1 지시어의 의미와 장단점은?",
   "BuildKit에 Dockerfile 프런트엔드를 데몬 내장판 대신 해당 이미지(docker/dockerfile:1 = 1.x 최신 안정판)로 받아 쓰라고 지시하는 파서 지시어다. 장점: 엔진 업그레이드 없이 새 Dockerfile 문법(heredoc, --mount, 빌드 검사)을 사용, 버전 고정 가능. 단점: 빌드 시 레지스트리 접근이 필요해 폐쇄망에서는 미러·다이제스트 고정이 필요하다."
  ],
  [
   "내장(docker) 드라이버와 docker-container 드라이버의 차이는?",
   "docker 드라이버는 dockerd에 내장된 BuildKit을 쓰며 결과가 바로 이미지 저장소에 들어가지만 멀티 플랫폼·캐시 export 등 일부 기능이 제한될 수 있다. docker-container 드라이버는 moby/buildkit 컨테이너로 별도 인스턴스를 띄워 BuildKit 버전·설정을 고르고 원격 캐시·멀티 플랫폼을 완전 지원하나, 결과는 기본적으로 빌드 캐시에만 남아 --load나 --push가 필요하다."
  ],
  [
   "--output(-o) 익스포터 종류와 활용 예는?",
   "type=image(이미지 저장소, --push 시 레지스트리), type=local,dest=디렉터리(파일시스템만 추출: 바이너리·테스트 보고서), type=tar(파일시스템 tar), type=oci·type=docker(이미지 레이아웃 tar, 서명·스캔·에어갭 이송), type=registry. 예: FROM scratch 스테이지에 산출물만 담고 -o type=local로 받으면 docker cp 없이 빌드 산출물을 꺼낼 수 있다."
  ]
 ],
 "notes": "## 1. 개념과 배경\n- **BuildKit**: moby 프로젝트의 차세대 빌드 엔진. Docker Engine 23.0(2023-02-01)부터 Linux에서 Buildx·BuildKit이 기본 빌더이고, 레거시 빌더는 같은 23.0부터 **폐기 예정(deprecated)** 단계다(제거 버전 미정, DOCKER_BUILDKIT=0으로만 선택). Windows 컨테이너 빌드는 여전히 레거시 빌더를 쓴다.\n- 이 환경: Engine 29.10.2 내장 BuildKit v0.35.2, buildx v0.39.1.\n\n## 2. 아키텍처\n~~~text\n docker buildx build ──gRPC(session: 컨텍스트·시크릿·SSH 전달)──▶ BuildKit 데몬\n   Dockerfile ─▶ [프런트엔드 dockerfile.v0 / # syntax 이미지] ─▶ LLB(DAG)\n                                         │\n                        [솔버] 캐시 키 계산 → 적중 정점 건너뜀 → 나머지 병렬 스케줄\n                                         │\n                [워커] runc(OCI) 또는 containerd + 스냅샷터(overlayfs)\n                                         │\n             [익스포터] image · local · tar · oci · docker · registry  (+ 캐시 exporter)\n~~~\n- **프런트엔드**: 사람이 읽는 빌드 정의를 LLB로 바꾸는 변환기. Dockerfile용은 dockerfile.v0. 첫 줄 **# syntax=docker/dockerfile:1**은 프런트엔드 자체를 이미지로 받아 실행하게 하여, 엔진 업그레이드 없이 새 문법을 쓰게 한다. 같은 메커니즘으로 --call=targets·outline·check 같은 **서브 요청**도 프런트엔드가 처리한다.\n- **LLB**: source(image·git·local·http), exec, file(copy·mkdir), merge·diff 연산으로 된 콘텐츠 주소 DAG. 정점 다이제스트가 곧 캐시 키의 바탕이라 캐시가 정확하고 원격 공유가 가능하다.\n- **솔버**: 최종 출력에서 거꾸로 필요한 정점만 계산한다 → ① 쓰지 않는 스테이지 생략 ② 서로 독립인 정점 병렬 실행 ③ 같은 정점 중복 제거.\n- **드라이버(buildx)**: docker(데몬 내장), docker-container(moby/buildkit 컨테이너), kubernetes(파드), remote(외부 buildkitd).\n\n| 구분 | 레거시 빌더 | BuildKit |\n|---|---|---|\n| 실행 모델 | 명령마다 컨테이너 실행·커밋, 위에서 아래로 순차 | LLB DAG를 솔버가 병렬 평가 |\n| 미사용 스테이지 | 모두 실행 | 최종 타깃이 의존하지 않으면 생략 |\n| 컨텍스트 전송 | 매번 전체 tar | 세션으로 변경분만 증분 전송 |\n| 캐시 | 로컬 이미지 체인 비교 | 콘텐츠 주소 캐시, 원격 캐시 import/export |\n| 비밀정보·캐시 마운트 | 없음(ARG·레이어에 남는 위험) | RUN --mount=type=secret·ssh·cache |\n| 출력 | 이미지만 | image·local·tar·oci·docker·registry |\n| 상태 | 23.0부터 폐기 예정 | Linux 기본(23.0~) |\n\n## 3. 실행 예시 ① 병렬 실행·미사용 스테이지 생략 vs 레거시 빌더\n~~~dockerfile\n# file: Dockerfile\nFROM busybox AS base\nRUN echo base > /base.txt\n\nFROM base AS stage-a\nRUN sleep 2 && echo A > /a.txt\n\nFROM base AS stage-b\nRUN sleep 2 && echo B > /b.txt\n\nFROM base AS unused\nRUN echo UNUSED-STAGE-RAN > /u.txt\n\nFROM busybox AS final\nCOPY --from=stage-a /a.txt /\nCOPY --from=stage-b /b.txt /\nCMD [\"cat\", \"/a.txt\", \"/b.txt\"]\n~~~\n~~~sh\n# rawjson 진행 정보에는 정점별 started·completed 시각이 들어 있다\ndocker build --no-cache --progress=rawjson -t \"$TID-par\" . 2> raw.json\npython3 - raw.json <<'PY'\nimport json, sys\nfrom datetime import datetime\ndef ns(t):\n    d, _, f = t.rstrip('Z').partition('.')\n    return int(datetime.fromisoformat(d).timestamp()) * 10**9 + int(f.ljust(9, '0'))\nspan, names = {}, set()\nfor line in open(sys.argv[1]):\n    for v in json.loads(line).get('vertexes') or []:\n        names.add(v['name'])\n        for k in ('stage-a', 'stage-b'):\n            if v['name'].startswith(f'[{k} ') and v.get('started') and v.get('completed'):\n                span[k] = (ns(v['started']), ns(v['completed']))\n(a0, a1), (b0, b1) = span['stage-a'], span['stage-b']\nprint('stage-a·stage-b 실행 구간 겹침(병렬):', a0 < b1 and b0 < a1)\nprint('unused 스테이지 정점 수:', sum('[unused' in n for n in names))\nPY\n# → stage-a·stage-b 실행 구간 겹침(병렬): True\n# → unused 스테이지 정점 수: 0\ndocker run --rm \"$TID-par\" | tr '\\n' ' '; echo                 # → A B\n# 레거시 빌더(폐기 예정)는 같은 Dockerfile의 모든 스테이지를 순서대로 실행한다\nDOCKER_BUILDKIT=0 docker build --no-cache -t \"$TID-legacy\" . > legacy.log 2>&1\necho \"레거시: unused RUN 실행 $(grep -c 'RUN echo UNUSED-STAGE-RAN' legacy.log)회\"   # → 레거시: unused RUN 실행 1회\ndocker rmi \"$TID-par\" \"$TID-legacy\" >/dev/null\n# 레거시 빌더가 남긴 태그 없는 중간 이미지(로그에 찍힌 ID)만 골라 지운다\nfor i in $(grep -oE '^ ---> [0-9a-f]{12}$' legacy.log | awk '{print $2}' | sort -u); do\n  t=$(docker image inspect \"$i\" --format '{{len .RepoTags}}' 2>/dev/null || echo x)\n  [ \"$t\" = 0 ] && docker rmi \"$i\" >/dev/null 2>&1 || true\ndone\n~~~\n- plain 로그는 화면을 섞지 않으려고 한 번에 한 정점씩 모아 출력하므로, 순서만 보고 병렬 여부를 판단하면 틀린다. 정점 시각(rawjson)으로 겹침을 확인하는 것이 정확하다.\n\n## 4. 실행 예시 ② --output 익스포터: 파일만, tar, OCI 레이아웃\n~~~dockerfile\n# file: Dockerfile\nFROM busybox AS gen\nWORKDIR /work\nRUN echo \"report v1\" > report.txt && sha256sum report.txt > report.sha256\n\nFROM scratch AS artifact\nCOPY --from=gen /work/ /\n~~~\n~~~sh\ndocker build -q --target artifact -o type=local,dest=out . >/dev/null\nls out | tr '\\n' ' '; echo                                   # → report.sha256 report.txt\n(cd out && sha256sum -c report.sha256)                       # → report.txt: OK\ndocker build -q --target artifact -o type=tar,dest=fs.tar . >/dev/null\ntar -tf fs.tar | sort | tr '\\n' ' '; echo                    # → report.sha256 report.txt\ndocker build -q --target artifact -o type=oci,dest=img.tar . >/dev/null\ntar -xOf img.tar oci-layout; echo                            # → {\"imageLayoutVersion\":\"1.0.0\"}\nm=$(tar -xOf img.tar index.json | jq -r '.manifests[0].digest')\ntar -xOf img.tar index.json | jq -r '.manifests[0].mediaType'   # → application/vnd.oci.image.manifest.v1+json\n[ \"sha256:$(tar -xOf img.tar \"blobs/sha256/${m#sha256:}\" | sha256sum | cut -d' ' -f1)\" = \"$m\" ] \\\n  && echo \"매니페스트 블롭 sha256 = 인덱스의 digest (콘텐츠 주소)\"   # → 매니페스트 블롭 sha256 = 인덱스의 digest (콘텐츠 주소)\n~~~\n- type=local은 이미지 없이 산출물만 꺼내므로 \"빌드 컨테이너에서 docker cp\" 관행을 대체한다. type=oci 결과는 레지스트리 없이 서명·스캔·에어갭 이송에 쓸 수 있다(OCI 이미지 명세 주제).\n\n## 5. 실행 예시 ③ 프런트엔드 서브 요청과 docker-container 드라이버\n~~~dockerfile\n# file: Dockerfile\n# syntax=docker/dockerfile:1\nFROM scratch AS base\nCOPY hello.txt /\n\nFROM base AS final\n~~~\n~~~sh\necho hi > hello.txt\ndocker buildx build --call=targets . 2>/dev/null | awk 'NR>1{print $1, $2}'\n# → base\n# → final (default)\nb=\"$TID-ctr\"\ntrap 'docker buildx rm \"$b\" >/dev/null 2>&1 || true' EXIT\ndocker buildx create --name \"$b\" --driver docker-container --bootstrap >/dev/null 2>&1\nnames=$(docker ps --format '{{.Names}}')\ngrep -qx \"buildx_buildkit_${b}0\" <<<\"$names\" && echo \"빌더가 별도 컨테이너로 실행 중\"   # → 빌더가 별도 컨테이너로 실행 중\nsed -i '1d' Dockerfile    # 빌더 컨테이너는 인터넷이 없으므로 # syntax(외부 프런트엔드)를 빼고 내장 프런트엔드 사용\nlog=$(docker buildx build --builder \"$b\" . 2>&1)\ngrep -q 'only remain in the build cache' <<<\"$log\" && echo \"출력 미지정: 결과는 빌드 캐시에만\"   # → 출력 미지정: 결과는 빌드 캐시에만\ndocker buildx build --builder \"$b\" --load -t \"$TID-loaded\" . >/dev/null 2>&1\ndocker image inspect \"$TID-loaded\" >/dev/null && echo \"--load: docker 이미지 저장소로 적재\"   # → --load: docker 이미지 저장소로 적재\ndocker rmi \"$TID-loaded\" >/dev/null\ndocker buildx rm \"$b\" >/dev/null 2>&1 && echo \"빌더 제거\"   # → 빌더 제거\n~~~\n- --call=targets는 빌드를 하지 않고 프런트엔드에 \"스테이지 목록\"을 묻는 서브 요청이다(outline은 빌드 인자, check는 빌드 검사). 빌드 검사(build checks)는 Dockerfile 1.8·Buildx 0.15부터이며, --check로 위반이 있으면 0이 아닌 종료 코드, # check=error=true면 빌드 자체를 실패시킨다.\n\n## 6. 한계·실무 연결·최신 동향\n- **폐쇄망**: # syntax 외부 프런트엔드와 FROM 해석에 레지스트리 접근이 필요하다 → 사내 미러와 다이제스트 고정, 또는 내장 프런트엔드 사용.\n- **CI**: 일회성 러너는 로컬 캐시가 없으므로 docker-container 드라이버 + 원격 캐시(type=registry·gha)를 쓴다(CI 빌드 최적화 주제). 멀티 플랫폼은 buildx 멀티 플랫폼 주제.\n- **보안**: 빌더는 사실상 루트 권한 실행 환경이다. 공유 빌드 팜에서는 rootless BuildKit, 테넌트별 빌더 분리, 출처 증명(--provenance) 생성으로 SLSA 빌드 요구사항을 맞춘다.\n- **다음 계층**: 쿠버네티스에서는 buildx kubernetes 드라이버나 buildkitd 디플로이먼트로 빌드 팜을 운영한다.\n\n> 기술사 포인트: \"프런트엔드 → LLB(DAG) → 솔버 → 워커 → 익스포터\" 구조도를 먼저 그리고, 레거시 빌더 비교표(병렬·생략·증분 전송·캐시·시크릿·출력)로 효과를 정리한 뒤, 드라이버 선택과 폐쇄망·CI·보안 고려사항으로 견해를 맺는다.",
 "sum": "BuildKit은 프런트엔드가 Dockerfile을 콘텐츠 주소 DAG인 LLB로 바꾸고, 솔버가 최종 출력에 필요한 정점만 캐시 키로 평가해 독립 스테이지는 병렬 실행하고 미사용 스테이지는 생략하며, 익스포터가 image·local·tar·oci 등으로 결과를 내보내는 빌드 엔진이다. Docker Engine 23.0부터 Linux 기본 빌더이고 레거시 빌더는 폐기 예정이다. # syntax로 프런트엔드 버전을 고를 수 있고, docker-container 드라이버는 독립 빌더로 원격 캐시·멀티 플랫폼을 지원하지만 결과를 --load·--push로 꺼내야 한다.",
 "essay": {
  "q": "BuildKit에 대하여 가. 아키텍처(프런트엔드·LLB·솔버·워커·익스포터)와 동작 원리 나. 레거시 빌더 대비 개선점 비교 다. 빌드 드라이버 선택과 기업 빌드 환경(CI·폐쇄망·보안) 적용 방안을 설명하시오.",
  "intro": "컨테이너 빌드는 소프트웨어 공급망의 핵심 단계로, 빌드 엔진의 캐시 정확성·병렬성·출력 다양성이 배포 속도와 출처 증명 수준을 결정한다.",
  "body": [
   "아키텍처: 프런트엔드(dockerfile.v0, # syntax 이미지)가 LLB DAG 생성 → 솔버가 캐시 키 평가·병렬 스케줄·미사용 정점 생략 → 워커(runc·containerd 스냅샷) 실행 → 익스포터(image·local·tar·oci·registry)",
   "레거시 비교표: 순차 컨테이너 커밋 vs DAG 병렬, 전체 스테이지 실행 vs 생략, 전체 컨텍스트 vs 증분 전송, 이미지 체인 캐시 vs 콘텐츠 주소·원격 캐시, RUN --mount·시크릿, 23.0 기본화와 레거시 폐기 예정",
   "드라이버: docker(내장, 이미지 저장소 직결) vs docker-container(독립 버전·원격 캐시·멀티 플랫폼, --load/--push 필요) vs kubernetes·remote(빌드 팜)",
   "적용: CI 원격 캐시, 폐쇄망 프런트엔드·베이스 미러와 다이제스트 고정, rootless 빌더·테넌트 분리, --provenance·--sbom으로 SLSA 대응"
  ],
  "concl": "BuildKit은 단순한 빌드 가속기가 아니라 LLB라는 표준 중간 표현 위에 캐시·보안·증명을 얹는 빌드 플랫폼이므로, 조직은 빌더를 공용 인프라로 운영하고 출처 증명을 기본값으로 켜는 방향이 바람직하다.",
  "kw": [
   "BuildKit",
   "LLB",
   "프런트엔드",
   "솔버",
   "병렬",
   "미사용 스테이지",
   "익스포터",
   "docker-container",
   "레거시 빌더"
  ]
 },
 "rel": [
  "im-buildkit-mounts",
  "im-layer-cache",
  "im-multiplatform"
 ]
}
);
