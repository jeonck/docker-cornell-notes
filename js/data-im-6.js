/* Docker 코넬 노트 데이터 (im6) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "im-dev-workflow",
 "s": "im",
 "area": "개발 워크플로",
 "title": "컨테이너 기반 개발 환경과 테스트",
 "kw": [
  "bind mount",
  "UID 소유권",
  "compose watch",
  "devcontainer.json",
  "docker init",
  "Testcontainers",
  "--target",
  "개발·운영 패리티"
 ],
 "cues": [
  [
   "bind mount로 핫 리로드가 되는 원리와, 단일 파일 bind mount가 편집기 저장 후 옛 내용을 보여 주는 이유는?",
   "bind mount는 호스트 디렉터리의 같은 inode를 컨테이너 마운트 네임스페이스에 그대로 붙이므로, 호스트에서 쓴 내용이 복사 없이 즉시 보인다. 단일 파일 bind mount는 마운트 시점의 inode에 고정되는데, 많은 편집기가 새 파일을 쓰고 rename으로 교체(원자적 저장)하므로 경로는 새 inode를 가리키고 컨테이너는 옛 inode를 계속 본다. 해법은 디렉터리 단위로 마운트하는 것이다."
  ],
  [
   "bind mount에서 UID 소유권 문제가 생기는 이유와 대표 해법 세 가지는?",
   "커널은 이름이 아니라 숫자 UID·GID로 권한을 판정하고, user 네임스페이스가 없으면 컨테이너 root(0) = 호스트 root(0)이다. 그래서 컨테이너가 만든 파일은 호스트에서 root 소유가 되고, 비root UID로 돌리면 호스트 디렉터리에 못 쓴다. 해법: ① --user \"$(id -u):$(id -g)\"로 실행 ② 빌드 인자(ARG UID)로 같은 UID 사용자를 이미지에 생성 ③ Dev Containers의 updateRemoteUserUID처럼 도구가 UID를 맞추게 한다(Docker Desktop은 VM 파일 공유 계층이 소유권을 변환)."
  ],
  [
   "compose watch의 액션 종류와 bind mount 대비 장단점은?",
   "develop.watch에 sync(파일만 컨테이너로 복사), rebuild(이미지 재빌드 후 컨테이너 교체), restart, sync+restart, sync+exec(복사 후 명령 실행)를 정의한다. Compose 2.22.0(Docker Desktop 4.24, 2023-10)에서 GA. 장점은 이미지 내용을 가리지 않고 .dockerignore·ignore 규칙을 따르며 VM 파일 공유 성능 문제를 피하는 것, 단점은 이미지에 stat·mkdir·rmdir가 있어야 하고 컨테이너 USER가 대상 경로에 쓸 수 있어야 하며 양방향 동기화가 아니라는 것이다."
  ],
  [
   "Dev Containers 명세(devcontainer.json)의 핵심 필드와 효과는?",
   "개발 환경 자체를 컨테이너로 선언하는 공개 명세(containers.dev). image·build·dockerComposeFile로 환경을, features로 도구 조각을, postCreateCommand로 초기화를, remoteUser·forwardPorts·customizations로 사용자·포트·IDE 설정을 정한다. VS Code·GitHub Codespaces·devcontainer CLI가 같은 파일을 해석하므로 온보딩 시간과 \"내 PC에서는 됨\" 문제를 줄인다."
  ],
  [
   "Testcontainers가 통합 테스트에서 해결하는 문제와 동작 요소는?",
   "목(mock)·공용 테스트 DB 대신 테스트 코드가 진짜 의존 서비스 컨테이너를 띄우고 끝나면 지운다. 요소: ① Docker API로 컨테이너 생성 ② 무작위 호스트 포트 매핑과 getMappedPort ③ 대기 전략(포트·로그·HTTP 준비 확인) ④ Ryuk 정리 컨테이너로 테스트 프로세스가 죽어도 자원 회수. Docker가 2023년 12월 AtomicJar를 인수해 Docker 생태계 도구가 되었다."
  ],
  [
   "개발 이미지와 운영 이미지를 분리하는 방법과 분리 시 주의점은?",
   "멀티 스테이지의 base → dev(테스트·디버그 도구, 소스 마운트 전제) → prod(최소 런타임, 비root) 스테이지를 두고 docker build --target dev/prod 또는 compose의 build.target으로 고른다. 공통 base를 공유해 OS·런타임 버전 차이를 막고, prod에 테스트 코드·컴파일러·셸 도구가 들어가지 않게 하며, CI는 prod 타깃 산출물을 그대로 승격해야 dev-prod 드리프트가 없다."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너 기반 개발 환경: 언어 런타임·의존 서비스·도구를 로컬 설치 대신 이미지와 Compose로 선언해 \"누구 PC에서나 같은 환경\"을 만드는 방식. 핵심 기술은 ① bind mount(코드 공유) ② compose watch(파일 동기화·자동 재빌드) ③ Dev Containers(IDE까지 포함한 환경 명세) ④ Testcontainers(테스트가 의존 서비스 수명주기를 관리) ⑤ 멀티 스테이지 target(개발·운영 이미지 분리).\n- 기출 경향: 단독 출제 회차는 확인하지 못함. \"DevOps·클라우드 네이티브 개발 환경 표준화\", \"컨테이너 기반 테스트 자동화\" 형태의 응용 문제로 출제 가능.\n\n## 2. bind mount 핫 리로드와 UID 문제\n- bind mount = 호스트 디렉터리를 컨테이너 마운트 네임스페이스에 그대로 붙임(복사 없음). 같은 inode를 공유하므로 변경이 즉시 보이고, 앱 서버의 파일 감시(inotify)가 재시작을 트리거.\n- 함정 ① UID: 커널은 숫자 UID로 판정. userns가 없으면 컨테이너 root가 만든 파일은 호스트 root 소유. ② 단일 파일 마운트 + 원자적 저장(새 파일 → rename)은 옛 inode 고정. ③ 이미지 안의 디렉터리(node_modules 등)를 마운트가 가려 버림 → 익명 볼륨으로 예외 처리.\n\n~~~sh\nmkdir -p src && echo v1 > src/msg.txt\ndocker run -d --name im-dev-workflow-bm -v \"$PWD/src:/app\" busybox sleep 300 >/dev/null\ndocker exec im-dev-workflow-bm cat /app/msg.txt                 # → v1\necho v2 > src/msg.txt                                          # 호스트에서 수정(같은 inode에 덮어쓰기)\ndocker exec im-dev-workflow-bm cat /app/msg.txt                 # → v2  (재빌드·재시작 없음)\ndocker exec im-dev-workflow-bm sh -c 'echo log > /app/root.log'\nstat -c '%u' src/root.log                                      # → 0  (컨테이너 root = 호스트 root)\nchmod 755 src\ndocker run --rm --user 1234:1234 -v \"$PWD/src:/app\" busybox \\\n  sh -c 'echo x > /app/u.log' 2>/dev/null || echo \"UID 1234: 쓰기 거부\"   # → UID 1234: 쓰기 거부\nchown 1234:1234 src\ndocker run --rm --user 1234:1234 -v \"$PWD/src:/app\" busybox sh -c 'echo x > /app/u.log'\nstat -c '%u' src/u.log                                         # → 1234 (호스트엔 이름 없는 숫자 UID)\n# 단일 파일 마운트 + 편집기식 원자적 교체 → 컨테이너는 옛 inode를 계속 봄\necho old > conf.txt\ndocker run -d --name im-dev-workflow-file -v \"$PWD/conf.txt:/conf.txt\" busybox sleep 300 >/dev/null\necho new > conf.tmp && mv conf.tmp conf.txt\ndocker exec im-dev-workflow-file cat /conf.txt                 # → old\n~~~\n\n## 3. compose watch: 동기화와 자동 재빌드\n- compose.yaml의 develop.watch에 경로별 액션을 선언. Compose 2.22.0(Docker Desktop 4.24)에서 GA.\n| 액션 | 동작 | 적합한 변경 |\n|---|---|---|\n| sync | 바뀐 파일을 컨테이너 target으로 복사 | 핫 리로드 되는 소스 |\n| rebuild | 이미지 재빌드 후 컨테이너 교체 | Dockerfile, 의존성 목록 |\n| restart | 컨테이너 재시작 | 설정 파일 |\n| sync+restart | 복사 후 재시작 | 재시작이 필요한 설정 |\n| sync+exec | 복사 후 컨테이너 안에서 명령 실행 | 캐시 무효화·리로드 신호 |\n- 요건: 이미지에 stat·mkdir·rmdir, 컨테이너 USER가 target에 쓰기 가능(COPY --chown). .dockerignore와 ignore 규칙 적용, glob 미지원.\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nENV BUILD_REV=1\nWORKDIR /app\nCOPY src/ /app/\nCMD [\"httpd\", \"-f\", \"-p\", \"8080\", \"-h\", \"/app\"]\n~~~\n\n~~~yaml\n# file: compose.yaml\nname: im-dev-workflow-watch\nservices:\n  web:\n    build: .\n    develop:\n      watch:\n        - action: sync\n          path: ./src\n          target: /app\n        - action: rebuild\n          path: Dockerfile\n~~~\n\n~~~text\n# file: src/index.html\nv1\n~~~\n\n~~~sh\ndocker compose watch > watch.log 2>&1 &        # 원래 포그라운드 도구 — 예시라서 백그라운드\nW=$!\ntrap 'kill $W 2>/dev/null; docker compose down --rmi local >/dev/null 2>&1' EXIT\nwait_for() { for i in $(seq 90); do eval \"$1\" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }\nwait_for 'docker compose exec -T web grep -q v1 /app/index.html'\necho v2 > src/index.html                                   # sync: 재시작 없이 파일만 복사\nwait_for 'docker compose exec -T web grep -q v2 /app/index.html' && echo \"sync 반영\"     # → sync 반영\ndocker compose exec -T web printenv BUILD_REV              # → 1\nsed -i 's/BUILD_REV=1/BUILD_REV=2/' Dockerfile             # rebuild: 재빌드 → 컨테이너 교체\nwait_for '[ \"$(docker compose exec -T web printenv BUILD_REV)\" = 2 ]' && echo \"rebuild 반영\"  # → rebuild 반영\n~~~\n\n## 4. Dev Containers·docker init·Testcontainers\n| 구분 | Dev Containers | docker init | Testcontainers |\n|---|---|---|---|\n| 정체 | 개발 환경 공개 명세 | 시작용 파일 생성기 | 테스트용 라이브러리 |\n| 산출물·입력 | devcontainer.json | Dockerfile, compose.yaml, .dockerignore, README.Docker.md | 테스트 코드 안의 API 호출 |\n| 범위 | IDE·도구·사용자까지 | 앱 컨테이너화 골격 | 의존 서비스 수명주기 |\n| 해석 주체 | VS Code, Codespaces, devcontainer CLI | Docker Desktop CLI | Java·Go·Python·Node 등 언어별 구현 |\n- docker init은 공식 문서상 Docker Desktop이 제공하는 명령이며(템플릿: ASP.NET Core·Go·Java·Node·PHP·Python·Rust·Other), 이 환경의 Engine CLI 29.10.2에는 없다.\n- Testcontainers: 무작위 포트 매핑 + 대기 전략 + Ryuk 정리 컨테이너. 아래는 그 수명주기를 셸로 풀어 쓴 것(라이브러리는 이 과정을 코드 API로 감쌈).\n\n~~~python\n# file: app.py\nimport os, urllib.request\n\ndef fetch(url):\n    with urllib.request.urlopen(url, timeout=5) as r:\n        return r.read().decode().strip()\n\nif __name__ == \"__main__\":\n    print(fetch(os.environ[\"DEP_URL\"]))\n~~~\n\n~~~python\n# file: tests/test_integration.py\nimport os, unittest\nfrom app import fetch\n\nclass DepTest(unittest.TestCase):\n    def test_ping(self):\n        self.assertEqual(fetch(os.environ[\"DEP_URL\"]), \"pong\")\n~~~\n\n~~~dockerfile\n# file: Dockerfile\n# syntax=docker/dockerfile:1\nFROM python:3.13-slim AS base\nWORKDIR /app\nCOPY app.py .\n\nFROM base AS dev\nCOPY tests/ tests/\nCMD [\"python\", \"-m\", \"unittest\", \"discover\", \"-s\", \"tests\", \"-v\"]\n\nFROM base AS prod\nUSER 65532:65532\nCMD [\"python\", \"app.py\"]\n~~~\n\n~~~sh\ntrap 'docker rm -f im-dev-workflow-dep >/dev/null 2>&1; docker network rm im-dev-workflow-net >/dev/null 2>&1; docker rmi im-dev-workflow-app:dev im-dev-workflow-app:prod >/dev/null 2>&1' EXIT\ndocker build -q --target dev  -t im-dev-workflow-app:dev  . >/dev/null\ndocker build -q --target prod -t im-dev-workflow-app:prod . >/dev/null\ndocker run --rm im-dev-workflow-app:prod sh -c 'test -d /app/tests' || echo \"prod에는 tests 없음\"   # → prod에는 tests 없음\n# ① 의존 서비스 기동(무작위 호스트 포트)  ② 준비 대기  ③ 테스트  ④ 정리(trap = Ryuk 역할)\ndocker network create im-dev-workflow-net >/dev/null\ndocker run -d --name im-dev-workflow-dep --network im-dev-workflow-net -p 127.0.0.1::8080 busybox \\\n  sh -c 'mkdir -p /www && echo pong > /www/ping && httpd -f -p 8080 -h /www' >/dev/null\nHP=$(docker port im-dev-workflow-dep 8080/tcp | head -1)       # getMappedPort에 해당\nfor i in $(seq 30); do curl -sf \"http://$HP/ping\" >/dev/null && break; sleep 0.5; done\ncurl -s \"http://$HP/ping\"                                      # → pong\ndocker run --rm --network im-dev-workflow-net -e DEP_URL=http://im-dev-workflow-dep:8080/ping \\\n  im-dev-workflow-app:dev 2>&1 | tail -1                       # → OK\n~~~\n\n## 5. 실무 연결·최신 동향\n- 효과: 온보딩 시간 단축, 의존 서비스 버전 고정, CI와 로컬이 같은 이미지 사용. 함정: dev 이미지에만 있는 도구에 의존한 코드, root 소유 산출물, .env 비밀 커밋, Desktop VM 파일 공유 성능.\n- 플랫폼 팀 관점: 골든 패스 템플릿(devcontainer.json + compose.yaml + Dockerfile의 dev/prod target)을 제공하고, CI는 prod target만 승격(im-cicd). 쿠버네티스 개발 루프(Tilt·Skaffold 등)는 같은 아이디어를 클러스터로 확장한 것.\n\n> 기술사 포인트: \"개발 환경 표준화\"는 도구 나열보다 ① 코드 공유 방식(bind mount 대 watch)의 커널 수준 차이 ② UID·inode 함정 ③ dev-prod 패리티를 target 분리로 지키는 구조를 함께 써야 고득점. 결론은 \"환경을 코드로 선언하고 운영 산출물은 하나만 승격\"으로 맺는다.",
 "sum": "컨테이너 개발 환경은 bind mount(같은 inode 공유로 즉시 반영, 대신 UID·단일 파일 inode 함정), compose watch(sync·rebuild 등 액션으로 복사·재빌드, Compose 2.22 GA), Dev Containers 명세, Testcontainers(테스트가 의존 컨테이너 수명주기 관리)로 구성된다. 멀티 스테이지 target으로 dev/prod 이미지를 분리하되 공통 base를 공유하고 prod 산출물만 승격해 드리프트를 막는다.",
 "essay": {
  "q": "컨테이너 기반 개발 환경 표준화에 대하여 가. bind mount와 compose watch의 동작 원리 비교 나. bind mount의 UID·소유권 문제와 해결 방안 다. Dev Containers·Testcontainers를 활용한 개발·테스트 표준화와 개발·운영 이미지 분리 전략을 설명하시오.",
  "intro": "\"내 PC에서는 된다\" 문제와 온보딩 비용을 줄이기 위해 개발 환경·의존 서비스·테스트 환경을 컨테이너로 선언하는 방식이 표준이 되었다.",
  "body": [
   "bind mount(같은 inode 공유·즉시 반영·이미지 내용 가림) 대 compose watch(sync·rebuild·sync+restart·sync+exec, 복사 기반, stat·mkdir 요건) 비교표",
   "UID 문제: 숫자 UID 판정, 컨테이너 root=호스트 root, --user·ARG UID·updateRemoteUserUID·userns, 단일 파일 마운트의 inode 고정 함정",
   "Dev Containers(devcontainer.json: image·features·postCreateCommand·remoteUser)와 Testcontainers(무작위 포트·대기 전략·Ryuk 정리)",
   "멀티 스테이지 base→dev→prod와 --target, prod 산출물 단일 승격으로 dev-prod 패리티 확보"
  ],
  "concl": "개발 환경도 코드로 선언·버전 관리하고, 운영에 나가는 이미지는 CI가 만든 prod 타깃 하나만 승격하는 것이 표준화의 핵심이라고 본다.",
  "kw": [
   "bind mount",
   "inode",
   "UID",
   "compose watch",
   "sync",
   "rebuild",
   "devcontainer.json",
   "Testcontainers",
   "--target"
  ]
 },
 "rel": [
  "im-compose",
  "im-multistage",
  "im-cicd"
 ]
},
{
 "id": "im-cicd",
 "s": "im",
 "area": "개발 워크플로",
 "title": "CI/CD와 GitOps 속의 컨테이너 이미지",
 "kw": [
  "build once promote",
  "다이제스트 고정",
  "docker/build-push-action",
  "DooD",
  "DinD",
  "rootless BuildKit",
  "GitOps",
  "정책 게이트"
 ],
 "cues": [
  [
   "컨테이너 이미지 CI/CD 파이프라인의 표준 단계와 \"한 번 빌드, 다이제스트로 승격\" 원칙은?",
   "빌드 → 테스트(test 스테이지) → 레지스트리 푸시 → 스캔·SBOM → 서명·출처 증명 → 환경별 승격 → 배포. 환경마다 다시 빌드하면 베이스 이미지·의존성이 달라질 수 있으므로, CI가 한 번 만든 매니페스트 다이제스트(sha256)를 스테이징·운영에 그대로 승격하고 배포 매니페스트에도 다이제스트로 고정한다. 태그는 사람용 별칭, 다이제스트는 불변 식별자다."
  ],
  [
   "DinD, DooD, rootless BuildKit의 구조와 보안상 차이는?",
   "DinD는 CI 컨테이너 안에 별도 dockerd를 띄우며 --privileged가 필요해 격리가 약하다. DooD는 호스트 /var/run/docker.sock을 마운트해 호스트 데몬을 쓰므로 소켓 접근 = 호스트 root 권한이고, 만든 컨테이너는 형제이며 -v 경로는 호스트 기준이다. rootless BuildKit은 user 네임스페이스로 비root 빌드 데몬을 돌려 데몬 탈취 시 피해를 줄이지만 커널 설정(userns·seccomp 프로필)이 필요하다."
  ],
  [
   "레지스트리에서 이미지를 재빌드 없이 승격(retag)하는 원리는?",
   "레지스트리의 태그는 매니페스트 다이제스트를 가리키는 포인터다. 매니페스트를 GET해 새 태그로 그대로 PUT하면(같은 바이트 → 같은 sha256) 레이어 전송 없이 승격된다. docker buildx imagetools create, crane, oras, regctl이 이를 수행하며, 다른 저장소로 옮길 땐 blob mount나 복사가 추가된다. 승격 후 다이제스트가 같은지 검증하는 것이 게이트다."
  ],
  [
   "GitOps(Argo CD·Flux)에서 컨테이너 이미지가 배포되고 롤백되는 흐름은?",
   "CI는 이미지를 푸시한 뒤 Git의 배포 매니페스트(이미지@다이제스트)를 갱신하는 커밋만 만든다. 클러스터 안의 컨트롤러(Argo CD Application, Flux Kustomization)가 Git 상태를 끌어와(pull) 실제 상태를 수렴시키고 드리프트를 되돌린다. 롤백은 git revert로 이전 다이제스트를 되살리는 것이며, 이력·감사 추적이 Git에 남는다."
  ],
  [
   "GitHub Actions에서 Docker 공식 액션으로 빌드·푸시하는 구성은?",
   "docker/login-action(레지스트리 로그인), docker/setup-buildx-action(빌더), docker/metadata-action(태그·라벨 생성), docker/build-push-action(빌드·푸시, cache-from/to·provenance·sbom 입력)을 조합한다. 2026년 말 docs.docker.com 가이드 예시는 각각 v4·v4·v6·v7이며, Docker GitHub Builder 재사용 워크플로(docker/github-builder)는 서명·출처 증명까지 묶는다. 액션은 메이저 태그 또는 커밋 SHA로 고정한다."
  ],
  [
   "배포 전 정책 게이트에 넣을 검사 항목과 집행 위치는?",
   "① 테스트 통과 ② 취약점 임계치(심각도·수정 가능 여부) ③ SBOM 금지 패키지·라이선스 ④ 비root USER·라벨 등 이미지 설정 ⑤ 서명·출처 증명 검증 ⑥ 허용 레지스트리·다이제스트 고정 여부. CI 단계(파이프라인 실패)와 클러스터 입장 제어(Kyverno verifyImages, Sigstore policy-controller 등) 양쪽에 두어 우회를 막는다."
  ]
 ],
 "notes": "## 1. 개념과 파이프라인 단계\n- 컨테이너 CI/CD: 소스 커밋을 불변 아티팩트(이미지 매니페스트 다이제스트)로 바꾸고, 그 아티팩트를 검증·승격해 배포하는 자동화. 원칙은 **한 번 빌드, 다이제스트로 승격(build once, promote by digest)**.\n~~~text\ncommit → build(test 스테이지) → push(sha 태그) → scan·SBOM → sign·attest\n       → promote(태그 이동, 같은 다이제스트) → GitOps 저장소 커밋 → 컨트롤러가 클러스터 수렴\n~~~\n- 기출 경향: 회차 미확인. \"DevSecOps 파이프라인\", \"소프트웨어 공급망 보안\", \"GitOps\" 응용 문제로 출제 가능. CI/CD 일반론은 소프트웨어공학 노트, 서명·SBOM 상세는 op-supply-chain.\n\n## 2. 실행: 로컬 미니 파이프라인\n- test 스테이지가 실패하면 빌드가 실패해 파이프라인이 멈춘다(fail-closed). 스캔 단계 대신 syft SBOM + 정책 게이트(취약점 스캔은 op-image-scan).\n\n~~~python\n# file: app.py\ndef add(a, b):\n    return a + b\n\nif __name__ == \"__main__\":\n    print(\"app ok\", add(2, 3))\n~~~\n\n~~~python\n# file: test_app.py\nimport unittest\nfrom app import add\n\nclass T(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(add(2, 3), 5)\n~~~\n\n~~~dockerfile\n# file: Dockerfile\n# syntax=docker/dockerfile:1\nFROM python:3.13-slim AS base\nWORKDIR /app\nCOPY app.py .\n\nFROM base AS test\nCOPY test_app.py .\nRUN python -m unittest -q 2> /test-result.txt\n\nFROM base AS final\nUSER 65532:65532\nCMD [\"python\", \"app.py\"]\n~~~\n\n~~~sh\ndocker run -d --name im-cicd-reg -p 127.0.0.1::5000 registry:2 >/dev/null\nREG=$(docker port im-cicd-reg 5000/tcp | head -1); IMG=\"$REG/im-cicd-app:sha-abc1234\"\ntrap 'docker rmi -f im-cicd-test \"$IMG\" >/dev/null 2>&1; docker images -q \"$REG/im-cicd-app\" | xargs -r docker rmi -f >/dev/null 2>&1' EXIT\ndocker build -q --target test -t im-cicd-test . >/dev/null && echo \"① 테스트 통과\"           # → ① 테스트 통과\nmkdir bad && cp app.py test_app.py Dockerfile bad/ && sed -i 's/, 5)/, 6)/' bad/test_app.py\ndocker build -q --target test bad >/dev/null 2>&1 || echo \"① 깨진 테스트 → 빌드 실패, 중단\"  # → ① 깨진 테스트 → 빌드 실패, 중단\ndocker build -q --target final -t \"$IMG\" . >/dev/null\ndocker save \"$IMG\" -o img.tar\ndocker run --rm -v \"$PWD:/w\" anchore/syft:latest docker-archive:/w/img.tar -o syft-json=/w/sbom.json -q\nUSER_CFG=$(docker image inspect -f '{{.Config.User}}' \"$IMG\")\npython3 - \"$USER_CFG\" <<'EOF'\nimport json, sys\nnames = {a[\"name\"] for a in json.load(open(\"sbom.json\"))[\"artifacts\"]}\nbad = names & {\"gcc\", \"make\", \"openssh-server\"}\nok = \"python\" in names and not bad and sys.argv[1] not in (\"\", \"0\", \"root\")\nprint(\"② 정책 게이트:\", \"통과\" if ok else f\"차단 {sorted(bad)}\")      # → ② 정책 게이트: 통과\nsys.exit(0 if ok else 1)\nEOF\ndocker push -q \"$IMG\" >/dev/null\nD=$(curl -sI -H 'Accept: application/vnd.oci.image.index.v1+json' -H 'Accept: application/vnd.oci.image.manifest.v1+json' \\\n  \"http://$REG/v2/im-cicd-app/manifests/sha-abc1234\" | tr -d '\\r' | awk -F': ' 'tolower($1)==\"docker-content-digest\"{print $2}')\necho \"$D\" | grep -Eq '^sha256:[0-9a-f]{64}$' && echo \"③ 푸시, 다이제스트 확보\"              # → ③ 푸시, 다이제스트 확보\ndocker rmi -f \"$IMG\" >/dev/null                                 # 로컬 사본 제거 → 레지스트리에서 받아 실행\ndocker pull -q \"$REG/im-cicd-app@$D\" >/dev/null\ndocker run --rm \"$REG/im-cicd-app@$D\"                            # → app ok 5\n~~~\n\n## 3. 실행: 승격과 GitOps 롤백\n- 승격 = 같은 매니페스트에 새 태그. GitOps 저장소에는 이미지@다이제스트를 기록하고, 롤백은 git revert.\n\n~~~sh\ndocker run -d --name im-cicd-reg -p 127.0.0.1::5000 registry:2 >/dev/null\nREG=$(docker port im-cicd-reg 5000/tcp | head -1)\ntrap 'docker images -q \"$REG/im-cicd-app\" | xargs -r docker rmi -f >/dev/null 2>&1' EXIT\ndg() { curl -sI -H 'Accept: application/vnd.oci.image.index.v1+json' -H 'Accept: application/vnd.oci.image.manifest.v1+json' \\\n  \"http://$REG/v2/im-cicd-app/manifests/$1\" | tr -d '\\r' | awk -F': ' 'tolower($1)==\"docker-content-digest\"{print $2}'; }\nfor v in 1 2; do\n  printf 'FROM busybox\\nCMD [\"echo\", \"release v%s\"]\\n' $v | docker build -q -t \"$REG/im-cicd-app:sha-v$v\" - >/dev/null\n  docker push -q \"$REG/im-cicd-app:sha-v$v\" >/dev/null\ndone\nD1=$(dg sha-v1); D2=$(dg sha-v2)\ndocker buildx imagetools create -t \"$REG/im-cicd-app:prod\" \"$REG/im-cicd-app:sha-v1\" >/dev/null 2>&1\n[ \"$(dg prod)\" = \"$D1\" ] && echo \"prod 승격: sha-v1과 같은 다이제스트(재빌드 없음)\"        # → prod 승격: sha-v1과 같은 다이제스트(재빌드 없음)\ngit init -q gitops && cd gitops\ngc() { git -c user.name=ci -c user.email=ci@example.invalid commit -q -am \"$1\"; }\necho \"image: $REG/im-cicd-app@$D1\" > deploy.yaml && git add deploy.yaml && gc \"deploy v1\"\necho \"image: $REG/im-cicd-app@$D2\" > deploy.yaml && gc \"deploy v2\"\ngit -c user.name=ci -c user.email=ci@example.invalid revert --no-edit HEAD >/dev/null\ngrep -q \"$D1\" deploy.yaml && echo \"롤백: 매니페스트가 v1 다이제스트로 복귀\"                 # → 롤백: 매니페스트가 v1 다이제스트로 복귀\ngit log --oneline | wc -l                                       # → 3  (배포 이력 = Git 이력)\ndocker images -q \"$REG/im-cicd-app\" | xargs -r docker rmi -f >/dev/null\ndocker run --rm \"$(awk '{print $2}' deploy.yaml)\" 2>/dev/null   # → release v1  (컨트롤러의 수렴을 흉내)\n~~~\n\n## 4. CI 빌드 실행 방식 비교\n| 방식 | 구조 | 권한·위험 | 캐시·속도 |\n|---|---|---|---|\n| DinD | CI 컨테이너 안 별도 dockerd | --privileged 필요, 격리 약화 | 작업마다 캐시 초기화 |\n| DooD | 호스트 docker.sock 마운트 | 소켓 = 호스트 root, 형제 컨테이너 | 호스트 캐시 공유(오염 위험) |\n| rootless BuildKit | 비root buildkitd(userns) | 데몬 탈취 피해 축소 | 원격 캐시(registry·gha) 필수 |\n| 원격 빌더 | buildx remote·클라우드 빌더 | 러너에 데몬 없음 | 빌더에 캐시 상주 |\n- Kaniko는 원 저장소가 보관(archived) 처리되어 더 이상 유지되지 않는다고 README에 공지됨 → 신규 도입은 BuildKit 계열 권장.\n\n~~~sh\ndocker pull -q docker:cli >/dev/null\ndocker run -d --name im-cicd-sibling busybox sleep 300 >/dev/null\ndocker run --rm --name im-cicd-job -v /var/run/docker.sock:/var/run/docker.sock docker:cli sh -c '\n  docker ps --filter name=im-cicd-sibling --format \"{{.Names}}\"\n  docker run -d --name im-cicd-child busybox sleep 300 >/dev/null\n  docker run --rm -v /:/host:ro busybox test -f /host/etc/os-release && echo \"호스트 루트 파일시스템 읽기 가능\"\n  mkdir -p /ws && echo hi > /ws/a.txt\n  docker run --rm --mount type=bind,src=/ws,dst=/w busybox true 2>&1 | grep -o \"bind source path does not exist\" || true'\n# → im-cicd-sibling                     (CI 작업 안에서 호스트의 다른 컨테이너가 보임)\n# → 호스트 루트 파일시스템 읽기 가능      (소켓 = 호스트 root 권한)\n# → bind source path does not exist     (-v 경로는 작업 컨테이너가 아니라 호스트 기준)\ndocker ps --filter name=im-cicd-child --format '{{.Names}}'     # → im-cicd-child (작업이 끝나도 형제로 남음)\n~~~\n\n## 5. GitHub Actions 예시와 정책 게이트\n(이 환경에서는 실행하지 않음: GitHub 러너가 필요)\n~~~yaml\njobs:\n  build:\n    runs-on: ubuntu-latest\n    permissions: { contents: read, packages: write, id-token: write }\n    steps:\n      - uses: docker/login-action@v4\n        with: { registry: ghcr.io, username: \"${{ github.actor }}\", password: \"${{ secrets.GITHUB_TOKEN }}\" }\n      - uses: docker/setup-buildx-action@v4\n      - id: meta\n        uses: docker/metadata-action@v6\n        with: { images: ghcr.io/org/app, tags: \"type=sha\" }\n      - uses: docker/build-push-action@v7\n        with:\n          push: true\n          tags: ${{ steps.meta.outputs.tags }}\n          cache-from: type=gha\n          cache-to: type=gha,mode=max\n          provenance: mode=max\n          sbom: true\n~~~\n- 게이트는 두 겹: CI(테스트·스캔 임계치·SBOM 정책 실패 시 중단)와 클러스터 입장 제어(서명·출처 검증, 허용 레지스트리, 다이제스트 강제). 쿠버네티스 쪽 집행 상세는 정보보안 노트.\n\n## 6. 실무 연결·최신 동향\n- GitOps: Argo CD(Application 동기화·self-heal), Flux(이미지 자동화 컨트롤러가 Git 커밋 생성). CI는 클러스터 자격 증명을 갖지 않고 Git만 쓴다(pull 모델).\n- 장애 사례: :latest 배포로 롤백 불가, 환경별 재빌드로 운영만 다른 의존성, DooD 소켓 노출로 러너 탈취, 캐시 오염.\n- 동향: 공식 가이드 액션 메이저 버전(login v4, setup-buildx v4, metadata v6, build-push v7), Docker GitHub Builder 재사용 워크플로(기본 sign: auto로 출처 증명 서명).\n\n> 기술사 포인트: 파이프라인 그림에 \"불변 식별자(다이제스트)가 어디서 생기고 어디까지 그대로 가는가\"를 화살표로 표시하고, 빌드 실행 방식(DinD·DooD·rootless) 비교표와 2중 정책 게이트를 덧붙이면 DevSecOps 답안이 완성된다.",
 "sum": "컨테이너 CI/CD는 빌드→테스트→푸시→스캔·SBOM→서명→승격→GitOps 배포로 흐르며, 핵심은 한 번 만든 매니페스트 다이제스트를 재빌드 없이 승격하고 배포 매니페스트에 고정하는 것이다. CI 빌드 방식은 DinD(privileged)·DooD(소켓=호스트 root)·rootless BuildKit의 보안 트레이드오프를 비교해 고르고, 정책 게이트는 CI와 클러스터 입장 제어 두 곳에 둔다. GitOps 롤백은 git revert로 이전 다이제스트를 되살리는 것이다.",
 "essay": {
  "q": "컨테이너 이미지 기반 CI/CD와 GitOps에 대하여 가. 파이프라인 단계와 \"한 번 빌드, 다이제스트로 승격\" 원칙 나. CI 환경의 이미지 빌드 방식(DinD, DooD, rootless BuildKit) 비교와 보안 고려사항 다. GitOps 연계 배포·롤백과 정책 게이트 설계를 설명하시오.",
  "intro": "컨테이너 이미지는 배포 단위이자 공급망 아티팩트이므로, CI/CD는 이를 불변 식별자로 만들고 검증된 것만 승격하는 체계여야 한다.",
  "body": [
   "단계: 빌드(test 스테이지 fail-closed)→푸시→스캔·SBOM→서명·출처 증명→승격→배포, 태그(별칭) 대 다이제스트(불변) 구분",
   "DinD(--privileged)·DooD(docker.sock=호스트 root, 형제 컨테이너, 호스트 경로)·rootless BuildKit(userns)·원격 빌더 비교표",
   "레지스트리 승격(매니페스트 재태깅, imagetools·crane), GitOps(Argo CD·Flux pull 모델, Git 커밋=배포 이력, git revert 롤백)",
   "정책 게이트 2중화: CI(테스트·취약점 임계치·SBOM 정책·비root) + 입장 제어(서명 검증·허용 레지스트리·다이제스트 강제)"
  ],
  "concl": "배포 자동화의 신뢰는 속도가 아니라 \"검증된 바로 그 다이제스트만 운영에 간다\"는 추적성에서 나오며, 이를 Git과 정책 엔진으로 강제해야 한다고 본다.",
  "kw": [
   "다이제스트",
   "승격",
   "DinD",
   "DooD",
   "docker.sock",
   "rootless BuildKit",
   "GitOps",
   "git revert",
   "정책 게이트"
  ]
 },
 "rel": [
  "im-ci-cache",
  "im-tagging",
  "op-supply-chain"
 ]
},
{
 "id": "im-to-k8s",
 "s": "im",
 "area": "개발 워크플로",
 "title": "Docker에서 쿠버네티스로: 다음 계층",
 "kw": [
  "오케스트레이션",
  "dockershim 제거",
  "CRI",
  "containerd",
  "Pod",
  "Deployment",
  "kompose",
  "Compose Bridge"
 ],
 "cues": [
  [
   "단일 호스트 Docker(또는 Compose)의 한계와 오케스트레이터가 필요한 이유는?",
   "① 스케줄링: 여러 노드의 자원을 보고 배치하지 못함 ② 자가 치유: 호스트가 죽으면 restart 정책도 함께 죽음 ③ 스케일·롤링 업데이트·롤백의 선언적 관리 부재 ④ 다중 호스트 서비스 디스커버리·부하 분산 부재. 오케스트레이터는 원하는 상태(desired state)를 저장하고 컨트롤 루프로 실제 상태를 계속 수렴시킨다."
  ],
  [
   "쿠버네티스 1.24의 dockershim 제거가 의미하는 것과 Docker 이미지가 계속 도는 이유는?",
   "1.24(2022-05)에서 kubelet 안의 Docker 전용 어댑터(dockershim)가 제거되어 kubelet은 CRI(gRPC RuntimeService·ImageService) 구현체(containerd CRI 플러그인, CRI-O)만 직접 쓴다. Docker Engine을 계속 쓰려면 외부 어댑터 cri-dockerd가 필요하다. 이미지는 OCI 이미지·배포 명세를 따르는 아티팩트이므로 docker build 산출물을 containerd·CRI-O가 그대로 받아 runc 같은 OCI 런타임으로 실행한다."
  ],
  [
   "Docker·Compose 개념을 쿠버네티스 객체로 대응시키면?",
   "container → Pod 안의 container(Pod가 최소 배치 단위, 네트워크·볼륨 공유), compose service → Deployment(복제·롤링) + Service(안정된 이름·부하 분산), named volume → PVC/PV(StorageClass 동적 할당), network → CNI 플러그인 + NetworkPolicy, healthcheck → readiness/liveness/startup probe, restart → restartPolicy(Deployment는 Always), environment·env_file → ConfigMap·Secret, ports 공개 → Service type·Ingress/Gateway."
  ],
  [
   "Docker HEALTHCHECK를 쿠버네티스 probe로 옮길 때 readiness와 liveness 중 무엇이 의미상 가까운가?",
   "Docker 단독에서 HEALTHCHECK는 상태를 unhealthy로 표시할 뿐 재시작하지 않는다(Swarm은 교체). readiness probe는 실패 시 Service 엔드포인트에서 빼기만 하므로 의미가 더 가깝고, liveness는 실패 시 컨테이너를 죽이므로 느린 의존성 때문에 재시작 폭주를 부를 수 있다. 변환 도구가 liveness로 옮겼다면 검토가 필요하다."
  ],
  [
   "Compose 파일을 쿠버네티스 매니페스트로 바꾸는 도구와 한계는?",
   "kompose(kubernetes.io 문서의 변환 도구), Docker의 Compose Bridge(docker compose bridge convert, 변환 템플릿 이미지로 Kubernetes 매니페스트와 Kustomize 오버레이 생성, 공식 문서 요건 Docker Desktop 4.43+). 한계: depends_on 순서·build·bind mount·privileged·network_mode는 대응이 없거나 위험하고, 자원 제한·복제 수·probe 종류가 기대와 다르게 나올 수 있어 출력은 출발점일 뿐 리뷰가 필수다."
  ],
  [
   "Compose 모델을 직접 변환할 때 docker compose config를 먼저 거치는 이유는?",
   "docker compose config는 Compose 명세에 따라 파일 병합·변수 치환·기본값·단위 정규화(예: 64M → 67108864 바이트, 포트 문자열 → 객체)를 끝낸 정규 모델을 출력한다(--format json). 변환기는 사람이 쓴 다양한 문법 대신 이 정규 모델만 해석하면 되므로 단순하고 정확해진다. Compose Bridge도 정규화된 모델을 템플릿에 넣는 구조다."
  ]
 ],
 "notes": "## 1. 개념: 왜 다음 계층이 필요한가\n- Docker·Compose는 \"한 호스트에서 컨테이너를 실행\"하는 계층. 운영 규모에서는 ① 다중 노드 스케줄링 ② 노드 장애 시 자가 치유 ③ 선언적 스케일·롤링 업데이트·롤백 ④ 다중 호스트 서비스 디스커버리가 필요 → 오케스트레이터(쿠버네티스)가 원하는 상태를 etcd에 저장하고 컨트롤러가 실제 상태를 수렴시킨다(조정 루프).\n- 쿠버네티스 자체는 이 사이트의 범위 밖. 여기서는 \"Docker 지식이 어디서 끊기고 어디로 이어지는가\"만 정리. 기출 경향: 회차 미확인, \"컨테이너 오케스트레이션\", \"컨테이너 대 쿠버네티스 구조\" 형태로 출제 가능.\n\n## 2. dockershim 제거와 CRI, 그리고 OCI\n~~~text\n[1.23 이전]  kubelet ─(dockershim)→ dockerd → containerd → runc\n[1.24 이후]  kubelet ─(CRI gRPC)→ containerd(CRI 플러그인) 또는 CRI-O → runc 등 OCI 런타임\n             Docker Engine 유지 시: kubelet ─(CRI)→ cri-dockerd → dockerd\n~~~\n- 쿠버네티스 1.24(2022-05-03 발표)에서 dockershim 제거. 이미지는 OCI 이미지·배포 명세 아티팩트라 그대로 동작 → \"Docker로 빌드, containerd로 실행\"이 표준. containerd 상세는 ct-containerd.\n- 아래 실행: docker가 빌드한 이미지를 dockerd를 거치지 않고 containerd CLI(ctr)로 직접 실행. containerd 이미지 저장소 통합 덕에 같은 이미지가 moby 네임스페이스에 있다(kubelet은 k8s.io 네임스페이스 사용).\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nCMD [\"echo\", \"hello from OCI image\"]\n~~~\n\n~~~sh\nA=/var/run/docker/containerd/containerd.sock     # dockerd가 띄운 containerd(독립 설치면 /run/containerd/containerd.sock)\nC=\"ctr -a $A -n moby\"\ntrap '$C task rm -f im-to-k8s-ctr2 >/dev/null 2>&1; $C c rm im-to-k8s-ctr2 >/dev/null 2>&1; docker rmi im-to-k8s-app:1 >/dev/null 2>&1' EXIT\ndocker build -q -t im-to-k8s-app:1 . >/dev/null\n$C images ls -q 2>/dev/null | grep -x 'docker.io/library/im-to-k8s-app:1'       # → docker.io/library/im-to-k8s-app:1\n$C run --rm docker.io/library/im-to-k8s-app:1 im-to-k8s-ctr1 2>/dev/null         # → hello from OCI image\n$C run -d docker.io/library/im-to-k8s-app:1 im-to-k8s-ctr2 sleep 300 >/dev/null 2>&1\n$C task ls 2>/dev/null | awk '$1==\"im-to-k8s-ctr2\"{print $3}'                      # → RUNNING\ndocker ps -q --filter name=im-to-k8s-ctr2 | wc -l                                  # → 0  (dockerd는 자기가 만들지 않은 컨테이너를 모름)\n~~~\n\n## 3. 개념 대응표\n| Docker·Compose | 쿠버네티스 | 차이·주의 |\n|---|---|---|\n| container | Pod 안의 container | Pod가 배치 단위(네트워크·볼륨 공유) |\n| compose service | Deployment + Service | 복제·롤링은 Deployment, 이름·부하 분산은 Service |\n| deploy.replicas | spec.replicas | HPA로 자동 조정 가능 |\n| named volume | PVC / PV | StorageClass 동적 할당, 접근 모드 |\n| network | CNI + NetworkPolicy | 기본은 모든 Pod 간 통신 허용 |\n| healthcheck | readiness·liveness·startup probe | 의미상 readiness가 가까움 |\n| restart: always | restartPolicy: Always | Deployment는 Always만 허용 |\n| environment, env_file | env, ConfigMap, Secret | 비밀은 Secret(+외부 KMS) |\n| ports 공개 | Service type, Ingress·Gateway | 호스트 포트 개념 대신 클러스터 네트워크 |\n| depends_on | 대응 없음 | readiness·재시도·initContainer로 대체 |\n\n## 4. 실행: Compose 정규 모델 → K8s 골격 미니 변환기\n- docker compose config --format json이 병합·기본값·단위 정규화를 끝낸 모델을 주므로, 변환기는 그 JSON만 해석한다(YAML 라이브러리 없이 표준 라이브러리만).\n\n~~~yaml\n# file: compose.yaml\nname: im-to-k8s-demo\nservices:\n  web:\n    image: busybox:latest\n    command: [\"httpd\", \"-f\", \"-p\", \"8080\"]\n    ports: [\"127.0.0.1::8080\"]\n    environment: { MODE: prod }\n    healthcheck:\n      test: [\"CMD\", \"wget\", \"-q\", \"-O-\", \"http://127.0.0.1:8080/\"]\n      interval: 10s\n    restart: always\n    deploy:\n      replicas: 2\n      resources: { limits: { memory: 64M } }\n    volumes: [\"data:/data\"]\n  worker:\n    image: busybox:latest\n    command: [\"sh\", \"-c\", \"while true; do sleep 30; done\"]\n    depends_on: [web]\nvolumes:\n  data: {}\n~~~\n\n~~~python\n# file: compose2k8s.py\nimport json, sys\n\ndef emit(o, ind=0):                      # dict/list → YAML 블록 (스칼라는 JSON 표기 = 유효한 YAML)\n    pad, out = \"  \" * ind, []\n    if isinstance(o, dict):\n        for k, v in o.items():\n            if isinstance(v, (dict, list)) and v:\n                out.append(f\"{pad}{k}:\"); out += emit(v, ind + 1)\n            else:\n                out.append(f\"{pad}{k}: {json.dumps(v)}\")\n    else:\n        for v in o:\n            if isinstance(v, dict):\n                sub = emit(v, ind + 1); out.append(f\"{pad}- \" + sub[0].lstrip()); out += sub[1:]\n            else:\n                out.append(f\"{pad}- {json.dumps(v)}\")\n    return out\n\nm = json.load(open(sys.argv[1]))\ndocs, notes = [], []\nfor name, s in sorted(m[\"services\"].items()):\n    sel = {\"app.kubernetes.io/name\": name, \"app.kubernetes.io/part-of\": m[\"name\"]}\n    c = {\"name\": name, \"image\": s[\"image\"]}\n    if s.get(\"command\"): c[\"args\"] = s[\"command\"]\n    if s.get(\"environment\"): c[\"env\"] = [{\"name\": k, \"value\": v} for k, v in s[\"environment\"].items()]\n    ports = [p[\"target\"] for p in s.get(\"ports\", [])]\n    if ports: c[\"ports\"] = [{\"containerPort\": p} for p in ports]\n    hc = s.get(\"healthcheck\")\n    if hc and hc[\"test\"][0] == \"CMD\":     # Docker HEALTHCHECK는 재시작하지 않음 → readiness로\n        c[\"readinessProbe\"] = {\"exec\": {\"command\": hc[\"test\"][1:]}, \"periodSeconds\": int(hc.get(\"interval\", \"30s\")[:-1])}\n    mem = s.get(\"deploy\", {}).get(\"resources\", {}).get(\"limits\", {}).get(\"memory\")\n    if mem: c[\"resources\"] = {\"limits\": {\"memory\": f\"{int(mem) // 2**20}Mi\"}}\n    vols = []\n    for v in s.get(\"volumes\", []):\n        if v[\"type\"] == \"volume\":\n            claim = f\"{name}-{v['source']}\"\n            c.setdefault(\"volumeMounts\", []).append({\"name\": v[\"source\"], \"mountPath\": v[\"target\"]})\n            vols.append({\"name\": v[\"source\"], \"persistentVolumeClaim\": {\"claimName\": claim}})\n            docs.append({\"apiVersion\": \"v1\", \"kind\": \"PersistentVolumeClaim\", \"metadata\": {\"name\": claim},\n                         \"spec\": {\"accessModes\": [\"ReadWriteOnce\"], \"resources\": {\"requests\": {\"storage\": \"1Gi\"}}}})\n    pod = {\"containers\": [c]}\n    if vols: pod[\"volumes\"] = vols\n    docs.append({\"apiVersion\": \"apps/v1\", \"kind\": \"Deployment\", \"metadata\": {\"name\": name, \"labels\": sel},\n                 \"spec\": {\"replicas\": s.get(\"deploy\", {}).get(\"replicas\", 1), \"selector\": {\"matchLabels\": sel},\n                          \"template\": {\"metadata\": {\"labels\": sel}, \"spec\": pod}}})\n    if ports:\n        docs.append({\"apiVersion\": \"v1\", \"kind\": \"Service\", \"metadata\": {\"name\": name},\n                     \"spec\": {\"selector\": sel, \"ports\": [{\"port\": p, \"targetPort\": p} for p in ports]}})\n    if s.get(\"depends_on\"):\n        notes.append(f\"# {name}: depends_on {sorted(s['depends_on'])} 대응 없음 → readiness·재시도로 대체\")\nprint(\"\\n\".join(notes + [\"\\n---\\n\".join(\"\\n\".join(emit(d)) for d in docs)]))\n~~~\n\n~~~sh\ndocker compose config --format json > model.json\njq -r '.services.web.deploy.resources.limits.memory' model.json         # → 67108864  (64M을 바이트로 정규화)\npython3 compose2k8s.py model.json > k8s.yaml\ngrep '^kind:' k8s.yaml | sort | uniq -c | awk '{print $3, $1}'\n# → Deployment 2\n# → PersistentVolumeClaim 1\n# → Service 1\ngrep '^#' k8s.yaml               # → # worker: depends_on ['web'] 대응 없음 → readiness·재시도로 대체\ngrep -E 'replicas:|memory:|readinessProbe:|claimName:' k8s.yaml | sed 's/^ *//' | sort -u\n# → claimName: \"web-data\"\n# → memory: \"64Mi\"\n# → readinessProbe:\n# → replicas: 1\n# → replicas: 2\n~~~\n\n## 5. 실행: Compose Bridge와 비교\n- docker compose bridge convert는 변환 템플릿 이미지(기본 docker/compose-bridge-kubernetes)를 실행해 out/ 아래에 매니페스트와 Kustomize 오버레이를 만든다. 재현성을 위해 변환 이미지를 다이제스트로 고정(아래는 v0.0.9 라벨 이미지).\n\n~~~sh\nT=docker/compose-bridge-kubernetes@sha256:091eefe4397ab6125a08810e5e00ca22cd1540ba306d3f22a00bb65db202e77b\ndocker compose -f compose.yaml bridge convert -y -o out -t \"$T\" >/dev/null 2>&1\ngrep -h '^kind:' out/base/*.yaml | sort | uniq -c | awk '{print $3, $1}'\n# → Deployment 2\n# → Kustomization 1\n# → Namespace 1\n# → NetworkPolicy 1\n# → PersistentVolumeClaim 1\n# → Service 1\ngrep 'replicas:' out/base/web-deployment.yaml | tr -d ' '     # → replicas:1  (deploy.replicas: 2 미반영 — 이 버전에서 관찰)\ngrep -c 'livenessProbe' out/base/web-deployment.yaml          # → 1  (healthcheck → liveness로 변환)\ngrep -c 'memory' out/base/web-deployment.yaml || true         # → 0  (자원 제한 미반영)\n~~~\n\n## 6. 한계·실무 연결\n- 변환 결과는 출발점: 복제 수·probe 종류·자원 제한·보안 컨텍스트(runAsNonRoot, readOnlyRootFilesystem)·Secret 분리를 사람이 검토. build·bind mount·privileged·network_mode: host는 쿠버네티스에서 금지하거나 다르게 설계.\n- Compose Bridge는 공식 문서상 Docker Desktop 4.43.0+ 요건이며 변환 템플릿을 사용자 정의할 수 있다. 이 환경의 Compose v5.8.1 CLI에도 bridge 하위 명령이 들어 있었다.\n- 플랫폼 팀: 개발자는 Compose로 로컬, 클러스터는 Helm·Kustomize·GitOps(im-cicd)로. probe·자원·재시작 의미 차이는 op-health-restart, op-resources에서.\n\n> 기술사 포인트: \"Docker는 사라졌나?\"류 질문에는 dockershim 제거(kubelet의 런타임 경로 변경)와 OCI 표준(이미지·런타임 호환)을 분리해 답하고, 개념 대응표 + 변환 도구의 한계(depends_on·healthcheck 의미 차이)를 들어 \"이미지는 그대로, 운영 모델은 선언적 조정 루프로 바뀐다\"로 결론짓는다.",
 "sum": "단일 호스트 Docker는 스케줄링·자가 치유·선언적 스케일이 없어 오케스트레이터가 다음 계층이 된다. 쿠버네티스 1.24에서 dockershim이 제거되어 kubelet은 CRI(containerd·CRI-O)를 쓰지만, 이미지는 OCI 표준이라 docker build 산출물이 그대로 돈다. Compose 개념은 Pod·Deployment·Service·PVC·probe로 대응되며 kompose·Compose Bridge 변환 결과는 복제 수·probe·자원 제한 등을 반드시 검토해야 한다.",
 "essay": {
  "q": "Docker에서 쿠버네티스로의 전환에 대하여 가. 단일 호스트 컨테이너 운영의 한계와 오케스트레이션의 필요성 나. dockershim 제거와 CRI·OCI 표준의 관계 다. Docker Compose 개념의 쿠버네티스 대응과 변환 시 고려사항을 설명하시오.",
  "intro": "컨테이너가 운영 표준이 되면서 실행 단위는 Docker로, 운영 단위는 쿠버네티스의 선언적 조정 루프로 분리되었다.",
  "body": [
   "단일 호스트 한계: 다중 노드 스케줄링·노드 장애 자가 치유·롤링 업데이트·서비스 디스커버리 부재 → 원하는 상태 저장 + 컨트롤러 수렴",
   "dockershim 제거(1.24): kubelet → CRI(gRPC) → containerd CRI 플러그인·CRI-O → runc, cri-dockerd 대안, OCI 이미지·배포·런타임 명세로 이미지 호환",
   "대응표: container→Pod, service→Deployment+Service, volume→PVC, network→CNI+NetworkPolicy, healthcheck→probe, restart→restartPolicy",
   "변환: docker compose config 정규 모델, kompose·Compose Bridge, depends_on·healthcheck 의미 차이·자원·보안 컨텍스트 검토"
  ],
  "concl": "이미지와 런타임은 OCI로 그대로 이어지므로 전환의 본질은 도구 교체가 아니라 명령형 운영에서 선언적·조정 루프 운영으로의 모델 전환이라고 본다.",
  "kw": [
   "오케스트레이션",
   "dockershim",
   "CRI",
   "containerd",
   "OCI",
   "Pod",
   "Deployment",
   "probe",
   "Compose Bridge"
  ]
 },
 "rel": [
  "ct-containerd",
  "im-compose",
  "op-health-restart"
 ]
}
);
