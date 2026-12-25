/* Docker 코넬 노트 데이터 (im1) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "im-dockerfile",
 "s": "im",
 "area": "Dockerfile 작성",
 "title": "Dockerfile 명령어 체계와 작성 원칙",
 "kw": [
  "Dockerfile",
  "파서 지시어",
  "exec 형식",
  "ARG vs ENV",
  "COPY vs ADD",
  "빌드 검사(build checks)",
  "메타데이터 명령",
  "image config"
 ],
 "cues": [
  [
   "Dockerfile 명령어를 \"파일시스템을 바꾸는 명령\"과 \"이미지 설정(config)만 바꾸는 명령\"으로 나누면?",
   "① 파일시스템 변경(레이어 생성): RUN·COPY·ADD, 디렉터리를 새로 만드는 WORKDIR. ② 설정만 변경(빈 레이어, 0B 히스토리): CMD·ENTRYPOINT·ENV·EXPOSE·USER·VOLUME·LABEL·HEALTHCHECK·STOPSIGNAL·SHELL·ONBUILD·ARG. ②는 OCI 이미지 config의 config 객체(Env·Cmd·Entrypoint·User·ExposedPorts 등) 필드로 들어가며 docker inspect의 .Config로 확인한다."
  ],
  [
   "파서 지시어(parser directive) 세 가지와 제약은?",
   "① # syntax=docker/dockerfile:1 — 사용할 Dockerfile 프런트엔드(BuildKit frontend 이미지) 지정. ② # escape=` — 이스케이프 문자 변경(Windows 경로용). ③ # check=skip=규칙;error=true — 빌드 검사 설정(Dockerfile 1.8부터). 파일 맨 위, 첫 명령·주석·빈 줄보다 앞에 있어야 하며, 그 뒤에 나오면 일반 주석으로 취급된다."
  ],
  [
   "shell 형식과 exec 형식의 차이 세 가지는?",
   "① shell 형식(CMD app arg)은 /bin/sh -c \"app arg\"로 감싸져 sh가 PID 1이 되고, exec 형식(CMD [\"app\",\"arg\"])은 app이 직접 PID 1이 된다. ② 따라서 shell 형식은 SIGTERM이 앱에 전달되지 않을 수 있다. ③ 변수 확장($VAR)은 shell 형식에서만 일어나며 exec 형식은 JSON 배열이라 셸 없음 → 리터럴 그대로. 이미지에 셸이 없는 distroless에서는 exec 형식만 동작한다."
  ],
  [
   "ARG와 ENV의 범위 차이와 FROM 앞 ARG의 규칙은?",
   "① ARG는 빌드 시점 변수로 이미지 Env에 남지 않고, ENV는 이미지 config에 남아 실행 중인 컨테이너에도 보인다. ② FROM 앞 ARG는 스테이지 밖이므로 FROM 줄(베이스 이미지 선택)에서만 쓸 수 있고, 스테이지 안에서 쓰려면 값 없이 ARG NAME으로 다시 선언해야 한다. ③ ARG 값은 RUN을 통해 docker history와 max 모드 provenance에 보이므로 비밀정보를 넣으면 안 된다."
  ],
  [
   "COPY와 ADD의 차이, 그리고 ADD를 써야 하는 경우는?",
   "① COPY는 빌드 컨텍스트(또는 --from 스테이지)의 파일을 그대로 복사한다. ② ADD는 추가로 로컬 tar 아카이브(gzip·bzip2·xz)를 자동으로 풀고, 원격 URL·Git 저장소를 가져올 수 있다. ③ 원칙은 COPY 우선, 원격 파일은 ADD --checksum=sha256:...(Dockerfile 1.6)으로 무결성을 고정할 때나 tar를 풀어 넣을 때만 ADD. 예측 가능성(의도치 않은 자동 해제)이 핵심 이유다."
  ],
  [
   "docker build --check는 무엇을 하고, 실패를 빌드 오류로 만드는 방법은?",
   "① 빌드 단계를 실행하지 않고 Dockerfile 정적 검사 규칙(JSONArgsRecommended, SecretsUsedInArgOrEnv, FromAsCasing 등)만 돌려 위반을 보고하며, 위반이 있으면 0이 아닌 종료 코드를 낸다(Buildx 0.15·Dockerfile 1.8부터). ② 일반 빌드에서는 경고만 나오고 종료 코드 0이다. ③ # check=error=true 지시어나 --build-arg BUILDKIT_DOCKERFILE_CHECK=error=true로 위반 시 빌드를 중단시킨다(CI 게이트)."
  ]
 ],
 "notes": "## 1. 개념\n- Dockerfile은 이미지를 만드는 **선언형 빌드 명세**입니다. BuildKit이 이를 LLB(저수준 빌드 그래프)로 변환해 실행하고, 결과는 OCI 이미지(매니페스트 + config + 레이어)가 됩니다.\n- Docker Engine 23.0부터 Linux의 docker build는 BuildKit(buildx) 기본, 29.x에서는 결과가 containerd 이미지 저장소에 들어갑니다(이 환경: Engine 29.10.2, buildx v0.39.1).\n- 핵심 관점: 명령마다 **\"레이어를 만드는가, config만 바꾸는가\"**를 구분하면 캐시·크기·보안 문제가 한 번에 정리됩니다.\n\n## 2. 명령어 체계\n| 명령 | 역할 | 결과물 | 주의점 |\n|---|---|---|---|\n| FROM | 베이스 이미지·스테이지 시작 | 기준 레이어 | AS 이름으로 멀티 스테이지, 다이제스트 고정 권장 |\n| RUN | 빌드 중 명령 실행 | 레이어 | 명령 문자열이 캐시 키, 한 RUN 안에서 생성·삭제 |\n| COPY / ADD | 파일 추가 | 레이어 | 파일 체크섬(mtime 제외)이 캐시 키 |\n| WORKDIR | 작업 디렉터리 | 디렉터리 생성 시 레이어 | 없으면 자동 생성, 상대 경로는 누적 |\n| CMD / ENTRYPOINT | 기본 실행 명령 | config | exec 형식 권장(im-entrypoint-cmd) |\n| ENV | 환경 변수 | config | 실행 시에도 남음, 비밀정보 금지 |\n| ARG | 빌드 인자 | (히스토리) | 스테이지 범위, history에 노출 |\n| USER | 실행 UID:GID | config | 비루트 숫자 UID 권장 |\n| EXPOSE | 포트 문서화 | config | 실제 공개는 -p, 방화벽 아님 |\n| VOLUME | 익명 볼륨 지점 | config | 이후 RUN의 변경이 버려질 수 있음 |\n| LABEL | 메타데이터 | config | org.opencontainers.image.* 표준 키 |\n| HEALTHCHECK | 상태 검사 | config | --start-interval은 Engine 25 이상 |\n| SHELL | shell 형식의 셸 변경 | config | Windows powershell 등 |\n| STOPSIGNAL | 종료 신호 | config | docker stop이 보낼 신호 |\n| ONBUILD | 자식 빌드 트리거 | config | ONBUILD ONBUILD·FROM 불가, 숨은 동작이라 지양 |\n\n- MAINTAINER는 폐기(deprecated) → LABEL로 대체.\n- **파서 지시어**: # syntax=docker/dockerfile:1(프런트엔드 이미지 선택 → Engine을 올리지 않고 새 문법 사용), # escape, # check(1.8). 파일 첫머리에만 유효.\n\n### 2.1 shell 형식 vs exec 형식\n| 구분 | shell 형식 | exec 형식 |\n|---|---|---|\n| 표기 | CMD app --port 80 | CMD [\"app\", \"--port\", \"80\"] |\n| 실제 실행 | /bin/sh -c \"app --port 80\" | app --port 80 |\n| PID 1 | sh | app |\n| 변수 확장 | 됨($PORT) | 안 됨(리터럴) |\n| 셸 없는 이미지 | 실패 | 동작 |\n\n### 2.2 ARG vs ENV, COPY vs ADD\n- FROM 앞 ARG는 FROM 줄에서만 보이고, 스테이지 안에서는 **값 없이 다시 선언**해야 기본값이 들어옵니다. TARGETPLATFORM 같은 자동 플랫폼 ARG도 같은 규칙.\n- ARG 값은 그 값을 쓰는 RUN 히스토리에 \"RUN |1 VERSION=2.0 ...\" 형태로 남습니다 → 토큰은 RUN --mount=type=secret로(im-buildkit-mounts).\n- ADD: 로컬 tar 자동 해제, 원격 URL(--checksum 1.6), Git(--keep-git-dir 1.1), --unpack(1.17). COPY/ADD 공통 --chmod(1.2), --link(1.4), --exclude(1.19), COPY --parents(1.20) — 버전은 Dockerfile 프런트엔드 기준.\n\n## 3. 실행 예시\n### 3.1 명령별 결과를 image config로 확인\n~~~dockerfile\n# file: Dockerfile\n# syntax=docker/dockerfile:1\nARG BASE=busybox\nFROM ${BASE}\nARG APP_VER=1.0\nENV APP_HOME=/app APP_VER=${APP_VER}\nWORKDIR ${APP_HOME}\nCOPY --chmod=755 run.sh ./\nLABEL org.opencontainers.image.title=\"im-dockerfile-demo\"\nUSER 10001:10001\nEXPOSE 8080/tcp\nVOLUME /data\nSTOPSIGNAL SIGTERM\nHEALTHCHECK --interval=30s --timeout=3s CMD [\"true\"]\nENTRYPOINT [\"./run.sh\"]\nCMD [\"--port\", \"8080\"]\n~~~\n\n~~~sh\n# file: run.sh\n#!/bin/sh\necho \"args: $* (uid=$(id -u), cwd=$(pwd))\"\n~~~\n\n~~~sh\ndocker build -q -t \"$TID-demo\" . >/dev/null\ndocker inspect \"$TID-demo\" --format '{{json .Config}}' \\\n  | jq -c '{User, WorkingDir, Entrypoint, Cmd, ExposedPorts, Volumes, StopSignal}'\n# → {\"User\":\"10001:10001\",\"WorkingDir\":\"/app\",\"Entrypoint\":[\"./run.sh\"],\"Cmd\":[\"--port\",\"8080\"],\"ExposedPorts\":{\"8080/tcp\":{}},\"Volumes\":{\"/data\":{}},\"StopSignal\":\"SIGTERM\"}\ndocker inspect \"$TID-demo\" --format '{{json .Config.Healthcheck}}' | jq -c '[.Test, .Interval/1e9, .Timeout/1e9]'   # → [[\"CMD\",\"true\"],30,3]\necho \"레이어: busybox $(docker image inspect -f '{{len .RootFS.Layers}}' busybox) → 결과 $(docker image inspect -f '{{len .RootFS.Layers}}' \"$TID-demo\")\"   # → 레이어: busybox 1 → 결과 3\ndocker run --rm \"$TID-demo\"               # → args: --port 8080 (uid=10001, cwd=/app)\ndocker run --rm \"$TID-demo\" --port 9090   # → args: --port 9090 (uid=10001, cwd=/app)\ndocker rmi \"$TID-demo\" >/dev/null\n~~~\n- 14개 명령 중 레이어는 WORKDIR(디렉터리 생성)·COPY 두 개뿐, 나머지는 config 필드입니다. docker run 인자는 CMD만 대체합니다.\n\n### 3.2 ARG 범위와 history 노출, ADD의 tar 자동 해제\n~~~dockerfile\n# file: Dockerfile\nARG VERSION=1.0\nARG OUTSIDE=global\nFROM busybox\nARG VERSION\nENV APP_VER=${VERSION} SEEN=${OUTSIDE:-empty}\nRUN echo \"build $VERSION\" > /build.txt\nADD pkg.tar.gz /add/\nCOPY pkg.tar.gz /copy/\n~~~\n\n~~~sh\nmkdir pkg && echo hello > pkg/a.txt && tar -czf pkg.tar.gz pkg && rm -r pkg\ndocker build -q --build-arg VERSION=2.0 -t \"$TID-arg\" . >/dev/null\ndocker inspect -f '{{json .Config.Env}}' \"$TID-arg\" | jq -c '.[1:]'   # → [\"APP_VER=2.0\",\"SEEN=empty\"]\ndocker history --no-trunc --format '{{.CreatedBy}}' \"$TID-arg\" | grep -o 'RUN |1 VERSION=2.0[^>]*' | sed 's/ *$//'   # → RUN |1 VERSION=2.0 /bin/sh -c echo \"build $VERSION\"\ndocker run --rm \"$TID-arg\" sh -c 'echo \"실행 시 VERSION=[${VERSION:-}]\"; find /add /copy -type f | sort'\n# → 실행 시 VERSION=[]\n# → /add/pkg/a.txt\n# → /copy/pkg.tar.gz\ndocker rmi \"$TID-arg\" >/dev/null\n~~~\n- 재선언하지 않은 OUTSIDE는 스테이지 안에서 비어 있고(SEEN=empty), VERSION은 이미지 Env에는 없지만 **history에는 값이 남습니다.**\n\n### 3.3 빌드 검사(build checks)\n~~~dockerfile\n# file: bad.Dockerfile\nFROM busybox as build\nENV API_TOKEN=abc\nfrom busybox\nCMD echo hello\n~~~\n\n~~~dockerfile\n# file: good.Dockerfile\nFROM busybox AS build\nFROM busybox\nCMD [\"echo\", \"hello\"]\n~~~\n\n~~~sh\nrc=0; out=$(docker build --call=check,format=json -f bad.Dockerfile . 2>/dev/null) || rc=$?\necho \"$out\" | jq -r '.warnings[].ruleName' | sort\n# → ConsistentInstructionCasing\n# → FromAsCasing\n# → JSONArgsRecommended\n# → SecretsUsedInArgOrEnv\necho \"--check 종료 코드 0 아님: $([ \"$rc\" -ne 0 ] && echo 예)\"   # → --check 종료 코드 0 아님: 예\n{ echo '# check=error=true'; cat bad.Dockerfile; } > strict.Dockerfile\nif docker build -q -f strict.Dockerfile -t \"$TID-strict\" . >/dev/null 2>&1; then echo 빌드됨; else echo \"check=error=true → 빌드 중단\"; fi   # → check=error=true → 빌드 중단\ndocker build --check -f good.Dockerfile . >/dev/null 2>&1 && echo \"good: 위반 0건\"   # → good: 위반 0건\n~~~\n\n## 4. 작성 원칙\n| 원칙 | 이유 | 구현 |\n|---|---|---|\n| 베이스 고정 | 재현성·공급망 | FROM image:tag@sha256:... |\n| 변경 적은 것 먼저 | 캐시 적중 | 의존성 COPY → 설치 → 소스 COPY |\n| 생성·삭제는 한 RUN | 레이어 불변 | && 연결, 멀티 스테이지 |\n| exec 형식 | 신호 전달 | CMD [\"app\"] |\n| 비루트 | 권한 최소화 | USER 10001 |\n| 비밀정보 배제 | history·레이어 노출 | --mount=type=secret |\n| .dockerignore | 컨텍스트 축소 | .git·node_modules 제외 |\n| 검사 자동화 | 규칙 일관성 | CI에서 docker build --check |\n\n## 5. 실무 연결·최신 동향\n- 빌드 검사는 hadolint 류의 린트를 BuildKit 프런트엔드 안으로 가져온 것이라 **프런트엔드 버전과 규칙이 같이 움직입니다.** # syntax=docker/dockerfile:1을 고정하면 CI와 로컬의 규칙이 일치합니다. 실험적 규칙은 # check=experimental=all로 켭니다.\n- 쿠버네티스에서는 Pod spec의 command가 ENTRYPOINT, args가 CMD를 덮어씁니다. 이미지 config가 곧 기본 실행 계약입니다.\n- 장애 사례: VOLUME 선언 뒤 RUN으로 그 경로를 바꿔 결과가 사라짐, EXPOSE를 보안 경계로 오해, ENV로 넣은 토큰이 레지스트리에 공개.\n\n> 기술사 포인트: 명령어를 \"레이어 생성 대 config 변경\"으로 2분하고, shell/exec·ARG/ENV·COPY/ADD 비교표를 그린 뒤 \"재현성·캐시·보안·검사 자동화\" 네 원칙으로 견해를 맺으면 25점형 구조가 완성됩니다.",
 "sum": "Dockerfile 명령은 레이어를 만드는 RUN·COPY·ADD(와 디렉터리를 만드는 WORKDIR)와 OCI 이미지 config만 바꾸는 나머지로 나뉜다. exec 형식은 셸 없이 앱을 PID 1로 실행하고, ARG는 스테이지 범위이며 history에 노출되고, ADD는 tar 해제·원격 가져오기가 필요할 때만 쓴다. Dockerfile 1.8부터 빌드 검사(--check, # check=error=true)로 작성 원칙을 CI 게이트로 강제할 수 있다.",
 "essay": {
  "q": "Dockerfile 작성에 대하여 다음을 설명하시오. 가. 명령어를 레이어 생성 명령과 메타데이터 명령으로 구분하고 OCI 이미지 config와의 관계 나. shell 형식과 exec 형식, ARG와 ENV, COPY와 ADD 비교 다. 보안·재현성 관점의 작성 원칙과 빌드 검사(build checks)를 통한 자동화 방안",
  "intro": "Dockerfile은 BuildKit이 LLB로 변환해 OCI 이미지(매니페스트·config·레이어)를 만드는 선언형 명세이며, 명령마다 결과물이 레이어인지 config인지가 캐시·크기·보안을 결정한다.",
  "body": [
   "명령 체계: RUN·COPY·ADD·WORKDIR은 파일시스템 레이어, CMD·ENTRYPOINT·ENV·USER·EXPOSE·VOLUME·LABEL·HEALTHCHECK·STOPSIGNAL은 image config 필드, 파서 지시어(syntax·escape·check)",
   "비교: shell 형식(/bin/sh -c, 변수 확장, sh가 PID 1) 대 exec 형식(JSON 배열, 앱이 PID 1), ARG(빌드 범위·FROM 앞 재선언·history 노출) 대 ENV(실행 시 유지), COPY(단순 복사) 대 ADD(tar 해제·원격·--checksum)",
   "작성 원칙: 베이스 다이제스트 고정, 변경 빈도순 배치, 한 RUN에서 생성·삭제, 비루트 USER, 비밀정보는 secret mount, .dockerignore",
   "자동화: docker build --check(Buildx 0.15·Dockerfile 1.8), # check=error=true로 CI 게이트, 규칙 예시 SecretsUsedInArgOrEnv·JSONArgsRecommended"
  ],
  "concl": "Dockerfile은 코드이므로 프런트엔드 버전 고정과 빌드 검사로 리뷰 가능한 규칙을 강제하고, 비밀정보·권한은 빌드 단계에서 원천 차단하는 것이 플랫폼 팀의 표준이 되어야 한다.",
  "kw": [
   "레이어",
   "image config",
   "파서 지시어",
   "exec 형식",
   "ARG",
   "COPY",
   "ADD --checksum",
   "build checks",
   "비루트"
  ]
 },
 "rel": [
  "im-entrypoint-cmd",
  "im-layer-cache",
  "im-buildkit-mounts"
 ]
},
{
 "id": "im-entrypoint-cmd",
 "s": "im",
 "area": "Dockerfile 작성",
 "title": "ENTRYPOINT·CMD 조합과 컨테이너 시작 설계",
 "kw": [
  "ENTRYPOINT",
  "CMD",
  "exec \"$@\"",
  "--entrypoint",
  "PID 1",
  "SIGTERM",
  "docker-init(tini)",
  "종료 코드 137"
 ],
 "cues": [
  [
   "ENTRYPOINT와 CMD의 역할 분담을 한 문장씩으로 말하면?",
   "① ENTRYPOINT는 컨테이너가 \"무엇인가\"(고정 실행 파일), CMD는 그 실행 파일의 \"기본 인자\"다. ② docker run IMAGE 뒤의 인자는 CMD만 대체하고, ENTRYPOINT는 --entrypoint로만 바꿀 수 있다. ③ 둘 다 exec 형식이면 최종 명령은 ENTRYPOINT 배열 + CMD 배열을 이어 붙인 것이다."
  ],
  [
   "공식 조합표에서 ENTRYPOINT를 shell 형식으로 쓰면 어떻게 되나?",
   "① /bin/sh -c \"exec_entry p1_entry\"만 실행되고 CMD와 docker run 인자는 모두 무시된다. ② sh가 PID 1이 되어 SIGTERM이 앱에 전달되지 않는다. ③ 그래서 ENTRYPOINT는 exec 형식이 사실상 필수이며, 셸 기능이 필요하면 exec 형식으로 래퍼 스크립트를 부르고 그 안에서 exec로 앱을 실행한다."
  ],
  [
   "ENTRYPOINT exec 형식 + CMD shell 형식의 결과와 함정은?",
   "① 결과는 exec_entry p1_entry /bin/sh -c exec_cmd p1_cmd — CMD가 셸로 감싸진 문자열 인자로 ENTRYPOINT 뒤에 붙는다. ② 의도와 다른 인자가 전달되는 대표 버그다. ③ 또 베이스 이미지에 CMD가 있어도 자식에서 ENTRYPOINT를 설정하면 CMD는 빈 값으로 초기화되므로 필요하면 CMD를 다시 써야 한다."
  ],
  [
   "래퍼 스크립트에서 exec \"$@\"가 필요한 이유는?",
   "① exec는 셸 프로세스를 대상 프로그램으로 교체해 앱이 PID 1이 되게 한다. ② exec가 없으면 sh가 PID 1로 남고, PID 1은 핸들러를 설치하지 않은 신호를 커널이 무시하므로 docker stop의 SIGTERM이 무시되어 유예 시간(기본 10초) 뒤 SIGKILL, 종료 코드 137이 된다. ③ \"$@\"는 CMD·run 인자를 공백·따옴표 손상 없이 그대로 넘긴다."
  ],
  [
   "docker run --init(tini)으로 해결되는 것과 안 되는 것은?",
   "① 해결: PID 1의 좀비 프로세스 회수(reaping)와 직계 자식으로의 신호 전달. ② 안 됨: 래퍼 sh가 exec 없이 앱을 자식으로 띄우면 tini는 SIGTERM을 래퍼에게만 보내 래퍼가 143으로 죽고, 앱은 정리 코드를 실행하지 못한 채 함께 사라진다. ③ 근본 해법은 exec 형식 + exec \"$@\" + 앱의 SIGTERM 핸들러이며, tini는 보조 수단이다."
  ],
  [
   "마이그레이션 같은 초기화 작업을 ENTRYPOINT에 넣는 것의 장단점은?",
   "① 장점: 이미지 하나로 자기 완결적 시작, 개발 환경에서 편리. ② 단점: 복제본마다 동시에 실행되어 경합·잠금 문제, 시작 시간 증가, 실패 시 재시작 루프. ③ 운영에서는 쿠버네티스 Job·initContainer·배포 파이프라인 단계로 분리하고, ENTRYPOINT는 설정 파일 렌더링처럼 멱등이고 빠른 작업만 하는 것이 일반적 견해다."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너의 첫 프로세스는 image config의 **Entrypoint 배열 + Cmd 배열**로 결정됩니다. 쿠버네티스에서는 command가 Entrypoint, args가 Cmd를 덮어씁니다.\n- 설계 목표 세 가지: ① 인자 계약(사용자가 무엇을 바꿀 수 있나) ② 신호 계약(SIGTERM이 앱까지 가는가) ③ 초기화 계약(시작 전 무엇을 하나).\n\n## 2. 공식 조합표 (docs.docker.com Dockerfile reference)\n| CMD \\ ENTRYPOINT | 없음 | ENTRYPOINT exec_entry p1_entry | ENTRYPOINT [\"exec_entry\", \"p1_entry\"] |\n|---|---|---|---|\n| 없음 | 오류(실행할 것 없음) | /bin/sh -c exec_entry p1_entry | exec_entry p1_entry |\n| CMD [\"exec_cmd\", \"p1_cmd\"] | exec_cmd p1_cmd | /bin/sh -c exec_entry p1_entry | exec_entry p1_entry exec_cmd p1_cmd |\n| CMD exec_cmd p1_cmd | /bin/sh -c exec_cmd p1_cmd | /bin/sh -c exec_entry p1_entry | exec_entry p1_entry /bin/sh -c exec_cmd p1_cmd |\n\n- 덮어쓰기 규칙: docker run IMAGE a b → Cmd만 [a, b]로 교체. **--entrypoint X → Entrypoint=[X], Cmd는 빈 값으로 초기화**(필요하면 뒤에 인자로 다시 줌).\n- 베이스 이미지에 CMD가 있어도 자식에서 ENTRYPOINT를 설정하면 CMD는 빈 값으로 초기화됩니다.\n- 변수 확장은 shell 형식에서만. exec 형식의 \"$GREETING\"은 리터럴입니다.\n\n### 2.1 표를 실제로 빌드·실행해 대조\n~~~dockerfile\n# file: Dockerfile\nFROM busybox AS base\nENV GREETING=hi\n\nFROM base AS cmd-only\nCMD [\"echo\", \"C\"]\n\nFROM base AS exec-none\nENTRYPOINT [\"echo\", \"E\"]\n\nFROM base AS exec-exec\nENTRYPOINT [\"echo\", \"E\"]\nCMD [\"C\"]\n\nFROM base AS exec-shell\nENTRYPOINT [\"echo\", \"E\"]\nCMD echo C\n\nFROM base AS shell-exec\nENTRYPOINT echo E\nCMD [\"C\"]\n\nFROM base AS var-exec\nCMD [\"echo\", \"$GREETING\"]\n\nFROM base AS var-shell\nCMD echo $GREETING\n~~~\n\n~~~sh\nfor t in cmd-only exec-none exec-exec exec-shell shell-exec var-exec var-shell; do\n  docker build -q --target \"$t\" -t \"$TID-$t\" . >/dev/null 2>&1\n  printf '%-10s %-38s → %s\\n' \"$t\" \"$(docker inspect -f '{{json .Config.Entrypoint}} {{json .Config.Cmd}}' \"$TID-$t\")\" \"$(docker run --rm \"$TID-$t\")\"\ndone\n# → cmd-only   null [\"echo\",\"C\"]                      → C\n# → exec-none  [\"echo\",\"E\"] null                      → E\n# → exec-exec  [\"echo\",\"E\"] [\"C\"]                     → E C\n# → exec-shell [\"echo\",\"E\"] [\"/bin/sh\",\"-c\",\"echo C\"] → E /bin/sh -c echo C\n# → shell-exec [\"/bin/sh\",\"-c\",\"echo E\"] [\"C\"]        → E\n# → var-exec   null [\"echo\",\"$GREETING\"]              → $GREETING\n# → var-shell  null [\"/bin/sh\",\"-c\",\"echo $GREETING\"] → hi\necho \"run 인자: $(docker run --rm \"$TID-exec-exec\" X Y)\"            # → run 인자: E X Y\necho \"shell ENTRYPOINT + 인자: $(docker run --rm \"$TID-shell-exec\" X)\"  # → shell ENTRYPOINT + 인자: E\necho \"--entrypoint: [$(docker run --rm --entrypoint echo \"$TID-exec-exec\")]\"   # → --entrypoint: []\nfor t in cmd-only exec-none exec-exec exec-shell shell-exec var-exec var-shell; do docker rmi \"$TID-$t\" >/dev/null; done\n~~~\n- exec-none: busybox의 CMD [\"sh\"]가 상속되지 않아 \"E sh\"가 아니라 \"E\". --entrypoint만 주면 CMD가 비어 echo가 빈 줄을 출력합니다.\n\n## 3. 신호 전달과 PID 1\n- PID 네임스페이스의 PID 1은 커널이 **핸들러가 없는 신호의 기본 동작(종료)을 적용하지 않습니다.** 그래서 sh가 PID 1이면 SIGTERM이 무시되고, docker stop은 유예 시간(기본 10초, -t) 뒤 SIGKILL → 종료 코드 137(128+9).\n- 신호 실패 원인: ① shell 형식 ENTRYPOINT/CMD ② 래퍼 스크립트에서 exec 누락 ③ 앱이 SIGTERM 핸들러 없음 ④ STOPSIGNAL 불일치(nginx는 SIGQUIT로 우아한 종료).\n\n~~~sh\n# file: app.sh\n#!/bin/sh\ntrap 'echo \"app: SIGTERM 받음, 정리 후 종료\"; exit 0' TERM\necho \"app: ready\"\nwhile :; do sleep 0.2; done\n~~~\n\n~~~sh\n# file: wrap-noexec.sh\n#!/bin/sh\necho \"wrapper: 초기화\"\n/app.sh\n~~~\n\n~~~sh\n# file: wrap-exec.sh\n#!/bin/sh\necho \"wrapper: 초기화\"\nexec /app.sh\n~~~\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nCOPY --chmod=755 app.sh wrap-noexec.sh wrap-exec.sh /\nENTRYPOINT [\"/wrap-exec.sh\"]\n~~~\n\n~~~sh\ndocker build -q -t \"$TID-sig\" . >/dev/null 2>&1\ntry() {  # $1=이름  $2..=docker run 옵션\n  n=\"$TID-$1\"; shift\n  docker run -d --name \"$n\" \"$@\" \"$TID-sig\" >/dev/null\n  until docker logs \"$n\" 2>&1 | grep -q ready; do sleep 0.2; done\n  p1=$(docker exec \"$n\" cat /proc/1/cmdline | tr '\\0' ' ')\n  s=$(date +%s); docker stop -t 3 \"$n\" >/dev/null; e=$(date +%s)\n  [ $((e - s)) -ge 3 ] && w=\"유예 3초 소진→SIGKILL\" || w=\"즉시 종료\"\n  echo \"PID1=[${p1% }] exit=$(docker inspect -f '{{.State.ExitCode}}' \"$n\") $w\"\n  echo \"  앱 정리 로그 수: $(docker logs \"$n\" 2>&1 | grep -c SIGTERM || true)\"\n}\ntry noexec --entrypoint /wrap-noexec.sh\n# → PID1=[/bin/sh /wrap-noexec.sh] exit=137 유예 3초 소진→SIGKILL\n# →   앱 정리 로그 수: 0\ntry exec\n# → PID1=[/bin/sh /app.sh] exit=0 즉시 종료\n# →   앱 정리 로그 수: 1\ntry init --init --entrypoint /wrap-noexec.sh\n# → PID1=[/sbin/docker-init -- /wrap-noexec.sh] exit=143 즉시 종료\n# →   앱 정리 로그 수: 0\ndocker rm \"$TID-noexec\" \"$TID-exec\" \"$TID-init\" >/dev/null; docker rmi \"$TID-sig\" >/dev/null\n~~~\n- --init(docker-init = tini)은 래퍼에게 SIGTERM을 전달해 빠르게 끝내지만(143 = 128+15), **앱은 정리 기회를 얻지 못합니다.** exec가 근본 해법입니다.\n\n## 4. docker-entrypoint.sh 패턴 (공식 이미지 관례)\n~~~sh\n# file: docker-entrypoint.sh\n#!/bin/sh\nset -e\n# 첫 인자가 -로 시작하면 기본 실행 파일을 앞에 붙임\nif [ \"${1#-}\" != \"$1\" ]; then set -- myapp \"$@\"; fi\nif [ \"$1\" = myapp ]; then echo \"entrypoint: 설정 렌더링(멱등)\"; fi\nexec \"$@\"\n~~~\n\n~~~sh\n# file: myapp\n#!/bin/sh\necho \"myapp 인자: $*\"\n~~~\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nCOPY --chmod=755 docker-entrypoint.sh /usr/local/bin/\nCOPY --chmod=755 myapp /usr/local/bin/\nENTRYPOINT [\"docker-entrypoint.sh\"]\nCMD [\"myapp\", \"--port\", \"8080\"]\n~~~\n\n~~~sh\ndocker build -q -t \"$TID-ep\" . >/dev/null 2>&1\ndocker run --rm \"$TID-ep\"\n# → entrypoint: 설정 렌더링(멱등)\n# → myapp 인자: --port 8080\ndocker run --rm \"$TID-ep\" --debug --port 9090\n# → entrypoint: 설정 렌더링(멱등)\n# → myapp 인자: --debug --port 9090\ndocker run --rm \"$TID-ep\" cat /proc/1/comm    # → cat\ndocker rmi \"$TID-ep\" >/dev/null\n~~~\n- 플래그만 주면 기본 앱에 붙고, 다른 명령을 주면 초기화 없이 그 명령이 **PID 1로** 실행됩니다(디버깅용 셸 진입이 쉬움).\n\n## 5. 설계 비교와 초기화 위치\n| 설계 | 인자 계약 | 신호 | 적합 |\n|---|---|---|---|\n| CMD만 exec | 명령 전체 교체 | 정상 | 범용 베이스, 디버깅 쉬움 |\n| ENTRYPOINT exec + CMD exec | 인자만 교체 | 정상 | CLI 도구형 이미지 |\n| 래퍼 + exec \"$@\" | 플래그·명령 모두 | 정상 | 설정 렌더링이 필요한 서버 |\n| shell 형식 | 교체 불가 | 실패 | 지양 |\n\n- 마이그레이션을 ENTRYPOINT에 넣으면 복제본 수만큼 동시 실행 → 잠금 경합·재시작 루프. 운영은 쿠버네티스 Job·initContainer·파이프라인 단계로 분리하고, ENTRYPOINT는 빠르고 멱등인 일만.\n\n## 6. 실무 연결\n- 쿠버네티스 terminationGracePeriodSeconds(기본 30초)도 같은 SIGTERM→SIGKILL 모델입니다. 롤링 업데이트 중 5xx가 난다면 PID 1 신호 처리부터 확인합니다. 상세는 ct-lifecycle.\n- OOMKilled와 docker stop 실패는 둘 다 137이므로 State.OOMKilled로 구분합니다.\n\n> 기술사 포인트: 공식 3×3 조합표를 그대로 그리고 \"shell 형식 ENTRYPOINT는 CMD 무시·PID 1 신호 무시\"를 짚은 뒤, exec \"$@\" 래퍼와 tini의 한계를 비교하고 초기화 작업 분리를 견해로 제시합니다.",
 "sum": "최종 실행 명령은 Entrypoint 배열 + Cmd 배열이며, run 인자는 CMD만, --entrypoint는 ENTRYPOINT를 바꾸고 CMD를 비운다. shell 형식은 sh가 PID 1이 되어 CMD를 무시하고 SIGTERM을 전달하지 못해 137로 끝나므로, exec 형식과 래퍼의 exec \"$@\"가 핵심이며 tini(--init)는 좀비 회수·직계 전달만 보완한다. 마이그레이션 같은 비멱등 초기화는 ENTRYPOINT가 아니라 Job·파이프라인으로 분리한다.",
 "essay": {
  "q": "컨테이너 시작 명령 설계에 대하여 다음을 설명하시오. 가. ENTRYPOINT와 CMD의 조합 규칙(shell/exec 형식별)과 덮어쓰기 방식 나. PID 1 신호 처리 문제의 원인과 exec \"$@\"·init 프로세스(tini)를 이용한 해결 방안 다. 초기화 작업(마이그레이션 등)의 배치 위치에 대한 견해",
  "intro": "컨테이너의 첫 프로세스는 image config의 Entrypoint와 Cmd를 이어 붙여 결정되며, 이것이 인자·신호·초기화라는 세 가지 실행 계약을 규정한다.",
  "body": [
   "조합 규칙: 공식 3×3 표, exec+exec은 연결, shell 형식 ENTRYPOINT는 CMD·run 인자 무시, exec+shell CMD는 /bin/sh -c 문자열이 인자로 붙음, ENTRYPOINT 설정 시 상속 CMD 초기화",
   "덮어쓰기: docker run 인자는 CMD 교체, --entrypoint는 ENTRYPOINT 교체 및 CMD 초기화, 쿠버네티스 command/args 대응",
   "PID 1 문제: 핸들러 없는 신호 무시 → docker stop 유예 후 SIGKILL(137), 원인은 shell 형식·exec 누락·핸들러 부재, 해결은 exec 형식·exec \"$@\"·SIGTERM 핸들러·STOPSIGNAL",
   "tini(--init): 좀비 회수와 직계 자식 신호 전달은 해결하나 exec 없는 래퍼 뒤의 앱은 정리 기회 없음(143)",
   "초기화 배치: ENTRYPOINT는 멱등·빠른 설정 렌더링만, 마이그레이션은 Job·initContainer·배포 단계로 분리"
  ],
  "concl": "시작 명령은 이미지가 운영 환경과 맺는 계약이므로 exec 형식과 exec \"$@\"를 표준 템플릿으로 강제하고, 정상 종료를 테스트(docker stop 종료 코드 0)로 검증하는 것이 바람직하다.",
  "kw": [
   "ENTRYPOINT",
   "CMD",
   "exec 형식",
   "--entrypoint",
   "PID 1",
   "SIGTERM",
   "exec \"$@\"",
   "tini",
   "137"
  ]
 },
 "rel": [
  "im-dockerfile",
  "ct-lifecycle",
  "op-health-restart"
 ]
},
{
 "id": "im-layer-cache",
 "s": "im",
 "area": "BuildKit·빌드 최적화",
 "title": "레이어와 빌드 캐시",
 "kw": [
  "레이어 불변성",
  "캐시 키",
  "캐시 무효화 연쇄",
  ".dockerignore",
  "whiteout",
  "COPY --link",
  "docker history",
  "mtime 제외"
 ],
 "cues": [
  [
   "BuildKit 캐시 키는 명령 종류별로 무엇으로 계산되나?",
   "① 공통: 부모(이전 단계) 캐시 키 + 명령 정의. ② RUN: 명령 문자열(과 영향을 주는 ARG·ENV·마운트 정의)만 비교하며 실행 결과나 외부 상태(apt 저장소 변경)는 보지 않는다. ③ COPY·ADD: 대상 파일들의 내용·메타데이터(권한 등) 체크섬이며 mtime은 제외한다. ④ build secret의 값은 캐시 키에 들어가지 않고 ID·마운트 경로만 들어간다."
  ],
  [
   "캐시 무효화 연쇄란 무엇이고 명령 순서로 어떻게 줄이나?",
   "① 한 단계가 캐시 미스가 나면 그 뒤의 모든 단계도 부모 키가 바뀌어 다시 실행된다. ② 그래서 변경 빈도가 낮은 것(베이스·OS 패키지·의존성 목록)을 위에, 자주 바뀌는 소스 코드를 아래에 둔다. ③ 전형: COPY requirements.txt(또는 package.json·go.mod) → 의존성 설치 RUN → COPY 소스 → 빌드 RUN. COPY . . 를 먼저 쓰면 소스 한 줄 변경에 의존성 설치가 매번 다시 돈다."
  ],
  [
   "다음 RUN에서 파일을 지워도 이미지 크기가 줄지 않는 이유는?",
   "① 레이어는 불변(immutable)인 tar 변경분이라 이전 레이어의 파일은 그대로 남고, 삭제는 상위 레이어에 whiteout 파일(.wh.파일명)로 기록될 뿐이다. ② 이미지 크기는 모든 레이어의 합이라 줄지 않으며, docker save로 하위 레이어에서 지운 파일(비밀정보 포함)을 그대로 복구할 수 있다. ③ 해결: 같은 RUN 안에서 생성·사용·삭제, 멀티 스테이지로 결과물만 복사, 비밀정보는 secret mount."
  ],
  [
   ".dockerignore가 캐시와 보안에 주는 효과 두 가지는?",
   "① 캐시: 무시된 파일(README·.git·테스트 산출물)은 빌드 컨텍스트에 포함되지 않으므로 바뀌어도 COPY . . 의 체크섬이 변하지 않아 캐시가 유지된다. ② 보안·성능: .env·자격 증명·.git 이력이 이미지 레이어로 들어가는 것을 막고, 컨텍스트 전송량을 줄인다. Dockerfile별 무시 파일(이름.Dockerfile.dockerignore)도 지원된다."
  ],
  [
   "COPY --link는 무엇을 바꾸나?",
   "① 복사 결과를 이전 레이어와 독립된 별도 스냅샷 레이어로 만든다(Dockerfile 1.4). ② 그래서 앞쪽 레이어(베이스 이미지)가 바뀌어도 해당 COPY를 다시 실행하지 않고 재사용하며, 레지스트리 캐시에서는 베이스만 바꿔 레이어를 재배치(rebase)할 수 있다. ③ 대신 대상 경로의 기존 내용(심볼릭 링크 등)을 참조하지 않으므로 그에 의존하는 복사에는 쓰면 안 된다."
  ],
  [
   "RUN apt-get update가 캐시 때문에 오래된 결과를 내는 문제와 대응은?",
   "① RUN 캐시는 명령 문자열만 보므로 저장소가 갱신되어도 이전 레이어를 그대로 재사용한다(캐시는 시간 기준으로 자동 무효화되지 않음). ② update와 install을 한 RUN에 묶고 패키지 버전을 고정한다. ③ 주기적 보안 갱신은 --no-cache, --no-cache-filter, 또는 날짜·버전 ARG를 바꿔 의도적으로 무효화하고, 베이스 이미지 다이제스트 갱신 자동화(Renovate 등)와 함께 운영한다."
  ]
 ],
 "notes": "## 1. 개념\n- 이미지 = 순서 있는 **불변 레이어(tar 변경분)** 스택 + config. 실행 시 overlayfs가 레이어들을 하위(lowerdir)로, 컨테이너 쓰기 계층을 상위(upperdir)로 겹칩니다(ct-overlayfs).\n- 빌드 캐시 = \"이 부모 위에서 이 명령을 실행한 결과\"를 키로 저장한 것. 키가 같으면 실행을 건너뛰고(CACHED) 기존 스냅샷을 씁니다.\n\n## 2. 레이어와 캐시 키 규칙\n| 명령 | 레이어 | 캐시 키 구성 | 무효화 조건 |\n|---|---|---|---|\n| FROM | 베이스 레이어 | 이미지 다이제스트 | 태그가 다른 다이제스트로 이동 |\n| RUN | 생성 | 부모 키 + 명령 문자열 + 사용된 ARG·ENV | 문자열·ARG 값 변경, 부모 변경 |\n| COPY / ADD | 생성 | 부모 키 + 파일 내용·권한 체크섬(mtime 제외) | 내용·권한 변경, 부모 변경 |\n| WORKDIR | 디렉터리 생성 시 | 부모 키 + 경로 | 경로 변경 |\n| ENV·CMD 등 | 없음(config) | 부모 키 + 값 | 값 변경 |\n| RUN --mount=type=secret | 생성 | 비밀 ID·경로(값 제외) | ID·경로 변경 |\n\n- ARG는 정의가 아니라 **처음 사용되는 지점**에서 캐시 미스를 일으킵니다.\n- **연쇄**: 한 단계가 미스면 뒤의 모든 단계가 미스. 따라서 변경 빈도 오름차순 배치가 최적화의 핵심입니다.\n\n~~~text\n[FROM] → [WORKDIR] → [COPY deps] → [RUN install] → [COPY src] → [RUN build]\n   ✓          ✓           ✓              ✓              ✗ 변경         ✗ 연쇄\n(좋은 순서: 소스만 바뀌면 의존성 설치는 CACHED)\n[FROM] → [WORKDIR] → [COPY . .] → [RUN install] → [RUN build]\n   ✓          ✓          ✗ 변경         ✗ 연쇄          ✗ 연쇄\n~~~\n\n## 3. 실행 예시\n### 3.1 명령 순서에 따른 캐시 적중 비교\n~~~dockerfile\n# file: good.Dockerfile\nFROM busybox\nWORKDIR /app\nCOPY deps.txt .\nRUN sleep 1 && sort deps.txt > installed.txt\nCOPY src/ ./src/\nRUN cat src/*.txt > build.out\n~~~\n\n~~~dockerfile\n# file: bad.Dockerfile\nFROM busybox\nWORKDIR /app\nCOPY . .\nRUN sleep 1 && sort deps.txt > installed.txt\nRUN cat src/*.txt > build.out\n~~~\n\n~~~text\n# file: .dockerignore\n*.Dockerfile\n.dockerignore\n*.log\n~~~\n\n~~~sh\nmkdir src && echo \"nonce $(date +%s%N)\" > deps.txt && echo v1 > src/main.txt   # nonce: 매 실행 첫 빌드는 캐시 미스\ncached() { awk '/^#[0-9]+ \\[[0-9]+\\/[0-9]+\\]/ && !/FROM/ {n[$1]=substr($0, index($0, \"[\"))} /^#[0-9]+ CACHED/ {if ($1 in n) print \"  CACHED \" n[$1]}' \"$1\"; }\nfor f in good bad; do docker build --progress=plain -f $f.Dockerfile -t \"$TID-$f\" . > b1-$f.log 2>&1; done\necho v2 > src/main.txt                                                  # 소스만 변경\nfor f in good bad; do docker build --progress=plain -f $f.Dockerfile -t \"$TID-$f\" . > b2-$f.log 2>&1; done\necho \"good:\"; cached b2-good.log\necho \"bad:\";  cached b2-bad.log\n# → good:\n# →   CACHED [2/6] WORKDIR /app\n# →   CACHED [3/6] COPY deps.txt .\n# →   CACHED [4/6] RUN sleep 1 && sort deps.txt > installed.txt\n# → bad:\n# →   CACHED [2/5] WORKDIR /app\ndocker rmi \"$TID-good\" \"$TID-bad\" >/dev/null\n~~~\n\n### 3.2 삭제해도 크기가 안 줄고, 지운 비밀이 복구되는 함정\n~~~dockerfile\n# file: split.Dockerfile\nFROM busybox\nRUN head -c 20000000 /dev/urandom > /big.bin && echo \"TOKEN=s3cr3t\" > /secret.txt\nRUN rm /big.bin /secret.txt\n~~~\n\n~~~dockerfile\n# file: one.Dockerfile\nFROM busybox\nRUN head -c 20000000 /dev/urandom > /big.bin && echo \"TOKEN=s3cr3t\" > /secret.txt \\\n && rm /big.bin /secret.txt\n~~~\n\n~~~sh\ndocker build -q -f split.Dockerfile -t \"$TID-split\" . >/dev/null 2>&1\ndocker build -q -f one.Dockerfile -t \"$TID-one\" . >/dev/null 2>&1\ndocker history --human=false --format '{{.Size}} {{.CreatedBy}}' \"$TID-split\" | head -2 \\\n  | awk '{print ($1 >= 20000000 ? \"≥20MB\" : \"<1MB \"), $2, $3, $4, $5}'\n# → <1MB  RUN /bin/sh -c rm\n# → ≥20MB RUN /bin/sh -c head\ns=$(docker image inspect -f '{{.Size}}' \"$TID-split\"); o=$(docker image inspect -f '{{.Size}}' \"$TID-one\")\n[ \"$s\" -gt $((o + 15000000)) ] && echo \"split 이미지가 15MB 이상 더 큼\"        # → split 이미지가 15MB 이상 더 큼\ndocker run --rm \"$TID-split\" sh -c 'test -e /secret.txt || echo \"컨테이너에서는 /secret.txt 없음\"'   # → 컨테이너에서는 /secret.txt 없음\nmkdir out && docker save \"$TID-split\" | tar -x -C out\nfor b in out/blobs/sha256/*; do\n  l=$(tar -tf \"$b\" 2>/dev/null) || continue\n  echo \"$l\" | grep -qx 'secret.txt' && echo \"하위 레이어에서 복구: $(tar -xOf \"$b\" secret.txt)\"\n  echo \"$l\" | grep -qx '.wh.secret.txt' && echo \"상위 레이어: whiteout .wh.secret.txt\"\n  true\ndone | sort\n# → 상위 레이어: whiteout .wh.secret.txt\n# → 하위 레이어에서 복구: TOKEN=s3cr3t\ndocker rmi \"$TID-split\" \"$TID-one\" >/dev/null\n~~~\n\n### 3.3 무엇이 캐시를 깨는가: mtime·무시 파일·권한·내용\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nWORKDIR /app\nCOPY . .\nRUN wc -c < main.txt > size.txt\n~~~\n\n~~~text\n# file: .dockerignore\nDockerfile\n.dockerignore\nREADME.md\n~~~\n\n~~~sh\necho \"data $(date +%s%N)\" > main.txt\nhits() { docker build --progress=plain -t \"$TID-ck\" . 2>&1 | awk '/^#[0-9]+ \\[[0-9]+\\/[0-9]+\\]/ {n[$1]=1} /^#[0-9]+ CACHED/ {if ($1 in n) c++} END {print c+0 \"/3 CACHED\"}'; }\nhits >/dev/null                                           # 첫 빌드\necho \"변경 없음:    $(hits)\"                              # → 변경 없음:    3/3 CACHED\ntouch -d '2001-01-01' main.txt; echo \"mtime만 변경: $(hits)\"   # → mtime만 변경: 3/3 CACHED\necho readme > README.md;        echo \"무시 파일 추가: $(hits)\" # → 무시 파일 추가: 3/3 CACHED\nchmod 600 main.txt;             echo \"권한 변경:    $(hits)\"   # → 권한 변경:    1/3 CACHED\necho more >> main.txt;          echo \"내용 변경:    $(hits)\"   # → 내용 변경:    1/3 CACHED\ndocker rmi \"$TID-ck\" >/dev/null\n~~~\n- 1/3은 WORKDIR만 적중했다는 뜻입니다. git checkout처럼 mtime만 바뀌는 상황에서는 캐시가 유지되지만, CI에서 umask가 달라 권한이 바뀌면 깨집니다.\n\n## 4. 최적화 기법 비교\n| 기법 | 효과 | 주의 |\n|---|---|---|\n| 의존성 먼저 COPY | 설치 단계 재사용 | 잠금 파일(lock)까지 함께 복사 |\n| .dockerignore | 컨텍스트 축소·캐시 안정 | 빠뜨리면 .git 변경마다 미스 |\n| 한 RUN에서 생성·삭제 | 크기 감소 | 디버깅 가독성 저하 → heredoc |\n| 멀티 스테이지 | 결과물만 최종 이미지 | im-multistage |\n| COPY --link | 베이스 변경에도 재사용·rebase | 대상 기존 내용 참조 불가 |\n| RUN --mount=type=cache | 패키지 캐시 보존(레이어 밖) | im-buildkit-mounts |\n| 원격 캐시(--cache-from/to) | CI 간 공유 | im-ci-cache |\n\n## 5. 실무 연결·최신 동향\n- 이 환경(Engine 29, containerd 스냅숏 통합)에서 docker image inspect의 Size는 압축 콘텐츠와 풀린 스냅숏을 함께 셀 수 있어 예전 graphdriver 값과 다르게 보입니다. 크기 비교는 같은 조건끼리 상대값으로 하세요.\n- 쿠버네티스 노드도 레이어 단위로 pull·공유하므로 공통 베이스 레이어를 맞추면 배포 속도와 노드 디스크가 함께 좋아집니다.\n- 장애 사례: 캐시된 apt 레이어로 패치가 안 된 이미지 배포, .env가 COPY . . 로 레이어에 포함, 삭제한 토큰이 공개 이미지 하위 레이어에 남음(이미지 스캐너의 시크릿 탐지가 잡는 대표 사례).\n\n> 기술사 포인트: \"레이어 불변성 → whiteout → 크기·비밀 잔존\"과 \"캐시 키(명령 문자열·체크섬, mtime 제외) → 무효화 연쇄 → 변경 빈도순 배치\"의 두 인과 사슬을 그림으로 제시하고, 캐시 무효화와 보안 갱신의 균형을 견해로 씁니다.",
 "sum": "이미지는 불변 레이어의 스택이라 이후 RUN에서 지운 파일은 whiteout으로 가려질 뿐 크기와 내용(비밀정보 포함)이 하위 레이어에 남는다. BuildKit 캐시 키는 부모 키 + RUN 명령 문자열 또는 COPY/ADD 파일 체크섬(권한 포함, mtime 제외)이며, 한 단계 미스가 뒤 단계를 연쇄 무효화하므로 의존성 먼저·소스 나중 순서와 .dockerignore가 핵심이다. RUN 캐시는 외부 상태를 보지 않으므로 보안 갱신을 위한 의도적 무효화가 필요하다.",
 "essay": {
  "q": "컨테이너 이미지의 레이어와 빌드 캐시에 대하여 다음을 설명하시오. 가. 레이어 생성 명령과 레이어 불변성(whiteout)이 이미지 크기·보안에 미치는 영향 나. BuildKit 캐시 키 결정 규칙과 캐시 무효화 연쇄 다. 캐시 최적화 기법과 보안 패치 반영 사이의 균형 방안",
  "intro": "컨테이너 이미지는 불변 레이어(tar 변경분)의 스택이며, 빌드 캐시는 부모 레이어와 명령 정의를 키로 결과 스냅샷을 재사용하는 구조로 빌드 속도와 공급망 위생을 동시에 좌우한다.",
  "body": [
   "레이어: RUN·COPY·ADD·WORKDIR만 레이어 생성, 나머지는 config, 삭제는 상위 레이어 whiteout(.wh.)으로 기록되어 크기 불변·docker save로 복구 가능",
   "캐시 키: 부모 키 + RUN 명령 문자열(ARG 첫 사용 시 반영) / COPY·ADD 내용·권한 체크섬(mtime 제외) / secret 값 제외·ID 포함, 한 단계 미스 시 이후 연쇄 무효화",
   "최적화: 변경 빈도순 배치(의존성 먼저), .dockerignore, 한 RUN 생성·삭제, 멀티 스테이지, COPY --link, cache mount, 원격 캐시",
   "균형: RUN 캐시는 외부 저장소 변경을 모름 → 버전 고정, 주기적 --no-cache·--no-cache-filter, 베이스 다이제스트 자동 갱신, 스캐너로 잔존 비밀 탐지"
  ],
  "concl": "캐시는 성능 도구이자 오래된 상태를 고정하는 위험이므로, 결정적 캐시 설계(순서·무시 파일)와 의도적 무효화 정책(주기 재빌드·다이제스트 갱신)을 함께 표준화해야 한다.",
  "kw": [
   "레이어",
   "불변",
   "whiteout",
   "캐시 키",
   "체크섬",
   "mtime",
   "무효화 연쇄",
   ".dockerignore",
   "COPY --link"
  ]
 },
 "rel": [
  "im-dockerfile",
  "ct-overlayfs",
  "im-ci-cache"
 ]
}
);
