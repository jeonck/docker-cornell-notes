/* Docker 코넬 노트 데이터 (ct2) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "ct-cgroups",
 "s": "ct",
 "area": "리눅스 격리 기술",
 "title": "cgroups v1·v2와 자원 제어",
 "kw": [
  "cgroup v2",
  "memory.max",
  "cpu.max",
  "cpu.shares",
  "pids.max",
  "OOMKilled",
  "PSI",
  "no internal process"
 ],
 "cues": [
  [
   "cgroup과 네임스페이스의 역할 차이는?",
   "네임스페이스는 \"무엇이 보이는가\"(시야)를 격리하고, cgroup(control group)은 \"얼마나 쓸 수 있는가\"(자원량)를 제한·계측한다. 컨테이너는 둘을 함께 써야 완성되며, cgroup이 없으면 격리된 프로세스도 호스트 자원을 고갈시킬 수 있다."
  ],
  [
   "cgroup v1과 v2의 구조적 차이 4가지는?",
   "① v1은 컨트롤러마다 별도 계층, v2는 단일 통합 계층 ② v2는 no internal process 규칙(자원을 나누는 중간 노드에는 프로세스 금지) ③ v2는 memory.high 같은 단계적 제어와 PSI(*.pressure) 내장 ④ v2는 cgroup 위임(delegation)이 안전해 rootless·systemd 연동에 유리."
  ],
  [
   "docker run --cpus 1.5는 어떤 cgroup 값으로 바뀌고, 컨테이너 안 nproc는 얼마인가?",
   "CFS 대역폭 제어로 바뀐다: v1은 cpu.cfs_quota_us=150000 / cpu.cfs_period_us=100000, v2는 cpu.max=\"150000 100000\". 100ms 주기마다 150ms CPU 시간만 허용하므로 nproc는 호스트 코어 수 그대로이고(cpuset만 nproc에 반영), 스레드가 많으면 주기 초반에 할당량을 소진해 스로틀링(nr_throttled 증가)과 지연 급증이 생긴다."
  ],
  [
   "--cpu-shares(cpu.weight)와 --cpus(quota)의 차이는?",
   "shares/weight는 경합할 때만 작동하는 상대 비율(작업 보존형, 놀면 더 씀)이고, quota는 경합과 무관한 절대 상한(비작업 보존형)이다. v1 shares(2~262144, 기본 1024)는 v2 weight(1~10000, 기본 100)로 변환되며, runc 1.3.2부터 1024→100이 되도록 변환식이 바뀌었다(예전 선형식은 1024→39)."
  ],
  [
   "컨테이너가 Exit 137, OOMKilled=true가 되는 과정은?",
   "메모리 사용량이 memory.limit_in_bytes(v2 memory.max)를 넘고 회수가 실패하면 커널 cgroup OOM killer가 그 cgroup 안에서 점수가 높은 프로세스에 SIGKILL(9)을 보낸다. 셸 관례상 128+9=137. PID 1이 아닌 작업 프로세스가 죽으면 컨테이너는 살아 있으면서 OOMKilled=true가 될 수 있어 재시작 정책만으로는 감지가 늦다. v2는 memory.high로 먼저 스로틀하고 memory.events의 oom_kill로 계측한다."
  ],
  [
   "--pids-limit가 막는 위협과 한계 도달 시 증상은?",
   "pids 컨트롤러(pids.max)가 cgroup 안 태스크(스레드 포함) 수를 제한해 포크 폭탄·스레드 누수가 호스트 PID 공간을 고갈시키는 것을 막는다. 한도에 닿으면 fork/clone이 EAGAIN(errno 11, Resource temporarily unavailable)으로 실패하고 pids.events의 max 카운터가 오른다."
  ],
  [
   "Docker·containerd·runc의 cgroup v1 지원 중단 일정은?",
   "Docker Engine v29.0에서 cgroup v1 지원이 폐기(deprecated) 예고되었고 2029년 5월까지만 지원한다(공식 deprecated 문서, dockerd 경고 moby/moby#51111). containerd는 v2.2부터 폐기 예고(늦어도 2029년 5월 제거), runc는 1.4.0에서 폐기했다. 쿠버네티스는 v1.25에 v2 GA, v1.31부터 v1이 유지보수 모드다."
  ]
 ],
 "notes": "## 1. 개념\n- cgroup(control group): 프로세스 집합을 계층(트리)으로 묶고 **컨트롤러**(cpu·memory·pids·io·cpuset 등)로 자원을 제한·우선순위화·계측·제어(동결)하는 커널 기능. 인터페이스는 cgroupfs 파일 읽기/쓰기.\n- Docker는 컨테이너마다 cgroup 하나를 만들고(cgroupfs 드라이버면 /docker/<ID>, systemd 드라이버면 docker-<ID>.scope) run 옵션을 그 파일 값으로 기록한다. 실제 기록은 runc(libcontainer)가 OCI config의 linux.resources를 보고 한다.\n\n## 2. v1 vs v2\n| 구분 | cgroup v1 | cgroup v2 |\n|---|---|---|\n| 계층 | 컨트롤러별 별도 트리(cpu, memory …) | 단일 통합 트리(/sys/fs/cgroup) |\n| 프로세스 위치 | 어느 노드든 가능 | no internal process: 컨트롤러를 하위에 나눠 주는 노드엔 프로세스 금지(루트 제외) |\n| 메모리 | limit_in_bytes(하드), soft_limit | min·low(보호), high(스로틀), max(OOM) 단계 제어 |\n| 압력 지표 | 없음(memory.pressure_level 통지) | PSI: cpu·memory·io.pressure (some/full) |\n| 위임·rootless | 불안전 | 서브트리 위임 설계(rootless·systemd) |\n| writeback IO | 메모리·io 연계 불가 | 버퍼드 쓰기까지 io 제어 |\n- 감지: stat -fc %T /sys/fs/cgroup → cgroup2fs면 v2, tmpfs면 v1(또는 하이브리드). 이 실습 호스트는 v1 + /sys/fs/cgroup/unified 하이브리드라 아래 출력은 v1 경로다.\n\n## 3. 옵션 → 파일 매핑과 계산\n| docker 옵션 | v1 파일 | v2 파일 |\n|---|---|---|\n| --memory 64m | memory.limit_in_bytes=67108864 | memory.max |\n| --memory-swap 128m | memory.memsw.limit_in_bytes(메모리+스왑) | memory.swap.max(스왑만 = 128m−64m) |\n| --memory-reservation | memory.soft_limit_in_bytes | memory.low |\n| --cpus 1.5 | cfs_quota_us 150000 / period 100000 | cpu.max \"150000 100000\" |\n| --cpu-shares 512 | cpu.shares | cpu.weight(변환) |\n| --cpuset-cpus 0-1 | cpuset.cpus | cpuset.cpus |\n| --pids-limit 50 | pids.max | pids.max |\n| --device-read-bps | blkio.throttle.read_bps_device | io.max rbps= |\n- quota 계산: 허용 CPU 수 = quota ÷ period. 4스레드가 --cpus 1에서 동시에 돌면 매 100ms 주기의 첫 25ms에 할당량을 다 쓰고 75ms 정지 → 평균 사용률은 낮아 보여도 꼬리 지연이 커진다(지연 민감 서비스는 quota 대신 cpuset·weight 검토).\n\n~~~sh\n# 옵션이 cgroup 파일 값으로 바뀌는지 확인 (v1/v2 자동 감지)\ndocker run --rm --memory 64m --memory-swap 128m --cpus 1.5 --cpu-shares 512 \\\n  --cpuset-cpus 0-1 --pids-limit 50 busybox sh -c '\nc=/sys/fs/cgroup\nif [ \"$(stat -fc %T $c)\" = cgroup2fs ]; then\n  echo \"v2 $(cat $c/memory.max) $(cat $c/cpu.max) $(cat $c/pids.max)\"\nelse\n  echo \"memory.limit_in_bytes=$(cat $c/memory/memory.limit_in_bytes)\"   # → memory.limit_in_bytes=67108864\n  echo \"memsw.limit_in_bytes=$(cat $c/memory/memory.memsw.limit_in_bytes)\" # → memsw.limit_in_bytes=134217728\n  echo \"quota/period=$(cat $c/cpu/cpu.cfs_quota_us)/$(cat $c/cpu/cpu.cfs_period_us)\" # → quota/period=150000/100000\n  echo \"shares=$(cat $c/cpu/cpu.shares) cpuset=$(cat $c/cpuset/cpuset.cpus) pids.max=$(cat $c/pids/pids.max)\" # → shares=512 cpuset=0-1 pids.max=50\nfi\necho \"nproc=$(nproc)\"                                   # → nproc=2 (cpuset만 반영)\nawk \"/MemTotal/{print (\\$2>65536)?\\\"MemTotal: 호스트 값 그대로\\\":\\\"제한 반영\\\"}\" /proc/meminfo  # → MemTotal: 호스트 값 그대로\n'\n~~~\n\n## 4. OOM: Exit 137과 OOMKilled\n- 한도 초과 → 회수 실패 → cgroup OOM killer가 cgroup 안에서 oom_score가 큰 프로세스에 SIGKILL. 137 = 128 + 9.\n- PID 1이 아닌 프로세스가 죽으면 컨테이너는 Running인데 OOMKilled=true일 수 있다 → 재시작 정책만 보지 말고 oom_kill 카운터·이벤트를 메트릭으로 수집.\n\n~~~sh\ndocker run -d --name \"$TID-w\" --memory 32m --memory-swap 32m busybox sleep 300 >/dev/null\ndocker exec \"$TID-w\" sh -c 'tail /dev/zero' || echo \"exec 종료 코드 $?\"     # → exec 종료 코드 137\ndocker exec \"$TID-w\" grep oom_kill /sys/fs/cgroup/memory/memory.oom_control # → oom_kill 1\ndocker inspect -f '{{.State.Status}} OOMKilled={{.State.OOMKilled}}' \"$TID-w\" # → running OOMKilled=true\ndocker run --name \"$TID-p1\" --memory 32m --memory-swap 32m busybox sh -c 'tail /dev/zero' || true\ndocker inspect -f 'ExitCode={{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}' \"$TID-p1\" # → ExitCode=137 OOMKilled=true\ndocker rm -f \"$TID-w\" \"$TID-p1\" >/dev/null\n~~~\n\n## 5. pids 제한과 CPU 스로틀링 관찰\n~~~python\n# file: forktest.py\nimport os, time\npids = '/sys/fs/cgroup/pids/' if os.path.isdir('/sys/fs/cgroup/pids') else '/sys/fs/cgroup/'\nkids, err = [], None\nfor _ in range(20):\n    try:\n        pid = os.fork()\n    except OSError as e:\n        err = e.errno; break\n    if pid == 0:\n        time.sleep(5); os._exit(0)\n    kids.append(pid)\ncur = open(pids + 'pids.current').read().strip()\nev = open(pids + 'pids.events').read().strip()\nprint(f'fork 성공 {len(kids)}, errno {err}, pids.current {cur}, events \"{ev}\"')\nfor k in kids:\n    os.kill(k, 9); os.waitpid(k, 0)\n~~~\n~~~sh\ndocker pull -q python:3.13-slim >/dev/null\ndocker run --rm --pids-limit 10 -v \"$PWD/forktest.py:/t.py:ro\" python:3.13-slim python3 /t.py\n# → fork 성공 9, errno 11, pids.current 10, events \"max 1\"\ndocker run --rm --cpus 0.5 busybox sh -c 'timeout 1 sh -c \"while :; do :; done\" 2>/dev/null\nawk \"/nr_throttled/{print (\\$2>0)?\\\"nr_throttled > 0: 스로틀됨\\\":\\\"스로틀 없음\\\"}\" /sys/fs/cgroup/cpu/cpu.stat'\n# → nr_throttled > 0: 스로틀됨\n~~~\n\n## 6. 실무 연결·최신 동향\n- v1 퇴장: Docker Engine v29.0에서 cgroup v1 지원 폐기 예고, 2029년 5월까지 지원(dockerd 경고에 moby/moby#51111). containerd v2.2 폐기 예고, runc 1.4.0 폐기. 쿠버네티스는 v1.25 v2 GA, v1.31부터 v1 유지보수 모드, 제거 KEP-5573은 1.38 이전에는 하지 않는다고 명시.\n- shares→weight 변환: runc 1.3.2에서 개선(1024→100, 2→1, 262144→10000을 지나는 로그 이차식). 예전 선형식에서는 기본값 1024가 39로 바뀌어 비컨테이너 프로세스(100) 대비 불리했다.\n- 메모리 회수 설계: v2 memory.high(스로틀) + PSI로 OOM 전에 압력을 감지 → 쿠버네티스 MemoryQoS·PSI 메트릭으로 이어진다. 컨테이너 안 /proc/meminfo·nproc는 제한을 반영하지 않으므로 런타임은 cgroup 파일을 직접 읽어야 한다(JVM은 Java 노트).\n\n> 기술사 포인트: \"네임스페이스=시야, cgroup=양\"으로 정의한 뒤 v1/v2 비교표, 옵션→파일 매핑, quota 스로틀링·OOM(137) 같은 장애 메커니즘, v1 폐기 일정 순으로 쓰면 원리·적용·동향이 모두 채워진다.",
 "sum": "cgroup은 프로세스 계층에 컨트롤러로 CPU·메모리·PIDs·IO를 제한·계측하는 커널 기능이며, v2는 단일 계층·no internal process·memory.high·PSI로 v1의 구조적 한계를 해결했다. docker run 옵션은 runc가 cgroup 파일 값으로 기록하고, quota 스로틀링과 OOM(137)이 대표 장애 지점이다. Docker v29·containerd v2.2·runc 1.4가 cgroup v1을 폐기 예고해 2029년 5월 전 v2 전환이 필요하다.",
 "essay": {
  "q": "컨테이너 자원 제어 기술인 cgroup에 대하여 가. cgroup v1과 v2의 구조 비교 나. Docker 자원 옵션이 cgroup에 반영되는 방식과 CPU 스로틀링·OOM 장애 메커니즘 다. cgroup v1 지원 중단에 따른 플랫폼 전환 방안을 설명하시오.",
  "intro": "네임스페이스가 시야를 격리한다면 cgroup은 자원량을 제한·계측하는 장치로, 컨테이너 밀집도와 장애 격리의 핵심이다.",
  "body": [
   "v1 컨트롤러별 계층 vs v2 단일 계층, no internal process, memory.min/low/high/max, PSI, 위임 비교표",
   "docker run → OCI linux.resources → runc → cgroup 파일 매핑표(--memory→memory.max, --cpus→cpu.max 등)와 quota÷period 계산",
   "장애 메커니즘: 다중 스레드의 CFS 스로틀링(nr_throttled), cgroup OOM killer → SIGKILL → Exit 137·OOMKilled, pids.max 포크 폭탄 차단",
   "전환 방안: 커널·systemd v2 부팅(cgroup_no_v1), systemd 드라이버, 모니터링 경로(memory.events·*.pressure) 교체, 런타임 버전(runc 1.3.2+ weight 변환) 확인"
  ],
  "concl": "v1은 Docker v29·containerd v2.2·runc 1.4에서 폐기 예고되었으므로, 2029년 5월 이전에 v2 기반으로 노드 이미지와 관측 체계를 재정비하고 PSI 기반 압력 관리로 OOM 이전 대응 체계를 갖추는 것이 바람직하다.",
  "kw": [
   "단일 계층",
   "no internal process",
   "memory.max",
   "memory.high",
   "PSI",
   "cpu.max",
   "nr_throttled",
   "OOMKilled",
   "pids.max"
  ]
 },
 "rel": [
  "ct-namespaces",
  "op-resources",
  "ct-diy-container"
 ]
},
{
 "id": "ct-diy-container",
 "s": "ct",
 "area": "리눅스 격리 기술",
 "title": "직접 만드는 컨테이너: chroot·pivot_root·마운트",
 "kw": [
  "chroot",
  "pivot_root",
  "마운트 네임스페이스",
  "마운트 전파",
  "maskedPaths",
  "readonlyPaths",
  "docker export"
 ],
 "cues": [
  [
   "chroot가 보안 경계가 될 수 없는 이유는?",
   "chroot는 프로세스의 루트 디렉터리 포인터만 바꾸고 마운트 트리는 그대로 둔다. CAP_SYS_CHROOT를 가진 프로세스는 하위 디렉터리로 다시 chroot해 현재 작업 디렉터리를 새 루트 밖에 남긴 뒤 \"..\"를 반복하고 chroot(\".\")하면 원래 루트로 탈출한다. 열린 파일 디스크립터로도 바깥에 접근할 수 있다."
  ],
  [
   "pivot_root가 chroot보다 안전한 이유와 사용 조건은?",
   "마운트 네임스페이스의 루트 마운트 자체를 new_root로 바꾸고 기존 루트를 put_old로 옮긴 뒤 umount(MNT_DETACH)하면, 옛 루트로 가는 경로가 네임스페이스에서 사라져 탈출할 곳이 없다. 조건: new_root는 마운트 지점이어야 하고(자기 자신 bind 마운트로 충족), put_old는 new_root 아래, 관련 마운트가 shared 전파면 안 된다. runc는 pivot_root(\".\", \".\") 후 umount 기법을 쓴다."
  ],
  [
   "마운트 전파 유형 4가지와 Docker 기본값은?",
   "① shared: 피어 그룹끼리 마운트 이벤트를 양방향 전파 ② slave: 마스터에서 받기만 함 ③ private: 전파 없음 ④ unbindable: private이면서 bind 불가. Docker bind mount 기본은 rprivate이며 bind-propagation=rshared/rslave는 호스트 원본 마운트가 shared(또는 slave)여야만 허용된다."
  ],
  [
   "Docker가 /proc·/sys에 maskedPaths·readonlyPaths를 거는 이유는?",
   "/proc·/sys에는 커널 메모리·키링·타이머·펌웨어 정보와 커널 파라미터 쓰기 창구(/proc/sys, /proc/sysrq-trigger)가 있어 정보 노출·호스트 조작 통로가 된다. maskedPaths는 /dev/null bind나 빈 tmpfs로 가리고(/proc/kcore, /sys/firmware 등), readonlyPaths는 읽기 전용 재마운트한다(/proc/sys, /proc/bus 등). --privileged는 이 보호를 해제한다."
  ],
  [
   "\"도커 없이 컨테이너\"를 만드는 단계는?",
   "① rootfs 준비(docker export 또는 debootstrap) ② cgroup 생성·한도 기록·자신을 cgroup.procs에 등록 ③ unshare로 pid·mnt·uts·ipc·net(필요 시 user) 네임스페이스 생성 ④ 마운트 전파 private화, rootfs bind 마운트 ⑤ pivot_root 후 옛 루트 umount ⑥ /proc·/dev·/sys 마운트와 마스킹 ⑦ capability·seccomp 축소 후 exec. runc가 OCI config.json으로 이 과정을 자동화한다."
  ],
  [
   "docker export와 docker save의 차이는?",
   "export는 컨테이너의 합쳐진(merged) 파일시스템을 레이어·메타데이터 없이 평탄한 tar로 내보내 rootfs 실습·마이그레이션에 쓴다. save는 이미지의 레이어·매니페스트·설정을 보존한 이미지 아카이브라 load로 그대로 복원된다."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너 = 네임스페이스(시야) + cgroup(양) + 루트 파일시스템 전환 + 권한 축소(capabilities·seccomp·LSM). 이 노트는 셋째, **루트 전환과 마운트**를 손으로 재현해 runc가 하는 일을 이해한다.\n- chroot(2): 프로세스의 루트 디렉터리만 바꾼다(1979년 Unix V7). 마운트 트리와 열린 FD는 그대로라 격리가 아니다.\n- pivot_root(2): 호출자 마운트 네임스페이스의 루트 마운트를 new_root로 교체하고 옛 루트를 put_old로 옮긴다. 이후 put_old를 umount하면 옛 루트에 이르는 경로가 사라진다.\n\n## 2. 구성과 원리\n| 구분 | chroot | pivot_root + 마운트 NS |\n|---|---|---|\n| 바뀌는 것 | 루트 디렉터리 포인터 | 네임스페이스의 루트 마운트 |\n| 옛 루트 | 마운트 트리에 그대로 존재 | umount 후 경로 없음 |\n| 탈출 | CAP_SYS_CHROOT로 가능 | 옛 루트가 없어 무의미 |\n| 전제 | 디렉터리만 있으면 됨 | new_root가 마운트 지점, 전파 non-shared |\n| 사용처 | 빌드 환경, 구식 jail | runc·crun 등 OCI 런타임 |\n- 마운트 전파(propagation): shared(피어 간 양방향) · slave(마스터→슬레이브 단방향) · private · unbindable. unshare --mount는 기본으로 private 처리해 실험이 호스트로 새지 않는다. Docker bind mount 기본은 rprivate.\n- /proc·/sys 구성: runc는 새 proc·sysfs·devpts·mqueue·tmpfs(/dev, /dev/shm)를 마운트한 뒤 OCI config의 **linux.maskedPaths**(빈 파일·디렉터리로 가림)와 **linux.readonlyPaths**(읽기 전용)를 적용한다.\n\n~~~text\n\"도커 없이 컨테이너\" 단계\ndocker export → rootfs/   ① 루트 파일시스템\nmkdir cgroup, limit, cgroup.procs ← $$   ② 자원 한도\nunshare -p -f -m -u -i -n             ③ 네임스페이스\nmount --make-rprivate /; mount --bind rootfs rootfs   ④ 전파 차단\npivot_root . .old; umount -l /.old    ⑤ 루트 교체\nmount -t proc proc /proc + masking    ⑥ 가상 FS\ndrop caps, seccomp, exec /bin/sh      ⑦ 권한 축소 (runc 몫)\n~~~\n\n## 3. 실행 ① chroot 컨테이너와 chroot 탈출\n~~~python\n# file: escape.py\nimport os, sys\ndef root():\n    st = os.stat('/'); return (st.st_dev, st.st_ino)\norig = root()\nos.makedirs(sys.argv[1], exist_ok=True)\nos.chroot(sys.argv[1]); os.chdir('/')\nprint('chroot 후 루트 바뀜:', root() != orig)\nos.makedirs('/esc', exist_ok=True)\nos.chroot('/esc')                 # 작업 디렉터리는 새 루트 바깥에 남는다\nfor _ in range(64):\n    os.chdir('..')\nos.chroot('.')\nprint('탈출 후 원래 루트:', root() == orig, '/.dockerenv:', os.path.exists('/.dockerenv'))\n~~~\n~~~sh\nmkdir rootfs; cid=$(docker create busybox)\ndocker export \"$cid\" | tar -x -C rootfs 2>/dev/null; docker rm \"$cid\" >/dev/null\nunshare --pid --fork --mount --uts --ipc --net chroot rootfs /bin/sh -c '\nmount -t proc proc /proc; hostname diy\necho \"PID=$$ comm=$(cat /proc/1/comm) host=$(hostname) links=$(ip -o link | wc -l)\"'\n# → PID=1 comm=sh host=diy links=1\nunshare --mount --fork python3 -I escape.py jail       # 호스트: chroot는 뚫린다\n# → chroot 후 루트 바뀜: True\n# → 탈출 후 원래 루트: True /.dockerenv: False\ndocker run --rm -v \"$PWD/escape.py:/e.py:ro\" python:3.13-slim python3 /e.py /jail\n# → chroot 후 루트 바뀜: True\n# → 탈출 후 원래 루트: True /.dockerenv: True   (원래 루트 = pivot_root된 컨테이너 루트)\n~~~\n\n## 4. 실행 ② 마운트 전파와 Docker의 마스킹\n~~~sh\nmkdir -p src d1 d2\nunshare --mount --propagation private sh -c '\nmount -t tmpfs t src && mount --make-shared src && mkdir src/sub\nmount --bind src d1                                  # 같은 피어 그룹(shared)\nmount --bind src d2 && mount --make-private d2\nmount -t tmpfs t2 src/sub\nfor d in d1 d2; do mountpoint -q $d/sub && echo \"$d: 전파됨\" || echo \"$d: 전파 안 됨\"; done'\n# → d1: 전파됨\n# → d2: 전파 안 됨\necho \"호스트 / 전파: $(findmnt -no PROPAGATION /)\"   # → 호스트 / 전파: private\ndocker run --rm --mount type=bind,src=\"$PWD\",dst=/h,bind-propagation=rslave busybox true 2>&1 \\\n  | grep -o 'not a shared or slave mount' || true   # → not a shared or slave mount\ndocker run -d --name \"$TID-m\" busybox sleep 60 >/dev/null\nid=$(docker inspect -f '{{.Id}}' \"$TID-m\")\ncfg=$(find /run/docker/containerd -path \"*$id/config.json\" | head -1)\njq -r '\"masked: \" + (.linux.maskedPaths|join(\" \"))' \"$cfg\"\n# → masked: /proc/acpi /proc/asound /proc/interrupts /proc/kcore /proc/keys /proc/latency_stats /proc/sched_debug /proc/scsi /proc/timer_list /proc/timer_stats /sys/devices/virtual/powercap /sys/firmware\njq -r '\"readonly: \" + (.linux.readonlyPaths|join(\" \"))' \"$cfg\"\n# → readonly: /proc/bus /proc/fs /proc/irq /proc/sys /proc/sysrq-trigger\ndocker exec \"$TID-m\" sh -c 'echo \"/sys/firmware 항목: $(ls /sys/firmware | wc -l)\"; grep \" /proc/sys \" /proc/self/mountinfo | cut -d\" \" -f6'\n# → /sys/firmware 항목: 0\n# → ro,nosuid,nodev,noexec,relatime\ndocker rm -f \"$TID-m\" >/dev/null\n~~~\n\n## 5. 실행 ③ cgroup + 네임스페이스 + pivot_root 조합\n- privileged 컨테이너를 \"실험용 호스트\"로 써서 호스트를 건드리지 않고 cgroup 디렉터리를 만들고 지운다.\n~~~sh\n# file: inner.sh\nCG=/sys/fs/cgroup/memory/diy\nmkdir \"$CG\"; echo $((48*1024*1024)) > \"$CG/memory.limit_in_bytes\"; echo $$ > \"$CG/cgroup.procs\"\nunshare -p -f -m -u -i -n sh -c '\nmount --make-rprivate /; mount --bind /rootfs /rootfs\ncd /rootfs && mkdir -p .old && pivot_root . .old && cd /\nmount -t proc proc /proc; umount -l /.old; rmdir /.old; hostname diy\necho \"PID=$$ host=$(hostname) cgroup=$(grep memory /proc/self/cgroup | sed \"s#.*/##\") old_root=$(ls -d /.old 2>/dev/null || echo 없음)\"\ntail /dev/zero; echo \"tail 종료 코드 $?\"'\necho $$ > /sys/fs/cgroup/memory/cgroup.procs; rmdir \"$CG\"\n~~~\n~~~sh\nmkdir rootfs; cid=$(docker create busybox)\ndocker export \"$cid\" | tar -x -C rootfs 2>/dev/null; docker rm \"$cid\" >/dev/null\ndocker run --rm --privileged -v \"$PWD/rootfs:/rootfs\" -v \"$PWD/inner.sh:/inner.sh:ro\" busybox sh /inner.sh 2>/dev/null\n# → PID=1 host=diy cgroup=diy old_root=없음\n# → tail 종료 코드 137\n~~~\n\n## 6. 실무 연결·최신 동향\n- runc는 위 ①~⑦을 OCI config.json으로 받아 수행하며, runc가 바이너리를 /proc/self/exe로 재실행하는 구조 때문에 CVE-2019-5736(runc 덮어쓰기) 같은 탈출 사례가 나왔다(상세는 op-escape).\n- --privileged는 maskedPaths·readonlyPaths·seccomp·capability 축소를 모두 해제하므로 위 실습 같은 격리된 실험 외에는 쓰지 않는다. 운영에서는 bind mount 전파(rshared)가 필요한 CSI·모니터링 에이전트만 예외로 관리한다.\n- 쿠버네티스 Pod의 mountPropagation(HostToContainer=rslave, Bidirectional=rshared)이 같은 커널 기능의 다음 계층이다.\n\n> 기술사 포인트: chroot와 pivot_root를 \"포인터 변경 vs 루트 마운트 교체\"로 대비하고, 단계표(rootfs→cgroup→NS→전파→pivot_root→/proc 마스킹→권한 축소)를 그린 뒤 runc·OCI config 필드(maskedPaths, readonlyPaths, rootfsPropagation)로 연결하면 구현 이해를 보여 줄 수 있다.",
 "sum": "chroot는 루트 디렉터리 포인터만 바꿔 CAP_SYS_CHROOT로 탈출 가능하지만, pivot_root는 마운트 네임스페이스의 루트 마운트를 교체하고 옛 루트를 떼어 내 탈출 경로를 없앤다. 컨테이너는 rootfs 준비, cgroup, 네임스페이스, 전파 private화, pivot_root, /proc·/sys 마스킹, 권한 축소를 조합한 결과이며 runc가 OCI config로 이를 자동화한다.",
 "essay": {
  "q": "컨테이너 런타임의 루트 파일시스템 격리에 대하여 가. chroot와 pivot_root의 동작 차이와 보안성 나. 마운트 네임스페이스와 마운트 전파 유형 다. 네임스페이스·cgroup·pivot_root를 조합한 컨테이너 생성 절차와 /proc·/sys 보호 기법을 설명하시오.",
  "intro": "컨테이너의 파일시스템 격리는 chroot의 한계를 마운트 네임스페이스와 pivot_root로 보완한 구조이며, OCI 런타임이 이를 표준화했다.",
  "body": [
   "chroot(루트 포인터, 탈출 기법) vs pivot_root(루트 마운트 교체, put_old umount) 비교표",
   "마운트 네임스페이스와 shared·slave·private·unbindable 전파, Docker rprivate 기본값과 rshared 조건",
   "생성 절차 단계표: docker export rootfs → cgroup → unshare → make-rprivate → pivot_root → /proc 마운트 → capability·seccomp",
   "maskedPaths·readonlyPaths, --privileged의 위험, runc 탈출 사례(CVE-2019-5736)와 대응"
  ],
  "concl": "컨테이너 격리는 단일 기능이 아니라 여러 커널 기능의 조합이므로, 플랫폼 팀은 런타임이 적용하는 기본 보호(마스킹·전파·권한 축소)를 이해하고 privileged·전파 예외를 최소화하는 정책으로 관리해야 한다.",
  "kw": [
   "chroot",
   "pivot_root",
   "CAP_SYS_CHROOT",
   "마운트 네임스페이스",
   "rprivate",
   "maskedPaths",
   "readonlyPaths",
   "runc",
   "docker export"
  ]
 },
 "rel": [
  "ct-namespaces",
  "ct-oci-runtime-spec",
  "ct-cgroups"
 ]
},
{
 "id": "ct-overlayfs",
 "s": "ct",
 "area": "리눅스 격리 기술",
 "title": "유니온 파일시스템과 OverlayFS·스토리지 드라이버",
 "kw": [
  "OverlayFS",
  "lowerdir",
  "upperdir",
  "copy-up",
  "whiteout",
  "opaque",
  "containerd snapshotter",
  "overlay2"
 ],
 "cues": [
  [
   "OverlayFS의 네 디렉터리 역할은?",
   "① lowerdir: 읽기 전용 하위 계층(여러 개를 콜론으로 쌓음, 이미지 레이어) ② upperdir: 쓰기 가능한 상위 계층(컨테이너 쓰기 레이어) ③ workdir: upper와 같은 파일시스템의 작업 공간(원자적 copy-up·rename용) ④ merged: 사용자가 보는 합쳐진 뷰. 같은 이름이면 upper가 lower를 가린다."
  ],
  [
   "copy-up이란 무엇이고 어떤 성능 함정이 있나?",
   "lower에 있는 파일을 처음 수정(쓰기·추가·chmod 등 메타데이터 변경 포함)할 때 파일 전체를 upper로 복사한 뒤 수정하는 동작이다. 파일 단위라 큰 파일에 1바이트만 추가해도 전체가 복사돼 지연과 쓰기 레이어 증가가 생긴다(metacopy 기능이 켜져 있지 않으면 chmod도 전체 복사). DB·로그 같은 쓰기 집약 데이터는 볼륨에 둔다."
  ],
  [
   "whiteout과 opaque 디렉터리는 어떻게 표현되나?",
   "lower의 파일을 삭제하면 upper에 같은 이름의 문자 장치(주·부 번호 0/0) whiteout을 만들어 merged에서 숨긴다. lower에 있던 디렉터리를 지우고 다시 만들면 upper 디렉터리에 trusted.overlay.opaque=\"y\" 확장 속성을 달아 lower 내용을 통째로 가린다. 이미지 레이어 tar에서는 .wh.<이름>과 .wh..wh..opq 파일로 표현된다."
  ],
  [
   "Docker 29의 이미지 저장 구조는 어떻게 바뀌었나?",
   "Docker Engine 29.0부터 새로 설치하면 containerd 이미지 저장소(snapshotter)가 기본이며 기본 snapshotter는 overlayfs다(docker info의 Storage Driver: overlayfs, driver-type io.containerd.snapshotter.v1). 업그레이드 설치는 기존 그래프 드라이버(overlay2)를 계속 쓰며, 그래프 드라이버는 폐기 예고되었다. 멀티 플랫폼 이미지·어테스테이션(이미지 인덱스) 저장과 지연 로딩 snapshotter가 장점이다."
  ],
  [
   "스토리지 드라이버들의 현재 상태는?",
   "overlay2(그래프 드라이버 중 권장, 이제 폐기 예고) / containerd overlayfs snapshotter(v29 신규 설치 기본) / btrfs·zfs(해당 파일시스템 전용, 블록 수준 CoW·스냅샷) / vfs(CoW 없이 레이어마다 전체 복사, 테스트용) / devicemapper(v25.0 제거) / aufs·legacy overlay(v24.0 제거)."
  ],
  [
   "docker diff의 A·C·D는 OverlayFS에서 무엇을 보는 것인가?",
   "컨테이너 쓰기 레이어(upperdir)의 내용을 해석한 것이다. A는 upper에만 있는 새 항목, C는 copy-up되었거나 내용이 바뀐 상위 디렉터리·파일, D는 whiteout(삭제 표시)이다. 이미지 레이어는 바뀌지 않는다."
  ]
 ],
 "notes": "## 1. 개념\n- 유니온 마운트: 여러 디렉터리(계층)를 겹쳐 하나의 트리로 보여 주는 방식. 위 계층이 아래를 가리고, 쓰기는 맨 위 계층에만 간다(CoW, Copy-on-Write).\n- OverlayFS: 리눅스 3.18에 들어간 커널 내장 유니온 파일시스템. 이미지 레이어를 공유하고 컨테이너마다 얇은 쓰기 레이어만 두어 시작이 빠르고 디스크·페이지 캐시를 공유한다.\n\n## 2. 구조와 동작\n~~~text\nmerged  (컨테이너가 보는 /)\n  ↑ 합쳐 보기\nupperdir   컨테이너 쓰기 레이어 (rw)     workdir (copy-up 작업 공간)\nlowerdir1  init 레이어 (/etc/hosts 등)\nlowerdir2..N  이미지 레이어 (ro, 공유)\n~~~\n| 동작 | upperdir에 생기는 것 | 비고 |\n|---|---|---|\n| lower 파일 읽기 | 없음 | 페이지 캐시 공유 |\n| lower 파일 수정·chmod | 파일 전체 복사(copy-up) | 파일 단위, 큰 파일 비용 큼 |\n| lower 파일 삭제 | 문자 장치 0/0 whiteout | 레이어 tar에선 .wh.이름 |\n| lower 디렉터리 삭제 후 재생성 | trusted.overlay.opaque=y | 레이어 tar에선 .wh..wh..opq |\n| 새 파일 생성 | 그 파일만 | docker diff A |\n- 커널 옵션: redirect_dir(디렉터리 rename), metacopy(메타데이터만 copy-up), index, volatile(fsync 생략), userxattr(user 네임스페이스 안 마운트).\n\n~~~sh\n# 직접 overlay 마운트 (새 마운트 네임스페이스 안에서만)\nmkdir -p lower/dir upper work merged\necho base > lower/a.txt; echo keep > lower/b.txt; echo x > lower/dir/old.txt\ndd if=/dev/zero of=lower/big.bin bs=1M count=32 status=none\nunshare --mount --propagation private sh -c '\nmount -t overlay overlay -o lowerdir=lower,upperdir=upper,workdir=work merged\necho changed >> merged/a.txt              # copy-up\nrm merged/b.txt                           # whiteout\nrm -r merged/dir && mkdir merged/dir && echo new > merged/dir/n.txt   # opaque\nprintf 1 >> merged/big.bin                # 1바이트 추가 → 32MiB 전체 copy-up\necho \"lower/a.txt=$(cat lower/a.txt) merged/dir=$(ls merged/dir)\"'\n# → lower/a.txt=base merged/dir=n.txt\nstat -c \"%n %F %t:%T\" upper/b.txt          # → upper/b.txt character special file 0:0\npython3 -I -c \"import os;print(os.getxattr('upper/dir','trusted.overlay.opaque'))\"   # → b'y'\necho \"upper/big.bin $(stat -c %s upper/big.bin)바이트\"   # → upper/big.bin 33554433바이트\n~~~\n\n## 3. 스토리지 드라이버·snapshotter 비교\n| 방식 | CoW 단위 | 상태(공식 문서 기준) |\n|---|---|---|\n| containerd overlayfs snapshotter | 파일(overlay) | Engine 29.0+ 신규 설치 기본 |\n| overlay2 (그래프 드라이버) | 파일 | 업그레이드 설치에서 계속 사용, 그래프 드라이버 폐기 예고 |\n| btrfs / zfs | 블록(서브볼륨·데이터셋 스냅샷) | 해당 파일시스템 전용 |\n| vfs | 없음(레이어마다 전체 복사) | 테스트·호환용 |\n| devicemapper | 블록(thin pool) | v25.0 제거 |\n| aufs / legacy overlay | 파일 | v24.0 제거 |\n- containerd 이미지 저장소는 레이어를 snapshotter의 스냅샷(Committed=이미지 레이어, Active=컨테이너 쓰기 레이어)으로 관리한다. 이미지 인덱스를 그대로 저장해 멀티 플랫폼 이미지·provenance/SBOM 어테스테이션을 로컬에 보관할 수 있고, nydus·stargz·soci 같은 원격 snapshotter로 지연 로딩이 가능하다. 저장 위치는 그래프 드라이버와 달라, 전환하면 기존 이미지가 보이지 않는다.\n\n## 4. Docker에서 관찰: lowerdir·docker diff·copy-up 비용\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nRUN dd if=/dev/zero of=/big.bin bs=1M count=20 2>/dev/null\n~~~\n~~~sh\necho \"$(docker info -f '{{.Driver}} {{json .DriverStatus}}')\"   # → overlayfs [[\"driver-type\",\"io.containerd.snapshotter.v1\"]]\ndocker pull -q python:3.13-slim >/dev/null\nn=$(docker image inspect -f '{{len .RootFS.Layers}}' python:3.13-slim)\nl=$(docker run --rm python:3.13-slim sh -c \"grep ' / / ' /proc/self/mountinfo\" | tr ',' '\\n' | grep '^lowerdir=' | tr ':' '\\n' | wc -l)\n[ \"$l\" -eq $((n+1)) ] && echo \"lowerdir 수 = 이미지 레이어 수 + 1(init)\"   # → lowerdir 수 = 이미지 레이어 수 + 1(init)\ndocker run --name \"$TID-d\" busybox sh -c 'echo hi >> /etc/motd; rm /bin/vi; mkdir /data; echo x > /data/f'\ndocker diff \"$TID-d\" | sort | tr '\\n' ' '; echo   # → A /data A /data/f A /etc/motd C /bin C /etc D /bin/vi\ndocker build -q -t \"$TID-demo\" . >/dev/null\ndocker run --name \"$TID-rd\" \"$TID-demo\" cat /big.bin >/dev/null\ndocker run --name \"$TID-ch\" \"$TID-demo\" chmod 600 /big.bin\nfor c in rd ch; do\n  s=$(docker container inspect --size -f '{{.SizeRw}}' \"$TID-$c\")\n  [ \"$s\" -ge 20971520 ] && echo \"$c: 쓰기 레이어 ≥ 20MiB (copy-up)\" || echo \"$c: 쓰기 레이어 거의 0\"\ndone\n# → rd: 쓰기 레이어 거의 0\n# → ch: 쓰기 레이어 ≥ 20MiB (copy-up)\ndocker rm \"$TID-d\" \"$TID-rd\" \"$TID-ch\" >/dev/null; docker rmi \"$TID-demo\" >/dev/null\n~~~\n\n## 5. 실무 연결·최신 동향\n- 함정: ① 큰 파일 수정·chmod·chown 한 번에 전체 copy-up(빌드 중 RUN chown -R 대신 COPY --chown) ② 쓰기 레이어는 컨테이너 삭제 시 사라짐 ③ 하위 레이어에서 지운 파일도 이미지 크기에 남음(im-layer-cache) ④ inode·d_type 미지원 백킹 FS(예: ftype=0 XFS)에서는 overlay 불가 ⑤ DB·로그는 볼륨·tmpfs로(op-volumes).\n- Docker 29 전환: 신규 노드는 containerd 저장소, 기존 노드는 overlay2 — 혼재 클러스터에서는 디스크 경로(/var/lib/docker/containerd/...)와 모니터링·정리 스크립트를 함께 점검.\n- 쿠버네티스 노드(containerd)의 이미지 저장도 같은 overlayfs snapshotter라 다음 계층으로 그대로 이어진다.\n\n> 기술사 포인트: lower·upper·work·merged 구조도와 copy-up·whiteout·opaque 동작표를 먼저 그리고, 드라이버 비교표(Engine 29 containerd snapshotter 기본, devicemapper v25 제거)와 쓰기 성능 함정(볼륨 권장)으로 적용·한계를 채운다.",
 "sum": "OverlayFS는 읽기 전용 lowerdir(이미지 레이어) 위에 쓰기 가능한 upperdir(컨테이너 레이어)를 겹쳐 merged 뷰를 만들며, 수정 시 파일 단위 copy-up, 삭제 시 0/0 문자 장치 whiteout, 디렉터리 재생성 시 opaque 속성을 쓴다. Docker Engine 29부터 신규 설치는 containerd overlayfs snapshotter가 기본이고 그래프 드라이버는 폐기 예고되었다. 큰 파일 copy-up 비용 때문에 쓰기 집약 데이터는 볼륨에 둔다.",
 "essay": {
  "q": "컨테이너 이미지 저장 기술에 대하여 가. 유니온 파일시스템과 OverlayFS의 구조 및 copy-up·whiteout 동작 나. 스토리지 드라이버(snapshotter) 비교와 Docker Engine 29의 변화 다. 성능 함정과 운영상 고려사항을 설명하시오.",
  "intro": "컨테이너 이미지는 읽기 전용 레이어의 공유와 얇은 쓰기 레이어(CoW)로 시작 속도와 저장 효율을 얻으며, 그 핵심이 OverlayFS다.",
  "body": [
   "유니온 마운트 개념, lowerdir·upperdir·workdir·merged 구조도, init 레이어",
   "copy-up(파일 단위), whiteout(문자 장치 0/0, .wh.), opaque(trusted.overlay.opaque, .wh..wh..opq) 동작표",
   "overlay2·containerd overlayfs snapshotter·btrfs·zfs·vfs·devicemapper(v25 제거) 비교와 Engine 29 신규 설치 기본값 변화",
   "성능 함정(큰 파일 copy-up, chmod·chown, 삭제해도 남는 레이어)과 볼륨·tmpfs·COPY --chown 대응"
  ],
  "concl": "OverlayFS의 파일 단위 CoW 특성을 이해하고 쓰기 경로를 볼륨으로 분리하는 설계와 함께, containerd 저장소 전환에 맞춰 노드 디스크·관측 체계를 재정비하는 것이 바람직하다.",
  "kw": [
   "유니온 마운트",
   "lowerdir",
   "upperdir",
   "workdir",
   "copy-up",
   "whiteout",
   "opaque",
   "containerd snapshotter",
   "볼륨"
  ]
 },
 "rel": [
  "im-layer-cache",
  "op-volumes",
  "ct-oci-image-spec"
 ]
}
);
