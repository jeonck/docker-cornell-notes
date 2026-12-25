/* Docker 코넬 노트 데이터 (ct1) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "ct-container-concept",
 "s": "ct",
 "area": "가상화·컨테이너 개념",
 "title": "컨테이너와 가상화: 개념·비교·출제 경향",
 "kw": [
  "하이퍼바이저 Type 1/2",
  "전가상화·반가상화",
  "OS 수준 가상화",
  "커널 공유",
  "시스템 컨테이너(LXC/Incus)",
  "chroot→jail→Zones→LXC",
  "불변 인프라",
  "보안 경계"
 ],
 "cues": [
  [
   "컨테이너를 한 문장으로 정의하고, 이를 구성하는 커널 기능 네 묶음을 쓰면?",
   "컨테이너는 호스트 커널을 공유하면서 보이는 범위와 쓸 수 있는 양을 제한한 격리된 프로세스(그룹)이다. ① 네임스페이스(보이는 범위) ② cgroups(자원 양) ③ rootfs·유니온 파일시스템(파일 격리) ④ capabilities·seccomp·LSM(권한 축소)으로 구성된다."
  ],
  [
   "전가상화·반가상화·하드웨어 지원 가상화의 차이를 게스트 OS 수정 여부와 특권 명령 처리 방식으로 비교하면?",
   "① 전가상화: 게스트 OS 무수정, 특권 명령을 이진 변환(binary translation)으로 가로챔 ② 반가상화: 게스트 커널을 수정해 하이퍼콜로 직접 요청(Xen PV) ③ 하드웨어 지원: VT-x/AMD-V의 root/non-root 모드와 EPT/NPT로 무수정 게스트를 빠르게 실행(KVM). 컨테이너는 가상 하드웨어 없이 같은 커널의 시스템 콜을 쓰는 OS 수준 가상화다."
  ],
  [
   "VM과 컨테이너의 보안 경계가 다른 근본 이유는?",
   "VM은 하드웨어 가상화 경계(작은 하이퍼바이저 인터페이스, 게스트마다 별도 커널) 뒤에 있지만, 컨테이너는 수백 개 시스템 콜로 이루어진 공유 커널 인터페이스가 경계다. 커널 취약점 하나가 모든 컨테이너에 영향을 주므로 seccomp·capabilities 축소·user 네임스페이스·샌드박스 런타임(gVisor·Kata)으로 공격면을 줄인다."
  ],
  [
   "시스템 컨테이너와 애플리케이션 컨테이너를 구분하면?",
   "시스템 컨테이너(LXC·LXD·Incus)는 init(systemd)을 PID 1로 띄워 여러 서비스를 VM처럼 장기 운영하고 내부에서 패키지를 갱신한다. 애플리케이션 컨테이너(Docker·OCI)는 앱 프로세스 하나를 PID 1로 실행하고, 변경은 이미지를 다시 빌드해 교체하는 불변 방식이다."
  ],
  [
   "chroot에서 Docker까지 계보를 순서대로 쓰고 각 단계의 기여를 한 줄로 쓰면?",
   "① chroot(1979, Unix V7): 루트 디렉터리만 변경 ② FreeBSD jail(2000): 프로세스·네트워크까지 격리 ③ Solaris Zones(2005): 자원 관리 통합 ④ cgroups(2008, 2.6.24)·네임스페이스 완성 → LXC(2008): 리눅스 표준 기능 조합 ⑤ Docker(2013): 이미지·레지스트리·Dockerfile로 배포 단위를 표준화 → OCI(2015)로 명세화."
  ],
  [
   "컨테이너 안에서 free나 /proc/meminfo가 --memory 제한이 아닌 호스트 전체 메모리를 보이는 이유와 영향은?",
   "/proc/meminfo는 네임스페이스로 가상화되지 않아 호스트 값을 그대로 보여 주고, 제한은 cgroup(memory.limit_in_bytes 또는 memory.max)에만 있다. 이를 보고 힙·워커 수를 정하는 런타임은 과다 할당 후 OOMKilled(137)될 수 있어, 컨테이너 인식 런타임이나 LXCFS가 필요하다."
  ]
 ],
 "notes": "## 1. 정의\n- 가상화(Virtualization): 물리 자원(CPU·메모리·I/O)을 논리 단위로 분할·추상화해 여러 실행 환경이 나눠 쓰게 하는 기술.\n- 컨테이너(Container): 호스트 커널을 **공유**하면서 네임스페이스(무엇이 보이나)·cgroups(얼마나 쓰나)·rootfs(어떤 파일이 보이나)·권한 축소(capabilities·seccomp·LSM)로 가둔 **격리된 프로세스**. 가상 하드웨어도 게스트 커널도 없다 → OS 수준 가상화.\n- 컨테이너 이미지: 실행에 필요한 파일시스템 레이어 + 실행 설정(엔트리포인트·환경변수)을 묶은 불변 패키지(OCI 이미지 명세).\n\n## 2. 가상화 유형과 하이퍼바이저\n| 유형 | 특권 명령 처리 | 게스트 OS 수정 | 예 |\n|---|---|---|---|\n| 전가상화 | 이진 변환(binary translation)으로 가로챔 | 불필요 | 초기 VMware |\n| 반가상화 | 게스트 커널이 하이퍼콜 호출 | 필요 | Xen PV, virtio 드라이버 |\n| 하드웨어 지원 | VT-x/AMD-V root·non-root 모드, EPT/NPT | 불필요 | KVM, Hyper-V |\n| OS 수준(컨테이너) | 가상화 없음, 같은 커널의 시스템 콜 | 해당 없음(커널 공유) | Docker, LXC, Podman |\n- Type 1(베어메탈): 하드웨어 위에서 직접 동작 — ESXi, Xen, Hyper-V, KVM(리눅스 커널 자체가 하이퍼바이저). Type 2(호스트형): 호스트 OS 위 애플리케이션 — VirtualBox, VMware Workstation. CPU 가상화 지원(VT-x) 상세는 컴퓨터구조 노트.\n\n~~~text\n VM                                   컨테이너\n [App A][App B]                       [App A][App B]\n [Bin/Lib][Bin/Lib]                   [Bin/Lib][Bin/Lib]   ← 이미지 레이어\n [게스트 커널][게스트 커널]             (커널 없음)\n [하이퍼바이저 / 가상 하드웨어]          [런타임: dockerd→containerd→runc]\n [호스트 OS(Type 2) 또는 하드웨어]       [호스트 커널: ns·cgroups·seccomp]\n~~~\n\n## 3. VM vs 컨테이너 비교\n| 기준 | 가상머신 | 컨테이너 |\n|---|---|---|\n| 격리 단위 | 가상 하드웨어 + 게스트 커널 | 프로세스(커널 공유) |\n| 보안 경계 | 하이퍼바이저 인터페이스(좁음) | 시스템 콜 인터페이스(넓음) |\n| 시작 | OS 부팅 포함 | 프로세스 시작 수준 |\n| 이미지 | 전체 OS 디스크(GB 단위가 흔함) | 앱·라이브러리 레이어(MB 단위 가능) |\n| 밀도·오버헤드 | 게스트 커널마다 메모리 고정 비용 | 커널 공유, 레이어 공유로 높음 |\n| 이종 OS | 가능(Linux 위 Windows) | 같은 커널 계열만(Mac·Windows는 VM 안에서) |\n| 패치 | 게스트마다 OS 패치 | 이미지 재빌드·교체 |\n\n## 4. 시스템 컨테이너 vs 애플리케이션 컨테이너\n| 구분 | 시스템 컨테이너 | 애플리케이션 컨테이너 |\n|---|---|---|\n| 대표 | LXC, LXD, Incus(LXD의 커뮤니티 포크) | Docker, Podman, containerd |\n| PID 1 | init(systemd) | 앱 프로세스(또는 tini 같은 작은 init) |\n| 운영 모델 | VM처럼 장기 운영, 내부에서 패키지 갱신 | 불변 이미지, 재배포로 교체 |\n| 쓰임 | 레거시 이전, 개발 VM 대체 | 마이크로서비스, CI, 오케스트레이션 |\n\n## 5. 계보\nchroot(1979, Unix V7: 루트 디렉터리만) → FreeBSD jail(2000: 프로세스·네트워크 격리) → Linux-VServer·OpenVZ(커널 패치) → Solaris Zones(2005) → 네임스페이스 확장 + cgroups(2008, 커널 2.6.24) → LXC(2008) → Docker(2013, 처음엔 LXC 위, 0.9부터 자체 libcontainer) → OCI(2015, runc) → containerd·CRI 기반 쿠버네티스.\n\n## 6. 실행 예시: \"커널은 하나, 프로세스는 격리\"\n~~~sh\ndocker pull -q busybox >/dev/null\n[ \"$(uname -r)\" = \"$(docker run --rm busybox uname -r)\" ] && echo \"uname -r 동일: 커널 공유\"   # → uname -r 동일: 커널 공유\nhb=$(cat /proc/sys/kernel/random/boot_id)\n[ \"$hb\" = \"$(docker run --rm busybox cat /proc/sys/kernel/random/boot_id)\" ] && echo \"boot_id 동일: 같은 커널 인스턴스\"   # → boot_id 동일: 같은 커널 인스턴스\n[ \"$(grep MemTotal /proc/meminfo)\" = \"$(docker run --rm -m 64m busybox grep MemTotal /proc/meminfo)\" ] && echo \"-m 64m이어도 MemTotal은 호스트 값\"   # → -m 64m이어도 MemTotal은 호스트 값\nsz=$(docker image inspect -f '{{.Size}}' busybox)\n[ \"$sz\" -lt 10000000 ] && echo \"busybox 이미지 < 10MB\"   # → busybox 이미지 < 10MB\n~~~\n- 컨테이너는 호스트에서 보면 평범한 프로세스다. 안에서는 PID 1, 밖에서는 일반 PID이고 /proc/1/cgroup에 소속 cgroup 경로가 보인다(이 호스트는 cgroup v1이라 cgroup 네임스페이스를 공유해 /docker/<ID>가 보임, v2 기본값은 private이라 0::/만 보임).\n~~~sh\ndocker run -d --name \"$TID-sleep\" --hostname \"$TID\" busybox sleep 300 >/dev/null\npid=$(docker inspect -f '{{.State.Pid}}' \"$TID-sleep\")\ncid=$(docker inspect -f '{{.Id}}' \"$TID-sleep\")\necho \"호스트에서 본 프로세스: $(cat /proc/$pid/comm)\"                    # → 호스트에서 본 프로세스: sleep\necho \"컨테이너 안 PID 1: $(docker exec \"$TID-sleep\" cat /proc/1/comm)\"    # → 컨테이너 안 PID 1: sleep\ndocker exec \"$TID-sleep\" hostname                                         # → ct-container-concept\nif docker exec \"$TID-sleep\" cat /proc/1/cgroup | grep -q \"/docker/$cid\"; then\n  echo \"/proc/1/cgroup: /docker/<컨테이너ID> (v1, host cgroupns)\"         # → /proc/1/cgroup: /docker/<컨테이너ID> (v1, host cgroupns)\nelse\n  echo \"/proc/1/cgroup: 0::/ (v2, private cgroupns)\"\nfi\n~~~\n- chroot는 파일시스템만 바꾼다. 같은 rootfs라도 PID 네임스페이스를 더해야 호스트 프로세스가 사라진다(마운트는 unshare --mount 안에서만).\n~~~sh\ndocker create --name \"$TID-fs\" busybox >/dev/null\nmkdir rootfs && docker export \"$TID-fs\" | tar -C rootfs -xf - 2>/dev/null\ndocker rm \"$TID-fs\" >/dev/null\nn1=$(unshare --mount sh -c 'mount -t proc proc rootfs/proc && chroot rootfs sh -c \"ls -d /proc/[0-9]* 2>/dev/null | wc -l\"')\n[ \"$n1\" -gt 10 ] && echo \"chroot만: 호스트 프로세스가 모두 보임\"          # → chroot만: 호스트 프로세스가 모두 보임\nn2=$(unshare --mount --pid --fork sh -c 'mount -t proc proc rootfs/proc && chroot rootfs sh -c \"ls -d /proc/[0-9]* 2>/dev/null | wc -l\"')\n[ \"$n2\" -le 5 ] && echo \"chroot + PID ns: 자기 프로세스만 보임\"            # → chroot + PID ns: 자기 프로세스만 보임\n~~~\n\n## 7. 배포 단위의 변화: 불변 인프라\n- 서버에 접속해 패키지를 고치던 가변(mutable) 운영 → 이미지 다이제스트 하나가 \"무엇이 실행되는가\"를 정의하는 불변(immutable) 운영. 롤백 = 이전 다이제스트로 교체, 구성 표류(drift) 감소, 개발·테스트·운영 동일성.\n- 대가: 상태는 볼륨·외부 저장소로 분리해야 하고, 베이스 이미지 취약점을 재빌드 파이프라인으로 따라가야 한다.\n\n## 8. 기출 경향과 답안 구성\n- Docker 단독 회차는 확인하지 못했다. 출제 가능 형태: 컨테이너 vs 가상머신 비교, 컨테이너 구성 기술(네임스페이스·cgroups·유니온 파일시스템), 컨테이너 보안 위협과 대응, SBOM·공급망, 클라우드 네이티브·서버리스(컴시응 140회 1교시 서버리스 출제 확인), 오케스트레이션.\n- 답안 뼈대: 정의 → 구성요소(ns·cgroups·이미지·런타임) → 비교표 → 보안 한계 → 도입 고려(상태 관리·관측·공급망·조직 역량) → 견해.\n\n## 9. 실무 연결·최신 동향\n- 강한 격리가 필요하면 VM 경계를 컨테이너 인터페이스로 감싼 샌드박스 런타임(Kata Containers, gVisor, Firecracker 마이크로VM)을 쓴다(일반 동향은 신기술 노트). 쿠버네티스는 이 컨테이너를 Pod로 묶어 스케줄링하는 다음 계층이다.\n- 흔한 장애: 컨테이너 안에서 호스트 CPU 수·메모리를 그대로 읽어 스레드·힙을 과다 설정 → 스로틀링·OOMKilled. 컨테이너 인식 JVM은 Java 노트.\n\n> 기술사 포인트: \"컨테이너 = 경량 VM\"이라 쓰지 말고 \"커널을 공유하는 격리 프로세스\"로 정의한 뒤, 비교표에 반드시 보안 경계(하이퍼바이저 vs 시스템 콜 인터페이스)를 넣고 샌드박스 런타임으로 견해를 맺는다.",
 "sum": "컨테이너는 호스트 커널을 공유하며 네임스페이스·cgroups·rootfs·권한 축소로 가둔 격리 프로세스로, 하드웨어를 가상화하는 VM과 달리 OS 수준 가상화다. 시작·밀도·이미지 크기에서 유리하지만 보안 경계가 넓은 시스템 콜 인터페이스라는 한계가 있어 seccomp·user ns·샌드박스 런타임으로 보완한다. chroot→jail→Zones→LXC→Docker→OCI 계보를 거쳐 이미지 다이제스트가 배포 단위가 되는 불변 인프라를 낳았다.",
 "essay": {
  "q": "컨테이너 가상화에 대하여 가. 하이퍼바이저 기반 가상화와의 구조 비교 나. 컨테이너를 구성하는 리눅스 커널 기술 다. 보안 관점의 한계와 도입 시 고려사항을 설명하시오.",
  "intro": "배포 단위가 서버·VM에서 불변 이미지로 바뀌며, 커널을 공유하는 OS 수준 가상화인 컨테이너가 클라우드 네이티브의 기본 실행 단위가 되었다.",
  "body": [
   "가상화 유형(전가상화·반가상화·하드웨어 지원)과 하이퍼바이저 Type 1/2, VM과 컨테이너 계층 구조도",
   "VM vs 컨테이너 비교표: 격리 단위·보안 경계·시작·이미지·밀도·이종 OS·패치",
   "구성 기술: 네임스페이스(보이는 범위)·cgroups(자원 양)·유니온 파일시스템·capabilities/seccomp/LSM, 시스템 vs 애플리케이션 컨테이너",
   "보안 한계(공유 커널, 탈출)와 대응(최소 권한, user ns, 샌드박스 런타임), 도입 고려(상태 분리·관측·공급망·운영 역량)"
  ],
  "concl": "격리 강도와 효율은 상충하므로 워크로드 신뢰 수준별로 runc 컨테이너·샌드박스 런타임·VM을 계층화해 선택하는 것이 바람직하다.",
  "kw": [
   "하이퍼바이저",
   "커널 공유",
   "네임스페이스",
   "cgroups",
   "유니온 파일시스템",
   "보안 경계",
   "시스템 콜",
   "불변 인프라",
   "샌드박스 런타임"
  ]
 },
 "rel": [
  "ct-namespaces",
  "ct-cgroups",
  "ct-exam-patterns"
 ]
},
{
 "id": "ct-history-ecosystem",
 "s": "ct",
 "area": "가상화·컨테이너 개념",
 "title": "Docker의 역사와 2026년 생태계",
 "kw": [
  "dotCloud",
  "Moby 프로젝트",
  "containerd(CNCF)",
  "runc(OCI)",
  "Docker Desktop 라이선스",
  "Docker Hardened Images",
  "Engine v29",
  "Podman·nerdctl·CRI-O"
 ],
 "cues": [
  [
   "Docker가 단일 바이너리에서 지금의 계층 구조로 분해된 과정을 기증처와 함께 쓰면?",
   "① 2014 libcontainer로 LXC 의존 제거 ② 2015 OCI 설립과 함께 libcontainer를 runc로 기증 ③ 2016 Docker 1.11부터 dockerd→containerd→runc 구조 ④ 2017 containerd를 CNCF에 기증(2019 Graduated), 오픈소스 본체는 Moby 프로젝트로 분리. 그 결과 쿠버네티스가 dockerd 없이 containerd를 직접 쓸 수 있게 되었다."
  ],
  [
   "Docker Desktop을 무료로 쓸 수 있는 조건과 유료 구독이 필요한 경우는?",
   "공식 문서 기준 무료: 직원 250명 미만이면서 연매출 1,000만 달러 미만인 소기업, 개인 사용, 교육, 비상업 오픈소스. 그 외 대규모 조직의 업무용, 정부 기관, 무료 범위를 넘는 상업적 사용은 Pro·Team·Business 구독이 필요하다. Linux의 Docker Engine 자체는 Apache 2.0 오픈소스라 이 조건과 무관하다."
  ],
  [
   "Docker Engine v29(2025.11)의 주요 변경 4가지와 이후 29.x에서 바뀐 점은?",
   "① 신규 설치에서 containerd 이미지 저장소가 기본(그래프 드라이버는 deprecated) ② 최소 API 버전 1.44로 상향 ③ nftables 방화벽 백엔드 실험적 지원(--firewall-backend=nftables) ④ Go 모듈 경로 github.com/moby/moby로 전환. 이후 29.3.0에서 최소 API를 1.40으로 다시 낮췄고, 29.5.0에서 지원 커널의 컨테이너에 private time 네임스페이스를 기본 적용했다."
  ],
  [
   "OCI와 CNCF의 역할을 비교하면?",
   "OCI(2015, Linux Foundation 산하)는 런타임·이미지·배포 명세라는 저수준 표준을 정하고 레퍼런스 구현 runc를 관리한다. CNCF(2015)는 쿠버네티스·containerd·CRI-O 같은 프로젝트를 Sandbox→Incubating→Graduated 성숙도로 호스팅하는 재단이다. 표준(무엇을 지킬지) vs 프로젝트 생태계(무엇으로 구현할지)의 차이다."
  ],
  [
   "쿠버네티스 dockershim 제거가 \"Docker로 빌드한 이미지를 못 쓴다\"는 뜻이 아닌 이유는?",
   "제거된 것은 kubelet이 dockerd와 통신하던 어댑터(1.24에서 제거)이고, 노드 런타임은 CRI를 구현한 containerd·CRI-O로 바뀌었을 뿐이다. Docker가 만든 이미지는 OCI 이미지 형식이므로 어느 CRI 런타임에서도 그대로 실행된다."
  ],
  [
   "2025년 12월 Docker Hardened Images 발표의 핵심과 유료로 남은 부분은?",
   "1,000개 이상의 DHI(Debian·Alpine 기반)를 Apache 2.0으로 무료·오픈소스 공개했다(2025-12-17 보도자료). 맞춤 구성·FIPS/STIG·SLA 기반 CVE 수정은 DHI Enterprise, 업스트림 EOL 이후 5년 보안 패치는 그 애드온인 ELS로 유료다."
  ]
 ],
 "notes": "## 1. 연대기\n| 시기 | 사건 | 의미 |\n|---|---|---|\n| 2013.3 | dotCloud(PaaS 기업)가 PyCon에서 Docker 공개, 10월 사명 Docker Inc. | 이미지·레지스트리·Dockerfile로 배포 단위 표준화 |\n| 2014 | 0.9에서 libcontainer 도입(LXC 의존 제거), 6월 1.0 | 커널 기능 직접 호출 |\n| 2015.6 | OCI 설립, libcontainer → runc 기증 | 런타임 표준화 |\n| 2016 | 1.11: dockerd→containerd→runc 분해, 1.12: Swarm 모드 | 계층형 아키텍처 |\n| 2017 | YY.MM 버전(17.03), containerd CNCF 기증, Moby 프로젝트, OCI 명세 v1.0 | 오픈소스 본체와 제품 분리 |\n| 2019 | containerd Graduated, Docker Enterprise를 Mirantis에 매각 | 개발자 도구 회사로 재편 |\n| 2021.8 | Docker Desktop 대기업 유료화 | 라이선스 이슈의 시작 |\n| 2022.5 | 쿠버네티스 1.24에서 dockershim 제거 | 노드 런타임은 CRI(containerd·CRI-O) |\n| 2023.2 | Engine 23.0: YY.MM 체계 종료, BuildKit 기본 | 이후 24~28 메이저 증가 |\n| 2024.2 | OCI 이미지·배포 명세 v1.1(아티팩트, referrers) | 서명·SBOM을 레지스트리에 |\n| 2025.7 | Docker Content Trust 은퇴 공지(DOI 서명 인증서 2025-08-08부터 만료) | Sigstore·Notation으로 이전 권고 |\n| 2025.11 | Engine v29: 신규 설치 containerd 이미지 저장소 기본, 최소 API 1.44, nftables 실험적, Go 모듈 github.com/moby/moby | 그래프 드라이버 deprecated |\n| 2025.12 | Compose v5.0(12월 2일, 연도 확인 필요: 내부 빌더 제거·Bake 위임, SDK 공식화), DHI 1,000+개 Apache 2.0 무료화(12-17) | 빌드 경로 통일, 보안 베이스 이미지 무료 |\n| 2026 | 29.3.0 최소 API 1.40으로 하향, 29.5.0 private time ns 기본, 29.10.2(2026-12-10) | 호환성 복원, 격리 확대 |\n\n## 2. 구성요소와 거버넌스(이 환경 값)\n~~~text\ndocker CLI ──REST(/var/run/docker.sock, API 1.57)──▶ dockerd(Moby) ──gRPC──▶ containerd v2.4.3(CNCF)\n                                                         │                        │ shim(containerd-shim-runc-v2)\n                                     BuildKit(buildx v0.39.1)                     ▼\n                                     Compose v5.8.1                      runc 1.5.3(OCI) ─▶ 컨테이너 프로세스\n                                                                        docker-init 0.19.0(tini, --init)\n~~~\n| 구성요소 | 역할 | 소속·라이선스 |\n|---|---|---|\n| docker CLI·Compose·buildx | 사용자 인터페이스, 빌드·멀티 컨테이너 | Docker Inc. 오픈소스(Apache 2.0) |\n| dockerd(Moby) | API, 네트워크·볼륨, 이미지 관리 | Moby 프로젝트 |\n| BuildKit | 그래프 기반 빌드 엔진 | moby/buildkit |\n| containerd | 이미지·스냅샷·태스크 관리, CRI | CNCF Graduated |\n| runc | OCI 런타임 명세 레퍼런스 구현 | OCI |\n\n## 3. Docker Inc. 제품과 정책(공식 문서로 확인한 것만)\n| 항목 | 2026년 현재 내용 |\n|---|---|\n| 구독 | Personal(무료, Build Cloud·Testcontainers Cloud 기본 분량) / Pro(무제한 비공개 저장소, Build Cloud, Desktop 상업 사용) / Team(감사 로그, RBAC) / Business(SSO, SCIM, hardened Desktop, 이미지 접근 관리). Team·Business는 Docker Offload 라이선스 가능 |\n| Desktop 무료 조건 | 직원 250명 미만 그리고 연매출 1,000만 달러 미만 소기업, 개인, 교육, 비상업 오픈소스. 대규모 조직 업무용·정부 기관은 유료 |\n| Hub 풀 한도 | 6시간 기준 비인증 100회(IPv4 주소 또는 IPv6 /64 단위), Personal 200회, Pro·Team·Business 무제한(공정 사용) |\n| Hardened Images | 무료 DHI(Apache 2.0) + DHI Enterprise(맞춤·FIPS·STIG·CVE SLA) + ELS(EOL 후 5년) |\n| Scout·Build Cloud | 이미지 분석·정책 / 원격 빌드 — 플랜별 세부 한도는 가격 페이지 확인 |\n- Linux의 Docker Engine 자체는 오픈소스라 Desktop 라이선스 조건과 무관하다. 사내 표준을 정할 때 이 구분이 핵심이다.\n\n## 4. 실행 예시: 내 엔진의 구성요소 확인\n~~~sh\ndocker version --format 'Client {{.Client.Version}} / Server {{.Server.Version}} (API {{.Server.APIVersion}}, 최소 {{.Server.MinAPIVersion}})'   # → Client 29.10.2 / Server 29.10.2 (API 1.57, 최소 1.40)\ndocker version --format '{{range .Server.Components}}{{.Name}} {{.Version}}{{\"\\n\"}}{{end}}' | grep .\n# → Engine 29.10.2\n# → containerd v2.4.3\n# → runc 1.5.3\n# → docker-init 0.19.0\ndocker info --format 'storage={{.Driver}} {{index (index .DriverStatus 0) 1}}'   # → storage=overlayfs io.containerd.snapshotter.v1\ndocker info --format 'cgroup v{{.CgroupVersion}} ({{.CgroupDriver}}), 기본 런타임={{.DefaultRuntime}}'   # → cgroup v1 (cgroupfs), 기본 런타임=runc\ndocker compose version --short                                                     # → 5.8.1\ncurl -s --unix-socket /var/run/docker.sock http://localhost/version | jq -r '\"REST API \" + .ApiVersion + \", \" + .Os + \"/\" + .Arch'   # → REST API 1.57, linux/amd64\n~~~\n- storage=overlayfs + io.containerd.snapshotter.v1은 이미지가 dockerd의 그래프 드라이버가 아니라 containerd 콘텐츠 저장소·스냅샷터에 있다는 뜻이다. 아래처럼 ctr로 같은 객체를 볼 수 있다(dockerd가 띄운 containerd 소켓 사용).\n~~~sh\ndocker run -d --name \"$TID-p\" busybox sleep 300 >/dev/null\npid=$(docker inspect -f '{{.State.Pid}}' \"$TID-p\")\ncid=$(docker inspect -f '{{.Id}}' \"$TID-p\")\nshim=$(ps -o ppid= -p \"$pid\" | tr -d ' ')\necho \"부모 프로세스: $(cat /proc/$shim/comm)\"                         # → 부모 프로세스: containerd-shim\npp=$(ps -o ppid= -p \"$shim\" | tr -d ' ')\n[ \"$pp\" != \"$(pgrep -xo dockerd)\" ] && [ \"$pp\" != \"$(pgrep -xo containerd)\" ] && echo \"shim은 dockerd·containerd의 자식이 아님(데몬 재시작과 분리)\"   # → shim은 dockerd·containerd의 자식이 아님(데몬 재시작과 분리)\nS=/run/docker/containerd/containerd.sock\nctr -a $S namespaces ls -q 2>/dev/null | tr '\\n' ' '; echo                 # → moby moby_history\nctr -a $S -n moby containers ls -q 2>/dev/null | grep -qx \"$cid\" && echo \"containerd moby 네임스페이스에 같은 ID\"   # → containerd moby 네임스페이스에 같은 ID\nctr -a $S -n moby images ls -q 2>/dev/null | grep -q busybox && echo \"이미지도 containerd 저장소에 있음\"         # → 이미지도 containerd 저장소에 있음\n~~~\n\n## 5. 대안 생태계 지도\n| 도구 | 성격 | Docker와의 관계 |\n|---|---|---|\n| Podman·Buildah | 데몬리스, rootless 우선, Pod 개념 | CLI 호환, Docker API 소켓 제공 |\n| containerd + nerdctl | containerd 직접 사용 CLI | Docker 호환 명령, 쿠버네티스 노드와 같은 런타임 |\n| CRI-O | 쿠버네티스 전용 CRI 런타임 | 빌드·개발 기능 없음 |\n| Kubernetes | 오케스트레이터 | CRI로 containerd·CRI-O 사용, OCI 이미지 공용 |\n| Desktop 대안 | Rancher Desktop, Colima, OrbStack 등 | Mac·Windows의 Linux VM 제공 방식 차이 |\n\n## 6. 표준화 조직 비교\n| 구분 | OCI | CNCF |\n|---|---|---|\n| 설립 | 2015, Linux Foundation 산하 | 2015, Linux Foundation 산하 |\n| 산출물 | 명세(runtime-spec, image-spec, distribution-spec) + runc | 프로젝트 호스팅(Kubernetes, containerd, CRI-O 등) |\n| 성숙도 | 명세 버전(v1.0→v1.1…) | Sandbox → Incubating → Graduated |\n| 질문 | 무엇이 호환되는가 | 무엇으로 구현·운영하는가 |\n\n## 7. 실무 연결·최신 동향\n- 플랫폼 팀 관점: ① Desktop 라이선스 대상 여부 점검 ② Hub 비인증 풀 한도 → 미러·풀스루 캐시·인증 풀 ③ DCT 의존 파이프라인(DOCKER_CONTENT_TRUST=1)은 공식 이미지 풀 실패 가능 → cosign/Notation 서명 검증으로 이전 ④ v29 신규 노드는 containerd 이미지 저장소라 디스크 경로·용량 산정이 기존 /var/lib/docker/overlay2와 다르다.\n- 이 환경 dockerd는 \"cgroup v1 지원은 deprecated이며 늦어도 2029년 5월까지 제거 예정(moby/moby#51111)\" 경고를 낸다. 노드 OS를 cgroup v2로 옮기는 계획이 필요하다.\n\n> 기술사 포인트: 역사는 연도 나열이 아니라 \"단일 바이너리 → 계층 분해 → 표준(OCI)·재단(CNCF) 기증 → 쿠버네티스가 dockerd 없이 동작\"이라는 인과로 쓰고, 2024년 이후 정책은 공식 문서 기준임을 밝힌다.",
 "sum": "Docker는 2013년 dotCloud에서 공개된 뒤 runc(OCI)·containerd(CNCF)·Moby로 분해·기증되어, 쿠버네티스가 dockerd 없이 OCI 이미지를 실행하는 생태계를 만들었다. 2025~2026년에는 Engine v29의 containerd 이미지 저장소 기본화, Compose v5, DHI 무료화, DCT 은퇴가 이어졌다. Desktop은 소기업·개인·교육·비상업 오픈소스만 무료이고, Linux Engine은 오픈소스라는 구분이 운영 정책의 핵심이다.",
 "essay": {
  "q": "컨테이너 생태계의 표준화에 대하여 가. Docker 아키텍처가 분해된 과정과 OCI·CNCF의 역할 나. 2026년 기준 Docker 엔진 구성요소와 대안 런타임 비교 다. 기업 도입 시 라이선스·레지스트리 정책상 고려사항을 설명하시오.",
  "intro": "Docker가 대중화한 컨테이너는 OCI 명세와 CNCF 프로젝트로 표준화되면서 특정 벤더 도구가 아닌 산업 공통 실행 단위가 되었다.",
  "body": [
   "연대기: dotCloud(2013) → libcontainer·runc 기증(2015) → containerd·Moby(2017) → dockershim 제거(2022) → Engine v29(2025)",
   "구성요소 계층(CLI→dockerd→containerd→shim→runc)과 거버넌스 표, OCI vs CNCF 비교",
   "대안 생태계: Podman·nerdctl·CRI-O·쿠버네티스 CRI, OCI 이미지 호환성",
   "도입 고려: Desktop 라이선스 조건, Hub 풀 한도·미러, DCT 은퇴와 서명 이전, cgroup v1 지원 종료"
  ],
  "concl": "표준(OCI) 위에서 도구는 교체 가능하므로, 특정 제품 종속보다 명세 준수·서명 검증·미러 운영 같은 플랫폼 역량에 투자해야 한다.",
  "kw": [
   "dotCloud",
   "runc",
   "containerd",
   "Moby",
   "OCI",
   "CNCF",
   "dockershim",
   "Docker Desktop 라이선스",
   "Hardened Images"
  ]
 },
 "rel": [
  "ct-docker-arch",
  "ct-containerd",
  "ct-podman"
 ]
},
{
 "id": "ct-namespaces",
 "s": "ct",
 "area": "리눅스 격리 기술",
 "title": "리눅스 네임스페이스",
 "kw": [
  "clone·unshare·setns",
  "/proc/<pid>/ns",
  "PID 네임스페이스",
  "user 네임스페이스·uid_map",
  "time 네임스페이스",
  "nsenter",
  "--pid=host·--net=container:"
 ],
 "cues": [
  [
   "리눅스 네임스페이스 8종을 플래그와 도입 커널 버전으로 쓰면?",
   "① mnt CLONE_NEWNS 2.4.19 ② uts CLONE_NEWUTS 2.6.19 ③ ipc CLONE_NEWIPC 2.6.19 ④ pid CLONE_NEWPID 2.6.24 ⑤ net CLONE_NEWNET 2.6.24(완성 2.6.29) ⑥ user CLONE_NEWUSER 3.8(완성) ⑦ cgroup CLONE_NEWCGROUP 4.6 ⑧ time CLONE_NEWTIME 5.6."
  ],
  [
   "clone, unshare, setns 세 시스템 콜의 차이는?",
   "clone(clone3)은 새 프로세스를 만들면서 새 네임스페이스에 넣고, unshare는 호출한 프로세스를 새 네임스페이스로 옮기며(PID·time은 이후 자식부터 적용), setns는 /proc/<pid>/ns/* 파일 디스크립터(또는 pidfd)로 기존 네임스페이스에 합류한다. docker run은 clone 계열, docker exec·nsenter는 setns다."
  ],
  [
   "PID 네임스페이스에서 PID 1이 특별한 이유 세 가지는?",
   "① 고아 프로세스를 입양해 좀비를 회수해야 한다 ② 핸들러를 등록하지 않은 신호는 커널이 무시한다(부모 ns에서 보낸 SIGKILL·SIGSTOP만 강제) ③ PID 1이 끝나면 네임스페이스 안 모든 프로세스가 SIGKILL된다. 그래서 docker run --init(tini)이나 신호를 처리하는 엔트리포인트가 필요하다."
  ],
  [
   "user 네임스페이스에서 안쪽 root가 호스트 root가 아닌 이유를 uid_map과 capabilities로 설명하면?",
   "uid_map은 \"안쪽 UID, 바깥 UID, 개수\" 형식으로 매핑을 정의하며, 비특권 사용자는 자기 UID 한 줄만 쓸 수 있다. 안쪽 UID 0의 capabilities는 그 user ns가 소유한 자원(그 안에서 만든 net·mnt ns 등)에만 유효하므로, 호스트 소유 파일에는 매핑된 바깥 UID(예: 65534)의 권한만 적용된다."
  ],
  [
   "Docker의 네임스페이스 공유 옵션과 각각의 위험은?",
   "① --pid=host: 호스트 프로세스 조회·신호 전송 가능 ② --net=host: 호스트 네트워크 스택 직접 사용, 포트 충돌·격리 상실 ③ --ipc=host: 공유 메모리 노출 ④ --uts=host: hostname 변경이 호스트에 반영 ⑤ --userns=host: remap 해제 ⑥ --net=container:<이름>: 다른 컨테이너와 같은 네트워크(사이드카·Pod 패턴)."
  ],
  [
   "이 환경에서 기본 컨테이너가 호스트와 공유하는 네임스페이스와 그 이유는?",
   "cgroup과 user를 공유한다. cgroup v1 호스트에서 Docker의 기본 cgroupns 모드는 host(v2에서는 private)이고, userns-remap을 켜지 않아 user ns도 호스트와 같다. time ns는 Engine 29.5.0부터 지원 커널에서 private가 기본이며 오프셋은 0이다."
  ]
 ],
 "notes": "## 1. 정의\n- 네임스페이스(Namespace): 전역 시스템 자원을 감싸서, 그 안의 프로세스에게 자기만의 독립된 인스턴스처럼 보이게 하는 커널 추상화(man7 namespaces(7)). \"무엇이 보이는가\"를 정하며, \"얼마나 쓰는가\"는 cgroups가 맡는다.\n- 각 네임스페이스는 nsfs의 inode로 식별된다. /proc/<pid>/ns/<종류>는 \"net:[4026532305]\" 같은 심볼릭 링크이고, inode가 같으면 같은 네임스페이스다.\n\n## 2. 네임스페이스 8종\n| 종류 | 플래그 | 격리 대상 | 도입 커널 |\n|---|---|---|---|\n| mnt | CLONE_NEWNS | 마운트 지점 목록 | 2.4.19 |\n| uts | CLONE_NEWUTS | hostname, NIS 도메인 | 2.6.19 |\n| ipc | CLONE_NEWIPC | System V IPC, POSIX 메시지 큐 | 2.6.19 |\n| pid | CLONE_NEWPID | 프로세스 ID 번호 공간 | 2.6.24 |\n| net | CLONE_NEWNET | 인터페이스, 라우팅, iptables, 포트, /proc/net | 2.6.24(완성 2.6.29) |\n| user | CLONE_NEWUSER | UID·GID, capabilities, 키링 | 3.8(완성) |\n| cgroup | CLONE_NEWCGROUP | /proc/self/cgroup 루트 시점 | 4.6 |\n| time | CLONE_NEWTIME | CLOCK_MONOTONIC·BOOTTIME 오프셋 | 5.6 |\n\n## 3. 시스템 콜과 수명\n- clone(2)/clone3(2): 새 프로세스를 새 네임스페이스에 생성. unshare(2): 호출자를 옮김. 단 pid·time은 호출자가 아니라 이후 자식부터 적용되므로 /proc/<pid>/ns/pid_for_children, time_for_children 링크가 따로 있다. setns(2): 기존 네임스페이스에 합류(3.0, pidfd 지원 5.8).\n- 수명: 소속 프로세스가 하나라도 있거나, ns 파일이 열려 있거나 bind mount되어 있으면 유지된다(ip netns add가 /run/netns에 bind mount하는 방식).\n- 계층형: pid·user는 부모-자식 트리(최대 32단계). 상위 ns에서는 하위 프로세스가 보이지만 반대는 안 된다. /proc/<pid>/status의 NSpid는 바깥→안쪽 순으로 각 단계의 PID를 보여 준다.\n\n## 4. PID 1과 user 네임스페이스\n- PID 1의 특수성: ① 고아 입양·좀비 회수 책임 ② 핸들러 없는 신호는 무시(그래서 docker stop의 SIGTERM이 안 먹고 10초 뒤 SIGKILL) ③ PID 1 종료 = ns 전체 SIGKILL. 대응: --init(docker-init, tini), exec 형식 ENTRYPOINT.\n- user ns: uid_map/gid_map에 \"안쪽 바깥 개수\"를 한 번만 쓸 수 있다. 비특권 사용자는 자기 UID 한 줄만, gid_map 전에 setgroups를 deny해야 한다. 여러 범위 매핑은 /etc/subuid와 newuidmap 헬퍼가 필요하다(이 환경엔 newuidmap 없음).\n- capabilities는 user ns에 상대적이다: 안쪽 root는 CapEff가 전부 켜져도 호스트 소유 자원에는 매핑된 바깥 UID 권한만 갖는다. Docker의 userns-remap·rootless 모드, 커널 5.12의 idmapped mount가 이 원리를 쓴다(이 환경 runc features에서 idmap enabled).\n\n## 5. 실행 예시 ①: unshare로 직접 만들기\n~~~sh\nrunc features | jq -r '.linux.namespaces | join(\" \")'            # → cgroup ipc mount network pid time user uts\nh=$(hostname)\nunshare --uts sh -c 'hostname ct-namespaces-uts; hostname'      # → ct-namespaces-uts\n[ \"$(hostname)\" = \"$h\" ] && echo \"호스트 hostname은 그대로\"       # → 호스트 hostname은 그대로\nunshare --pid --fork --mount-proc sh -c 'echo \"새 PID ns의 \\$\\$ = $$\"; ps -e --no-headers | wc -l'\n# → 새 PID ns의 $$ = 1\n# → 3\na=$(readlink /proc/self/ns/net); b=$(unshare --net readlink /proc/self/ns/net)\n[ \"$a\" != \"$b\" ] && echo \"unshare --net: net inode가 달라짐\"    # → unshare --net: net inode가 달라짐\nunshare --net sh -c 'tail -n +3 /proc/net/dev | cut -d: -f1 | tr -d \" \"'   # → lo\nu1=$(cut -d. -f1 /proc/uptime); u2=$(unshare --time --boottime 86400 cut -d. -f1 /proc/uptime)\n[ $((u2 - u1)) -ge 86399 ] && echo \"time ns: boottime 오프셋 +1일 적용\"   # → time ns: boottime 오프셋 +1일 적용\nsetpriv --reuid=65534 --regid=65534 --clear-groups unshare --user --map-root-user sh -c '\n  echo \"안쪽 uid=$(id -u)\"; awk \"{print \\\"uid_map:\\\", \\$1, \\$2, \\$3}\" /proc/self/uid_map\n  touch /etc/ct-namespaces-x 2>/dev/null || echo \"안쪽 root여도 호스트 /etc 쓰기 거부\"'\n# → 안쪽 uid=0\n# → uid_map: 0 65534 1\n# → 안쪽 root여도 호스트 /etc 쓰기 거부\n~~~\n- --mount-proc은 새 mnt ns에서 /proc을 다시 마운트해 ps가 새 PID 공간을 읽게 한다(sh·ps·wc 3개만 보임). 새 net ns에는 down 상태의 lo만 있다.\n\n## 6. Docker의 기본값과 공유 옵션\n| 옵션 | 효과 | 위험·용도 |\n|---|---|---|\n| (기본) | mnt·uts·ipc·pid·net 분리, time 분리(29.5.0+), cgroup은 v1 host·v2 private, user는 공유 | userns-remap 없으면 안쪽 root = 호스트 UID 0 |\n| --pid=host | 호스트 PID 공간 | 호스트 프로세스 조회·kill, 모니터링 에이전트 |\n| --net=host | 호스트 네트워크 스택 | 포트 충돌, NetworkPolicy 무력화 |\n| --ipc=host / shareable | 공유 메모리 공유 | 데이터 노출 |\n| --uts=host | 호스트 hostname | 변경이 호스트에 반영 |\n| --net=container:<이름> | 다른 컨테이너 net ns 합류 | 사이드카, 쿠버네티스 Pod의 원형 |\n| --cgroupns=private / --userns=host | cgroup ns 분리 / remap 해제 | /proc/self/cgroup 은닉 / 특정 기능 호환 |\n\n## 7. 실행 예시 ②: 컨테이너와 호스트의 inode 비교\n~~~sh\ncmp_ns() { for t in cgroup ipc mnt net pid time user uts; do\n  if [ \"$(readlink /proc/$1/ns/$t)\" = \"$(readlink /proc/self/ns/$t)\" ]; then printf '%s=공유 ' $t; else printf '%s=분리 ' $t; fi; done; echo; }\ndocker run -d --name \"$TID-a\" busybox sleep 300 >/dev/null\na=$(docker inspect -f '{{.State.Pid}}' \"$TID-a\"); cmp_ns \"$a\"\n# → cgroup=공유 ipc=분리 mnt=분리 net=분리 pid=분리 time=분리 user=공유 uts=분리\ndocker run -d --name \"$TID-b\" --net=host --pid=host --ipc=host --uts=host busybox sleep 300 >/dev/null\ncmp_ns \"$(docker inspect -f '{{.State.Pid}}' \"$TID-b\")\"\n# → cgroup=공유 ipc=공유 mnt=분리 net=공유 pid=공유 time=분리 user=공유 uts=공유\ndocker run -d --name \"$TID-c\" --net=container:\"$TID-a\" --cgroupns=private busybox sleep 300 >/dev/null\nc=$(docker inspect -f '{{.State.Pid}}' \"$TID-c\")\n[ \"$(readlink /proc/$c/ns/net)\" = \"$(readlink /proc/$a/ns/net)\" ] && echo \"c와 a는 같은 net ns\"   # → c와 a는 같은 net ns\ncmp_ns \"$c\"\n# → cgroup=분리 ipc=분리 mnt=분리 net=분리 pid=분리 time=분리 user=공유 uts=분리\n~~~\n\n## 8. 실행 예시 ③: nsenter와 docker exec는 setns\n~~~sh\ndocker run -d --name \"$TID-x\" --hostname \"$TID-h\" busybox sleep 300 >/dev/null\np=$(docker inspect -f '{{.State.Pid}}' \"$TID-x\")\ngrep NSpid /proc/$p/status | awk '{print \"NSpid 단계:\", NF-1, \"/ 안쪽 PID:\", $NF}'   # → NSpid 단계: 2 / 안쪽 PID: 1\nnsenter -t \"$p\" --uts hostname                                                      # → ct-namespaces-h\nnsenter -t \"$p\" --net cat /proc/net/dev | tail -n +3 | cut -d: -f1 | tr -d ' ' | sort | tr '\\n' ' '; echo   # → eth0 lo\nnsenter -t \"$p\" --pid --mount ps -o pid,comm | awk 'NR==2{print $1, $2}'            # → 1 sleep\n[ \"$(docker exec \"$TID-x\" readlink /proc/self/ns/pid)\" = \"$(readlink /proc/$p/ns/pid)\" ] && echo \"docker exec = 같은 pid ns에 setns\"   # → docker exec = 같은 pid ns에 setns\ndocker exec \"$TID-x\" awk '{printf \"%s %s \", $1, $2}' /proc/self/timens_offsets; echo   # → monotonic 0 boottime 0\n~~~\n- nsenter는 이미지에 디버그 도구가 없을 때 호스트 도구로 컨테이너의 net ns만 들어가 보는 표준 기법이다(--net만 들어가면 호스트 파일시스템의 도구를 그대로 씀).\n\n## 9. 실무 연결·최신 동향\n- 쿠버네티스 Pod는 pause 컨테이너가 net·ipc ns를 잡고 앱 컨테이너가 합류하는 --net=container: 패턴이며, shareProcessNamespace·hostNetwork·hostPID가 위 옵션에 대응한다. kubectl debug의 임시 컨테이너도 setns 원리다(PSS로 host* 차단은 정보보안 노트).\n- Engine 29.5.0은 지원 커널에서 컨테이너에 private time ns를 기본 적용하고 \"time-namespaces\" 기능 플래그로 끌 수 있게 했다. 오프셋이 0이므로 시계는 같지만, CRIU 체크포인트·마이그레이션 시 monotonic 시계 연속성을 줄 수 있는 기반이다.\n- 장애 사례: --pid=host 모니터링 컨테이너에서 실수로 호스트 프로세스 kill, --net=host 서비스 간 포트 충돌, PID 1이 SIGTERM을 무시해 배포마다 10초(쿠버네티스는 terminationGracePeriodSeconds 30초) 지연.\n\n> 기술사 포인트: 8종 표(플래그·격리 대상·커널 버전) + clone·unshare·setns 구분 + \"user ns의 capabilities는 상대적\"을 반드시 쓰고, 네임스페이스는 가시성만 격리하므로 cgroups·seccomp와 결합해야 한다는 한계로 맺는다.",
 "sum": "네임스페이스는 mnt·uts·ipc·pid·net·user·cgroup·time 8종의 전역 자원을 프로세스 그룹별로 분리해 \"보이는 범위\"를 격리하며, clone·unshare로 만들고 setns(docker exec·nsenter)로 합류한다. PID 1은 신호·고아 처리 책임이 있고, user ns의 root 권한은 소유 자원에만 유효하다. Docker는 기본으로 5종(+29.5.0부터 time)을 분리하고 --pid/--net=host, --net=container: 같은 공유 옵션은 격리를 의도적으로 해제한다.",
 "essay": {
  "q": "리눅스 네임스페이스에 대하여 가. 종류별 격리 대상과 관련 시스템 콜 나. PID 네임스페이스와 user 네임스페이스의 동작 특성 다. 컨테이너 런타임의 네임스페이스 공유 옵션과 보안상 위험을 설명하시오.",
  "intro": "컨테이너 격리의 첫 축인 네임스페이스는 커널 전역 자원의 \"보이는 범위\"를 프로세스 그룹마다 분리하는 커널 기능이다.",
  "body": [
   "8종 표(플래그·격리 대상·도입 커널)와 nsfs inode, /proc/<pid>/ns 링크",
   "clone·unshare·setns 비교, pid_for_children, 수명과 bind mount",
   "PID 1의 신호·고아 처리와 --init, user ns uid_map 규칙과 capabilities의 상대성(rootless·userns-remap)",
   "Docker 기본값과 공유 옵션(--pid/--net/--ipc=host, container:) 위험, 쿠버네티스 Pod·hostNetwork 연결"
  ],
  "concl": "네임스페이스는 가시성만 격리하므로 cgroups·seccomp·user ns를 결합한 다층 방어로 설계하고, host 공유 옵션은 정책으로 예외 승인하는 것이 바람직하다.",
  "kw": [
   "CLONE_NEWPID",
   "unshare",
   "setns",
   "nsenter",
   "PID 1",
   "uid_map",
   "user 네임스페이스",
   "--net=host",
   "time 네임스페이스"
  ]
 },
 "rel": [
  "ct-cgroups",
  "ct-diy-container",
  "op-rootless"
 ]
}
);
