/* Docker 코넬 노트 데이터 (op5) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "op-kernel-security",
 "s": "op",
 "area": "컨테이너 보안",
 "title": "커널 보안 기능: capabilities·seccomp·LSM",
 "kw": [
  "capabilities",
  "CapEff",
  "--cap-drop ALL",
  "seccomp-bpf",
  "SCMP_ACT_ERRNO",
  "AppArmor docker-default",
  "no-new-privileges",
  "--privileged"
 ],
 "cues": [
  [
   "Docker가 컨테이너 root에게 기본으로 남겨 두는 capability는 몇 개이고, 대표적으로 빠진 것은?",
   "14개(CHOWN·DAC_OVERRIDE·FOWNER·FSETID·KILL·SETGID·SETUID·SETPCAP·NET_BIND_SERVICE·NET_RAW·SYS_CHROOT·MKNOD·AUDIT_WRITE·SETFCAP), CapEff 0xa80425fb. SYS_ADMIN·SYS_MODULE·SYS_PTRACE·NET_ADMIN·SYS_TIME 등은 빠져 있어 컨테이너 root는 \"권한이 깎인 root\"다."
  ],
  [
   "capability와 seccomp는 각각 무엇을 막고, 왜 둘 다 필요한가?",
   "capability는 커널의 권한 검사(이 프로세스가 특권 연산을 할 자격이 있는가)를 쪼갠 것이고, seccomp는 시스템 콜 진입 자체를 BPF 필터로 거른다. capability 검사가 없는 시스템 콜(예: io_uring_setup, AF_ALG 소켓)의 커널 버그는 seccomp만 막을 수 있으므로 공격 면 축소에는 둘을 겹쳐 쓴다."
  ],
  [
   "Docker 기본 seccomp 프로필의 구조와 동작 방식은?",
   "허용 목록 방식: defaultAction SCMP_ACT_ERRNO(EPERM 반환)에 허용할 시스템 콜을 나열하며, 공식 문서 기준 300여 개 중 약 44개를 막는다(mount·unshare·setns·keyctl·bpf·kexec_load·io_uring_* 등). 부여된 capability에 따라 규칙이 추가되는 동적 프로필이라 --cap-add SYS_ADMIN을 주면 unshare·mount 등이 열린다."
  ],
  [
   "--cap-drop NET_RAW를 해도 ping이 되는 경우가 있는 이유는?",
   "Docker는 컨테이너에 net.ipv4.ping_group_range=\"0 2147483647\"을 설정해 raw 소켓 없이 ICMP 데이터그램 소켓(SOCK_DGRAM, IPPROTO_ICMP)을 쓸 수 있게 한다. iputils처럼 데이터그램 소켓을 쓰는 ping은 성공하고, raw 소켓만 쓰는 구현은 실패한다. NET_RAW 제거가 막는 것은 raw 소켓(패킷 위조·ARP 스푸핑)이다."
  ],
  [
   "no-new-privileges는 무엇을 보장하며 어떤 공격을 막는가?",
   "prctl(PR_SET_NO_NEW_PRIVS)를 켜서 execve 후 권한이 늘어나지 않게 한다. setuid/setgid 비트·파일 capability가 무시되므로 비루트 USER로 돌던 공격자가 이미지 속 setuid 바이너리로 euid 0을 얻는 상승 경로를 끊는다. 한 번 켜면 자식에게 상속되고 끌 수 없다."
  ],
  [
   "--privileged가 해제하는 보안 장치 5가지는?",
   "①capability 전체(데몬의 bounding set) ②seccomp 비활성(Seccomp 0) ③AppArmor/SELinux 제한 해제 ④호스트 /dev 장치 전체 노출 ⑤/proc·/sys의 maskedPaths·readonlyPaths 해제(sysfs 쓰기 가능). 사실상 호스트 root와 같아 탈출이 쉬우므로 필요한 capability·--device만 골라 주는 것이 원칙이다."
  ]
 ],
 "notes": "## 1. 개념: 커널 공유 환경의 세 겹 방어\n- 컨테이너는 호스트 커널을 공유하므로 \"커널에 무엇을 요청할 수 있나\"를 줄이는 것이 런타임 보안의 핵심이다. 네임스페이스는 보이는 범위를, cgroups는 쓰는 양을 제한하고, 아래 세 장치는 **할 수 있는 일**을 제한한다.\n- **capabilities**: root 권한을 약 41개 단위로 쪼갠 것(이 커널 cap_last_cap=40). 스레드마다 Permitted·Effective·Inheritable·Bounding·Ambient 집합이 있고 /proc/self/status의 CapEff가 실제로 쓰이는 값이다.\n- **seccomp-bpf**: 시스템 콜 번호와 인자를 BPF 프로그램으로 검사해 허용·EPERM·kill 등을 결정한다. runc가 OCI config.json의 linux.seccomp를 받아 설치한다.\n- **LSM(AppArmor·SELinux)**: 파일 경로·레이블 기준 강제 접근 통제(MAC). Docker는 AppArmor가 있으면 docker-default 프로필을, SELinux 모드면 container_t 레이블을 붙인다. 이 실습 호스트는 LSM이 없어 seccomp만 표시된다(아래 실행).\n\n## 2. 구성과 원리\n~~~text\nexecve → [no_new_privs?] → 시스템 콜 진입 → seccomp BPF 필터(허용/EPERM)\n       → 커널 함수 → capability 검사(ns_capable) → LSM 훅(AppArmor/SELinux) → 실행\n~~~\n| 옵션 | Docker 기본값 | 바꾸면 | 실무 판단 |\n|---|---|---|---|\n| --cap-drop / --cap-add | 14개 허용 | ALL 제거 후 필요한 것만 추가 | 웹 서버는 NET_BIND_SERVICE 정도면 충분 |\n| --security-opt seccomp= | 기본 프로필(약 44개 차단) | 사용자 정의 JSON 또는 unconfined | unconfined로 문제를 덮지 말 것 |\n| --security-opt apparmor= | docker-default(있을 때) | 사용자 프로필 또는 unconfined | 경로 기반 쓰기 금지에 유용 |\n| --security-opt no-new-privileges | 꺼짐 | setuid·파일 capability 무시 | 비루트 USER와 함께 켜는 것이 기본기 |\n| --privileged | 꺼짐 | 위 장치 전부 해제 + 장치 전체 | 탈출과 거의 동치, 금지 대상 |\n\n- 기본 seccomp 프로필은 허용 목록이며, 차단 예는 mount·umount2·unshare·setns·pivot_root·keyctl·add_key·bpf·perf_event_open·kexec_load·init_module·open_by_handle_at·io_uring_setup 등이다. Docker 29.4.2에서 AF_ALG 소켓과 socketcall 다중화기 차단이 추가됐다(릴리스 노트).\n- capability와 seccomp는 겹치되 대체 관계가 아니다. unshare(CLONE_NEWUSER)는 capability 없이 가능한 연산이라 seccomp가 막고, 프로필은 CAP_SYS_ADMIN이 부여되면 해당 규칙을 열어 준다.\n\n### 실행 ① CapEff 비트를 이름으로 해석\n~~~sh\ncap() { docker run --rm \"$@\" busybox sh -c 'grep CapEff /proc/self/status' | awk '{print $2}'; }\ndef=$(cap); usr=$(cap --user 1000); none=$(cap --cap-drop ALL)\nmin=$(cap --cap-drop ALL --cap-add NET_BIND_SERVICE); priv=$(cap --privileged)\nbnd=$(awk '/CapBnd/{print $2}' /proc/$(pidof dockerd)/status)\npython3 - \"$def\" \"$usr\" \"$none\" \"$min\" \"$priv\" \"$bnd\" <<'EOF'\nimport sys\nN = ('CHOWN DAC_OVERRIDE DAC_READ_SEARCH FOWNER FSETID KILL SETGID SETUID SETPCAP LINUX_IMMUTABLE '\n     'NET_BIND_SERVICE NET_BROADCAST NET_ADMIN NET_RAW IPC_LOCK IPC_OWNER SYS_MODULE SYS_RAWIO SYS_CHROOT '\n     'SYS_PTRACE SYS_PACCT SYS_ADMIN SYS_BOOT SYS_NICE SYS_RESOURCE SYS_TIME SYS_TTY_CONFIG MKNOD LEASE '\n     'AUDIT_WRITE AUDIT_CONTROL SETFCAP MAC_OVERRIDE MAC_ADMIN SYSLOG WAKE_ALARM BLOCK_SUSPEND AUDIT_READ '\n     'PERFMON BPF CHECKPOINT_RESTORE').split()\nnames = lambda h: [N[i] for i in range(len(N)) if int(h, 16) >> i & 1]\nd, u, n, m, p, b = sys.argv[1:]\nprint(d, len(names(d)))                                   # → 00000000a80425fb 14\nprint(' '.join(names(d)))\nprint('비루트:', len(names(u)), '/ drop ALL:', len(names(n)), '/ 최소:', names(m))\nassert 'SYS_ADMIN' not in names(d) and 'NET_RAW' in names(d)\nprint('privileged == dockerd bounding set:', p == b)    # → True\nEOF\n# → CHOWN DAC_OVERRIDE FOWNER FSETID KILL SETGID SETUID SETPCAP NET_BIND_SERVICE NET_RAW SYS_CHROOT MKNOD AUDIT_WRITE SETFCAP\n# → 비루트: 0 / drop ALL: 0 / 최소: ['NET_BIND_SERVICE']\n~~~\n\n### 실행 ② seccomp: 사용자 정의 차단, 동적 프로필, errno로 계층 구분\n~~~json\n# file: nomkdir.json\n{\"defaultAction\": \"SCMP_ACT_ALLOW\",\n \"architectures\": [\"SCMP_ARCH_X86_64\", \"SCMP_ARCH_X86\", \"SCMP_ARCH_X32\"],\n \"syscalls\": [{\"names\": [\"mkdir\", \"mkdirat\"], \"action\": \"SCMP_ACT_ERRNO\", \"errnoRet\": 1}]}\n~~~\n~~~sh\ndocker run --rm --security-opt seccomp=./nomkdir.json busybox sh -c \\\n  'mkdir /tmp/x 2>/dev/null || echo \"mkdir 차단\"; touch /tmp/f && echo \"touch 허용\"'   # → mkdir 차단 / touch 허용\ndocker run --rm busybox sh -c 'unshare -U true 2>/dev/null || echo \"기본 프로필: unshare 차단\"'\ndocker run --rm --cap-add SYS_ADMIN busybox sh -c 'unshare -U true && echo \"SYS_ADMIN 추가 시 허용\"'\nprobe='import ctypes,socket\nlibc=ctypes.CDLL(None,use_errno=True); libc.syscall(425,0,0); a=ctypes.get_errno()\ntry: socket.socket(38,socket.SOCK_SEQPACKET,0); b=0\nexcept OSError as e: b=e.errno\nprint(\"io_uring_setup EPERM:\", a==1, \"/ AF_ALG EPERM:\", b==1)'\ndocker run --rm python:3.13-slim python3 -c \"$probe\"                                # → True / True\ndocker run --rm --security-opt seccomp=unconfined python:3.13-slim python3 -c \"$probe\"  # → False / False\ndocker run --rm --security-opt seccomp=unconfined busybox awk '/^Seccomp:/{print \"Seccomp 모드\", $2}' /proc/self/status  # → 0\n~~~\n- 기본 프로필에서는 커널에 닿기 전에 EPERM(1)이 돌아오고, unconfined에서는 커널이 인자 오류(EFAULT)나 미지원(EAFNOSUPPORT)으로 답한다. errno만 보고도 \"어느 계층이 막았나\"를 가를 수 있다.\n\n### 실행 ③ NET_RAW의 실제 범위, no-new-privileges, LSM 유무\n~~~dockerfile\n# file: Dockerfile\nFROM python:3.13-slim\n# 실험용: 인터프리터 사본에 setuid root 비트(실무 이미지에서는 금지)\nRUN cp /usr/local/bin/python3.13 /usr/local/bin/suidpy && chmod 4755 /usr/local/bin/suidpy\n~~~\n~~~sh\nI=op-kernel-security-nnp; docker build -q -t $I . >/dev/null\nicmp='import socket\nr=[]\nfor t in (socket.SOCK_RAW, socket.SOCK_DGRAM):\n    try: socket.socket(socket.AF_INET,t,socket.IPPROTO_ICMP).close(); r.append(\"ok\")\n    except OSError as e: r.append(e.errno)\nprint(\"RAW\", r[0], \"DGRAM\", r[1])'\ndocker run --rm $I python3 -c \"$icmp\"                                               # → RAW ok DGRAM ok\ndocker run --rm --cap-drop NET_RAW $I python3 -c \"$icmp\"                            # → RAW 1 DGRAM ok\ndocker run --rm --cap-drop NET_RAW --sysctl net.ipv4.ping_group_range=\"1 0\" $I python3 -c \"$icmp\"  # → RAW 1 DGRAM 13\neu='import os; print(\"uid/euid\", os.getuid(), os.geteuid())'\ndocker run --rm -u 1000 $I suidpy -c \"$eu\"                                          # → uid/euid 1000 0\ndocker run --rm -u 1000 --security-opt no-new-privileges $I suidpy -c \"$eu\"         # → uid/euid 1000 1000\ndocker info --format '{{json .SecurityOptions}}' | grep -Eq 'apparmor|selinux' || echo \"이 호스트: LSM 없음, seccomp만\"\ndocker rmi -f $I >/dev/null\n~~~\n- 비루트 USER라도 이미지 안 setuid root 바이너리 하나면 euid 0과 기본 14개 capability를 되찾는다. no-new-privileges가 그 경로를 끊는다.\n\n## 3. 실무 연결·최신 동향\n- 하드닝 기본 조합: **--cap-drop ALL --cap-add (필요한 것) --security-opt no-new-privileges --read-only --user 비루트**. 쿠버네티스에서는 securityContext.capabilities·seccompProfile: RuntimeDefault·allowPrivilegeEscalation: false로 그대로 이어진다(PSS Restricted, 상세는 정보보안 노트).\n- 장애 패턴: 애플리케이션이 EPERM으로 죽을 때 unconfined로 \"해결\"하지 말고, strace나 감사 로그로 막힌 시스템 콜을 찾아 기본 프로필에 그 하나만 더한 사용자 프로필을 만든다.\n- Docker 29.x 릴리스 노트에는 AF_ALG·socketcall·AF_VSOCK 경로 차단, 오래된 소켓 패밀리 차단, AppArmor 기본 프로필 템플릿 설정 지원처럼 기본 프로필을 계속 좁히는 변경이 이어진다. 커널 신규 기능(io_uring 등)은 먼저 막고 나중에 여는 것이 기본 정책이다.\n\n> 기술사 포인트: \"capability=권한 검사 분할, seccomp=시스템 콜 진입 필터, LSM=객체 접근 MAC\"으로 계층을 먼저 나누고, 기본값(14개·약 44개 차단·docker-default)과 --privileged가 푸는 5가지를 표로 대비하면 답안의 뼈대가 선다.\n> 기술사 포인트: errno(EPERM vs EFAULT)와 CapEff 비트 해석처럼 \"관찰로 검증하는 방법\"을 한 줄 넣으면 실무형 답안으로 차별화된다.",
 "sum": "컨테이너는 커널을 공유하므로 capability(권한 검사 분할), seccomp(시스템 콜 진입 필터), LSM(객체 접근 MAC)을 겹쳐 커널에 대한 공격 면을 줄인다. Docker 기본값은 capability 14개·seccomp 허용 목록(약 44개 차단)·docker-default AppArmor이며, no-new-privileges로 setuid 상승을 끊고 --privileged는 이 모두를 해제하므로 금지한다.",
 "essay": {
  "q": "컨테이너 런타임의 커널 보안 기능에 대하여 가. Linux capabilities와 Docker 기본 허용 목록 나. seccomp-bpf의 동작 원리와 Docker 기본 프로필 다. --privileged의 위험과 최소 권한 설정 방안을 설명하시오.",
  "intro": "커널 공유 구조에서 네임스페이스·cgroups만으로는 커널 공격 면이 그대로 남으므로 권한·시스템 콜·객체 접근의 3계층 통제가 필요하다.",
  "body": [
   "capabilities: 5개 집합(Permitted·Effective·Bounding 등), 기본 14개(CapEff 0xa80425fb), SYS_ADMIN·NET_ADMIN·SYS_MODULE 제외 이유, --cap-drop ALL 후 추가",
   "seccomp-bpf: BPF 필터로 시스템 콜 번호·인자 검사, 허용 목록(SCMP_ACT_ERRNO 기본), 약 44개 차단(mount·unshare·keyctl·bpf·io_uring), capability 연동 동적 규칙, 사용자 정의 프로필",
   "LSM과 no-new-privileges: AppArmor docker-default·SELinux container_t, PR_SET_NO_NEW_PRIVS로 setuid·파일 capability 무시",
   "--privileged 위험(capability 전체·seccomp/LSM 해제·장치 노출·/sys 쓰기)과 대안(필요 capability·--device·사용자 프로필), 쿠버네티스 securityContext 연계"
  ],
  "concl": "기본값을 신뢰하되 \"제거 후 추가\" 원칙으로 좁히고, unconfined·privileged를 정책(OPA·PSS)으로 금지하는 것이 플랫폼 팀의 현실적인 최소 권한 전략이다.",
  "kw": [
   "capabilities",
   "CapEff",
   "seccomp-bpf",
   "SCMP_ACT_ERRNO",
   "AppArmor",
   "no-new-privileges",
   "--privileged",
   "--cap-drop ALL",
   "setuid"
  ]
 },
 "rel": [
  "op-security-model",
  "op-escape",
  "ct-namespaces"
 ]
},
{
 "id": "op-rootless",
 "s": "op",
 "area": "컨테이너 보안",
 "title": "rootless 모드와 user 네임스페이스",
 "kw": [
  "rootless Docker",
  "RootlessKit",
  "user 네임스페이스",
  "uid_map",
  "/etc/subuid",
  "userns-remap",
  "gvisor-tap-vsock",
  "pasta"
 ],
 "cues": [
  [
   "rootless 모드와 userns-remap의 근본 차이는?",
   "userns-remap은 데몬은 root로 돌고 컨테이너만 user 네임스페이스로 매핑한다(컨테이너 root → 호스트 subuid 시작값). rootless는 dockerd·containerd·컨테이너 모두 비특권 사용자로 RootlessKit이 만든 user 네임스페이스 안에서 돈다. 따라서 데몬 취약점이나 docker.sock 탈취의 피해가 rootless는 그 사용자 권한으로 한정된다."
  ],
  [
   "uid_map 한 줄 \"0 100000 65536\"의 의미와 매핑 밖 UID의 처리는?",
   "네임스페이스 안 UID 0부터 65536개를 호스트 100000~165535로 대응한다. 안에서 UID 1000으로 만든 파일은 호스트에서 101000 소유가 된다. 매핑에 없는 호스트 UID(예: 호스트 root)는 안에서 overflowuid 65534(nobody)로 보이고, 매핑 밖 UID로 chown하면 EINVAL로 실패한다."
  ],
  [
   "user 네임스페이스 안의 \"root\"가 호스트 root 파일을 읽지 못하는 이유는?",
   "user 네임스페이스의 capability는 그 네임스페이스가 소유한 자원에만 효력이 있다(ns_capable). 호스트 root 소유 파일은 매핑되지 않은 UID라 CAP_DAC_OVERRIDE가 적용되지 않으므로 0600 파일 읽기가 거부된다. 전체 CapEff가 보여도 권한 범위는 네임스페이스로 제한된다."
  ],
  [
   "rootless Docker의 사전 조건 3가지는?",
   "①newuidmap·newgidmap(uidmap 패키지, setuid 도우미) ②/etc/subuid·/etc/subgid에 사용자당 최소 65,536개 하위 ID ③dockerd-rootless-setuptool.sh install로 사용자 단위 데몬 설치(소켓 예: /run/user/1000/docker.sock, DOCKER_HOST 지정). 자원 제한은 cgroup v2+systemd 위임이 있어야 동작한다."
  ],
  [
   "rootless 네트워킹의 구조와 Docker 29.x 기본값은?",
   "비특권 사용자는 호스트에 veth를 만들 수 없어 RootlessKit이 사용자 공간 TCP/IP 스택이나 TAP 장치로 외부와 잇는다. 드라이버는 gvisor-tap-vsock(29.5.0부터 새 기본, slirp4netns가 설치돼 있으면 slirp4netns가 기본), slirp4netns, pasta(실험적), lxc-user-nic 등이다. 포트는 builtin·implicit·pesto(29.8+) 포트 드라이버가 전달한다."
  ],
  [
   "rootless의 대표 제약 4가지는?",
   "①1024 미만 포트 공개 불가(ip_unprivileged_port_start 조정 또는 rootlesskit에 CAP_NET_BIND_SERVICE) ②cgroup v1이면 --memory·--cpus·--pids-limit 무시 ③-p 포트 전달 시 출발지 IP가 기본으로 보존되지 않음(RootlessKit v3+userland-proxy 끄기 필요) ④overlay2는 커널 5.11 이상, 그 미만은 fuse-overlayfs, 네트워크 처리량 저하."
  ],
  [
   "컨테이너 안 비루트 USER 지정만으로 충분하지 않은 이유는?",
   "USER 1000은 컨테이너 프로세스의 UID를 바꿀 뿐 user 네임스페이스를 쓰지 않으므로(uid_map 0 0 4294967295) 컨테이너 root로 실행된 다른 프로세스나 탈출 시에는 호스트 root다. setuid 바이너리로 다시 root가 될 수도 있어 no-new-privileges와 함께 쓰고, 데몬 자체 위험은 rootless로 다룬다."
  ]
 ],
 "notes": "## 1. 개념: \"누가 root인가\"를 세 층으로 나누기\n- 기본 Docker는 **루트 데몬**이다. dockerd가 root이고, docker 그룹 사용자나 docker.sock에 접근할 수 있는 컨테이너는 호스트 root와 같은 힘을 가진다(-v /:/host 한 번이면 끝).\n- **user 네임스페이스**는 UID·GID와 capability를 네임스페이스 단위로 다시 번호 매긴다. 안에서는 UID 0이지만 호스트에서는 일반 UID이며, capability도 그 네임스페이스가 소유한 자원에만 효력이 있다.\n- 이를 적용하는 층이 셋이다: ① 컨테이너 안 비루트 **USER**(네임스페이스 없음) ② 데몬은 root, 컨테이너만 매핑하는 **userns-remap** ③ 데몬까지 비특권인 **rootless**.\n\n| 구분 | USER 비루트 | userns-remap | rootless |\n|---|---|---|---|\n| dockerd 권한 | root | root | 일반 사용자 |\n| 컨테이너 root의 호스트 UID | 0(USER 바꾼 프로세스만 비루트) | subuid 시작값(예: 231072) | 실행 사용자 UID, 나머지는 subuid |\n| 설정 단위 | 이미지·컨테이너 | 데몬 전체(--userns=host로 예외) | 사용자별 데몬 |\n| docker.sock 탈취 피해 | 호스트 root | 호스트 root | 그 사용자 권한 |\n| 주요 제약 | setuid 재상승 | --privileged·--pid=host·--network=host 비호환, 기존 이미지 재풀 | 1024 미만 포트, cgroup v2 위임, 네트워크 성능 |\n\n## 2. 구성과 원리\n~~~text\n일반 사용자 ─ rootlesskit (user+mount+net 네임스페이스 생성, newuidmap으로 subuid 매핑)\n               ├─ dockerd / containerd (네임스페이스 안 \"root\")\n               │    └─ runc → 컨테이너 (중첩 user ns 없이 같은 매핑 사용)\n               └─ 네트워크: gvisor-tap-vsock·slirp4netns·pasta 등 + 포트 드라이버\n~~~\n- 매핑은 /proc/PID/uid_map에 \"안 시작 바깥 시작 개수\" 형식으로 한 번만 쓸 수 있다. 비특권 사용자는 자기 UID 하나만 매핑할 수 있으므로 65536개 범위를 쓰려면 setuid 도우미 newuidmap이 /etc/subuid를 확인해 대신 써 준다.\n- 네트워크: 비특권 사용자는 호스트에 veth·브리지를 만들 수 없다. RootlessKit이 네트워크 네임스페이스 안 TAP 장치를 사용자 공간 스택에 연결한다. Docker 29.5.0에서 gvisor-tap-vsock이 새 기본 드라이버가 됐고(공식 문서 표: slirp4netns가 설치돼 있으면 slirp4netns가 기본), pasta는 실험적, 29.8.0에서 pesto 포트 드라이버가 추가됐으며 이 환경과 같은 29.10.2는 RootlessKit v3.4.0을 쓴다(릴리스 노트).\n\n### 실행 ① 비특권 사용자가 만든 user 네임스페이스\n~~~sh\nW=$(mktemp -d /tmp/op-rootless-XXXX); chmod 777 \"$W\"; trap 'rm -rf \"$W\"' EXIT; cd \"$W\"\necho secret > root-only && chmod 600 root-only\nsetpriv --reuid=1000 --regid=1000 --clear-groups unshare --user --map-root-user sh -c '\n  read a b c < /proc/self/uid_map; echo \"ns uid $(id -u), uid_map: $a $b $c\"\n  touch made-in-ns\n  cat root-only 2>/dev/null || echo \"ns 안 root라도 호스트 root 파일은 거부\"\n  echo \"/etc/passwd 소유자(ns 안): $(stat -c %u /etc/passwd)\"'\necho \"호스트에서 본 made-in-ns 소유자: $(stat -c %u made-in-ns)\"\n# → ns uid 0, uid_map: 0 1000 1\n# → ns 안 root라도 호스트 root 파일은 거부\n# → /etc/passwd 소유자(ns 안): 65534\n# → 호스트에서 본 made-in-ns 소유자: 1000\n~~~\n\n### 실행 ② subuid 범위 매핑 흉내(userns-remap·rootless의 핵심)\n~~~sh\nW=$(mktemp -d /tmp/op-rootless-XXXX); chmod 777 \"$W\"; trap 'rm -rf \"$W\"' EXIT\npython3 - \"$W\" <<'EOF'\nimport os, sys\nd = sys.argv[1]; r1, w1 = os.pipe(); r2, w2 = os.pipe()\npid = os.fork()\nif pid == 0:                                  # 컨테이너 역할\n    os.unshare(os.CLONE_NEWUSER); os.write(w1, b'1'); os.read(r2, 1)\n    os.setresgid(0, 0, 0); os.setresuid(0, 0, 0)\n    f = os.path.join(d, 'f'); open(f, 'w').close(); os.chown(f, 1000, 1000)\n    try: os.chown(f, 70000, 70000)\n    except OSError as e: print('매핑 밖 UID로 chown:', os.strerror(e.errno))\n    os._exit(0)\nos.read(r1, 1)                                # 데몬(newuidmap) 역할: subuid 범위 기록\nfor k, v in (('uid_map', '0 100000 65536'), ('setgroups', 'deny'), ('gid_map', '0 100000 65536')):\n    open(f'/proc/{pid}/{k}', 'w').write(v)\nos.write(w2, b'1'); os.waitpid(pid, 0)\nst = os.stat(os.path.join(d, 'f'))\nprint('ns 안 1000:1000 → 호스트', st.st_uid, st.st_gid)\nEOF\n# → 매핑 밖 UID로 chown: Invalid argument\n# → ns 안 1000:1000 → 호스트 101000 101000\n~~~\n\n### 실행 ③ 이 데몬(루트 모드)에서 USER만 바꾼 경우\n~~~sh\nW=$(mktemp -d /tmp/op-rootless-XXXX); chmod 777 \"$W\"; trap 'rm -rf \"$W\"' EXIT\ndocker run --rm busybox sh -c 'read a b c < /proc/self/uid_map; echo \"컨테이너 uid_map: $a $b $c\"'  # → 0 0 4294967295\ndocker run --rm -v \"$W\":/d busybox touch /d/by-root\ndocker run --rm -u 1000:1000 -v \"$W\":/d busybox touch /d/by-1000\necho \"호스트 소유자: by-root=$(stat -c %u \"$W\"/by-root) by-1000=$(stat -c %u \"$W\"/by-1000)\"  # → 0, 1000\ndocker info --format '{{json .SecurityOptions}}' | grep -Eq 'rootless|userns' || echo \"이 데몬: 루트 모드, userns 미사용\"\n~~~\n- 항등 매핑(0 0 4294967295)이므로 컨테이너 root가 bind mount에 쓴 파일은 호스트 root 소유다. USER 지정은 프로세스 UID만 바꿀 뿐 격리 경계를 늘리지 않는다.\n\n(이 환경에서는 실행하지 않음: 데몬 설정 변경·rootless 설치가 금지된 공용 데몬)\n~~~sh-norun\n# rootless 설치(비루트 사용자로)\ndockerd-rootless-setuptool.sh install\nexport DOCKER_HOST=unix:///run/user/$(id -u)/docker.sock\n# userns-remap(데몬 전체 설정, 재시작 필요): /etc/docker/daemon.json → {\"userns-remap\": \"default\"}\n# → dockremap 사용자 생성, /etc/subuid 예: dockremap:231072:65536, 데이터는 /var/lib/docker/231072.231072/\n~~~\n\n## 3. 실무 연결·최신 동향\n- 빌드 팜·CI 러너·멀티테넌트 개발 서버처럼 \"docker 접근 권한=root\"가 문제인 곳에 rootless가 맞다. 운영 노드는 보통 쿠버네티스(containerd)가 맡고, 쿠버네티스 쪽 user 네임스페이스(Pod spec.hostUsers: false)가 다음 계층이다.\n- 장애 사례: rootless에서 -p 80 실패(권한 포트), 로그의 클라이언트 IP가 전부 내부 주소(출발지 IP 미보존), cgroup v1 호스트에서 --memory가 조용히 무시됨, bind mount 파일 소유자가 subuid 번호로 보임.\n- Podman은 rootless가 기본이고 같은 newuidmap·subuid 구조를 쓴다(상세는 ct-podman). userns-remap은 기존 이미지·컨테이너가 보이지 않게 되므로 새 설치에서 켜는 것이 공식 권장이다.\n\n> 기술사 포인트: 표 하나로 \"데몬 권한·컨테이너 root의 호스트 UID·소켓 탈취 피해\"를 세 방식에 대해 비교하고, uid_map 한 줄을 해석해 보이면 원리 이해를 증명할 수 있다.",
 "sum": "user 네임스페이스는 UID와 capability를 네임스페이스 단위로 다시 매핑해 컨테이너 root를 호스트 일반 UID로 만든다. userns-remap은 데몬은 root인 채 컨테이너만 subuid 범위로 매핑하고, rootless는 RootlessKit으로 데몬까지 비특권화해 docker.sock 탈취 피해를 사용자 권한으로 한정하지만 포트·cgroup·네트워크 성능 제약이 따른다.",
 "essay": {
  "q": "Docker 데몬과 컨테이너의 권한 분리에 대하여 가. user 네임스페이스의 UID 매핑 원리 나. userns-remap과 rootless 모드의 구조 비교 다. rootless 도입 시 제약과 적용 전략을 설명하시오.",
  "intro": "루트 데몬 구조에서는 docker.sock 접근과 컨테이너 탈출이 곧 호스트 root 장악이므로 user 네임스페이스로 \"안의 root ≠ 밖의 root\"를 만드는 것이 근본 대책이다.",
  "body": [
   "user 네임스페이스: uid_map(안·바깥·개수), newuidmap·/etc/subuid, overflowuid 65534, ns_capable로 제한되는 capability",
   "userns-remap: 데몬 root, dockremap·subuid 시작값으로 컨테이너 root 매핑, 데몬 전체 설정, --userns=host 예외, --privileged·--pid=host 비호환",
   "rootless: RootlessKit이 user·net·mount 네임스페이스 생성, dockerd·containerd 비특권, 네트워크 드라이버(gvisor-tap-vsock 기본·slirp4netns·pasta)와 포트 드라이버",
   "제약과 전략: 1024 미만 포트·cgroup v2 위임·출발지 IP·overlay2(5.11+), CI 러너·개발 서버 우선 적용, 쿠버네티스 hostUsers: false로 확장"
  ],
  "concl": "비루트 USER·no-new-privileges는 기본기, 멀티테넌트 빌드 환경은 rootless, 운영 클러스터는 쿠버네티스 user 네임스페이스로 단계적으로 \"root 없는 컨테이너\"를 완성해야 한다.",
  "kw": [
   "user 네임스페이스",
   "uid_map",
   "/etc/subuid",
   "newuidmap",
   "userns-remap",
   "rootless",
   "RootlessKit",
   "gvisor-tap-vsock",
   "cgroup v2"
  ]
 },
 "rel": [
  "ct-namespaces",
  "op-kernel-security",
  "ct-podman"
 ]
},
{
 "id": "op-image-scan",
 "s": "op",
 "area": "컨테이너 보안",
 "title": "이미지 취약점 스캔과 위험 분류",
 "kw": [
  "Trivy",
  "Grype",
  "Docker Scout",
  "SBOM 인벤토리",
  "OpenVEX",
  "EOSL",
  "EPSS",
  "CISA KEV"
 ],
 "cues": [
  [
   "이미지 취약점 스캐너의 동작 2단계는?",
   "①인벤토리: 레이어를 풀어 OS 패키지 DB(dpkg status, apk installed 등)와 언어 매니페스트·바이너리 메타데이터에서 패키지와 버전을 뽑는다(SBOM과 같은 정보, purl로 식별). ②매칭: 배포판 보안 권고(Debian Security Tracker, Alpine secdb)와 NVD·GHSA 등에서 만든 취약점 DB와 버전 범위를 비교한다. 배포판 권고를 우선해야 백포트 패치 오탐을 줄인다."
  ],
  [
   "스캔 결과 \"0건\"이 안전을 뜻하지 않는 경우 3가지는?",
   "①EOL 배포판: 보안 권고가 더 이상 나오지 않아 매칭할 데이터가 없다(Trivy는 EOSL로 표시) ②인벤토리 누락: 패키지 관리자 없이 복사한 바이너리, 정적 링크된 라이브러리, 지운 메타데이터 ③DB 갱신 지연이나 오프라인 DB. 미탐은 오탐보다 위험하다."
  ],
  [
   "VEX의 역할과 OpenVEX not_affected 정당화 5가지는?",
   "VEX는 \"이 제품은 이 취약점에 영향받는가\"를 기계가 읽게 선언해 스캐너가 결과를 억제·주석 처리하게 한다. 상태는 not_affected·affected·fixed·under_investigation이며, not_affected 정당화는 component_not_present, vulnerable_code_not_present, vulnerable_code_not_in_execute_path, vulnerable_code_cannot_be_controlled_by_adversary, inline_mitigations_already_exist다."
  ],
  [
   "CVSS·EPSS·KEV는 각각 무엇을 말하며 우선순위에 어떻게 쓰는가?",
   "CVSS는 취약점 자체의 심각도(영향), EPSS는 향후 30일 내 악용 확률(위협), CISA KEV는 실제 악용이 확인된 목록이다. KEV 포함 → 즉시, EPSS 높음+도달 가능 → 우선, CVSS만 높고 미도달 → 계획 패치 순으로 처리한다. Grype는 CVSS·EPSS·KEV를 합친 0~100 위험 점수로 기본 정렬한다."
  ],
  [
   "Trivy·Grype·Docker Scout의 차이는?",
   "Trivy(Aqua, OSS)는 취약점·설정 오류·시크릿·라이선스를 한 도구로, VEX 파일·VEX Hub를 지원한다. Grype(Anchore, OSS)는 Syft SBOM과 짝을 이루고 EPSS·KEV 기반 위험 점수를 기본 정렬로 쓴다. Docker Scout는 Docker CLI·Hub에 통합된 상용 서비스로 정책 평가와 attestation VEX를 자동으로 읽는다. Docker Hardened Images는 Scout·Grype가 전용 권고 피드를 읽고 Trivy는 그 피드를 읽지 않는다(공식 문서)."
  ],
  [
   "CI 게이트 정책을 설계할 때 고려할 점은?",
   "①심각도만이 아니라 \"수정 가능(--ignore-unfixed)·KEV·도달성\" 기준으로 차단 ②예외는 만료일 있는 VEX·ignore 파일로 코드 리뷰 ③빌드 시점 게이트 + 레지스트리·런타임 재스캔(새 CVE는 배포 후 생김) ④스캐너 자체도 공급망: 2026년 3월 Trivy 생태계 침해(CVE-2026-33634)처럼 액션·이미지를 커밋 SHA·다이제스트로 고정."
  ]
 ],
 "notes": "## 1. 개념\n- 이미지 스캔은 \"이미지 안에 무엇이 있나(인벤토리)\"와 \"그중 무엇이 알려진 취약점인가(매칭)\"의 두 문제다. 첫 단계 결과가 SBOM이고, 둘째 단계는 취약점 DB와의 버전 범위 비교다(SBOM 생성·서명 상세는 op-supply-chain).\n- 스캐너가 주는 것은 \"취약 가능성 목록\"이지 위험 판정이 아니다. 위험 분류는 심각도(CVSS)·악용 가능성(EPSS·KEV)·도달성·노출(인터넷 공개 여부)을 결합한 판단이며, VEX로 그 판단을 기계가 읽는 형태로 남긴다.\n\n## 2. 구성과 원리\n~~~text\n이미지(tar/레지스트리) → 레이어 해제 → 인벤토리(dpkg/apk DB, 언어 lock 파일, 바이너리 메타)\n   → purl 목록(SBOM) → 취약점 DB 매칭(배포판 권고 우선, NVD·GHSA 보조)\n   → VEX·ignore 적용 → 심각도·EPSS·KEV로 정렬 → 게이트(종료 코드)\n~~~\n| 항목 | Trivy | Grype(+Syft) | Docker Scout |\n|---|---|---|---|\n| 형태 | OSS 단일 바이너리 | OSS, SBOM은 Syft | Docker CLI·Hub 통합 서비스 |\n| 범위 | 취약점·설정 오류·시크릿·라이선스 | 취약점(SBOM 입력 가능) | 취약점·정책 평가·기본 이미지 추천 |\n| 우선순위 | 심각도 중심 | CVSS·EPSS·KEV 결합 위험 점수(0~100) 기본 정렬 | 정책 기반 |\n| VEX | --vex 파일·VEX Hub | --vex 파일 | attestation VEX 자동 |\n| 주의 | DHI 권고 피드 미지원(공식 문서) | 매칭 기준이 다르면 결과 차이 | 계정·요금제 필요 |\n\n- **OS 패키지 vs 언어 패키지**: OS 패키지는 배포판 권고의 \"수정된 버전\"과 비교해야 백포트 패치(버전 번호는 그대로인데 패치됨)를 오탐하지 않는다. 언어 패키지는 lock 파일·site-packages·Go 바이너리 빌드 정보에서 찾으며, 빌드 후 메타데이터를 지우면 미탐된다.\n- **오탐·미탐**: 오탐은 VEX로 근거와 함께 억제하고, 미탐(EOL 배포판·정적 링크·복사된 바이너리)은 도구가 알려 주지 않으므로 베이스 이미지 정책으로 막는다.\n\n### 실행 ① 인벤토리 단계만 분리: Syft SBOM\n~~~sh\nfor i in debian:bookworm-slim gcr.io/distroless/static-debian12; do docker pull -q $i >/dev/null; done\ndocker save debian:bookworm-slim -o deb.tar\ndocker save gcr.io/distroless/static-debian12 -o dl.tar\nsyft() { docker run --rm --network none -e SYFT_CHECK_FOR_APP_UPDATE=false -v \"$PWD\":/w anchore/syft:latest scan \"docker-archive:/w/$1\" -o json -q; }\nsyft deb.tar > deb.sbom.json; syft dl.tar > dl.sbom.json\npython3 - <<'EOF'\nimport json\nd, s = (json.load(open(f))['artifacts'] for f in ('deb.sbom.json', 'dl.sbom.json'))\nprint('패키지 유형:', sorted({a['type'] for a in d}))      # → ['deb']\nassert 0 < len(s) < len(d)\nprint('distroless 패키지 수 < debian-slim 패키지 수')\nprint('purl 예:', next(a for a in d if a['name'] == 'apt')['purl'].split('@')[0])  # → pkg:deb/debian/apt\nEOF\n~~~\n- 네트워크 없이(--network none) 끝나는 단계다. 이 purl이 취약점 DB와 VEX 문서의 공통 키가 된다.\n\n### 실행 ② 매칭과 게이트: EOSL·공격 면·수정 가능 여부\n~~~sh\nT=\"docker run --rm --network host -e HTTPS_PROXY -e SSL_CERT_FILE=/ca.crt -v /root/.ccr/ca-bundle.crt:/ca.crt:ro -v op-image-scan-db:/root/.cache -v $PWD:/w aquasec/trivy:latest image --skip-version-check -q --scanners vuln\"\nfor i in alpine:3.18 alpine:3.22 debian:bookworm-slim gcr.io/distroless/static-debian12; do\n  docker pull -q $i >/dev/null; f=$(echo $i | tr ':/' '__'); docker save $i -o $f.tar\n  $T --format json --input /w/$f.tar > $f.json\ndone\n$T --format json --ignore-unfixed --input /w/debian_bookworm-slim.tar > deb-fixable.json\nrc=0; $T --exit-code 3 --input /w/debian_bookworm-slim.tar >/dev/null || rc=$?\npython3 - \"$rc\" <<'EOF'\nimport json, sys\nJ = lambda f: json.load(open(f + '.json'))\nn = lambda j: sum(len(r.get('Vulnerabilities') or []) for r in j.get('Results', []))\nold, new = J('alpine_3.18'), J('alpine_3.22')\nprint('alpine 3.18 EOSL:', old['Metadata']['OS'].get('EOSL', False))   # → True\nprint('alpine 3.22 EOSL:', new['Metadata']['OS'].get('EOSL', False))   # → False\ndeb, dl = J('debian_bookworm-slim'), J('gcr.io_distroless_static-debian12')\nassert n(dl) <= n(deb); print('distroless 건수 <= debian-slim 건수')\nassert n(J('deb-fixable')) <= n(deb); print('수정 가능 건수 <= 전체 건수')\nprint('게이트 종료 코드:', sys.argv[1])                               # → 3\nEOF\n~~~\n- 작성 시점 이 환경에서는 EOL인 alpine 3.18이 0건으로 나왔다. 권고 데이터가 끊긴 탓이며, 그래서 EOSL 플래그를 게이트 조건에 넣어야 한다. debian-slim은 건수 대부분이 \"아직 수정판 없음\"이라 --ignore-unfixed 여부에 따라 게이트 결과가 크게 갈린다.\n- 이 환경의 Trivy 0.77.0 JSON 결과에는 EPSS 필드가 없었다. EPSS·KEV 결합은 Grype나 별도 데이터 결합으로 한다.\n\n### 실행 ③ OpenVEX로 \"영향 없음\" 선언하고 재스캔\n~~~json\n# file: apt.openvex.json\n{\"@context\": \"https://openvex.dev/ns/v0.2.0\",\n \"@id\": \"https://example.com/vex/op-image-scan-0001\",\n \"author\": \"platform-team\", \"timestamp\": \"2026-12-25T00:00:00Z\", \"version\": 1,\n \"statements\": [{\"vulnerability\": {\"name\": \"CVE-2011-3374\"},\n   \"products\": [{\"@id\": \"pkg:deb/debian/apt\"}, {\"@id\": \"pkg:deb/debian/libapt-pkg6.0\"}],\n   \"status\": \"not_affected\", \"justification\": \"vulnerable_code_not_in_execute_path\"}]}\n~~~\n~~~sh\ndocker pull -q debian:bookworm-slim >/dev/null; docker save debian:bookworm-slim -o deb.tar\nT=\"docker run --rm --network host -e HTTPS_PROXY -e SSL_CERT_FILE=/ca.crt -v /root/.ccr/ca-bundle.crt:/ca.crt:ro -v op-image-scan-db:/root/.cache -v $PWD:/w aquasec/trivy:latest image --skip-version-check -q --scanners vuln --format json\"\n$T --input /w/deb.tar > before.json\n$T --input /w/deb.tar --vex /w/apt.openvex.json --show-suppressed > after.json\npython3 - <<'EOF'\nimport json\ndef find(f, key):\n    out = []\n    for r in json.load(open(f)).get('Results', []):\n        for k, v in r.items():\n            if key(k): out += v or []\n    return out\ncve = 'CVE-2011-3374'\nb = [v for v in find('before.json', lambda k: k == 'Vulnerabilities') if v['VulnerabilityID'] == cve]\na = [v for v in find('after.json', lambda k: k == 'Vulnerabilities') if v['VulnerabilityID'] == cve]\ns = [m for m in find('after.json', lambda k: 'ModifiedFindings' in k) if m['Finding']['VulnerabilityID'] == cve]\nassert b and not a\nprint('VEX 전: 탐지 / VEX 후: 억제')\nprint('억제 상태:', sorted({m['Status'] for m in s}))     # → ['not_affected']\nEOF\n~~~\n- VEX는 결과를 지우는 것이 아니라 근거(정당화·작성자·시점)와 함께 억제한다. --show-suppressed로 감사 추적이 가능하다.\n\n## 3. 실무 연결·최신 동향\n- 게이트 예: \"CRITICAL·HIGH 중 수정 가능 또는 KEV 포함이면 차단, EOSL 베이스는 무조건 차단, 예외는 만료일 있는 VEX로 PR 리뷰\". 빌드 때 한 번이 아니라 레지스트리 정기 재스캔으로 새 CVE를 잡는다.\n- 베이스 이미지 갱신 주기를 정하고(예: 주 1회 자동 재빌드·Renovate 다이제스트 갱신), 최소 이미지(distroless·DHI 등)로 건수 자체를 줄이는 것이 개별 CVE 대응보다 효과가 크다(im-base-image).\n- 2026년 3월 Trivy 생태계 침해(GHSA-69fq-xp46-6x23, CVE-2026-33634): 악성 v0.69.4 배포, trivy-action 태그 77개 중 76개 강제 변경, 이후 Docker Hub 0.69.5·0.69.6 악성 이미지. 권고는 액션을 커밋 SHA로, 이미지를 다이제스트로 고정하고 서명을 검증하는 것이다. 보안 도구도 공급망의 일부다.\n- 2027 정보보안기사 출제기준에 클라우드·컨테이너 구성 오류와 Trivy 등이 포함되었다(같은 시리즈 정보보안 노트에서 확인).\n\n> 기술사 포인트: \"인벤토리 → 매칭 → 위험 분류(CVSS·EPSS·KEV·도달성) → VEX → 게이트\"의 파이프라인 그림 하나와, 0건이 안전이 아닌 이유(EOSL·미탐)를 쓰면 단순 도구 소개 답안과 구별된다.",
 "sum": "이미지 스캔은 레이어에서 패키지 인벤토리(SBOM, purl)를 뽑아 배포판 권고·NVD 기반 DB와 버전을 매칭하는 2단계 작업이다. 결과는 취약 가능성 목록이므로 CVSS·EPSS·KEV·도달성으로 위험을 분류하고, 영향 없음은 OpenVEX로 근거와 함께 억제하며, EOL 이미지의 0건 같은 미탐과 스캐너 자체의 공급망 위험까지 게이트 정책에 반영해야 한다.",
 "essay": {
  "q": "컨테이너 이미지 취약점 관리에 대하여 가. 이미지 스캐너의 동작 원리와 오탐·미탐 원인 나. CVSS·EPSS·KEV·VEX를 활용한 위험 기반 우선순위화 다. CI/CD 파이프라인의 스캔 게이트 설계 방안을 설명하시오.",
  "intro": "컨테이너 이미지는 OS·언어 패키지 수백 개를 함께 배포하므로 취약점 \"건수\"가 아니라 악용 가능성과 영향에 근거한 우선순위화와 자동 게이트가 필요하다.",
  "body": [
   "스캐너 원리: 레이어 해제 → 패키지 인벤토리(dpkg·apk DB, lock 파일, purl) → 배포판 권고·NVD·GHSA 매칭, 도구 비교(Trivy·Grype·Docker Scout)",
   "오탐·미탐: 백포트 패치 오탐, EOL 배포판(EOSL)·정적 링크·복사 바이너리 미탐, DB 갱신 지연",
   "위험 분류: CVSS(영향)·EPSS(30일 악용 확률)·CISA KEV(실제 악용), 도달성·노출, OpenVEX 상태와 정당화 5종",
   "게이트 설계: 수정 가능·KEV·EOSL 기준 차단, 만료일 있는 예외, 레지스트리·런타임 재스캔, 베이스 이미지 갱신 주기, 스캐너 공급망 고정(SHA·다이제스트, CVE-2026-33634 사례)"
  ],
  "concl": "스캔은 시작일 뿐이며, 최소 베이스 이미지로 공격 면을 줄이고 VEX로 판단을 기록하는 위험 기반 운영이 건수 줄이기 경쟁보다 효과적이라는 것이 견해다.",
  "kw": [
   "SBOM",
   "purl",
   "Trivy",
   "Grype",
   "EPSS",
   "KEV",
   "OpenVEX",
   "EOSL",
   "--ignore-unfixed"
  ]
 },
 "rel": [
  "op-supply-chain",
  "im-base-image",
  "im-cicd"
 ]
}
);
