/* Docker 코넬 노트 데이터 (im3) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "im-buildkit-mounts",
 "s": "im",
 "area": "BuildKit·빌드 최적화",
 "title": "RUN --mount·빌드 비밀정보·heredoc",
 "kw": [
  "RUN --mount",
  "type=cache",
  "type=secret",
  "type=ssh",
  "type=bind",
  "tmpfs",
  "heredoc",
  "SecretsUsedInArgOrEnv"
 ],
 "cues": [
  [
   "ARG나 ENV로 비밀값을 넘기면 왜 안 되는가? 어디에 남는가?",
   "① 이미지 설정(config)의 history에 \"RUN 파이프1 API_TOKEN=값\" 형태로 기록되어 docker history·docker save로 누구나 읽는다. ② ENV는 Config.Env에 남아 docker inspect·컨테이너 환경에서 보인다. ③ 출처 증명을 mode=max로 붙이면 빌드 인자가 SLSA provenance에도 들어간다. 이미지를 받은 모든 사람에게 비밀이 배포되는 셈이다."
  ],
  [
   "RUN --mount=type=secret은 어떻게 비밀을 레이어에 남기지 않는가?",
   "빌드 클라이언트(--secret id=..,src= 또는 env=)가 세션을 통해 BuildKit에 값을 전달하고, 해당 RUN 실행 동안에만 /run/secrets/<id>(기본, mode 0400) 파일이나 env= 환경 변수로 노출한다. 마운트는 스냅숏 커밋 대상이 아니고 캐시 키에도 값이 들어가지 않으므로 레이어·history·캐시에 남지 않는다. 단, RUN이 값을 파일로 복사하면 그건 남는다."
  ],
  [
   "type=cache 마운트와 레이어 캐시의 차이는? sharing 옵션 세 가지는?",
   "레이어 캐시는 명령+입력이 같을 때 단계 결과 전체를 재사용(하나라도 바뀌면 재실행)하고, 캐시 마운트는 단계가 재실행되더라도 디렉터리 내용(apt·pip·go 모듈 캐시)을 빌드 사이에 보존해 증분 효과를 낸다. 이미지에는 들어가지 않는다. sharing=shared(기본, 동시 쓰기), private(쓰기 경합 시 새 마운트), locked(순차 대기, apt처럼 잠금 필요한 도구)."
  ],
  [
   "type=bind·type=tmpfs·type=ssh는 각각 언제 쓰는가?",
   "① bind: 빌드 컨텍스트·다른 스테이지·이미지의 파일을 COPY 없이 읽기 전용으로 붙여 레이어를 늘리지 않음(rw여도 변경은 버려짐). ② tmpfs: 임시 파일을 메모리에 두어 레이어에 찌꺼기를 남기지 않음(size 상한). ③ ssh: 호스트 SSH agent 소켓을 전달해 비공개 Git 저장소를 키 복사 없이 clone(docker build --ssh default)."
  ],
  [
   "Dockerfile heredoc의 장점과 주의점은?",
   "RUN <<EOF … EOF로 여러 줄 스크립트를 한 RUN(한 레이어)에 && 와 역슬래시 없이 쓰고, COPY <<EOF /경로로 작은 설정 파일을 컨텍스트 없이 만든다. 가독성과 레이어 수 관리가 좋아진다. 주의: 셸 기본 동작이라 set -e가 자동이 아니므로 스크립트 첫 줄에 set -eu를 넣고, 변수 확장 시점(<<EOF는 빌드 셸에서 확장, <<\"EOF\"는 확장 안 함)을 구분한다."
  ],
  [
   "빌드 비밀 처리의 점검 체계를 기술사 답안으로 제시하면?",
   "① 예방: secret·ssh 마운트 표준화, ARG·ENV 금지 규칙(build check SecretsUsedInArgOrEnv, --check를 CI 게이트로) ② 탐지: docker history·docker save 결과와 provenance를 비밀 스캐너로 검사 ③ 구조: 멀티 스테이지로 빌드 도구·자격증명을 최종 이미지에서 분리 ④ 대응: 노출 시 즉시 키 폐기·재발급과 이미지 삭제(레지스트리에 이미 배포됐다고 가정)."
  ]
 ],
 "notes": "## 1. 개념\n- **RUN --mount**는 BuildKit 전용 Dockerfile 기능으로, RUN 한 단계가 실행되는 동안에만 파일시스템을 덧붙이고 그 결과를 레이어로 커밋하지 않습니다. \"빌드에 필요하지만 이미지에는 남으면 안 되는 것\"(캐시·비밀·SSH 소켓·임시 파일·소스)을 분리하는 장치입니다.\n- 클래식 빌더 시절에는 비밀을 ARG로 넘기고 마지막 단계에서 지우는 방식이 흔했지만, 레이어는 덧쓰기 구조라 앞 레이어·history에 그대로 남습니다(쓰기 시 복사(copy-up)로 지워도 하위 레이어 원본은 유지).\n- heredoc(<<EOF)은 여러 줄 스크립트·파일을 Dockerfile 안에 직접 쓰는 문법으로 Dockerfile 1.4부터 안정 기능입니다.\n\n## 2. 마운트 유형 비교\n| 유형 | 용도 | 원본 | 이미지에 남나 | 핵심 옵션 |\n|---|---|---|---|---|\n| bind(기본) | 소스·스테이지 파일 읽기 | 컨텍스트·스테이지·이미지 | 아니오 | source, from, rw(변경 버려짐) |\n| cache | 패키지·컴파일 캐시 보존 | 빌더의 캐시 저장소 | 아니오 | id, sharing=shared·private·locked, uid |\n| secret | 토큰·자격증명 | 클라이언트 --secret | 아니오 | id, target, env(Dockerfile 1.10.0+), required |\n| ssh | 비공개 Git 접근 | 클라이언트 SSH agent | 아니오 | id(기본 default), required |\n| tmpfs | 임시 작업 공간 | 메모리 | 아니오 | size |\n- 비밀 전달 경로: CLI --secret id=tok,src=파일 또는 env=변수 → 빌드 세션(gRPC) → RUN 실행 중에만 /run/secrets/tok(0400) 또는 환경 변수 → 단계 종료 시 해제. 값은 캐시 키에 들어가지 않습니다(값을 바꿔도 캐시 적중 — 의도된 동작이지만 토큰 교체가 재빌드를 유발하지 않는 점을 알아 둘 것).\n- BuildKit 예약 비밀 GIT_AUTH_TOKEN·GIT_AUTH_HEADER는 원격 Git 컨텍스트를 받을 때 쓰는 \"사전(pre-flight)\" 비밀입니다.\n\n## 3. 실행: ARG 비밀은 새고 --secret은 안 샌다\n~~~dockerfile\n# file: Dockerfile.arg\nFROM busybox\nARG API_TOKEN\nRUN echo \"token length: ${#API_TOKEN}\" > /build-info\n~~~\n\n~~~dockerfile\n# file: Dockerfile.secret\n# syntax=docker/dockerfile:1\nFROM busybox\nRUN --mount=type=secret,id=api_token \\\n    wc -c < /run/secrets/api_token > /build-info\nRUN --mount=type=secret,id=api_token,env=API_TOKEN \\\n    test -n \"$API_TOKEN\" && echo ok >> /build-info\n~~~\n\n~~~sh\nprintf 'tok-DEMO-12345' > token.txt\ndocker build -q -f Dockerfile.arg --build-arg API_TOKEN=tok-DEMO-12345 -t im-buildkit-mounts-arg . >/dev/null\ndocker build -q -f Dockerfile.secret --secret id=api_token,src=token.txt -t im-buildkit-mounts-sec . >/dev/null\n# ① history에 토큰이 보이는 줄 수\ndocker history --no-trunc --format '{{.CreatedBy}}' im-buildkit-mounts-arg | grep -c 'tok-DEMO-12345'          # → 2\ndocker history --no-trunc --format '{{.CreatedBy}}' im-buildkit-mounts-sec | grep -c 'tok-DEMO-12345' || true  # → 0\n# ② 이미지 전체(docker save = OCI 레이아웃)에서 토큰이 든 블롭 수\nfor v in arg sec; do mkdir -p x-$v; docker save im-buildkit-mounts-$v | tar -x -C x-$v\n  echo \"$v: $(grep -rl 'tok-DEMO-12345' x-$v | wc -l)\"; done\n# → arg: 1\n# → sec: 0\n# ③ 비밀은 실제로 쓰였다(길이 14, env= 마운트도 동작)\ndocker run --rm im-buildkit-mounts-sec cat /build-info\n# → 14\n# → ok\n# ④ 출처 증명 mode=max이면 provenance에도 빌드 인자가 기록된다\ndocker build -q --provenance=mode=max -f Dockerfile.arg --build-arg API_TOKEN=tok-DEMO-12345 -t im-buildkit-mounts-max . >/dev/null\nmkdir x-max && docker save im-buildkit-mounts-max | tar -x -C x-max\necho \"max: $(grep -rl 'tok-DEMO-12345' x-max | wc -l)\"                     # → max: 2\n# ⑤ 빌드 체크가 ARG 이름으로 위험을 잡아낸다\n{ docker build --check -f Dockerfile.arg . 2>&1 || true; } | grep -o 'SecretsUsedInArgOrEnv' | head -1   # 경고가 있으면 종료 코드 1 → SecretsUsedInArgOrEnv\ndocker rmi im-buildkit-mounts-arg im-buildkit-mounts-sec im-buildkit-mounts-max >/dev/null\n~~~\n- 해석: ARG 값은 ARG 줄과 그 뒤 RUN 줄(\"RUN 파이프1 API_TOKEN=…\") 두 곳의 history에 남고, 이는 이미지 config 블롭 1개에 들어 있습니다. mode=max 출처 증명(in-toto/SLSA provenance)은 빌드 인자를 기록하므로 블롭이 2개로 늘어납니다.\n\n## 4. 실행: 캐시·tmpfs·bind 마운트와 heredoc\n~~~dockerfile\n# file: Dockerfile\n# syntax=docker/dockerfile:1\nFROM python:3.13-slim\nARG RUN_ID=1\nARG FRESH=0\nRUN --mount=type=cache,id=im-buildkit-mounts-pkg,target=/cache,sharing=locked <<EOF\nset -eu\nif [ \"$FRESH\" = 1 ]; then rm -rf /cache/*; fi\nif [ -f /cache/pkg.whl ]; then echo \"cache: HIT\" > /cache-result\nelse echo \"cache: MISS\" > /cache-result; head -c 1048576 /dev/zero > /cache/pkg.whl; fi\nEOF\nRUN --mount=type=tmpfs,target=/scratch \\\n    --mount=type=bind,source=app.py,target=/src/app.py \\\n    python /src/app.py > /result && grep ' /scratch ' /proc/mounts | cut -d' ' -f3 >> /result\nCOPY <<EOF /etc/app.conf\nmode=demo\nEOF\n~~~\n\n~~~python\n# file: app.py\nimport sys\nprint(f\"python {sys.version_info.major}.{sys.version_info.minor} via bind mount\")\n~~~\n\n~~~sh\ndocker build -q --build-arg RUN_ID=1 --build-arg FRESH=1 -t im-buildkit-mounts-h . >/dev/null\ndocker run --rm im-buildkit-mounts-h cat /cache-result      # → cache: MISS\n# ARG가 바뀌어 단계는 재실행되지만 캐시 마운트 내용은 남아 있다\ndocker build -q --build-arg RUN_ID=2 -t im-buildkit-mounts-h . >/dev/null\ndocker run --rm im-buildkit-mounts-h cat /cache-result      # → cache: HIT\ndocker run --rm im-buildkit-mounts-h sh -c 'cat /result /etc/app.conf'\n# → python 3.13 via bind mount\n# → tmpfs\n# → mode=demo\ndocker run --rm im-buildkit-mounts-h sh -c 'test ! -e /cache && test ! -e /src && echo \"캐시·bind 원본은 이미지에 없음\"'\n# → 캐시·bind 원본은 이미지에 없음\ndocker rmi im-buildkit-mounts-h >/dev/null\n~~~\n\n(이 환경에서는 실행하지 않음: SSH agent와 비공개 Git 저장소가 없음)\n~~~sh-norun\n# Dockerfile: RUN --mount=type=ssh git clone git@github.com:org/private.git /src\neval \"$(ssh-agent)\" && ssh-add ~/.ssh/id_ed25519\ndocker build --ssh default -t app .\n~~~\n\n## 5. 실무 연결·최신 동향\n- **CI에서 캐시 마운트는 기본적으로 원격 캐시(gha·registry)로 내보내지지 않습니다.** 에페메럴 러너에서는 매번 비어 있으므로 Docker 문서는 GitHub Actions용으로 별도 액션(buildkit-cache-dance)을 안내합니다. 상세는 CI 원격 캐시 주제.\n- 쿠버네티스로 이어지는 지점: 런타임 비밀은 Secret·외부 비밀 관리자로, 빌드 비밀은 --secret으로 — 둘을 섞지 않는 것이 원칙입니다(정보보안 노트의 공급망 보안 일반론 참고).\n- 장애 사례: ① .npmrc·pip.conf를 COPY한 뒤 RUN rm으로 지워 이전 레이어에 토큰 잔존 ② env= 비밀을 RUN에서 echo하여 빌드 로그(--progress=plain)에 노출 ③ 토큰 교체 후에도 캐시 적중으로 실패 단계가 재실행되지 않아 혼란.\n- 2024년 이후: secret 마운트의 env 옵션(Dockerfile 1.10.0), 빌드 체크(--check, SecretsUsedInArgOrEnv 등) 도입. 이 환경 BuildKit v0.35.2에서 실행으로 확인.\n\n> 기술사 포인트: \"비밀은 레이어가 아니라 세션으로 흐른다\"를 구조도(CLI → 세션 → RUN 동안만 마운트 → 해제)로 그리고, ARG 노출 경로 3곳(history·config·provenance)을 실증 결과와 함께 제시하면 차별화됩니다.\n> 기술사 포인트: 캐시 마운트는 \"레이어 캐시가 깨져도 남는 증분 캐시\"라는 한 문장으로 레이어 캐시와 대비하세요.",
 "sum": "RUN --mount는 RUN 한 단계 동안만 bind·cache·secret·ssh·tmpfs를 붙이고 레이어로 커밋하지 않아, 빌드에 필요하지만 이미지에 남으면 안 되는 것을 분리한다. ARG·ENV 비밀은 history·config, mode=max provenance에까지 남으므로 --secret(파일 또는 env=)과 빌드 체크로 막는다. 캐시 마운트는 레이어 캐시가 깨져도 남는 증분 캐시이고, heredoc은 여러 줄 스크립트·파일을 한 단계로 깔끔하게 쓰게 한다.",
 "essay": {
  "q": "BuildKit의 RUN --mount 기능에 대하여 가. 마운트 유형(bind·cache·secret·ssh·tmpfs)별 용도와 동작 원리 나. ARG/ENV로 비밀을 전달할 때의 노출 경로와 secret 마운트의 차이 다. CI 환경에서의 적용 방안과 점검 체계를 설명하시오.",
  "intro": "이미지 레이어는 덧쓰기·불변 구조라 한 번 커밋된 데이터는 지워도 남으므로, 빌드 전용 자원을 레이어 밖으로 분리하는 RUN --mount가 공급망 보안과 빌드 성능의 기본 장치가 되었다.",
  "body": [
   "마운트 유형 비교표: 원본·수명·옵션(sharing, env, required, size), 실행 중에만 붙고 커밋되지 않는 원리",
   "ARG 비밀 노출 경로: history(RUN 파이프1 KEY=값)·config 블롭·mode=max provenance 실증, secret은 세션 전달·캐시 키 제외",
   "캐시 마운트 vs 레이어 캐시, heredoc으로 단계 축소, bind로 COPY 없는 소스 사용",
   "CI 적용: --check 게이트, 비밀 스캐너로 history·provenance 검사, 에페메럴 러너의 캐시 마운트 보존 문제, 노출 시 키 폐기"
  ],
  "concl": "빌드 비밀은 \"레이어가 아니라 세션\"으로 흐르게 표준화하고, 빌드 체크·산출물 스캔을 파이프라인 게이트로 두어 사람의 실수를 구조로 막아야 한다.",
  "kw": [
   "RUN --mount",
   "type=secret",
   "type=cache",
   "docker history",
   "provenance",
   "SecretsUsedInArgOrEnv",
   "heredoc",
   "sharing=locked",
   "type=ssh"
  ]
 },
 "rel": [
  "im-buildkit",
  "im-layer-cache",
  "op-secrets"
 ]
},
{
 "id": "im-multiplatform",
 "s": "im",
 "area": "BuildKit·빌드 최적화",
 "title": "buildx 멀티 플랫폼 빌드와 bake",
 "kw": [
  "buildx",
  "빌더 드라이버",
  "이미지 인덱스",
  "BUILDPLATFORM",
  "TARGETPLATFORM",
  "QEMU binfmt",
  "크로스 컴파일",
  "docker buildx bake"
 ],
 "cues": [
  [
   "멀티 플랫폼 이미지는 레지스트리·OCI 수준에서 어떻게 표현되는가?",
   "하나의 태그가 이미지 인덱스(OCI image index, Docker manifest list)를 가리키고, 인덱스의 manifests 배열 각 항목이 platform 필드(os·architecture·variant)를 가진 플랫폼별 이미지 매니페스트를 가리킨다. 런타임은 자기 플랫폼에 맞는 항목을 골라 받는다. BuildKit 기본 출처 증명은 platform unknown/unknown인 attestation-manifest로 같은 인덱스에 함께 들어간다."
  ],
  [
   "멀티 플랫폼 빌드 3가지 방법을 비교하면?",
   "① QEMU 에뮬레이션: binfmt_misc에 등록된 에뮬레이터로 다른 ISA 명령을 실행, Dockerfile 수정 불필요하지만 컴파일·압축이 매우 느림 ② 네이티브 노드: 빌더에 아키텍처별 노드를 --append(또는 Build Cloud), 빠르지만 노드 관리 부담 ③ 크로스 컴파일: FROM --platform=$BUILDPLATFORM으로 빌드 스테이지는 네이티브에서 돌리고 TARGETOS·TARGETARCH로 대상 바이너리 생성, 가장 빠르나 언어·툴체인 지원 필요."
  ],
  [
   "BUILDPLATFORM과 TARGETPLATFORM의 차이와 FROM --platform의 역할은?",
   "BUILDPLATFORM은 빌더 노드의 네이티브 플랫폼, TARGETPLATFORM은 지금 만드는 스테이지의 대상 플랫폼(TARGETOS·TARGETARCH·TARGETVARIANT로 분해)으로 자동 정의되는 빌드 인자다. FROM --platform=$BUILDPLATFORM으로 고정한 스테이지는 대상마다 한 번씩 네이티브로 실행되어 에뮬레이션을 피하고, 최종 스테이지(FROM scratch 등)만 대상 플랫폼으로 조립된다."
  ],
  [
   "buildx 빌더 드라이버 4종(docker·docker-container·kubernetes·remote)의 차이는?",
   "docker: 데몬 내장 BuildKit, 이미지 자동 로드, 설정 제한(containerd 이미지 저장소를 켜면 멀티 플랫폼·더 많은 캐시 백엔드 가능 — Engine 29부터 기본). docker-container: BuildKit을 컨테이너로 띄워 버전·설정 자유, 캐시 독립, 결과는 --load·--push 필요. kubernetes: 파드로 빌더를 띄워 노드 아키텍처별 확장. remote: 이미 운영 중인 buildkitd에 접속."
  ],
  [
   "docker buildx bake는 무엇을 해결하는가?",
   "여러 빌드 타깃(플랫폼·태그·캐시·출력)을 HCL·JSON·Compose 파일에 선언적으로 정의하고 group으로 묶어 한 번에 병렬 빌드한다. 긴 CLI 옵션을 코드로 버전 관리하고, variable·inherits·matrix로 중복을 줄이며, --print로 최종 해석 결과를 JSON으로 검토한다. 2025년 2월 GA(Docker Desktop 4.38 발표)에서 컨텍스트 중복 전송 제거와 --allow 권한(entitlements) 통제가 들어갔다."
  ],
  [
   "Arm 전환(Graviton·Apple Silicon) 때 겪는 대표 장애와 대응은?",
   "① 단일 아키텍처 이미지를 다른 아키텍처에서 실행 시 exec format error ② 네이티브 확장(C 라이브러리·cgo)이 있는 언어는 크로스 컴파일이 어려움 ③ 에뮬레이션 빌드 시간 폭증 ④ 베이스 이미지가 대상 아키텍처를 제공하지 않음. 대응: 인덱스 검사(imagetools inspect)로 플랫폼 확인을 CI 게이트로, 순수 Go·Rust 정적 빌드는 크로스 컴파일, 나머지는 네이티브 Arm 러너·노드."
  ]
 ],
 "notes": "## 1. 개념\n- **buildx**는 BuildKit을 쓰는 docker 빌드 CLI 플러그인으로, 빌더(builder) 인스턴스와 드라이버를 관리하고 멀티 플랫폼·원격 캐시·다양한 출력(이미지·local·tar·oci)을 제공합니다. docker build도 내부적으로 buildx를 거칩니다.\n- **멀티 플랫폼 이미지**는 \"하나의 이름, 여러 아키텍처\": 태그 → 이미지 인덱스 → platform별 매니페스트 → config·레이어. 클라이언트(containerd)가 자기 플랫폼 항목을 고릅니다(상세는 OCI 이미지 명세 노트).\n- 이 환경(Docker Engine 29.10.2)은 containerd 이미지 저장소가 기본이라 **기본 docker 드라이버로도** 멀티 플랫폼 빌드·--load가 됩니다. Docker 문서도 Engine 29.0+는 containerd 이미지 저장소가 기본이라고 명시합니다.\n\n## 2. 방법 비교\n| 방법 | 원리 | 속도 | Dockerfile 변경 | 맞는 경우 |\n|---|---|---|---|---|\n| QEMU 에뮬레이션 | binfmt_misc가 다른 ISA ELF를 qemu-user로 실행 | 느림(컴파일·압축 특히) | 불필요 | 소량 RUN, 빠른 시작 |\n| 네이티브 노드 | 아키텍처별 BuildKit 노드(--append, Build Cloud) | 빠름 | 불필요 | 대규모·C 확장 많은 언어 |\n| 크로스 컴파일 | FROM --platform=$BUILDPLATFORM + TARGETOS·TARGETARCH | 가장 빠름 | 필요 | Go·Rust·Zig 정적 바이너리 |\n\n| 드라이버 | 실행 위치 | 이미지 자동 로드 | 캐시 내보내기 | 멀티 플랫폼 |\n|---|---|---|---|---|\n| docker | dockerd 내장 BuildKit | 예 | containerd 저장소 시 inline·local·registry·gha | containerd 저장소 시 가능 |\n| docker-container | BuildKit 컨테이너 | 아니오(--load) | 전부 | 가능 |\n| kubernetes | 파드 | 아니오 | 전부 | 노드 아키텍처별 확장 |\n| remote | 외부 buildkitd | 아니오 | 전부 | buildkitd 구성에 따름 |\n\n## 3. 실행: bake로 크로스 컴파일하고 ELF 헤더·인덱스 확인\n~~~go\n// file: main.go\npackage main\n\nimport (\n\t\"fmt\"\n\t\"runtime\"\n)\n\nfunc main() { fmt.Printf(\"hello from %s/%s\\n\", runtime.GOOS, runtime.GOARCH) }\n~~~\n\n~~~dockerfile\n# file: Dockerfile\nFROM --platform=$BUILDPLATFORM golang:1.25-alpine AS build\nARG TARGETOS TARGETARCH\nWORKDIR /src\nCOPY main.go .\nRUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags=\"-s -w\" -o /out/hello main.go\n\nFROM scratch\nCOPY --from=build /out/hello /hello\nENTRYPOINT [\"/hello\"]\n~~~\n\n~~~hcl\n# file: docker-bake.hcl\ngroup \"default\" {\n  targets = [\"bin\", \"oci\"]\n}\ntarget \"_common\" {\n  context   = \".\"\n  platforms = [\"linux/amd64\", \"linux/arm64\"]\n}\ntarget \"bin\" {\n  inherits = [\"_common\"]\n  output   = [\"type=local,dest=out\"]\n}\ntarget \"oci\" {\n  inherits = [\"_common\"]\n  output   = [\"type=oci,dest=img.tar\"]\n}\n~~~\n\n~~~python\n# file: elfarch.py\nimport struct, sys\nMACHINE = {62: \"x86-64\", 183: \"AArch64\", 40: \"ARM\", 3: \"i386\"}\nfor path in sys.argv[1:]:\n    with open(path, \"rb\") as f:\n        h = f.read(20)\n    assert h[:4] == b\"\\x7fELF\", path\n    cls = {1: \"ELF32\", 2: \"ELF64\"}[h[4]]\n    (machine,) = struct.unpack(\"<H\", h[18:20])   # e_machine (리틀 엔디언)\n    print(f\"{path}: {cls} e_machine={machine} -> {MACHINE.get(machine, '?')}\")\n~~~\n\n~~~sh\ndocker buildx bake --print 2>/dev/null | jq -r '.group.default.targets | join(\",\")'   # → bin,oci\ndocker buildx bake --print bin 2>/dev/null | jq -c '.target.bin.platforms'           # → [\"linux/amd64\",\"linux/arm64\"]\ndocker buildx bake --progress=quiet >/dev/null 2>&1\npython3 elfarch.py out/*/hello\n# → out/linux_amd64/hello: ELF64 e_machine=62 -> x86-64\n# → out/linux_arm64/hello: ELF64 e_machine=183 -> AArch64\n./out/linux_amd64/hello                                    # → hello from linux/amd64\n./out/linux_arm64/hello 2>/dev/null || echo \"arm64 바이너리: 이 호스트에서 실행 불가 (exit $?)\"\n# → arm64 바이너리: 이 호스트에서 실행 불가 (exit 126)\n# OCI 레이아웃: index.json → 이미지 인덱스 → 플랫폼별 매니페스트 + 출처 증명\nmkdir oci && tar -xf img.tar -C oci\ninner=$(jq -r '.manifests[0].digest' oci/index.json | cut -d: -f2)\njq -r '.mediaType' oci/blobs/sha256/$inner                 # → application/vnd.oci.image.index.v1+json\njq -r '.manifests[] | \"\\(.platform.os)/\\(.platform.architecture) \\(.annotations[\"vnd.docker.reference.type\"] // \"image\")\"' oci/blobs/sha256/$inner\n# → linux/amd64 image\n# → linux/arm64 image\n# → unknown/unknown attestation-manifest\n# → unknown/unknown attestation-manifest\n~~~\n\n## 4. 실행: 이미지 저장소에 멀티 플랫폼 로드와 exec format error\n~~~sh\nif ls /proc/sys/fs/binfmt_misc 2>/dev/null | grep -q qemu; then echo \"QEMU 등록됨\"; else echo \"QEMU binfmt 없음\"; fi   # → QEMU binfmt 없음\nprintf 'FROM busybox\\nENTRYPOINT [\"uname\", \"-m\"]\\n' > Dockerfile\n# RUN이 없으므로 에뮬레이션 없이 arm64 변형도 조립된다\ndocker buildx build -q --platform linux/amd64,linux/arm64 -t im-multiplatform-demo --load . >/dev/null\ndocker image inspect --platform linux/arm64 --format '{{.Os}}/{{.Architecture}}' im-multiplatform-demo   # → linux/arm64\ndocker run --rm im-multiplatform-demo                                                  # → x86_64\ndocker run --rm --platform linux/arm64 im-multiplatform-demo 2>&1 | grep -o 'exec format error' || true   # → exec format error\ndocker rmi im-multiplatform-demo >/dev/null\n~~~\n- 해석: 저장소에는 두 변형이 다 있지만 커널은 AArch64 ELF를 실행하지 못합니다. QEMU binfmt(F 플래그)를 등록하면 같은 명령이 에뮬레이션으로 실행됩니다 — 빌드 시 RUN 단계가 느려지는 이유도 같습니다.\n\n## 5. 실무 연결·최신 동향\n- **Arm 전환**: AWS Graviton·Apple Silicon 확산으로 개발자 노트북(arm64)과 운영 노드(amd64·arm64 혼합)가 달라졌습니다. 단일 아키텍처 이미지가 섞이면 쿠버네티스 노드 일부에서만 CrashLoopBackOff(exec format error)가 나는 전형적 장애가 생깁니다 — CI에서 인덱스의 platform 목록을 검사하세요.\n- **bake**: 2025년 2월 GA(Docker 블로그, Desktop 4.38) — 공유 컨텍스트 중복 전송 제거, --allow 권한 통제(fs.read·fs.write·network.host·security.insecure·ssh), Compose 파일 직접 사용, 변수 검증. 플랫폼 팀은 bake 파일을 \"빌드 계약\"으로 저장소에 두고 CI·로컬이 같은 정의를 씁니다.\n- 기본 출처 증명(attestation-manifest)이 인덱스에 섞이므로, 인덱스를 직접 파싱하는 오래된 도구가 unknown/unknown 항목에서 오동작하는 사례가 있습니다.\n- Docker 문서의 드라이버 표는 docker 드라이버에 멀티 아키텍처를 지원하지 않는 것으로 표시하지만, containerd 이미지 저장소에서는 위 실행처럼 동작합니다(이 환경 BuildKit v0.35.2·buildx v0.39.1).\n\n> 기술사 포인트: \"태그 → 인덱스 → platform별 매니페스트\" 구조도와 3가지 방법 비교표(원리·속도·변경 필요성)를 쓰고, 크로스 컴파일의 핵심을 \"빌드는 BUILDPLATFORM에서, 산출물은 TARGETPLATFORM용으로\"라는 한 줄로 정리하세요.",
 "sum": "멀티 플랫폼 이미지는 태그가 이미지 인덱스를 가리키고 인덱스가 platform 필드별 매니페스트를 가리키는 구조다. 빌드는 QEMU 에뮬레이션·네이티브 노드·크로스 컴파일 세 방법이 있고, FROM --platform=$BUILDPLATFORM과 TARGETOS·TARGETARCH를 쓰는 크로스 컴파일이 가장 빠르다. buildx는 빌더 드라이버(docker·docker-container·kubernetes·remote)를 관리하고, bake는 여러 타깃을 HCL·Compose로 선언해 한 번에 빌드한다.",
 "essay": {
  "q": "Arm 아키텍처 서버 도입에 따른 멀티 플랫폼 컨테이너 이미지 전략에 대하여 가. 멀티 플랫폼 이미지의 구조(이미지 인덱스와 platform) 나. 빌드 방식 3가지 비교(QEMU·네이티브 노드·크로스 컴파일) 다. buildx 드라이버와 bake를 활용한 CI 적용 방안을 설명하시오.",
  "intro": "Graviton·Apple Silicon 확산으로 개발·운영 환경의 CPU 아키텍처가 혼재하면서, 하나의 이미지 이름으로 여러 아키텍처를 배포하는 멀티 플랫폼 이미지가 표준 배포 단위가 되었다.",
  "body": [
   "구조: 태그 → OCI 이미지 인덱스 → platform(os·architecture·variant)별 매니페스트, 출처 증명 attestation-manifest",
   "비교표: QEMU binfmt 에뮬레이션(느림·무수정), 네이티브 노드(빠름·관리 부담), 크로스 컴파일(BUILDPLATFORM·TARGETPLATFORM, 최속)",
   "buildx 드라이버 4종 비교(docker·docker-container·kubernetes·remote)와 containerd 이미지 저장소의 의미",
   "CI 적용: bake 파일로 타깃·플랫폼·캐시 선언, 인덱스 platform 검사 게이트, exec format error 장애 예방"
  ],
  "concl": "언어별로 크로스 컴파일을 1순위, 네이티브 노드를 2순위로 두고 에뮬레이션은 예외로 제한하며, bake로 빌드 정의를 코드화해야 아키텍처 혼재 환경을 안정적으로 운영할 수 있다.",
  "kw": [
   "이미지 인덱스",
   "platform",
   "QEMU",
   "binfmt_misc",
   "BUILDPLATFORM",
   "TARGETPLATFORM",
   "크로스 컴파일",
   "docker-container",
   "bake"
  ]
 },
 "rel": [
  "im-buildkit",
  "ct-oci-image-spec",
  "im-ci-cache"
 ]
},
{
 "id": "im-ci-cache",
 "s": "im",
 "area": "BuildKit·빌드 최적화",
 "title": "CI 파이프라인 빌드 최적화와 원격 캐시",
 "kw": [
  "--cache-to",
  "--cache-from",
  "mode=max",
  "registry 캐시",
  "gha 캐시",
  "에페메럴 러너",
  "Docker Build Cloud",
  "DooD"
 ],
 "cues": [
  [
   "BuildKit 원격 캐시 백엔드 종류와 각각의 특징은?",
   "① inline: 이미지 config에 캐시 메타데이터를 넣어 함께 push, 별도 저장소 불필요하나 min 모드만·image 출력 전용 ② registry: 캐시를 별도 이미지(ref)로 push, mode=max 가능 ③ local: 디렉터리(OCI 레이아웃)에 저장, CI 캐시 디렉터리와 결합 ④ gha: GitHub Actions 캐시 서비스(v2 API만 지원) ⑤ s3·azblob: 객체 스토리지(실험적). 기본 docker 드라이버는 containerd 이미지 저장소일 때 inline·local·registry·gha를 지원한다."
  ],
  [
   "cache mode=min과 mode=max의 차이와 선택 기준은?",
   "min(기본)은 최종 이미지에 들어가는 레이어의 캐시만 내보내 작고 빠르다. max는 멀티 스테이지의 중간 스테이지 단계까지 모두 내보내 적중률이 높지만 용량·업로드 시간이 늘어난다. 최종 스테이지 앞부분이 바뀌어 빌드 스테이지 결과가 다시 필요할 때 min은 빌드 스테이지를 재실행하고 max는 CACHED가 된다. 무거운 의존성 스테이지가 있는 멀티 스테이지 빌드는 max가 유리하다."
  ],
  [
   "에페메럴(일회용) CI 러너에서 빌드가 느린 이유와 대책은?",
   "러너마다 BuildKit 상태가 비어 레이어 캐시·캐시 마운트가 없으므로 매번 콜드 빌드가 된다. 대책: ① --cache-from/--cache-to로 registry·gha·s3 원격 캐시 ② 브랜치별 ref와 main 폴백(cache-from 여러 개) ③ 캐시 마운트는 원격 캐시에 기본 포함되지 않으므로 별도 보존 ④ 상주 원격 빌더(remote 드라이버, kubernetes 드라이버, Docker Build Cloud)로 캐시를 빌더 쪽에 유지."
  ],
  [
   "빌드 시간을 분해해 병목을 찾는 방법은?",
   "빌드 시간 = 컨텍스트 전송 + 베이스 pull + 단계 실행 + 캐시 import/export + push. --progress=plain(또는 rawjson)의 단계별 DONE 시간, 캐시 적중(CACHED) 수, 컨텍스트 크기(.dockerignore)를 측정한다. 흔한 병목은 큰 컨텍스트, 의존성 설치 단계의 캐시 무효화(COPY 순서), mode=max 캐시 export 시간, 에뮬레이션 RUN이다."
  ],
  [
   "BuildKit·Buildah·kaniko를 비교하면? kaniko의 현재 상태는?",
   "BuildKit: Docker 표준 엔진, 병렬 DAG·원격 캐시·멀티 플랫폼, rootless 모드 가능. Buildah: Red Hat 계열 데몬리스 OCI 빌더, Podman과 저장소 공유, Dockerfile 또는 스크립트 빌드. kaniko: 컨테이너 안에서 특권 없이 파일시스템 스냅숏으로 빌드하던 Google 도구였으나 GitHub 저장소가 2025년 6월 3일 보관(archived)되어 더 이상 유지되지 않는다(포크는 별도). 신규 도입은 BuildKit rootless·Buildah가 현실적이다."
  ],
  [
   "DinD와 DooD(소켓 마운트)의 차이와 보안 위험은?",
   "DinD는 컨테이너 안에 별도 dockerd를 띄워 격리되지만 --privileged가 필요하다. DooD는 호스트 /var/run/docker.sock을 마운트해 호스트 데몬을 그대로 쓰므로 빠르고 캐시를 공유하지만, 소켓 접근 = 호스트 root 권한이다(Privileged·/ 바인드·PidMode host 컨테이너를 API로 만들 수 있음). 대안: 원격 BuildKit(rootless)·Build Cloud·kubernetes 드라이버로 빌드 권한을 분리."
  ]
 ],
 "notes": "## 1. 개념\n- CI 빌드는 **상태 없는 러너 + 상태 의존적 캐시**라는 모순을 가집니다. BuildKit 레이어 캐시는 빌더 로컬에 있으므로 러너가 매번 새로 뜨면 캐시가 사라집니다. 원격 캐시(--cache-to로 내보내고 --cache-from으로 가져오기)는 캐시를 빌더 밖으로 꺼내 러너 간에 공유하는 장치입니다.\n- 캐시 내보내기 형식: 캐시 설정(application/vnd.buildkit.cacheconfig.v0, 레이어·레코드 그래프) + 레이어 블롭. BuildKit v0.21부터 image-manifest=true가 기본이라 단일 OCI 매니페스트로 저장됩니다(ECR처럼 인덱스를 못 받는 레지스트리 대응).\n\n## 2. 캐시 백엔드 비교\n| 백엔드 | 저장 위치 | mode=max | 기본 docker 드라이버 | 비고 |\n|---|---|---|---|---|\n| inline | 이미지 config 안 | 불가(min만) | 가능 | image 출력과 함께 push, 가장 단순 |\n| registry | 별도 캐시 이미지 ref | 가능 | containerd 저장소 시 | 브랜치별 ref, 가장 범용 |\n| local | 디렉터리(OCI 레이아웃) | 가능 | containerd 저장소 시 | CI 캐시 디렉터리·아티팩트와 결합 |\n| gha | GitHub Actions 캐시 | 가능 | containerd 저장소 시 | Cache service API v2만 지원 |\n| s3·azblob | 객체 스토리지 | 가능 | 불가(다른 드라이버) | 실험적, 자체 호스팅 러너 |\n- gha 백엔드: 레거시 v1 캐시 서비스가 2025년 4월 15일 종료되어 Buildx v0.21.0·BuildKit v0.20.0 이상이 필요합니다(Docker 문서). 캐시 마운트(type=cache)는 gha 캐시에 기본 보존되지 않습니다.\n\n| 빌드 도구 | 실행 방식 | 특권 | 상태(2026) |\n|---|---|---|---|\n| BuildKit | 데몬(buildkitd)·rootless 가능 | rootless 모드 지원 | Docker 기본, 활발 |\n| Buildah | 데몬리스 CLI | rootless 가능 | Podman 생태계, 활발 |\n| kaniko | 컨테이너 안 스냅숏 | 불필요 | GitHub 저장소 2025-06-03 보관(유지 중단) |\n| Docker Build Cloud | 원격 관리형 BuildKit | 해당 없음 | 유료 구독 포함, 팀 공유 캐시 |\n\n## 3. 실행: local 캐시 mode=min vs mode=max (빌더를 지웠다가 새로 만들어 가져오기)\n~~~dockerfile\n# file: Dockerfile\nFROM base AS deps\nRUN echo \"deps-stage-executed\" && sleep 3 && mkdir -p /deps && echo lib > /deps/lib.txt\n\nFROM base\nCOPY app.sh /app.sh\nCOPY --from=deps /deps /deps\nRUN sh /app.sh > /out.txt\n~~~\n\n~~~sh\necho 'echo app-v1' > app.sh\n# 빌더 컨테이너는 인터넷이 없으므로 베이스 이미지를 OCI 레이아웃으로 넘긴다\nmkdir bb && docker save busybox | tar -x -C bb\ntrap 'docker buildx rm im-ci-cache-b1 >/dev/null 2>&1 || true' EXIT\nB=\"docker buildx build --builder im-ci-cache-b1 --progress=plain --build-context base=oci-layout://./bb:latest --output type=cacheonly .\"\ndocker buildx create --name im-ci-cache-b1 --driver docker-container --bootstrap >/dev/null 2>&1\n$B --cache-to type=local,dest=cache-min,mode=min >/dev/null 2>&1\n$B --cache-to type=local,dest=cache-max,mode=max >/dev/null 2>&1\ndocker buildx rm im-ci-cache-b1 >/dev/null 2>&1          # 빌더 캐시 소멸(에페메럴 러너 흉내)\necho 'echo app-v2' > app.sh                               # 최종 스테이지 앞부분 변경\nfor m in none min max; do\n  docker buildx create --name im-ci-cache-b1 --driver docker-container --bootstrap >/dev/null 2>&1\n  if [ $m = none ]; then log=$($B 2>&1); else log=$($B --cache-from type=local,src=cache-$m 2>&1); fi\n  echo \"$m: CACHED=$(grep -c ' CACHED$' <<<\"$log\" || true) deps재실행=$(grep -c 'deps-stage-executed$' <<<\"$log\" || true)\"\n  docker buildx rm im-ci-cache-b1 >/dev/null 2>&1\ndone\n# → none: CACHED=0 deps재실행=1\n# → min: CACHED=0 deps재실행=1\n# → max: CACHED=1 deps재실행=0\n~~~\n- 해석: COPY app.sh가 바뀌면 그 뒤 COPY --from은 deps 결과가 필요합니다. min 캐시에는 최종 이미지 레이어만 있어 deps를 다시 돌리고, max 캐시에는 중간 스테이지 결과가 있어 CACHED가 됩니다.\n\n## 4. 실행: registry 캐시의 실체와 새 빌더에서의 적중\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nCOPY app.sh /app.sh\nRUN sh /app.sh > /out.txt\nRUN wc -c /out.txt > /size.txt\n~~~\n\n~~~sh\necho 'echo app' > app.sh\ndocker run -d --name im-ci-cache-reg -p 127.0.0.1::5000 registry:2 >/dev/null\nR=127.0.0.1:$(docker port im-ci-cache-reg 5000/tcp | head -1 | cut -d: -f2)\nfor i in $(seq 1 20); do curl -sf http://$R/v2/ >/dev/null && break; sleep 0.5; done\n# 기본 docker 드라이버(containerd 저장소)로 registry 캐시 내보내기\ndocker buildx build -q --cache-to type=registry,ref=$R/im-ci-cache:buildcache,mode=max --output type=cacheonly . >/dev/null 2>&1\nA='Accept: application/vnd.oci.image.manifest.v1+json'\ncurl -s -H \"$A\" http://$R/v2/im-ci-cache/manifests/buildcache | jq -r '.mediaType, .config.mediaType'\n# → application/vnd.oci.image.manifest.v1+json\n# → application/vnd.buildkit.cacheconfig.v0\ncfg=$(curl -s -H \"$A\" http://$R/v2/im-ci-cache/manifests/buildcache | jq -r .config.digest)\ncurl -s http://$R/v2/im-ci-cache/blobs/$cfg | jq -c 'keys'                # → [\"layers\",\"records\"]\n# 캐시가 빈 새 빌더(호스트 네트워크로 레지스트리 접근)가 가져오기\ntrap 'docker buildx rm im-ci-cache-b2 >/dev/null 2>&1 || true' EXIT\ndocker buildx create --name im-ci-cache-b2 --driver docker-container --driver-opt network=host --bootstrap >/dev/null 2>&1\nmkdir bb && docker save busybox | tar -x -C bb\ndocker buildx build --builder im-ci-cache-b2 --progress=plain --build-context busybox=oci-layout://./bb:latest \\\n  --cache-from type=registry,ref=$R/im-ci-cache:buildcache --output type=cacheonly . 2>&1 | grep -c ' CACHED$'   # → 3\n~~~\n\n## 5. 실행: DooD — 소켓을 받은 컨테이너는 호스트를 지배한다\n~~~sh\ndocker run --rm -v /var/run/docker.sock:/var/run/docker.sock nicolaka/netshoot sh -c '\n  S=\"curl -s --unix-socket /var/run/docker.sock\"\n  $S http://localhost/version | jq -r .ApiVersion\n  $S -H \"Content-Type: application/json\" \\\n    -d \"{\\\"Image\\\":\\\"busybox\\\",\\\"Cmd\\\":[\\\"true\\\"],\\\"HostConfig\\\":{\\\"Privileged\\\":true,\\\"Binds\\\":[\\\"/:/host:ro\\\"],\\\"PidMode\\\":\\\"host\\\"}}\" \\\n    \"http://localhost/containers/create?name=im-ci-cache-dood\" | jq -r \"has(\\\"Id\\\")\"'\n# → 1.57\n# → true\ndocker inspect im-ci-cache-dood --format '{{.HostConfig.Privileged}} {{.HostConfig.PidMode}} {{json .HostConfig.Binds}}'\n# → true host [\"/:/host:ro\"]\ndocker rm im-ci-cache-dood >/dev/null\n~~~\n- 해석: 소켓만 받은 일반 컨테이너가 API로 \"특권 + 호스트 루트 바인드 + 호스트 PID\" 컨테이너를 만들 수 있습니다(여기서는 생성만 하고 시작하지 않음). CI 잡에 소켓을 주는 것은 호스트 root를 주는 것과 같습니다.\n\n## 6. 실무 연결·최신 동향\n- 표준 패턴(GitHub Actions 예): cache-from에 브랜치 ref와 main ref를 함께, cache-to는 브랜치 ref에 mode=max. 캐시 export 시간이 이득보다 크면 min으로 내리거나 의존성 스테이지만 분리합니다.\n- **Docker Build Cloud**: docker buildx build를 원격 BuildKit 빌더에서 실행하는 관리형 서비스로, 빌더마다 전용 EC2 인스턴스·EBS 캐시 볼륨, 팀 공유 캐시, 네이티브 멀티 플랫폼을 제공하며 유료 Docker 구독에 포함됩니다(US East 리전만, Docker 문서). 분 단위 한도·가격은 (확인 필요).\n- 쿠버네티스로 이어지는 지점: 클러스터 안 CI(Tekton·Argo Workflows·GitLab Runner)는 DooD 대신 buildkitd rootless 서비스 + remote 드라이버, 또는 kubernetes 드라이버를 씁니다. CI/CD 일반론은 소프트웨어공학 노트.\n- 장애 사례: ① 캐시 ref를 모든 브랜치가 덮어써 적중률 저하 ② mode=max 캐시가 수 GB로 커져 업로드가 빌드보다 오래 걸림 ③ 소켓 마운트 러너에서 잡 하나가 다른 팀 컨테이너를 조작.\n\n> 기술사 포인트: 빌드 시간 분해(컨텍스트·pull·실행·캐시 import/export·push) → 백엔드 비교표 → min/max 선택 기준 → 빌드 권한 분리(DooD 금지, rootless 원격 빌더) 순서로 쓰면 성능과 보안을 함께 다룬 답안이 됩니다.",
 "sum": "에페메럴 CI 러너는 BuildKit 캐시가 비어 매번 콜드 빌드가 되므로 --cache-to/--cache-from으로 inline·registry·local·gha·s3 원격 캐시를 쓴다. mode=min은 최종 레이어만, mode=max는 중간 스테이지까지 내보내 적중률과 용량을 맞바꾼다. kaniko는 2025년 6월 보관되어 BuildKit rootless·Buildah·Build Cloud가 대안이고, 소켓 마운트(DooD)는 호스트 root 권한 부여와 같아 피해야 한다.",
 "essay": {
  "q": "CI 파이프라인의 컨테이너 이미지 빌드 최적화에 대하여 가. 에페메럴 러너 환경의 캐시 문제와 BuildKit 원격 캐시 백엔드 비교 나. cache mode=min/max의 동작 차이와 선택 기준 다. 빌드 도구(BuildKit·Buildah·kaniko) 비교와 DinD/DooD의 보안 위험 및 대안을 설명하시오.",
  "intro": "컨테이너 빌드는 레이어 캐시에 크게 의존하지만 CI 러너는 일회용이므로, 캐시를 빌더 밖으로 꺼내 공유하는 원격 캐시 설계가 빌드 시간과 비용을 좌우한다.",
  "body": [
   "빌드 시간 분해와 에페메럴 러너의 콜드 빌드 문제, 캐시 백엔드 비교표(inline·registry·local·gha·s3)",
   "mode=min/max: 최종 레이어만 vs 중간 스테이지 포함, 멀티 스테이지에서 의존성 스테이지 재실행 여부 실증",
   "빌드 도구 비교: BuildKit(rootless)·Buildah·kaniko(2025년 보관)·Docker Build Cloud",
   "DinD(--privileged) vs DooD(소켓 = 호스트 root) 위험과 rootless 원격 빌더·kubernetes 드라이버 대안"
  ],
  "concl": "캐시는 브랜치·메인 계층으로 설계해 적중률을 높이고, 빌드 권한은 러너에서 분리된 rootless 원격 빌더로 옮겨 성능과 보안을 동시에 확보해야 한다.",
  "kw": [
   "원격 캐시",
   "--cache-from",
   "mode=max",
   "registry",
   "gha",
   "에페메럴",
   "kaniko",
   "DooD",
   "rootless"
  ]
 },
 "rel": [
  "im-buildkit",
  "im-cicd",
  "im-layer-cache"
 ]
}
);
