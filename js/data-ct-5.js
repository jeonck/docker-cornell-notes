/* Docker 코넬 노트 데이터 (ct5) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "ct-desktop",
 "s": "ct",
 "area": "Docker 엔진 구조",
 "title": "Docker Desktop 구조와 macOS·Windows 컨테이너",
 "kw": [
  "경량 Linux VM",
  "Docker VMM",
  "Apple Virtualization framework",
  "WSL 2",
  "VirtioFS",
  "동기화 파일 공유",
  "Enhanced Container Isolation",
  "Hyper-V 격리"
 ],
 "cues": [
  [
   "macOS·Windows에서 리눅스 컨테이너를 돌리려면 왜 VM이 필요한가?",
   "컨테이너는 호스트 커널을 공유하는 격리된 프로세스이고, 리눅스 이미지 안의 바이너리는 리눅스 시스템 콜 ABI를 요구한다. macOS(XNU)·Windows(NT) 커널은 이를 제공하지 않으므로 Docker Desktop은 경량 Linux VM을 띄우고 그 안에서 dockerd·containerd·runc를 실행하며, 호스트의 CLI는 전달된 소켓으로 VM 안 데몬과 통신한다."
  ],
  [
   "Docker Desktop이 플랫폼별로 쓰는 가상화 백엔드는?",
   "① macOS: Docker VMM(4.101.0에서 GA) 또는 Apple Virtualization framework, Apple Silicon에서는 Rosetta로 amd64 가속 가능 ② Windows: WSL 2 백엔드 또는 Hyper-V 백엔드 ③ Linux: KVM 기반 VM(플랫폼 간 일관성·보안 격리 목적), 소켓 ~/.docker/desktop/docker.sock과 desktop-linux 컨텍스트 사용."
  ],
  [
   "Docker Desktop에서 bind mount가 느린 이유와 대응은?",
   "네이티브 리눅스의 bind mount는 같은 커널의 같은 inode를 보는 것이라 비용이 없지만, Desktop에서는 호스트↔VM 경계를 VirtioFS·gRPC FUSE 같은 원격 파일시스템으로 넘으므로 stat·open 같은 메타데이터 연산이 많은 작업(node_modules, git status)이 느리다. 대응: ① 동기화 파일 공유(VM 안 ext4 캐시와 양방향 동기화, Pro·Team·Business) ② 의존성 디렉터리는 named volume으로 분리 ③ WSL 2에서는 소스를 리눅스 파일시스템 안에 둔다."
  ],
  [
   "Enhanced Container Isolation(ECI)의 동작 원리와 한계는?",
   "Business 구독 기능으로, 컨테이너를 Sysbox 런타임(runc의 보안 강화 포크)으로 실행해 ① user namespace로 컨테이너 root를 VM의 비특권 사용자로 매핑 ② Docker 소켓·VM 설정 파일 마운트 차단 ③ 민감 시스템 콜을 제어 경로에서만 검사(CAP_SYS_ADMIN이 있어도 읽기 전용 bind mount를 쓰기로 못 바꿈) ④ 호스트 PID·네트워크 공유 거부. 한계: 확장(extension) 컨테이너는 아직 보호하지 않고, 빌드·내장 Kubernetes는 버전별로 보호 수준이 다르다."
  ],
  [
   "Docker Desktop 무료 사용 조건은?",
   "직원 250명 미만 그리고 연매출 1천만 달러 미만인 소규모 기업, 개인 사용, 교육(학생·교사), 비상업 오픈소스 프로젝트는 무료다. 두 기준 중 하나라도 넘는 기업의 업무 사용과 정부기관은 Pro·Team·Business 유료 구독이 필요하다. Docker Engine 같은 Moby 오픈소스의 라이선스 조건은 바뀌지 않았으므로 리눅스 서버의 Engine은 해당되지 않는다."
  ],
  [
   "Windows 컨테이너의 프로세스 격리와 Hyper-V 격리 차이는?",
   "① 프로세스 격리: 호스트·다른 컨테이너와 커널을 공유(리눅스 컨테이너와 유사), Windows Server의 기본값이며 호스트와 컨테이너의 OS 버전 호환 제약이 크다 ② Hyper-V 격리: 컨테이너마다 최적화된 VM 안에서 자체 커널로 실행되어 하드웨어 수준 격리와 넓은 버전 호환을 얻는다. Windows 10 Pro·Enterprise 기본값이며 --isolation=process 또는 hyperv로 지정한다."
  ]
 ],
 "notes": "## 1. 개념\n- **Docker Desktop**: 리눅스 커널이 없는 OS(macOS·Windows)에서 리눅스 컨테이너를 쓰도록 **경량 Linux VM + Docker Engine + 호스트 통합 기능**(파일 공유, 포트 전달, 자격 증명, GUI, 확장, 선택적 Kubernetes)을 묶은 데스크톱 제품.\n- 핵심 원리는 단순하다: 컨테이너는 **커널을 공유하는 프로세스**이므로 리눅스 이미지에는 리눅스 커널이 필요하다. 그래서 \"컨테이너는 VM보다 가볍다\"는 말은 Desktop에서는 \"VM 하나 위에 컨테이너 여러 개\"로 바뀐다.\n- Docker Desktop for Linux도 VM을 쓴다. 공식 FAQ의 이유: 플랫폼 간 일관된 경험, 호스트 OS 업데이트를 기다리지 않는 커널 기능 제공, root를 얻은 악성코드를 VM 안에 가두는 보안.\n\n## 2. 구성과 원리\n~~~text\nmacOS / Windows 호스트\n  docker CLI ──소켓 전달──┐      Docker Desktop 앱(백엔드·GUI·설정 관리)\n                         ▼\n ┌─ 경량 Linux VM (Docker VMM / Apple Virtualization / WSL 2 / Hyper-V) ─┐\n │  Linux 커널 ─ dockerd ─ containerd ─ shim ─ runc ─ 컨테이너 프로세스   │\n │  /Users 등 공유 경로 ◀ VirtioFS·gRPC FUSE  /  동기화 파일 공유(ext4 캐시) │\n └───────────────────────────────────────────────────────────────────────┘\n  포트 공개(-p) → VM에서 호스트 localhost로 전달, 컨테이너 → host.docker.internal\n~~~\n\n| 플랫폼 | VM 백엔드 | 파일 공유 | 특징 |\n|---|---|---|---|\n| macOS | Docker VMM(4.101.0 GA), Apple Virtualization framework | VirtioFS 기본, gRPC FUSE | Apple Silicon에서 Rosetta로 amd64 가속(기본 꺼짐) |\n| Windows | WSL 2 백엔드 또는 Hyper-V 백엔드 | WSL 리눅스 파일시스템 권장 | Windows 컨테이너 모드 전환 가능 |\n| Linux | KVM VM | VirtioFS 기본 | 소켓 ~/.docker/desktop/docker.sock, 컨텍스트 desktop-linux |\n| 네이티브 Linux Engine | VM 없음 | 같은 커널의 bind mount | 이 노트의 실행 환경 |\n\n이 환경은 네이티브 Engine이다. Desktop이라면 데몬·컨테이너 커널이 VM 커널로 바뀌고, OperatingSystem이 \"Docker Desktop\"으로 나온다.\n\n~~~sh\nhost_k=$(uname -r)\nsrv_k=$(docker info --format '{{.KernelVersion}}')\nctr_k=$(docker run --rm busybox uname -r)\n[ \"$host_k\" = \"$srv_k\" ] && [ \"$srv_k\" = \"$ctr_k\" ] && echo \"커널 동일: 호스트 = 데몬 = 컨테이너\"   # → 커널 동일: 호스트 = 데몬 = 컨테이너\ndocker version --format '클라이언트 {{.Client.Os}}/{{.Client.Arch}} → 서버 {{.Server.Os}}/{{.Server.Arch}}'   # → 클라이언트 linux/amd64 → 서버 linux/amd64\ncase \"$(docker info --format '{{.OperatingSystem}}')\" in\n  *\"Docker Desktop\"*) echo \"Docker Desktop VM\" ;;\n  *) echo \"네이티브 엔진(VM 없음)\" ;;                      # → 네이티브 엔진(VM 없음)\nesac\ndocker context inspect --format '{{.Endpoints.docker.Host}}'  # → unix:///var/run/docker.sock\n# 컨테이너 프로세스가 호스트 /proc에 그대로 보인다(Desktop에서는 VM 안에 숨는다)\ndocker run -d --name \"$TID-sleep\" busybox sleep 300 >/dev/null\npid=$(docker inspect -f '{{.State.Pid}}' \"$TID-sleep\")\ncat /proc/$pid/comm                                        # → sleep\ndocker rm -f \"$TID-sleep\" >/dev/null\n~~~\n\n## 3. 파일 공유 성능과 bind mount 함정\n- 네이티브: bind mount는 **같은 inode**를 보는 마운트일 뿐이라 비용 0, 소유권·권한도 호스트 그대로.\n- Desktop: 호스트↔VM 경계를 원격 파일시스템으로 넘는다 → ① 작은 파일 대량 stat(node_modules, git status, 컴파일러 include 탐색) 지연 ② 파일 변경 감지(inotify) 전달 지연·누락 ③ 소유권 변환(macOS 사용자 ↔ 컨테이너 root) ④ macOS 기본 파일시스템의 대소문자 비구분 차이.\n- **동기화 파일 공유**(Pro·Team·Business): VM 안 ext4에 호스트 파일 캐시를 만들고 양방향 동기화. 공식 문서는 10만 개 이상 파일의 대형 코드베이스를 대상으로 하고, 공유 하나당 약 200만 파일 한도, Windows 컨테이너에서는 쓸 수 없다고 적는다.\n\n~~~sh\nmkdir src && echo host-v1 > src/app.conf\nh_ino=$(stat -c %i src/app.conf)\nc_ino=$(docker run --rm -v \"$PWD/src:/src\" busybox stat -c %i /src/app.conf)\n[ \"$h_ino\" = \"$c_ino\" ] && echo \"같은 inode: 호스트 파일을 직접 본다\"   # → 같은 inode: 호스트 파일을 직접 본다\nc_fs=$(docker run --rm -v \"$PWD/src:/src\" busybox awk '$2==\"/src\"{print $3}' /proc/mounts)\n[ \"$c_fs\" = \"$(findmnt -n -o FSTYPE -T \"$PWD\")\" ] && echo \"$c_fs (호스트와 같은 파일시스템)\"   # → ext4 (호스트와 같은 파일시스템)\ndocker run --rm -v \"$PWD/src:/src\" busybox sh -c 'echo ctr-v2 > /src/app.conf; touch /src/new.txt'\ncat src/app.conf                                           # → ctr-v2\nstat -c '%u:%g' src/new.txt                                # → 0:0\ndocker run --rm --user 1234 -v \"$PWD/src:/src\" busybox touch /src/x 2>/dev/null || echo \"UID 1234 쓰기 거부: 호스트 권한이 그대로 적용\"   # → UID 1234 쓰기 거부: 호스트 권한이 그대로 적용\n~~~\n\n## 4. Enhanced Container Isolation(ECI)\n- Business 구독의 Hardened Docker Desktop 기능. 컨테이너를 **Sysbox 런타임**(runc의 보안 강화 포크)으로 강제 실행(--runtime 무시).\n- ① user namespace: 컨테이너 root → VM의 비특권 UID ② Docker 소켓 마운트 기본 차단(관리자가 신뢰 이미지 예외) ③ VM 설정 파일 bind mount 차단 ④ 민감 시스템 콜을 제어 경로에서만 검사 → 데이터 경로 성능 영향 없음, CAP_SYS_ADMIN이 있어도 읽기 전용 bind mount를 쓰기로 재마운트 불가 ⑤ --privileged도 격리, 호스트 PID·네트워크 공유 거부, --userns=host 무시.\n- 한계: 확장 컨테이너 미보호, 빌드·내장 Kubernetes는 버전별 보호 수준 상이, WSL 2에서는 커널 6.3 이상이 필요해 WSL 2.6 이상 요구.\n- 정보보안 관점의 일반론은 정보보안 노트, 런타임 보안 옵션은 op-kernel-security 참조.\n\n## 5. 라이선스와 대안 비교\n- 무료: 직원 250명 미만 **그리고** 연매출 1천만 달러 미만 기업, 개인, 교육, 비상업 오픈소스. 그 밖의 업무 사용과 정부기관은 Pro·Team·Business 구독. Docker Engine 등 Moby 오픈소스의 조건은 그대로다.\n\n| 도구 | 기반 | 엔진 | 비용·라이선스 |\n|---|---|---|---|\n| Docker Desktop | 자체 VM(macOS·Windows·Linux) | dockerd, 선택 Kubernetes | 조건부 무료, 그 외 유료 |\n| Colima | Lima VM(macOS·Linux) | Docker·containerd·Incus, --kubernetes | MIT |\n| OrbStack | 자체 경량 VM(macOS) | Docker 호환 + 리눅스 머신 | 개인 무료, 상업 사용 유료 |\n| Podman Desktop | podman machine(WSL·Hyper-V·libkrun 등) | Podman(Docker 호환 API) | 오픈소스 |\n| Rancher Desktop | VM(macOS·Windows·Linux) | dockerd(Moby) 또는 containerd+nerdctl, k3s | 오픈소스(SUSE) |\n\n## 6. Windows 컨테이너와 크로스 아키텍처\n- Windows 컨테이너는 Windows 커널이 필요하다. **프로세스 격리**(커널 공유, Windows Server 기본, 호스트·이미지 OS 버전 호환 제약)와 **Hyper-V 격리**(컨테이너마다 최적화된 VM과 자체 커널, Windows 10 Pro·Enterprise 기본). 이미지는 두 모드에서 같다.\n\n(이 환경에서는 실행하지 않음: Windows 호스트 필요)\n~~~sh-norun\ndocker run -it --isolation=hyperv mcr.microsoft.com/windows/servercore:ltsc2019 cmd\ndocker run -it --isolation=process mcr.microsoft.com/windows/servercore:ltsc2019 cmd\n~~~\n\n- Apple Silicon 개발 PC(arm64)와 x86 서버·CI(amd64)의 차이는 **명령어 집합** 문제다. 다른 아키텍처 바이너리는 QEMU·Rosetta 같은 에뮬레이터가 binfmt_misc에 등록돼 있어야만 돈다.\n\n~~~go\n// file: main.go\npackage main\n\nimport (\n\t\"fmt\"\n\t\"runtime\"\n)\n\nfunc main() { fmt.Println(runtime.GOOS + \"/\" + runtime.GOARCH) }\n~~~\n\n~~~sh\ndocker run --rm -v \"$PWD:/src\" -w /src -e CGO_ENABLED=0 golang:1.25-alpine \\\n  sh -c 'GOARCH=amd64 go build -o hello-amd64 main.go && GOARCH=arm64 go build -o hello-arm64 main.go'\npython3 -c '\nimport struct\nfor f in (\"hello-amd64\", \"hello-arm64\"):\n    m = struct.unpack(\"<H\", open(f, \"rb\").read(20)[18:20])[0]\n    print(f, \"e_machine\", m)'\n# → hello-amd64 e_machine 62\n# → hello-arm64 e_machine 183\ndocker run --rm -v \"$PWD:/w\" busybox /w/hello-amd64       # → linux/amd64\nrc=0; out=$(docker run --rm -v \"$PWD:/w\" busybox /w/hello-arm64 2>&1) || rc=$?\n[ \"$rc\" -ne 0 ] && echo \"$out\" | grep -o 'exec format error'   # → exec format error\n[ -e /proc/sys/fs/binfmt_misc/qemu-aarch64 ] && echo \"에뮬레이터 등록됨\" || echo \"qemu-aarch64 미등록: arm64 바이너리 실행 불가\"   # → qemu-aarch64 미등록: arm64 바이너리 실행 불가\ndocker image ls --tree busybox | awk '$2 ~ /^linux\\/(amd64|arm64)/ {print $2, ($NF==\"0B\" ? \"인덱스에만 있음\" : \"로컬에 있음\")}'\n# → linux/amd64 로컬에 있음\n# → linux/arm64/v8 인덱스에만 있음\n~~~\n\n- 멀티 아키텍처 이미지 인덱스는 플랫폼별 매니페스트를 담고, pull은 호스트 플랫폼 것만 받는다(containerd 이미지 저장소는 인덱스 전체를 기억). 빌드는 im-multiplatform 참조.\n\n## 7. 실무 연결·최신 동향\n- 개발자 PC 표준화: Settings Management(관리자 설정 잠금)·Registry Access Management·ECI로 \"개발 PC도 공급망의 일부\"로 관리. 대안 도입 시 소켓 경로·DOCKER_HOST·Testcontainers·Compose 호환성, arm64 개발 PC와 amd64 운영 이미지 차이를 체크리스트로.\n- 이 환경 Engine 29.10.2는 Docker Desktop 4.103.0(2026-12-15)에 들어간 Engine과 같은 버전이다. Docker VMM은 4.101.0에서 GA.\n- 다음 계층: Desktop 내장 Kubernetes·kind·k3s로 로컬 클러스터 → 운영 클러스터와 노드 아키텍처·런타임 차이를 의식할 것.\n\n> 기술사 포인트: \"Docker Desktop = VM 위 Docker\"라는 한 줄을 커널 공유 원리로 정당화하고, 파일 공유(원격 FS 비용)·격리(ECI)·라이선스(250명·1천만 달러)·대안 비교표·Windows 격리 모드를 묶어 \"개발 환경 표준화\" 견해로 마무리한다.",
 "sum": "Docker Desktop은 커널을 공유하는 리눅스 컨테이너를 macOS·Windows에서 돌리려고 경량 Linux VM(Docker VMM·Apple Virtualization·WSL 2·Hyper-V) 안에 Docker Engine을 넣은 제품이다. 호스트↔VM 파일 공유가 bind mount 성능의 핵심 병목이라 VirtioFS·동기화 파일 공유로 보완하고, ECI는 Sysbox와 user namespace로 컨테이너를 VM 안에서 한 번 더 가둔다. 직원 250명·매출 1천만 달러 이상 기업은 유료이며, Colima·OrbStack·Podman Desktop·Rancher Desktop이 대안이다.",
 "essay": {
  "q": "개발자 PC에서 컨테이너를 운영하는 Docker Desktop에 대하여 가. macOS·Windows에서 리눅스 컨테이너가 동작하는 구조 나. 파일 공유 성능 문제와 보안 강화 기능(Enhanced Container Isolation) 다. 라이선스 조건과 대안 도구 비교 및 조직 표준화 방안을 설명하시오.",
  "intro": "컨테이너는 호스트 커널을 공유하므로 리눅스 커널이 없는 OS에서는 경량 VM이 필수이며, 이 VM 경계가 성능·보안·운영 특성을 결정한다.",
  "body": [
   "구조: CLI → 소켓 전달 → 경량 Linux VM(Docker VMM·Apple Virtualization·WSL 2·Hyper-V) 안의 dockerd·containerd·runc, 포트 전달과 host.docker.internal, 플랫폼별 백엔드 표",
   "파일 공유: 네이티브 bind mount(같은 inode) vs VirtioFS·gRPC FUSE 원격 FS의 메타데이터 비용, 동기화 파일 공유(ext4 캐시·양방향 동기화)와 named volume 분리",
   "ECI: Sysbox 런타임, user namespace 매핑, 소켓·설정 파일 마운트 차단, 제어 경로 시스템 콜 검사, 한계(확장·빌드)",
   "라이선스(250명 미만 그리고 매출 1천만 달러 미만 무료)와 Colima·OrbStack·Podman Desktop·Rancher Desktop 비교, Windows 컨테이너 프로세스·Hyper-V 격리"
  ],
  "concl": "개발 PC는 공급망의 출발점이므로 VM 기반 격리·설정 잠금·레지스트리 통제를 표준으로 두고, 라이선스 비용과 호환성(소켓·Compose·아키텍처)을 함께 평가해 도구를 선정해야 한다.",
  "kw": [
   "경량 VM",
   "커널 공유",
   "WSL 2",
   "VirtioFS",
   "동기화 파일 공유",
   "Enhanced Container Isolation",
   "Sysbox",
   "250명",
   "Hyper-V 격리"
  ]
 },
 "rel": [
  "ct-container-concept",
  "ct-podman",
  "im-multiplatform"
 ]
},
{
 "id": "ct-podman",
 "s": "ct",
 "area": "Docker 엔진 구조",
 "title": "Podman·Buildah·CRI-O와 데몬리스 대안",
 "kw": [
  "데몬리스",
  "fork/exec",
  "conmon",
  "rootless",
  "pod",
  "Quadlet",
  "Buildah",
  "CRI-O"
 ],
 "cues": [
  [
   "Docker의 데몬 모델과 Podman의 데몬리스 모델은 어떻게 다른가?",
   "Docker는 CLI가 REST API로 root 권한 상주 데몬 dockerd에 요청하고, dockerd → containerd → containerd-shim-runc-v2 → runc 순으로 컨테이너를 만든다. Podman은 상주 데몬 없이 CLI가 직접 fork/exec로 conmon(감시 프로세스)과 OCI 런타임(crun·runc)을 실행하고, 상태는 로컬 DB(SQLite)와 containers/storage에 둔다. 데몬 소켓이 곧 root 권한이 되는 문제와 단일 장애점이 없어지는 대신 중앙 API가 필요하면 podman system service를 따로 띄운다."
  ],
  [
   "Docker에서도 컨테이너 프로세스의 부모가 dockerd가 아닌 이유는?",
   "컨테이너마다 containerd-shim-runc-v2가 부모(서브리퍼)가 되어 stdio·종료 코드를 보관하고, shim은 dockerd·containerd의 자식으로 남지 않도록 분리된다. 그래서 데몬과 컨테이너 수명이 분리되어 live-restore 같은 데몬 재시작 중 컨테이너 유지가 가능하다. Podman의 conmon이 같은 역할을 한다."
  ],
  [
   "Podman pod의 원리와 Docker로 재현하는 방법은?",
   "pod는 infra 컨테이너(기본 명령 /pause)가 네임스페이스를 잡고, 다른 컨테이너가 그것을 공유하는 구조다. 기본 공유는 쿠버네티스와 같은 ipc·net·uts다. Docker에서는 infra 역할 컨테이너를 띄운 뒤 --network container:<이름>(필요하면 --ipc·--pid container:)으로 같은 네트워크 네임스페이스에 붙이면 localhost로 서로 통신하는 pod를 흉내 낼 수 있다."
  ],
  [
   "Quadlet이란?",
   "Podman 4.4에서 도입된 systemd generator로, .container·.pod·.volume·.network 같은 선언 파일을 systemd 유닛으로 변환해 컨테이너를 systemd 서비스로 운영하게 한다. 부팅 시작·재시작·의존성·로그(journald)를 systemd에 맡기므로 데몬 없는 Podman의 \"재시작 정책\" 공백을 메운다."
  ],
  [
   "Buildah·Skopeo·CRI-O의 역할은?",
   "① Buildah: 데몬 없이(rootless 가능) Containerfile·Dockerfile 빌드 또는 buildah from·run·copy·commit 스크립트로 OCI 이미지 생성 ② Skopeo: 로컬 저장 없이 레지스트리 간 이미지 복사·inspect·동기화 ③ CRI-O: 쿠버네티스 CRI 전용 런타임으로 버전이 쿠버네티스 마이너 버전과 맞물리고 conmon으로 컨테이너를 감시, CNCF graduated 프로젝트."
  ],
  [
   "Docker에서 Podman으로 옮길 때 주요 고려사항은?",
   "① rootless 제약: 1024 미만 포트 바인딩, 볼륨 소유권(UID 매핑), 네트워크(pasta) ② API 호환: Podman 6.0의 호환 API는 Docker API v1.44 수준이라 최신 필드 의존 도구 확인 ③ Compose·Swarm·BuildKit 고유 기능(캐시 내보내기 등) 차이 ④ 재시작 정책은 Quadlet·systemd로 ⑤ 소켓 경로·DOCKER_HOST 변경 ⑥ Podman 6.0에서 cgroup v1·iptables·CNI·BoltDB 지원 제거."
  ]
 ],
 "notes": "## 1. 개념\n- **데몬리스(daemonless)**: 상주하는 중앙 데몬 없이, CLI 프로세스가 직접 **fork/exec**로 감시 프로세스(conmon)와 OCI 런타임(crun·runc)을 띄워 컨테이너를 만드는 모델. 대표가 Podman이다.\n- 배경: dockerd는 root로 상주하며 /var/run/docker.sock을 연다. 이 소켓에 접근하는 것은 사실상 **호스트 root**와 같고(docker 그룹 = root), 데몬은 단일 장애점이다.\n- Podman·Buildah·Skopeo는 \"Podman Container Tools\"로 묶여 2025-01-21 CNCF Sandbox로 채택되었다. CRI-O는 CNCF graduated 프로젝트다.\n\n## 2. 구성과 원리\n~~~text\nDocker : docker CLI ─REST─▶ dockerd ─gRPC─▶ containerd ─▶ containerd-shim-runc-v2 ─▶ runc ─▶ 프로세스\nPodman : podman CLI ─fork/exec─▶ conmon ─▶ crun/runc ─▶ 프로세스\n         (API가 필요할 때만 podman system service → 사용자별 소켓)\nCRI-O  : kubelet ─CRI gRPC─▶ crio ─▶ conmon ─▶ runc/crun/kata 등 ─▶ 프로세스\n~~~\n- 오해 주의: Docker도 컨테이너의 직접 부모는 dockerd가 아니라 **shim**이다. 두 모델의 진짜 차이는 \"누가 상태·API·권한을 중앙에서 쥐는가\"다.\n\n~~~sh\ndocker run -d --name \"$TID-sh\" busybox sleep 300 >/dev/null\npid=$(docker inspect -f '{{.State.Pid}}' \"$TID-sh\")\nppid=$(awk '/^PPid/{print $2}' /proc/$pid/status)\ncat /proc/$ppid/comm                                   # → containerd-shim\ntr '\\0' ' ' < /proc/$ppid/cmdline | grep -o -- '-namespace moby'   # → -namespace moby\ngp=$(awk '/^PPid/{print $2}' /proc/$ppid/status)\n[ \"$(cat /proc/$gp/comm)\" != dockerd ] && [ \"$(cat /proc/$gp/comm)\" != containerd ] && echo \"shim은 데몬의 자식이 아님(수명 분리)\"   # → shim은 데몬의 자식이 아님(수명 분리)\ndocker rm -f \"$TID-sh\" >/dev/null\n~~~\n- -namespace moby는 dockerd가 containerd 안에서 쓰는 네임스페이스다(ctr -n moby로 보임). Podman이라면 부모가 conmon이다.\n\n## 3. Podman 특징\n| 특징 | 내용 |\n|---|---|\n| rootless 기본 | user namespace + /etc/subuid·subgid 매핑, 네트워크는 pasta(5.0에서 slirp4netns 대신 기본, 6.0에서 slirp4netns 제거) |\n| pod | infra 컨테이너(기본 /pause)가 ipc·net·uts 공유(쿠버네티스 기본과 동일), podman kube play·generate kube |\n| Quadlet | 4.4 도입 systemd generator, .container·.pod·.volume 파일 → systemd 유닛 |\n| Docker 호환 API | podman system service 소켓, 6.0 기준 Docker API v1.44 호환 |\n| 네트워크 | netavark·aardvark-dns(4.0 도입), 6.0에서 CNI 제거 |\n| 6.0 단절 변경 | cgroup v1·iptables(→nftables)·BoltDB(→SQLite) 지원 제거, Intel Mac·Windows 10 지원 제거 |\n\n(이 환경에서는 실행하지 않음: Podman 바이너리 없음)\n~~~sh-norun\npodman pod create --name web -p 8080:80\npodman run -d --pod web docker.io/library/nginx:alpine\npodman unshare cat /proc/self/uid_map      # rootless: 0 <내 UID> 1 / 1 <subuid 시작> 65536\npodman generate kube web > web.yaml        # 쿠버네티스 매니페스트로\n~~~\n\n~~~ini\n# file: ~/.config/containers/systemd/web.container  (Quadlet 예, 설명용)\n[Container]\nImage=docker.io/library/nginx:alpine\nPublishPort=8080:80\n[Service]\nRestart=always\n[Install]\nWantedBy=default.target\n~~~\n\n## 4. pod 개념을 Docker로 재현\npod = \"네임스페이스를 잡고 있는 infra + 그것을 공유하는 컨테이너들\". Docker의 --network container:로 같은 구조를 만든다.\n\n~~~sh\ndocker run -d --name \"$TID-infra\" --hostname pod1 busybox sleep 300 >/dev/null\ndocker run -d --name \"$TID-app\" --network \"container:$TID-infra\" busybox \\\n  sh -c 'mkdir -p /www && echo hello-from-app > /www/index.html && httpd -f -p 127.0.0.1:8080 -h /www' >/dev/null\ndocker run --rm --network \"container:$TID-infra\" busybox sh -c 'sleep 1; wget -qO- http://127.0.0.1:8080/; hostname'\n# → hello-from-app\n# → pod1\ndocker run --rm busybox wget -qO- -T 2 http://127.0.0.1:8080/ 2>/dev/null || echo \"pod 밖에서는 localhost 접근 불가\"   # → pod 밖에서는 localhost 접근 불가\npi=$(docker inspect -f '{{.State.Pid}}' \"$TID-infra\"); pa=$(docker inspect -f '{{.State.Pid}}' \"$TID-app\")\n[ \"$(readlink /proc/$pi/ns/net)\" = \"$(readlink /proc/$pa/ns/net)\" ] && echo \"net 네임스페이스 공유\"   # → net 네임스페이스 공유\n[ \"$(readlink /proc/$pi/ns/pid)\" != \"$(readlink /proc/$pa/ns/pid)\" ] && echo \"pid 네임스페이스는 별도\"   # → pid 네임스페이스는 별도\ndocker run --rm --network \"container:$TID-infra\" --pid \"container:$TID-infra\" busybox ps -o comm | sort\n# → COMMAND\n# → ps\n# → sleep\ndocker run --rm --network \"container:$TID-infra\" --hostname x busybox true 2>/dev/null || echo \"hostname은 infra 것을 따름(지정 불가)\"   # → hostname은 infra 것을 따름(지정 불가)\n~~~\n- 쿠버네티스 pod도 pause 컨테이너가 같은 역할을 하고, PID 공유는 shareProcessNamespace로 선택한다.\n\n## 5. Buildah·Skopeo·CRI-O\n- **Buildah**: 데몬 없이 OCI 이미지 생성. Containerfile 빌드 또는 buildah from → run → copy → commit 스크립트. CI에서 docker.sock 마운트·DinD 대신 rootless 빌드에 쓴다.\n- **Skopeo**: 레지스트리 간 copy·inspect·sync를 로컬 저장소 없이 수행(미러링·에어갭 반입).\n- **CRI-O**: 쿠버네티스 CRI만 구현한 런타임. 릴리스가 쿠버네티스 마이너 버전과 맞물리고, conmon이 컨테이너 stdio·종료 코드·OOM을 감시한다. 상위 CLI가 없고 디버깅은 crictl.\n\n| 비교 | Docker Engine | Podman | CRI-O |\n|---|---|---|---|\n| 프로세스 모델 | 상주 데몬(dockerd+containerd) | 데몬리스(fork/exec+conmon) | 상주 데몬(kubelet 전용) |\n| 권한 | 기본 root, rootless 모드 선택 | rootless 기본 | root(노드 데몬) |\n| 사용자 | 개발자·CI·단일 호스트 | 개발자·서버·systemd 운영 | 쿠버네티스 노드 |\n| 빌드 | BuildKit(buildx) | Buildah 내장 | 없음 |\n| 오케스트레이션 | Compose·Swarm | pod·kube play·Quadlet | 쿠버네티스 |\n| 생태계 | 가장 넓음(Desktop·Hub·Compose) | Red Hat 계열 기본, Docker 호환 API | OpenShift 등 |\n\n## 6. Docker 호환 API와 마이그레이션\nCompose·Testcontainers·IDE 플러그인은 대부분 Docker Engine REST API를 쓴다. Podman은 같은 API를 흉내 내므로 DOCKER_HOST만 바꾸면 되지만, 지원 버전이 낮으면 최신 필드는 빠진다.\n\n~~~sh\ncurl -s --unix-socket /var/run/docker.sock http://localhost/version | jq -r '\"Engine \\(.Version) API \\(.ApiVersion) 최소 \\(.MinAPIVersion)\"'   # → Engine 29.10.2 API 1.57 최소 1.40\ncode=$(curl -s -o /dev/null -w '%{http_code}' --unix-socket /var/run/docker.sock http://localhost/v1.44/containers/json)\necho \"v1.44 요청: HTTP $code\"                          # → v1.44 요청: HTTP 200\ncurl -s --unix-socket /var/run/docker.sock http://localhost/v1.30/version | jq -r .message | grep -o 'too old'   # → too old\n~~~\n- Engine은 요청 경로의 버전으로 하위 호환을 맞춘다. Podman 6.0이 흉내 내는 v1.44 수준 클라이언트는 이 Engine에도 붙는다.\n- 마이그레이션 체크: ① rootless 포트(1024 미만)·볼륨 소유권(:U, --userns=keep-id) ② 재시작 정책 → Quadlet ③ Compose(podman compose 또는 docker compose + Podman 소켓) ④ BuildKit 고유 기능(RUN --mount 일부, 캐시 내보내기) 확인 ⑤ Swarm 없음 ⑥ cgroup v2 필수(6.0).\n\n## 7. 실무 연결·최신 동향\n- 쿠버네티스는 dockershim 제거(1.24) 이후 containerd·CRI-O를 쓰므로, 운영 노드에서 Docker는 이미 \"빌드·개발 도구\"다. Podman의 pod·kube play는 개발 PC와 클러스터 모델을 가깝게 한다.\n- 이 환경의 dockerd도 cgroup v1 지원 중단(늦어도 2029년 5월 제거)을 경고한다. Podman 6.0은 이미 제거했다 → cgroup v2 전환은 런타임 공통 과제.\n\n> 기술사 포인트: \"데몬 vs 데몬리스\"를 권한(소켓=root)·장애 범위·수명 분리(shim·conmon) 축으로 비교하고, pod·Quadlet·Buildah·Skopeo·CRI-O를 역할 분담 표로 정리한 뒤 마이그레이션 위험(API 버전·rootless 제약)으로 견해를 낸다.",
 "sum": "Podman은 상주 데몬 없이 CLI가 fork/exec로 conmon과 OCI 런타임을 띄우는 데몬리스 엔진으로, rootless 기본·pod(infra 컨테이너의 네임스페이스 공유)·Quadlet(systemd 통합)·Docker 호환 API(6.0 기준 v1.44)를 제공한다. Buildah는 데몬 없는 빌드, Skopeo는 레지스트리 간 복사, CRI-O는 쿠버네티스 전용 CRI 런타임으로 역할이 나뉜다. Docker도 shim으로 컨테이너 수명을 데몬과 분리하므로 진짜 차이는 중앙 데몬의 권한·API 집중 여부다.",
 "essay": {
  "q": "컨테이너 엔진의 데몬리스 대안에 대하여 가. Docker 데몬 모델과 Podman 데몬리스 모델의 구조 비교 나. Podman의 주요 기능(rootless, pod, Quadlet)과 Buildah·Skopeo·CRI-O의 역할 다. Docker에서 Podman으로 전환 시 고려사항을 설명하시오.",
  "intro": "root 권한 상주 데몬은 소켓 접근이 곧 호스트 root가 되는 보안 문제와 단일 장애점을 가지며, 데몬리스 모델은 이를 사용자별 프로세스 모델로 바꾼다.",
  "body": [
   "구조 비교: CLI → dockerd → containerd → shim → runc vs CLI → fork/exec → conmon → crun, shim·conmon에 의한 수명 분리, 상태 저장 위치(SQLite)",
   "Podman 기능: rootless(user namespace·subuid·pasta), pod(infra 컨테이너, ipc·net·uts 공유), Quadlet(systemd generator), Docker 호환 API(v1.44)",
   "도구 분담: Buildah(데몬 없는 빌드), Skopeo(레지스트리 간 복사), CRI-O(쿠버네티스 CRI 전용, conmon 감시) 비교표",
   "전환 고려: rootless 포트·볼륨 소유권, API 버전 차, Compose·Swarm·BuildKit 기능 차, cgroup v2·nftables 필수(Podman 6.0)"
  ],
  "concl": "개발 PC·CI는 rootless·데몬리스로 권한 표면을 줄이고, 운영은 쿠버네티스 CRI 런타임으로 수렴시키되 Docker 호환 API 수준을 기준으로 도구 호환성을 검증하는 단계적 전환이 바람직하다.",
  "kw": [
   "데몬리스",
   "fork/exec",
   "conmon",
   "rootless",
   "pod",
   "Quadlet",
   "Buildah",
   "Skopeo",
   "CRI-O"
  ]
 },
 "rel": [
  "ct-containerd",
  "op-rootless",
  "ct-desktop"
 ]
},
{
 "id": "ct-objects-cli",
 "s": "ct",
 "area": "Docker 엔진 구조",
 "title": "Docker 객체 모델과 CLI 운용",
 "kw": [
  "객체 모델",
  "관리 명령",
  "docker inspect",
  "Go 템플릿",
  "--filter",
  "레이블",
  "prune",
  "docker commit"
 ],
 "cues": [
  [
   "Docker의 주요 객체와 관계는?",
   "① 이미지: 읽기 전용 레이어 + config(콘텐츠 주소) ② 컨테이너: 이미지 + 쓰기 레이어 + 런타임 설정 + 상태 ③ 볼륨: 컨테이너 수명과 분리된 데이터 ④ 네트워크: 컨테이너를 잇는 네트워크 네임스페이스·드라이버 ⑤ 빌드 캐시: BuildKit 중간 결과 ⑥ 컨텍스트: CLI가 붙을 엔진 엔드포인트(클라이언트 측 객체). 컨테이너가 이미지·볼륨·네트워크를 참조하므로 참조 중인 객체는 지울 수 없다."
  ],
  [
   "이미지와 컨테이너의 차이를 파일시스템 관점에서 설명하면?",
   "이미지는 여러 읽기 전용 레이어의 스택이고, 컨테이너는 그 위에 얇은 쓰기 레이어를 얹은 것이다. 쓰기는 copy-up으로 쓰기 레이어에 기록되고 삭제는 whiteout으로 표시되며, docker diff가 A(추가)·C(변경)·D(삭제)로 보여 준다. 컨테이너를 지우면 쓰기 레이어도 사라지므로 남길 데이터는 볼륨에 둔다."
  ],
  [
   "docker inspect --format(Go 템플릿)으로 자주 쓰는 패턴은?",
   "① 필드 경로: {{.State.Status}}, {{.HostConfig.Memory}} ② 맵 키: {{index .Config.Labels \"team\"}} ③ JSON 출력: {{json .Mounts}} ④ 반복: {{range .Config.Env}}{{println .}}{{end}} ⑤ 목록 명령 표: docker ps --format \"table {{.Names}}\\t{{.Status}}\". 사람이 읽는 출력 대신 필요한 필드만 뽑아 스크립트·모니터링에 쓴다."
  ],
  [
   "prune 명령의 기본 범위와 위험은?",
   "① container prune: 멈춘(created·exited) 컨테이너 전부 ② image prune: 태그 없는(dangling) 이미지, -a는 쓰지 않는 모든 이미지 ③ volume prune: API 1.42(Engine 23.0)부터 쓰지 않는 익명 볼륨만, -a면 이름 있는 볼륨까지 ④ network prune: 쓰지 않는 사용자 정의 네트워크 ⑤ builder prune: 빌드 캐시 ⑥ system prune: 위 전부(볼륨은 --volumes). 공유 호스트에서는 필터 없는 prune이 남의 데이터·캐시를 지우므로 label·until 필터로 범위를 좁힌다."
  ],
  [
   "docker commit을 남용하면 안 되는 이유는?",
   "① 재현 불가: 빌드 절차가 기록되지 않고 history에는 컨테이너 명령만 남으며, 같은 컨테이너를 두 번 commit해도 생성 시각이 달라 이미지 ID가 다르다 ② 컨테이너의 일회성 명령이 CMD로 굳는다 ③ 작업 중 남은 비밀정보·임시 파일이 그대로 담긴다 ④ 베이스 이미지 패치 시 같은 결과를 다시 만들 수 없어 취약점 관리·SBOM·감사가 어렵다. 장애 컨테이너의 포렌식 스냅샷 같은 예외적 용도로만 쓴다."
  ],
  [
   "레이블과 --filter를 이용한 운영 방식의 장점은?",
   "객체 생성 시 owner·team·ttl 같은 레이블을 붙이면 docker ps·volume ls·network ls에 --filter label=키=값을 걸어 조회·정리 범위를 정확히 정할 수 있다. 여러 필터는 AND로 결합되고, prune에도 label·label!=·until 필터를 걸 수 있어 \"내가 만든 것만\" 정리하는 안전한 자동화가 가능하다. 쿠버네티스 레이블 셀렉터와 같은 철학이다."
  ]
 ],
 "notes": "## 1. 객체 모델\n| 객체 | 정체 | 수명·삭제 조건 | 주요 명령 |\n|---|---|---|---|\n| 이미지 | 읽기 전용 레이어 + config(+ 인덱스·매니페스트), 콘텐츠 주소 | 참조하는 컨테이너가 없어야 삭제 | docker image ls·inspect·rm·history |\n| 컨테이너 | 이미지 + 쓰기 레이어 + 런타임 설정 + 상태 | 정지 후 삭제, 쓰기 레이어도 함께 소멸 | docker container run·ls·inspect·rm |\n| 볼륨 | 컨테이너와 독립된 데이터 디렉터리(드라이버) | 사용 중이면 삭제 불가 | docker volume create·ls·rm |\n| 네트워크 | 드라이버(bridge·overlay 등)와 IPAM | 연결된 컨테이너가 없어야 삭제 | docker network create·connect |\n| 빌드 캐시 | BuildKit 중간 결과 | builder prune | docker buildx du·prune |\n| 컨텍스트 | CLI가 붙을 엔진 엔드포인트(클라이언트 측) | 로컬 설정 파일 | docker context create·use |\n\n~~~text\n            ┌─────────── 컨텍스트(CLI → 엔진 엔드포인트) ───────────┐\n 이미지(RO 레이어들) ──참조── 컨테이너(쓰기 레이어 + 설정 + 상태) ──마운트── 볼륨\n        ▲                         │\n   빌드 캐시(BuildKit)              └──연결── 네트워크\n~~~\n- 이 환경은 containerd 이미지 저장소(snapshotter)를 쓴다. 이미지 ID는 인덱스 다이제스트이고, 컨테이너 쓰기 레이어는 활성 스냅샷이다. 레이어 원리는 ct-overlayfs, 명세는 ct-oci-image-spec 참조.\n\n## 2. 명령 체계\n- **관리 명령**(docker container·image·volume·network·builder·context·system …) + 동사(ls·inspect·rm·prune). 예전 명령은 별칭으로 남아 있다: docker ps = docker container ls, docker rmi = docker image rm.\n- 공통 운용 옵션: **--format**(Go 템플릿), **--filter**(서버 측 필터, 같은 키 반복은 OR·다른 키는 AND), **-q**(ID만), **--no-trunc**.\n- 생명주기: create → start → (pause·unpause) → stop(SIGTERM 후 유예 뒤 SIGKILL) → rm. 상세는 ct-lifecycle.\n\n## 3. inspect와 Go 템플릿\ninspect는 엔진 API 객체(JSON) 전체를 보여 준다. 스크립트에서는 필요한 필드만 템플릿으로 뽑는다.\n\n~~~sh\ndocker run -d --name \"$TID-tpl\" --label team=platform --memory 64m -e APP_MODE=demo busybox sleep 300 >/dev/null\ndocker inspect -f '{{.State.Status}} {{.HostConfig.Memory}} {{index .Config.Labels \"team\"}}' \"$TID-tpl\"   # → running 67108864 platform\ndocker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' \"$TID-tpl\" | grep APP_                      # → APP_MODE=demo\ndocker inspect -f '{{json .Config.Cmd}} 재시작={{.HostConfig.RestartPolicy.Name}}' \"$TID-tpl\"            # → [\"sleep\",\"300\"] 재시작=no\ndocker ps --filter \"name=^$TID-tpl$\" --filter ancestor=busybox --format '{{.Names}} {{.Image}}'          # → ct-objects-cli-tpl busybox\ndocker image inspect -f '{{.Os}}/{{.Architecture}}' busybox                                               # → linux/amd64\ndocker system df --format '{{.Type}}'\n# → Images\n# → Containers\n# → Local Volumes\n# → Build Cache\ndocker rm -f \"$TID-tpl\" >/dev/null\n~~~\n- 64m → 67108864바이트(64 × 1024 × 1024). 이 값이 cgroup memory 한도로 내려간다(ct-cgroups).\n\n## 4. 레이블·필터 기반 운영과 prune의 범위\n| 명령 | 기본 대상 | 위험·주의 |\n|---|---|---|\n| container prune | 멈춘 컨테이너 전부(created·exited) | 사후 분석할 종료 컨테이너·로그 소실 |\n| image prune | 태그 없는(dangling) 이미지, -a는 쓰지 않는 모든 이미지 | -a는 다음 배포에서 대량 pull |\n| volume prune | 쓰지 않는 익명 볼륨(API 1.42·Engine 23.0부터), -a면 이름 있는 볼륨까지 | -a는 DB 데이터 삭제 |\n| network prune | 쓰지 않는 사용자 정의 네트워크 | 기본 bridge·host·none은 제외 |\n| builder prune | 빌드 캐시, -a는 전부 | CI 캐시가 차가워짐 |\n| system prune | 위 전부(볼륨은 --volumes일 때) | 공유 호스트에서 금지 |\n\n~~~sh\nL=\"demo.owner=$TID\"\ndocker network create --label \"$L\" \"$TID-net\" >/dev/null\ndocker volume create --label \"$L\" \"$TID-vol\" >/dev/null\ndocker run -d --name \"$TID-web\" --label \"$L\" --label tier=web --network \"$TID-net\" -v \"$TID-vol:/data\" busybox sleep 300 >/dev/null\ndocker create --name \"$TID-job\" --label \"$L\" --label tier=batch busybox true >/dev/null\ndocker run --name \"$TID-done\" --label \"$L\" --label tier=batch busybox true\ndocker ps -a --filter \"label=$L\" --format '{{.Names}} {{.State}}' | sort\n# → ct-objects-cli-done exited\n# → ct-objects-cli-job created\n# → ct-objects-cli-web running\ndocker ps -a --filter \"label=$L\" --filter label=tier=batch --format '{{.Names}}' | sort\n# → ct-objects-cli-done\n# → ct-objects-cli-job\ndocker container prune -f --filter \"label=$L\" >/dev/null\ndocker ps -a --filter \"label=$L\" --format '{{.Names}}'       # → ct-objects-cli-web\ndocker volume rm \"$TID-vol\" 2>/dev/null || echo \"사용 중 볼륨은 삭제 거부\"   # → 사용 중 볼륨은 삭제 거부\ndocker rm -f \"$TID-web\" >/dev/null\ndocker volume prune -f --filter \"label=$L\" >/dev/null\ndocker volume ls -q --filter \"label=$L\"                      # → ct-objects-cli-vol\ndocker volume prune -a -f --filter \"label=$L\" >/dev/null\ndocker volume ls -q --filter \"label=$L\" | grep -c . || true  # → 0\ndocker network prune -f --filter \"label=$L\" >/dev/null\ndocker network ls -q --filter \"label=$L\" | grep -c . || true # → 0\n~~~\n- 관찰: ① created 상태도 \"멈춘 컨테이너\"로 prune된다 ② 이름 있는 볼륨은 기본 volume prune에서 살아남고 -a에서야 지워진다 ③ 필터가 범위를 정하므로 공유 데몬에서도 내 객체만 정리된다.\n- 시간 기준 정리: --filter until=24h, 보존 표시: --filter label!=keep.\n\n## 5. cp·exec·commit\n- **docker cp**: 컨테이너 ↔ 호스트 파일 복사(tar 스트림, 정지 컨테이너도 가능). **docker exec**: 실행 중 컨테이너의 네임스페이스에 새 프로세스 진입. 셸 없는 distroless 이미지는 디버그 컨테이너를 --pid·--network container:로 붙여 들여다본다.\n- **docker commit**: 컨테이너 쓰기 레이어를 새 이미지로 굳힌다. 편하지만 재현성이 없다.\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nRUN echo v1 > /app.txt && unlink /bin/vi\n~~~\n\n~~~sh\ndocker run --name \"$TID-src\" busybox sh -c 'echo v1 > /app.txt; unlink /bin/vi'\ndocker diff \"$TID-src\" | sort\n# → A /app.txt\n# → C /bin\n# → D /bin/vi\ndocker commit \"$TID-src\" \"$TID-img:a\" >/dev/null\ndocker commit \"$TID-src\" \"$TID-img:b\" >/dev/null\n[ \"$(docker inspect -f '{{json .RootFS.Layers}}' \"$TID-img:a\")\" = \"$(docker inspect -f '{{json .RootFS.Layers}}' \"$TID-img:b\")\" ] && echo \"commit 두 번: 레이어는 같음\"   # → commit 두 번: 레이어는 같음\n[ \"$(docker inspect -f '{{.Id}}' \"$TID-img:a\")\" != \"$(docker inspect -f '{{.Id}}' \"$TID-img:b\")\" ] && echo \"그러나 생성 시각이 달라 이미지 ID가 다름\"   # → 그러나 생성 시각이 달라 이미지 ID가 다름\ndocker inspect -f '{{json .Config.Cmd}}' \"$TID-img:a\"       # → [\"sh\",\"-c\",\"echo v1 \\u003e /app.txt; unlink /bin/vi\"]\ndocker history --format '{{.CreatedBy}}' \"$TID-img:a\" | head -1   # → sh -c echo v1 > /app.txt; unlink /bin/vi\nx=$(docker build -q --provenance=false -t \"$TID-df:1\" .)\ny=$(docker build -q --provenance=false -t \"$TID-df:2\" .)\n[ \"$x\" = \"$y\" ] && echo \"Dockerfile 빌드 두 번: 캐시로 같은 이미지 ID\"   # → Dockerfile 빌드 두 번: 캐시로 같은 이미지 ID\ndocker history --format '{{.CreatedBy}}' \"$TID-df:1\" | head -1 | cut -c1-24   # → RUN /bin/sh -c echo v1 >\ndocker rm \"$TID-src\" >/dev/null\ndocker rmi \"$TID-img:a\" \"$TID-img:b\" \"$TID-df:1\" \"$TID-df:2\" >/dev/null\n~~~\n- 해석: ① commit 이미지의 CMD가 일회성 명령으로 굳었다 → 실행하면 다시 파일을 지우려 한다 ② history에 RUN 대신 컨테이너 명령만 남아 절차를 복원할 수 없다 ③ Dockerfile은 같은 입력 → 같은 결과(캐시)이고 리뷰·서명·SBOM의 대상이 된다. (provenance 증명을 켜면 인덱스에 증명 매니페스트가 붙어 ID 비교가 달라지므로 여기서는 끔 — im-reproducible 참조)\n- commit이 정당한 경우: 장애 컨테이너를 그대로 보존하는 포렌식 스냅샷(commit 후 docker save), 일회성 실험.\n\n## 6. 실무 연결·최신 동향\n- 레이블 표준: 이미지 메타데이터는 org.opencontainers.image.*(source·revision·version), 운영 객체는 owner·team·ttl 같은 조직 키. CI 러너는 \"label=ci.job=<ID>\" 단위로 정리하고, 공유 빌드 호스트는 until·label!=keep 필터를 건 정기 정리를 표준으로 한다.\n- 컨텍스트(ssh://, tcp+TLS)로 원격 엔진을 같은 CLI로 운용하되, 엔진 접근 권한은 곧 root 권한임을 잊지 말 것(op-security-model).\n- 다음 계층: 쿠버네티스에서는 레이블 셀렉터가 모든 객체 연결의 기본이고, prune 역할은 kubelet의 이미지·컨테이너 GC가 맡는다.\n\n> 기술사 포인트: 객체 표(정체·수명·명령) + 관계도로 시작해, \"이미지=불변 레이어, 컨테이너=쓰기 레이어+상태\"를 docker diff로 근거 대고, prune 범위표와 레이블 필터 운영, commit의 재현성 문제(같은 레이어·다른 ID, CMD 고착)를 대비시켜 \"선언적 빌드·레이블 기반 운영\" 견해로 맺는다.",
 "sum": "Docker는 이미지(읽기 전용 레이어+config)·컨테이너(쓰기 레이어+설정+상태)·볼륨·네트워크·빌드 캐시·컨텍스트를 객체로 다루며, 관리 명령 체계와 inspect의 Go 템플릿·--filter·레이블로 필요한 객체만 정확히 조회·정리한다. prune은 객체별 기본 범위가 다르고(볼륨은 API 1.42부터 익명만) 공유 호스트에서는 필터로 범위를 좁혀야 한다. docker commit은 같은 레이어라도 ID가 달라지고 일회성 명령이 CMD로 굳는 등 재현성이 없어 Dockerfile 빌드로 대체해야 한다.",
 "essay": {
  "q": "Docker 운영에 대하여 가. Docker 객체 모델(이미지·컨테이너·볼륨·네트워크·빌드 캐시·컨텍스트)과 상호 관계 나. inspect·Go 템플릿·필터·레이블을 이용한 운영 자동화와 prune 명령의 범위 및 위험 다. docker commit 사용의 문제점과 대안을 설명하시오.",
  "intro": "Docker CLI는 엔진 API 객체를 조작하는 클라이언트이므로, 객체 모델과 수명·참조 관계를 이해해야 안전한 조회·정리 자동화가 가능하다.",
  "body": [
   "객체 모델: 이미지(불변 레이어·콘텐츠 주소)와 컨테이너(쓰기 레이어·copy-up·whiteout), 볼륨·네트워크·빌드 캐시·컨텍스트, 참조 관계와 삭제 조건",
   "운영 자동화: 관리 명령 체계, inspect --format(index·json·range), --filter(AND·OR 규칙), 레이블 표준(owner·team·ttl, org.opencontainers.image.*)",
   "prune 범위표: container(멈춘 전부)·image(dangling, -a)·volume(익명만, API 1.42, -a)·network·builder·system, 공유 호스트의 label·until 필터 정리",
   "commit 문제: 재현 불가(같은 레이어·다른 ID), CMD 고착, 비밀정보 잔존, SBOM·감사 불가 → Dockerfile·BuildKit 선언적 빌드, 포렌식 스냅샷만 예외"
  ],
  "concl": "객체는 레이블로 소유와 수명을 표시해 필터 기반으로 운영하고, 이미지는 commit이 아닌 선언적 빌드로 만들어 재현성·감사 가능성을 확보하는 것이 플랫폼 표준이 되어야 한다.",
  "kw": [
   "이미지",
   "쓰기 레이어",
   "docker diff",
   "Go 템플릿",
   "--filter",
   "레이블",
   "prune",
   "익명 볼륨",
   "docker commit"
  ]
 },
 "rel": [
  "ct-docker-arch",
  "ct-overlayfs",
  "im-reproducible"
 ]
}
);
