/* Docker 코넬 노트 데이터 (ct4) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "ct-containerd",
 "s": "ct",
 "area": "Docker 엔진 구조",
 "title": "containerd 아키텍처",
 "kw": [
  "containerd",
  "content store",
  "snapshotter",
  "shim v2",
  "containerd 네임스페이스(moby·k8s.io)",
  "CRI 플러그인",
  "ctr·nerdctl·crictl",
  "containerd 이미지 저장소"
 ],
 "cues": [
  [
   "containerd는 무엇이고 Docker·쿠버네티스와 어떤 관계인가?",
   "컨테이너 생명주기(이미지 풀·저장, 스냅숏, 실행·감시)를 관리하는 고수준 런타임(데몬)이다. Docker가 2017년 CNCF에 기증했고 2019-02-28 졸업했다. dockerd는 containerd의 gRPC 클라이언트이고, 쿠버네티스는 kubelet이 containerd의 CRI 플러그인을 통해 쓴다. 실제 프로세스 생성은 shim이 호출하는 runc(OCI 런타임)가 한다."
  ],
  [
   "containerd의 핵심 구성요소 6가지와 역할은?",
   "① content store: 다이제스트로 주소 지정되는 불변 블롭(매니페스트·설정·레이어) 저장 ② snapshotter: 레이어를 풀어 rootfs를 만드는 계층(overlayfs 등, Prepare→Commit) ③ metadata(bolt DB): 이미지·컨테이너·리스 등 객체와 GC 참조 ④ tasks: 실행 중 프로세스(태스크) 관리 ⑤ events: /tasks/start 같은 토픽 발행 ⑥ shim v2: 컨테이너마다 붙는 감시 프로세스(runc 호출·stdio·종료 코드 보관)."
  ],
  [
   "containerd 네임스페이스는 리눅스 네임스페이스와 어떻게 다른가?",
   "격리가 아니라 관리용 이름 공간이다. 같은 containerd를 여러 클라이언트가 나눠 쓰도록 이미지·컨테이너·스냅숏 메타데이터를 나눈다. Docker는 moby, 쿠버네티스 CRI는 k8s.io를 쓴다. 그래서 ctr images ls(기본 default)에 Docker 이미지가 안 보이고 -n moby를 줘야 보인다."
  ],
  [
   "shim(containerd-shim-runc-v2)이 왜 필요한가?",
   "① runc는 컨테이너를 만들고 바로 종료하므로 누군가 부모로 남아 종료 코드·stdio를 잡아야 한다 ② shim이 그 부모가 되고 containerd와는 ttrpc로 통신 ③ shim은 containerd에서 분리(재부모화)되어 있어 containerd·dockerd를 재시작해도 컨테이너가 살아 있다(live-restore의 기반) ④ shim v2 API로 runc 외 런타임(gVisor·Kata 등)을 끼울 수 있다."
  ],
  [
   "ctr·nerdctl·crictl을 비교하라.",
   "ctr: containerd 동봉 디버그용 CLI, 저수준 API 그대로, 사용자 친화성 낮음. nerdctl: containerd 하위 프로젝트, Docker 호환 CLI(compose·rootless·지연 로딩 지원). crictl: cri-tools(쿠버네티스 SIG)의 CRI 디버깅 도구, 어떤 CRI 런타임(containerd·CRI-O)이든 파드·컨테이너 단위로 본다. Docker 내장 containerd는 CRI 플러그인이 꺼져 있어 crictl로는 못 본다."
  ],
  [
   "Docker 29의 containerd 이미지 저장소 기본화는 무엇을 바꾸는가?",
   "29.0.0부터 새 설치는 이미지 저장을 dockerd 자체 graphdriver가 아니라 containerd content store·snapshotter가 맡는다(docker info의 driver-type io.containerd.snapshotter.v1). 결과: 이미지 ID가 매니페스트 인덱스 다이제스트가 되고, 멀티 플랫폼 인덱스·증명(attestation)을 원형대로 보존하며, Wasm 등 shim 연동과 지연 로딩 snapshotter 활용이 쉬워진다. 기존 설치는 마이그레이션 판단이 필요하다."
  ]
 ],
 "notes": "## 1. 개념\n- **containerd**: 이미지 전송·저장, 스냅숏(rootfs) 준비, 컨테이너 실행·감시를 담당하는 **고수준 컨테이너 런타임**. 저수준 런타임(runc)을 직접 부르지 않고 **shim**을 통해 부른다.\n- 계보: Docker 엔진에서 분리(2016) → CNCF 기증(2017) → **CNCF 졸업 2019-02-28**. 현재 dockerd·kubelet(CRI)·nerdctl·BuildKit 등 여러 클라이언트의 공통 기반.\n- 이 환경: Docker 29.10.2가 띄운 **containerd v2.4.3**(소켓 /var/run/docker/containerd/containerd.sock). 설정에서 CRI 플러그인은 꺼져 있다(disabled_plugins에 io.containerd.grpc.v1.cri).\n\n## 2. 구성과 원리\n~~~text\n클라이언트(dockerd · kubelet/CRI · nerdctl · ctr)\n        │ gRPC (네임스페이스 헤더: moby / k8s.io / default)\n        ▼\ncontainerd ─ metadata(bolt) ─ GC(리스·gc.ref 라벨)\n  ├ content store : sha256 주소의 불변 블롭(인덱스·매니페스트·config·레이어)\n  ├ snapshotter   : overlayfs 등. Prepare(쓰기 가능) → Commit(읽기 전용)\n  ├ images/containers : 이름 → 디스크립터, 컨테이너 = 메타데이터(스펙·런타임)\n  ├ tasks · events : 실행 프로세스 관리, /tasks/start 등 토픽 발행\n  └ runtime v2 ──ttrpc──▶ containerd-shim-runc-v2 ──▶ runc create/start ──▶ 컨테이너 PID 1\n~~~\n- **컨테이너와 태스크의 구분**: 컨테이너는 메타데이터(OCI 스펙·이미지·런타임 이름)일 뿐이고, 실행 중인 프로세스가 **태스크**다. 그래서 ctr containers ls와 ctr tasks ls가 따로 있다.\n- **스냅숏 체인**: 이미지 레이어마다 Commit된 스냅숏이 쌓이고, Docker는 그 위에 **<컨테이너ID>-init**(hosts·resolv.conf 자리 등)을 Commit한 뒤 **<컨테이너ID>** 활성(Active) 스냅숏을 만든다. 이것이 overlay의 upperdir이 된다(상세는 ct-overlayfs).\n- **GC 모델**: 참조 카운트가 아니라 라벨 기반 도달성. 인덱스 블롭의 containerd.io/gc.ref.content.m.N 라벨이 하위 매니페스트를 붙잡고, 작업 중인 객체는 **리스(lease)**로 보호한다.\n- **shim v2**: 컨테이너마다 하나. runc가 끝난 뒤에도 부모로 남아 종료 코드와 stdio FIFO를 보관하고, containerd와 분리되어(부모 = PID 1) 데몬 재시작에 견딘다.\n\n| 도구 | 소속 | 대상 API | 용도 | Docker 내장 containerd에서 |\n|---|---|---|---|---|\n| ctr | containerd 동봉 | containerd gRPC 원형 | 디버깅·저수준 확인 | -n moby로 조회 가능 |\n| nerdctl | containerd 하위 프로젝트 | containerd 클라이언트 | Docker 호환 CLI(compose·rootless) | 가능하나 네임스페이스 주의 |\n| crictl | 쿠버네티스 cri-tools | CRI(gRPC) | 노드 장애 분석(파드·컨테이너) | 불가(CRI 꺼짐) |\n| docker | Docker | Docker Engine API | 사용자 워크플로 | dockerd 경유 |\n\n## 3. 실행: Docker 컨테이너를 containerd 쪽에서 보기\ndocker run으로 만든 컨테이너가 containerd의 moby 네임스페이스에 **같은 ID**로 생기는지, 이미지 ID가 인덱스 다이제스트와 같은지(containerd 이미지 저장소), 스냅숏 체인과 GC 라벨을 읽기 전용 명령으로 확인한다.\n\n~~~sh\nS=/var/run/docker/containerd/containerd.sock\nC=\"ctr -a $S -n moby\"                        # Docker 객체는 moby 네임스페이스\nctr -a $S version 2>/dev/null | awk '/Version:/{print $2}' | sort -u     # → v2.4.3\nctr -a $S namespaces ls -q 2>/dev/null | grep -qx moby && echo \"moby 네임스페이스 있음\"   # → moby 네임스페이스 있음\ndocker run -d --name $TID-web busybox sleep 300 >/dev/null\nid=$(docker inspect -f '{{.Id}}' $TID-web)\n$C containers ls -q 2>/dev/null | grep -qx \"$id\" && echo \"컨테이너 ID 동일\"     # → 컨테이너 ID 동일\n$C tasks ls 2>/dev/null | awk -v id=\"$id\" '$1==id{print $3}'                   # → RUNNING\ntpid=$($C tasks ls 2>/dev/null | awk -v id=\"$id\" '$1==id{print $2}')\n[ \"$tpid\" = \"$(docker inspect -f '{{.State.Pid}}' $TID-web)\" ] && echo \"태스크 PID = State.Pid\"   # → 태스크 PID = State.Pid\n$C containers info \"$id\" 2>/dev/null | jq -r '.Runtime.Name'                    # → io.containerd.runc.v2\n# 이미지: docker 이미지 ID = containerd 이미지의 인덱스 다이제스트\nread -r mt dg < <($C images ls 2>/dev/null | awk '$1==\"docker.io/library/busybox:latest\"{print $2, $3}')\necho \"$mt\"                                                                      # → application/vnd.oci.image.index.v1+json\n[ \"$dg\" = \"$(docker image inspect -f '{{.Id}}' busybox)\" ] && echo \"이미지 ID = 인덱스 다이제스트\"   # → 이미지 ID = 인덱스 다이제스트\n# 스냅숏 체인: <id>(Active) → <id>-init(Committed) → 이미지 레이어\n$C snapshots ls 2>/dev/null | awk -v id=\"$id\" '$1==id{print $3, ($2==id\"-init\" ? \"부모=init\" : \"?\")}'   # → Active 부모=init\n$C snapshots ls 2>/dev/null | awk -v k=\"$id-init\" '$1==k{print $3}'                # → Committed\n# GC: 인덱스 블롭의 gc.ref 라벨 수 = 인덱스가 가리키는 매니페스트 수\nnl=$($C content ls 2>/dev/null | awk -F'\\t' -v d=\"$dg\" '$1==d{print $NF}' | tr ',' '\\n' | grep -c 'gc.ref.content.m.')\nnm=$($C content get \"$dg\" 2>/dev/null | jq '.manifests | length')\n[ \"$nl\" = \"$nm\" ] && echo \"gc.ref 라벨 수 = manifests 수\"                          # → gc.ref 라벨 수 = manifests 수\ndocker rm -f $TID-web >/dev/null\n~~~\n\ncontainerd 이벤트 스트림을 들으면서 컨테이너 하나를 만들고 지우면, Docker 명령 하나가 containerd 안에서 어떤 단계로 쪼개지는지 보인다.\n\n~~~sh\nS=/var/run/docker/containerd/containerd.sock\nctr -a $S events > ev.txt 2>/dev/null & EP=$!\nsleep 1\nid=$(docker run -d --name $TID-ev busybox true)\ndocker wait $TID-ev >/dev/null\nfor i in $(seq 50); do ctr -a $S -n moby tasks ls -q 2>/dev/null | grep -qx \"$id\" || break; sleep 0.1; done   # 태스크 정리 대기\ndocker rm $TID-ev >/dev/null\nsleep 1; kill $EP; wait $EP 2>/dev/null || true\ngrep \"$id\" ev.txt | awk '{print $6}' | tr '\\n' ' '; echo\n# → /snapshot/prepare /snapshot/commit /snapshot/prepare /containers/create /tasks/create /tasks/start /tasks/exit /tasks/delete /containers/delete /snapshot/remove /snapshot/remove\n~~~\n- 앞의 prepare→commit은 -init 스냅숏, 다음 prepare가 쓰기 가능한 활성 스냅숏이다. 컨테이너 생성(메타데이터)과 태스크 생성(shim·runc 기동)이 분리된 것이 보인다.\n\n## 4. containerd 2.x와 Docker 29\n- **containerd 2.0(2024-11-05, LTS)**: runtime v1 shim(io.containerd.runc.v1) 제거, AUFS snapshotter 제거, Docker Schema 1 이미지 풀 기본 비활성, CRI v1alpha2 제거, NRI·CDI 기본 활성, transfer 서비스·sandbox 서비스 안정화.\n- 지원 주기(containerd.io/releases 기준): 2.3이 LTS(2026-04-30 ~ 2028-04-30), 2.4는 Active(2026-09-16 ~ 2027-05-16). **cgroup v1 지원은 2.2에서 지원 중단 예고, 2029년 5월 제거 예정** — 이 환경의 ctr 경고 문구와 일치.\n- **Docker 29.0.0(2025-11-10)**: 새 설치는 containerd 이미지 저장소가 기본(docker info: Storage Driver overlayfs, driver-type io.containerd.snapshotter.v1). 의미: ① 이미지 ID = 인덱스 다이제스트 ② 멀티 플랫폼 인덱스·attestation을 원형 보존 ③ snapshotter 교체(지연 로딩 등)와 shim 연동 경로 통일 ④ docker와 nerdctl이 같은 저장소를 볼 수 있음.\n\n(이 환경에서는 실행하지 않음: nerdctl·crictl 바이너리가 없고 Docker 내장 containerd는 CRI가 꺼져 있음)\n~~~sh-norun\nnerdctl --namespace moby ps -a          # Docker가 만든 컨테이너를 nerdctl로 보기\ncrictl --runtime-endpoint unix:///run/containerd/containerd.sock pods   # 쿠버네티스 노드\nctr -n k8s.io images ls                 # kubelet이 받은 이미지\n~~~\n\n## 5. 실무 연결·최신 동향\n- 쿠버네티스 노드 장애 분석: docker가 없는 노드에서는 crictl(파드 관점) → ctr -n k8s.io(저수준) 순으로 내려간다. \"ctr images ls에 이미지가 없다\"는 대개 네임스페이스를 안 준 실수.\n- containerd가 죽어도 shim과 컨테이너는 살아 있다. 반대로 shim이 비정상 종료하면 종료 코드를 잃고 컨테이너가 고아가 된다 — 노드 PID·메모리 압박 때 shim 수(컨테이너당 1개)도 자원 계획에 넣는다.\n- 플랫폼 팀 관점: 이미지 캐시를 docker와 쿠버네티스가 공유하지 않는다(moby와 k8s.io 분리). 노드 사전 풀(pre-pull) 자동화는 대상 네임스페이스를 명시해야 한다.\n\n> 기술사 포인트: \"containerd = 고수준 런타임, runc = 저수준 런타임, shim = 둘을 분리해 데몬 재시작 내성을 주는 장치\" 3단 구조를 그림으로 먼저 제시하고, content store·snapshotter·metadata·tasks를 표로 정리한 뒤 Docker 29 이미지 저장소 통합의 의미(인덱스 보존·생태계 통일)로 견해를 맺는다.",
 "sum": "containerd는 content store·snapshotter·metadata·tasks·events와 컨테이너별 shim v2로 이루어진 고수준 런타임이며, dockerd(moby 네임스페이스)와 kubelet CRI(k8s.io)가 공통으로 쓴다. Docker 29부터 새 설치의 이미지 저장도 containerd가 맡아 이미지 ID가 인덱스 다이제스트가 되었다. shim이 containerd에서 분리되어 데몬 재시작에도 컨테이너가 유지된다.",
 "essay": {
  "q": "containerd에 대하여 가. 아키텍처 구성요소와 컨테이너 생성 흐름 나. containerd 네임스페이스와 CRI 플러그인을 통한 Docker·쿠버네티스 공존 다. Docker 29의 containerd 이미지 저장소 통합이 운영에 주는 의미를 설명하시오.",
  "intro": "컨테이너 런타임은 고수준(containerd)과 저수준(runc)으로 분리되었고, containerd는 Docker와 쿠버네티스가 공유하는 사실상 표준 런타임이다.",
  "body": [
   "구성요소: content store(다이제스트 주소 블롭)·snapshotter(Prepare/Commit)·metadata(bolt, gc.ref 라벨·리스)·tasks·events·runtime v2 shim",
   "생성 흐름: 스냅숏 prepare/commit → containers/create(메타데이터) → tasks/create(shim·runc create) → tasks/start → exit·delete, 컨테이너와 태스크 분리",
   "공존: 네임스페이스 moby·k8s.io로 메타데이터 분리, CRI 플러그인은 kubelet용(Docker 내장 containerd는 꺼짐), 도구 ctr·nerdctl·crictl 비교",
   "Docker 29: 새 설치 기본 containerd 이미지 저장소, 이미지 ID=인덱스 다이제스트, 멀티 플랫폼·attestation 보존, containerd 2.x 변화(shim v1·AUFS 제거, cgroup v1 2029년 5월 제거 예정)"
  ],
  "concl": "런타임 계층이 표준화될수록 플랫폼 팀은 도구가 아니라 계층(이미지 저장·스냅숏·태스크)을 기준으로 장애를 추적해야 하며, cgroup v2·containerd LTS 기준의 노드 표준을 지금 정해 두는 것이 바람직하다.",
  "kw": [
   "content store",
   "snapshotter",
   "shim v2",
   "moby",
   "k8s.io",
   "CRI",
   "태스크",
   "인덱스 다이제스트",
   "CNCF"
  ]
 },
 "rel": [
  "ct-docker-arch",
  "ct-oci-runtime-spec",
  "ct-overlayfs"
 ]
},
{
 "id": "ct-docker-arch",
 "s": "ct",
 "area": "Docker 엔진 구조",
 "title": "Docker 엔진 아키텍처와 API",
 "kw": [
  "dockerd",
  "Docker Engine API",
  "docker.sock",
  "API 버전 협상",
  "docker context",
  "daemon.json",
  "libnetwork",
  "BuildKit"
 ],
 "cues": [
  [
   "Docker 엔진의 클라이언트-서버 구조를 계층별로 나열하라.",
   "docker CLI → (Unix 소켓/TCP/SSH 위의 HTTP REST) Docker Engine API → dockerd(이미지·네트워크·볼륨·빌드 관리) → (gRPC) containerd → (ttrpc) containerd-shim-runc-v2 → runc → 컨테이너 PID 1. CLI는 얇은 클라이언트이고, 상태와 권한은 모두 dockerd 쪽에 있다."
  ],
  [
   "Docker Engine API의 버전 협상은 어떻게 동작하는가?",
   "① 경로에 /v1.57/처럼 버전을 붙여 호출, 버전 없는 경로는 서버 최신 버전으로 처리 ② CLI는 /_ping 응답 헤더 Api-Version을 보고 자기와 서버 중 낮은 버전으로 낮춰 호출 ③ 서버의 MinAPIVersion보다 낮으면 400 \"too old\", 최대보다 높으면 400 \"too new\" ④ DOCKER_API_VERSION 환경 변수로 고정 가능. 이 환경은 API 1.57, 최소 1.40."
  ],
  [
   "dockerd 내부의 주요 구성요소는?",
   "① API 서버(라우터) ② 이미지 서비스(Docker 29 새 설치는 containerd 이미지 저장소) ③ libnetwork(브리지·overlay 드라이버, IPAM, 내장 DNS, iptables/nftables 규칙) ④ 볼륨 관리자(local·플러그인) ⑤ 내장 BuildKit(빌더) ⑥ 로깅 드라이버 ⑦ containerd 클라이언트와 이벤트 처리 ⑧ Swarm(SwarmKit). 설정은 /etc/docker/daemon.json과 플래그."
  ],
  [
   "docker.sock을 컨테이너에 마운트하면 왜 위험한가?",
   "Engine API에는 인가 계층이 없어 소켓에 쓸 수 있으면 dockerd(root)에 모든 요청을 할 수 있다. --privileged, 호스트 / bind mount, --pid=host 컨테이너를 만들어 호스트 root를 얻을 수 있으므로 docker 그룹 = root와 같다. 대응: 소켓 미노출, 필요 시 읽기 전용 프록시(허용 엔드포인트 제한), rootless, 인가 플러그인, TCP 노출 시 mTLS 필수."
  ],
  [
   "docker context는 무엇이고 DOCKER_HOST와 어떻게 다른가?",
   "docker context는 엔드포인트(unix 소켓·tcp+TLS·ssh://user@host)와 인증 정보를 이름으로 저장해 docker context use 또는 --context로 전환하는 기능이다. DOCKER_HOST는 일회성 환경 변수이며 설정되면 현재 context보다 우선한다. ssh 엔드포인트는 원격에서 docker system dial-stdio로 소켓에 붙어 TCP 포트를 열 필요가 없다."
  ],
  [
   "docker run 한 번이 커널까지 가는 단계를 추적하라.",
   "① CLI가 POST /containers/create(이미지 없으면 404 후 풀) ② dockerd가 OCI 스펙 생성·스냅숏 준비·네트워크 샌드박스 할당 ③ POST /containers/{id}/start → containerd containers/create, tasks/create ④ shim 기동 → runc create(clone으로 네임스페이스, cgroup 배치, pivot_root, seccomp·capability 적용) ⑤ runc start로 사용자 프로세스 exec ⑥ 이벤트 create→start, 종료 시 die→destroy."
  ]
 ],
 "notes": "## 1. 개념\n- Docker 엔진은 **클라이언트-서버 구조**다. docker CLI는 HTTP 클라이언트일 뿐이고, 모든 상태·권한은 **dockerd**가 갖는다. dockerd는 다시 실행을 **containerd**에 위임한다.\n- 인터페이스는 **Docker Engine API**(REST, JSON). 기본 전송로는 Unix 소켓 /var/run/docker.sock, 그 밖에 tcp(2376 + mTLS 권장)·ssh.\n- 이 환경: Engine 29.10.2, API 1.57(최소 1.40), containerd v2.4.3, runc 1.5.3, docker-init 0.19.0(tini).\n\n## 2. 구성과 원리\n~~~text\ndocker CLI ── HTTP(REST) over unix:///var/run/docker.sock / tcp+TLS / ssh\n   │  GET /_ping (Api-Version 헤더) → 버전 협상\n   ▼\ndockerd ─ API 라우터\n   ├ 이미지 서비스(29: containerd 이미지 저장소) ├ 빌더(내장 BuildKit)\n   ├ libnetwork(브리지·overlay, IPAM, 내장 DNS 127.0.0.11, iptables/nftables)\n   ├ 볼륨(local·플러그인) ├ 로깅 드라이버 ├ SwarmKit\n   ▼ gRPC\ncontainerd ─▶ containerd-shim-runc-v2 ─▶ runc ─▶ 컨테이너 PID 1\n~~~\n\n| 단계 | 요청·구성요소 | 하는 일 | 대표 장애 |\n|---|---|---|---|\n| ① 생성 요청 | POST /containers/create | 이름·이미지 확인, 없으면 404 → CLI가 풀 | 이미지 없음, 이름 충돌(409) |\n| ② 스펙 구성 | dockerd | HostConfig → OCI config.json, 스냅숏(-init·rw) 준비 | 잘못된 마운트 경로 |\n| ③ 시작 요청 | POST /containers/{id}/start | 네트워크 샌드박스(veth·IP·DNS) 연결 | 포트 충돌, 서브넷 고갈 |\n| ④ 태스크 생성 | containerd → shim → runc create | 네임스페이스·cgroup·pivot_root·seccomp·capability | 런타임 오류 = 종료 코드 125·126·127 |\n| ⑤ 실행 | runc start | 사용자 프로세스 exec, shim이 부모로 남음 | 앱 오류 |\n| ⑥ 이벤트 | docker events | create → start → die → destroy | — |\n\n- **버전 협상**: 버전 없는 경로는 서버 최신으로 처리, CLI는 /_ping의 Api-Version을 보고 둘 중 낮은 버전을 쓴다. Docker 29.0.0은 최소 API를 1.44로 올렸다가 29.3.0에서 1.40으로 다시 낮췄다(릴리스 노트). 오래된 SDK를 쓰는 CI 도구가 깨지는 지점이다.\n- **daemon.json**: data-root, log-driver·log-opts, default-address-pools, live-restore, userns-remap, features, firewall-backend(29에서 nftables 실험 지원) 등. 플래그와 같은 키를 동시에 주면 데몬이 시작을 거부한다.\n- **docker context**: 엔드포인트를 이름으로 저장(~/.docker/contexts). DOCKER_HOST가 설정되면 context보다 우선한다.\n\n## 3. 실행: API를 직접 호출하기\nCLI 없이 curl로 소켓에 HTTP를 보내 버전 협상 규칙을 확인한다.\n\n~~~sh\nU=\"curl -s --unix-socket /var/run/docker.sock\"\n$U http://localhost/_ping; echo                                        # → OK\n$U -i http://localhost/_ping | tr -d '\\r' | grep -i '^api-version'      # → Api-Version: 1.57\n$U http://localhost/version | jq -r '\"\\(.Version) API \\(.ApiVersion) (최소 \\(.MinAPIVersion))\"'   # → 29.10.2 API 1.57 (최소 1.40)\n$U http://localhost/version | jq -r '[.Components[].Name] | join(\",\")'   # → Engine,containerd,runc,docker-init\nc=$($U -o old.txt -w '%{http_code}' http://localhost/v1.12/version); echo \"$c $(grep -o 'too old' old.txt)\"   # → 400 too old\nc=$($U -o new.txt -w '%{http_code}' http://localhost/v1.99/version); echo \"$c $(grep -o 'too new' new.txt)\"   # → 400 too new\n$U -o /dev/null -w '%{http_code}\\n' http://localhost/v1.44/version      # → 200\nDOCKER_API_VERSION=1.44 docker version --format '{{.Client.APIVersion}} {{.Server.APIVersion}}'   # → 1.44 1.57\n~~~\n\ndocker run이 하는 일을 REST 호출 4개로 나눠 직접 해 보고, 그 결과를 docker events로 확인한다. 로그 응답 앞의 8바이트는 TTY 없는 컨테이너의 **다중화 스트림 헤더**(1바이트 스트림 종류, 4바이트 길이)다.\n\n~~~sh\nU=\"curl -s --unix-socket /var/run/docker.sock\"; B=http://localhost/v1.57\nsince=$(date +%s)\n$U -X POST -H 'Content-Type: application/json' \\\n  -d '{\"Image\":\"busybox\",\"Cmd\":[\"sh\",\"-c\",\"echo hello-from-api; exit 3\"]}' \\\n  \"$B/containers/create?name=$TID-api\" | jq -r 'keys | join(\",\")'         # → Id,Warnings\n$U -o /dev/null -w '%{http_code}\\n' -X POST $B/containers/$TID-api/start   # → 204\n$U -X POST $B/containers/$TID-api/wait | jq -c .                            # → {\"StatusCode\":3}\n$U \"$B/containers/$TID-api/logs?stdout=1\" > log.bin\nhead -c 8 log.bin | od -An -tu1 | tr -s ' '                                 # → \" 1 0 0 0 0 0 0 15\"\ntail -c +9 log.bin                                                          # → hello-from-api\n$U -o /dev/null -w '%{http_code}\\n' -X DELETE $B/containers/$TID-api        # → 204\nsleep 1\ndocker events --since $since --until $(date +%s) --filter container=$TID-api --format '{{.Action}}' | tr '\\n' ' '; echo   # → create start die destroy\n~~~\n\n프로세스 트리로 보면 컨테이너 프로세스의 부모는 dockerd도 containerd도 아닌 **shim**이고, shim은 PID 1에 재부모화되어 있다. 원격 엔진 전환은 context로 한다.\n\n~~~sh\ndocker run -d --name $TID-tree busybox sleep 300 >/dev/null\nppid(){ awk '/^PPid:/{print $2}' /proc/$1/status; }\npid=$(docker inspect -f '{{.State.Pid}}' $TID-tree); shim=$(ppid $pid)\necho \"$(cat /proc/$pid/comm) ← $(cat /proc/$shim/comm)\"                    # → sleep ← containerd-shim\ntr '\\0' '\\n' < /proc/$shim/cmdline | grep -A1 -x -- '-namespace' | tail -1   # → moby\n[ \"$(ppid $shim)\" = 1 ] && [ \"$(ppid $shim)\" != \"$(pgrep -x containerd)\" ] && echo \"shim 부모 = PID 1\"   # → shim 부모 = PID 1\n[ \"$(ppid $(pgrep -x containerd))\" = \"$(pgrep -x dockerd)\" ] && echo \"containerd 부모 = dockerd\"     # → containerd 부모 = dockerd\ndocker rm -f $TID-tree >/dev/null\ntrap 'docker context rm -f $TID-ctx >/dev/null 2>&1 || true' EXIT\ndocker context create $TID-ctx --docker host=unix:///var/run/docker.sock >/dev/null 2>&1\ndocker --context $TID-ctx version --format '{{.Server.Version}}'          # → 29.10.2\n~~~\n- 이 호스트의 dockerd는 자기 containerd를 직접 띄운 **관리형 containerd** 구성이다. 배포판 패키지 설치는 보통 systemd의 containerd.service를 따로 띄우고 dockerd가 /run/containerd/containerd.sock에 붙는다.\n\n(이 환경에서는 실행하지 않음: 원격 호스트가 없음)\n~~~sh-norun\ndocker context create prod --docker host=ssh://deploy@prod-host   # 원격에서 docker system dial-stdio로 소켓에 연결\ndocker --context prod ps\n~~~\n\n## 4. 소켓 노출의 보안 의미\n- Engine API에는 사용자별 인가가 없다. 소켓 쓰기 권한 = **dockerd(root)에 대한 전권**. docker 그룹 가입은 사실상 root 부여다.\n- 공격 경로: 소켓이 마운트된 컨테이너 → POST /containers/create로 Privileged·Binds[\"/:/host\"] 컨테이너 생성 → 호스트 장악(상세는 op-escape).\n- 대응: ① 소켓을 컨테이너에 마운트하지 않기 ② 꼭 필요하면 허용 엔드포인트만 통과시키는 프록시(읽기 전용) ③ tcp 노출 시 mTLS(tlsverify) 필수, 2375 평문 금지 ④ rootless 모드(op-rootless) ⑤ 인가 플러그인(authz)과 감사 로그.\n\n## 5. 실무 연결·최신 동향\n- 쿠버네티스 1.24에서 dockershim이 제거되어 kubelet은 dockerd를 거치지 않고 containerd(CRI)를 직접 쓴다. Docker 엔진은 개발·CI·단일 호스트용, 노드는 containerd라는 분업이 정착했다.\n- CI에서 Docker-in-Docker 대신 소켓 마운트(DooD)를 쓰면 빌드 잡이 호스트 root를 얻는다. 원격 BuildKit·rootless 빌더로 분리하는 것이 플랫폼 팀 표준이다.\n- Docker 29: containerd 이미지 저장소 기본(새 설치), Docker Content Trust 제거, nftables 방화벽 백엔드 실험 지원, cgroup v1 지원 중단 예고(최소 2029년 5월까지 지원).\n\n> 기술사 포인트: 구조도(CLI → REST → dockerd → containerd → shim → runc)와 단계 추적표를 함께 제시하고, \"API는 인가가 없으므로 소켓 = root\"라는 보안 함의와 버전 협상(최소·최대 API)의 운영 영향을 견해로 연결한다.",
 "sum": "Docker 엔진은 CLI가 Unix 소켓·TCP·SSH 위의 REST API로 dockerd에 요청하고, dockerd가 containerd → shim → runc로 실행을 위임하는 계층 구조다. API는 경로의 버전과 /_ping 헤더로 협상되며(이 환경 1.57, 최소 1.40) 인가 계층이 없어 docker.sock 접근은 곧 root 권한이다. 컨테이너 프로세스의 부모는 PID 1에 재부모화된 shim이다.",
 "essay": {
  "q": "Docker 엔진 아키텍처에 대하여 가. 클라이언트-서버 구조와 dockerd 구성요소 나. docker run 요청이 커널에 이르는 단계 다. Docker 소켓 노출의 보안 위협과 대응을 설명하시오.",
  "intro": "Docker는 얇은 CLI와 특권 데몬(dockerd), 그리고 표준 런타임(containerd·runc)으로 계층화된 클라이언트-서버 시스템이다.",
  "body": [
   "구조: CLI → Engine API(REST, docker.sock·tcp+TLS·ssh, 버전 협상 /_ping·MinAPIVersion) → dockerd(이미지·libnetwork·볼륨·BuildKit·로깅) → containerd → shim → runc",
   "단계 추적: create(404·409) → OCI 스펙·스냅숏 → start(네트워크 샌드박스) → tasks/create(runc: 네임스페이스·cgroup·pivot_root·seccomp) → exec → events",
   "보안: API 무인가 → 소켓 쓰기 = root, privileged·호스트 bind mount로 탈출, docker 그룹 위험",
   "대응: 소켓 미노출·읽기 전용 프록시·mTLS·rootless·authz 플러그인·감사, docker context로 SSH 원격 관리"
  ],
  "concl": "데몬 중심 구조의 편의와 특권 집중은 동전의 양면이므로, 개발·CI에서는 소켓 접근을 최소화하고 운영 노드는 containerd 직접 사용과 rootless 빌드로 특권 경계를 줄이는 것이 바람직하다.",
  "kw": [
   "dockerd",
   "Engine API",
   "docker.sock",
   "버전 협상",
   "containerd",
   "shim",
   "runc",
   "mTLS",
   "rootless"
  ]
 },
 "rel": [
  "ct-containerd",
  "ct-lifecycle",
  "op-escape"
 ]
},
{
 "id": "ct-lifecycle",
 "s": "ct",
 "area": "Docker 엔진 구조",
 "title": "컨테이너 생명주기·신호·PID 1 문제",
 "kw": [
  "상태 전이(created·running·paused·exited)",
  "docker stop vs kill",
  "SIGTERM 유예",
  "종료 코드 128+n",
  "PID 1",
  "좀비 프로세스",
  "--init(tini)",
  "exec 형식"
 ],
 "cues": [
  [
   "Docker 컨테이너의 상태와 전이를 나열하라.",
   "created(create 후, 프로세스 없음) → running(start) ⇄ paused(pause/unpause, freezer cgroup) → exited(프로세스 종료 또는 stop/kill) → removing → 삭제. restarting은 재시작 정책으로 다시 뜨는 중, dead는 삭제 실패 등으로 정리되지 못한 상태. exited에서 start로 다시 running이 가능하다."
  ],
  [
   "docker stop과 docker kill의 차이는?",
   "stop: STOPSIGNAL(기본 SIGTERM)을 보내고 유예 시간(기본 10초, -t 또는 --stop-timeout) 안에 안 끝나면 SIGKILL. kill: 기본 SIGKILL 즉시(또는 -s로 지정한 신호). 정상 종료(연결 드레인·버퍼 플러시)는 stop으로만 기회가 생기며, 유예 초과는 종료 코드 137로 드러난다."
  ],
  [
   "종료 코드 0·1·125·126·127·137·139·143을 해석하라.",
   "0 정상, 1 앱 오류, 125 docker 자체 오류(잘못된 옵션 등), 126 명령은 있으나 실행 불가(권한·실행 파일 아님), 127 명령 없음(PATH·오타), 137 = 128+9 SIGKILL(유예 초과 stop, docker kill, OOM — OOMKilled 필드로 구분), 139 = 128+11 SIGSEGV, 143 = 128+15 SIGTERM으로 종료."
  ],
  [
   "PID 1이 특수한 이유 두 가지는?",
   "① 신호: PID 네임스페이스의 init에는 커널이 기본 동작(종료)을 적용하지 않으므로, 처리기를 등록하지 않은 신호(SIGTERM 등)는 무시된다(SIGKILL·SIGSTOP은 부모 네임스페이스에서 오면 예외) ② 좀비 수거: 고아 프로세스가 PID 1로 재부모화되므로 PID 1이 wait()하지 않으면 좀비가 쌓여 PID 고갈(pids 제한)로 이어진다."
  ],
  [
   "셸 형식 CMD와 exec 형식 CMD는 종료 동작이 어떻게 다른가?",
   "셸 형식(CMD python app.py)은 /bin/sh -c가 PID 1이 되어 SIGTERM이 앱에 전달되지 않으므로 유예 시간 뒤 SIGKILL(137)로 죽는다. exec 형식(CMD [\"python\",\"app.py\"])은 앱이 PID 1이므로 앱의 SIGTERM 처리기가 바로 동작한다(실측 수백 ms, 0). 셸이 필요하면 스크립트 마지막에 exec \"$@\"를 쓴다."
  ],
  [
   "--init(tini)은 무엇을 해결하고 무엇은 해결하지 못하는가?",
   "docker-init(tini)을 PID 1로 넣어 ① 받은 신호를 자식에게 전달 ② 고아 좀비를 수거한다. 앱은 PID 1이 아니므로 기본 신호 동작이 살아나 처리기 없는 앱도 SIGTERM에 종료된다(143). 하지만 앱이 정상 종료 로직(드레인)을 갖추게 해 주지는 않고, 앱이 직접 만든 자식(고아가 아닌)의 좀비는 그 부모 책임이다."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너의 수명 = **PID 1 프로세스의 수명**. PID 1이 끝나면 커널이 네임스페이스의 나머지 프로세스에 SIGKILL을 보내고 컨테이너는 exited가 된다.\n- 생명주기 관리는 dockerd(상태 기록·재시작 정책) + containerd 태스크(실행) + shim(종료 코드 보관) + 커널(신호·freezer cgroup)의 협업이다.\n\n## 2. 상태 전이와 신호\n~~~text\n docker create        docker start           docker pause\n ───────▶ created ──────────▶ running ◀────────────▶ paused\n                               │  ▲   docker unpause (freezer)\n          PID 1 종료/stop/kill │  │ start · 재시작 정책(restarting)\n                               ▼  │\n                             exited ──docker rm──▶ removing ──▶ (삭제)\n                          (정리 실패 시 dead)\n~~~\n- **stop**: STOPSIGNAL(기본 SIGTERM) → 유예(기본 10초, -t·--stop-timeout) → SIGKILL. **kill**: 기본 SIGKILL 즉시.\n- **pause**: cgroup freezer로 태스크를 얼린다(v1: freezer.state=FROZEN, v2: cgroup.freeze=1). 신호가 아니므로 앱은 모른다 — 메모리는 그대로 점유.\n- **재시작 정책**: no·on-failure[:N]·always·unless-stopped. 재시작 간격은 100ms부터 지수 증가(상세는 op-health-restart).\n\n| 종료 코드 | 의미 | 대표 원인 | 확인 방법 |\n|---|---|---|---|\n| 0 | 정상 | SIGTERM 처리 후 정상 종료 | — |\n| 1 | 앱 오류 | 예외, 설정 오류 | docker logs |\n| 125 | docker 자체 실패 | 잘못된 옵션, 데몬 오류 | CLI 에러 메시지 |\n| 126 | 실행 불가 | 권한 없음, 실행 파일 아님 | ls -l, 셔뱅 |\n| 127 | 명령 없음 | PATH, 오타, 이미지에 바이너리 없음 | which |\n| 137 | 128+9 SIGKILL | 유예 초과 stop, kill, OOM | State.OOMKilled |\n| 139 | 128+11 SIGSEGV | 네이티브 크래시, libc 불일치 | 코어 덤프 |\n| 143 | 128+15 SIGTERM | SIGTERM 기본 동작으로 종료 | — |\n\n## 3. PID 1 문제\n- **신호**: 커널은 PID 네임스페이스의 init이 처리기를 등록하지 않은 신호를 **무시**한다(부모 네임스페이스에서 온 SIGKILL·SIGSTOP만 예외). 그래서 처리기 없는 앱이 PID 1이면 SIGTERM이 먹지 않고 유예 시간을 다 쓴 뒤 137로 죽는다.\n- **셸 형식의 함정**: CMD python app.py는 /bin/sh -c \"python app.py\"가 PID 1. 셸은 SIGTERM을 자식에 전달하지 않는다. 일부 셸은 단일 명령을 exec로 바꾸기도 하지만 셸 구현마다 달라 기대면 안 된다(아래 실측에서 python:3.13-slim의 sh는 PID 1로 남음).\n- **좀비**: 고아 프로세스는 PID 1로 재부모화된다. PID 1이 wait()하지 않으면 Z 상태로 남아 PID를 점유한다 → pids 제한(--pids-limit) 소진, fork 실패.\n- **해결**: ① exec 형식 + 앱의 SIGTERM 처리 ② 진입 스크립트 끝에 exec \"$@\" ③ --init(docker-init = tini)으로 신호 전달·좀비 수거 ④ STOPSIGNAL로 앱이 기대하는 신호 지정(예: nginx는 SIGQUIT 정상 종료).\n\n## 4. 실행: 셸 형식 vs exec 형식\n같은 SIGTERM 처리기를 가진 앱을 두 형식으로 띄우고 docker stop -t 3에 걸리는 시간과 종료 코드를 비교한다(시간은 성질로만 검증).\n\n~~~python\n# file: app.py\nimport signal, sys, time\ndef bye(sig, frm):\n    print(\"SIGTERM 받음, 정리 후 종료\", flush=True)\n    sys.exit(0)\nsignal.signal(signal.SIGTERM, bye)\nprint(\"ready\", flush=True)\nwhile True:\n    time.sleep(1)\n~~~\n\n~~~dockerfile\n# file: Dockerfile.shell\nFROM python:3.13-slim\nCOPY app.py /\nCMD echo start && python /app.py\n~~~\n\n~~~dockerfile\n# file: Dockerfile.exec\nFROM python:3.13-slim\nCOPY app.py /\nCMD [\"python\", \"/app.py\"]\n~~~\n\n~~~sh\ntrap 'docker rm -f $TID-shell $TID-exec >/dev/null 2>&1; docker rmi -f $TID-shell $TID-exec >/dev/null 2>&1 || true' EXIT\nfor f in shell exec; do\n  docker build -q -f Dockerfile.$f -t $TID-$f . >/dev/null\n  docker run -d --name $TID-$f $TID-$f >/dev/null\n  for i in $(seq 50); do docker logs $TID-$f 2>&1 | grep -q ready && break; sleep 0.2; done\n  echo \"$f PID1: $(docker exec $TID-$f cat /proc/1/cmdline | tr '\\0' ' ' | sed 's/ $//')\"\n  s=$(date +%s%N); docker stop -t 3 $TID-$f >/dev/null; ms=$(( ($(date +%s%N) - s) / 1000000 ))\n  code=$(docker inspect -f '{{.State.ExitCode}}' $TID-$f)\n  if [ $f = shell ]; then [ $ms -ge 3000 ] && echo \"shell: 유예 3초를 다 쓰고 종료 코드 $code\"\n  else [ $ms -lt 2000 ] && echo \"exec: 유예 전에 종료, 종료 코드 $code\"; fi\n  docker logs $TID-$f 2>&1 | grep -c 'SIGTERM 받음' || true\ndone\n# → shell PID1: /bin/sh -c echo start && python /app.py\n# → shell: 유예 3초를 다 쓰고 종료 코드 137\n# → 0\n# → exec PID1: python /app.py\n# → exec: 유예 전에 종료, 종료 코드 0\n# → 1\n~~~\n\n## 5. 실행: 좀비 재현과 --init\n(sleep 0.5 &)로 고아를 만들고 PID 1을 sleep으로 바꾼다. init이 없으면 아무도 wait()하지 않아 좀비가 남고, --init이면 tini가 수거한다. tini가 SIGTERM을 자식에게 전달하므로 stop도 즉시 끝난다(143).\n\n~~~sh\nZ='grep -l \"^State:.*Z\" /proc/[0-9]*/status 2>/dev/null | wc -l'\ndocker run -d --name $TID-z1 busybox sh -c '(sleep 0.5 &); exec sleep 300' >/dev/null\ndocker run -d --init --name $TID-z2 busybox sh -c '(sleep 0.5 &); exec sleep 300' >/dev/null\nsleep 2\necho \"init 없음: PID1=$(docker exec $TID-z1 cat /proc/1/comm), 좀비 $(docker exec $TID-z1 sh -c \"$Z\")개\"   # → init 없음: PID1=sleep, 좀비 1개\necho \"--init: PID1=$(docker exec $TID-z2 cat /proc/1/comm), 좀비 $(docker exec $TID-z2 sh -c \"$Z\")개\"     # → --init: PID1=docker-init, 좀비 0개\ns=$(date +%s%N); docker stop -t 5 $TID-z2 >/dev/null; ms=$(( ($(date +%s%N) - s) / 1000000 ))\n[ $ms -lt 2000 ] && echo \"--init stop 즉시: $(docker inspect -f '{{.State.ExitCode}}' $TID-z2)\"     # → --init stop 즉시: 143\ns=$(date +%s%N); docker stop -t 2 $TID-z1 >/dev/null; ms=$(( ($(date +%s%N) - s) / 1000000 ))\n[ $ms -ge 2000 ] && echo \"init 없음 stop 유예 초과: $(docker inspect -f '{{.State.ExitCode}}' $TID-z1)\"   # → init 없음 stop 유예 초과: 137\n~~~\n\n## 6. 실행: 종료 코드·상태 전이·pause·OOM\n~~~sh\nr(){ set +e; docker run --rm \"$@\" >/dev/null 2>&1; echo -n \"$? \"; set -e; }\nr busybox sh -c 'exit 3'; r busybox no-such-cmd; r busybox /etc/passwd; r --no-such-flag busybox true\nr busybox sh -c 'sleep 30 & kill -KILL $!; wait $!'; r busybox sh -c 'sleep 30 & kill -SEGV $!; wait $!'\nr busybox sh -c 'sleep 30 & kill -TERM $!; wait $!'; echo\n# → 3 127 126 125 137 139 143\ndocker create --name $TID-p busybox sh -c 'while :; do sleep 1; done' >/dev/null\nst(){ docker inspect -f '{{.State.Status}}' $TID-p; }\ns1=$(st); docker start $TID-p >/dev/null; s2=$(st); docker pause $TID-p >/dev/null; s3=$(st)\nid=$(docker inspect -f '{{.Id}}' $TID-p)\nif [ -f /sys/fs/cgroup/freezer/docker/$id/freezer.state ]; then cat /sys/fs/cgroup/freezer/docker/$id/freezer.state   # cgroup v1\nelse f=$(find /sys/fs/cgroup -path \"*$id*\" -name cgroup.freeze | head -1); [ \"$(cat $f)\" = 1 ] && echo FROZEN; fi   # → FROZEN\ndocker unpause $TID-p >/dev/null; s4=$(st); docker kill $TID-p >/dev/null; docker wait $TID-p >/dev/null\necho \"$s1 → $s2 → $s3 → $s4 → $(st) ($(docker inspect -f '{{.State.ExitCode}}' $TID-p))\"   # → created → running → paused → running → exited (137)\ndocker run --name $TID-oom -m 16m --memory-swap 16m python:3.13-slim python -c 'b = bytearray(64*1024*1024)' >/dev/null 2>&1 || true\ndocker inspect -f '{{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}' $TID-oom    # → 137 OOMKilled=true\ndocker run -d --name $TID-rs --restart on-failure:2 busybox sh -c 'exit 1' >/dev/null; sleep 4\ndocker inspect -f '{{.State.Status}} 재시작 {{.RestartCount}}회 코드 {{.State.ExitCode}}' $TID-rs   # → exited 재시작 2회 코드 1\n~~~\n- 137은 원인이 셋(유예 초과·kill·OOM)이므로 반드시 State.OOMKilled와 이벤트(oom)로 구분한다.\n\n## 7. 실무 연결·최신 동향\n- 쿠버네티스도 같은 순서다: preStop 훅 → SIGTERM → terminationGracePeriodSeconds(기본 30초) → SIGKILL. 엔드포인트 제거와 SIGTERM이 동시에 일어나므로 앱은 SIGTERM 후에도 잠시 요청을 받을 각오를 해야 한다(Java의 컨테이너 인식은 Java 노트).\n- 롤링 배포 때 5xx가 튀는 흔한 원인: 셸 형식 CMD로 SIGTERM이 앱에 안 가서 매번 강제 종료.\n- 쿠버네티스 파드는 pause 컨테이너가 파드의 PID 네임스페이스 공유 시 좀비 수거 역할을 맡는다. 플랫폼 표준: 베이스 이미지 가이드에 exec 형식·STOPSIGNAL·--init(또는 tini 내장) 규칙을 넣고 린트로 검사한다.\n\n> 기술사 포인트: 상태 전이도와 종료 코드표(128+n)를 그린 뒤, \"PID 1은 기본 신호 동작이 없고 좀비 수거 책임이 있다\"는 커널 규칙에서 exec 형식·--init·STOPSIGNAL 대책을 도출하고, 137의 세 가지 원인 구분법으로 운영 견해를 맺는다.",
 "sum": "컨테이너는 created→running⇄paused→exited로 전이하며 수명은 PID 1의 수명이다. docker stop은 SIGTERM 후 유예(기본 10초) 뒤 SIGKILL이고, 종료 코드 128+n으로 신호를 판별한다(137·139·143). PID 1은 처리기 없는 신호를 무시하고 좀비를 수거해야 하므로 exec 형식, 앱의 SIGTERM 처리, --init(tini)이 필요하다.",
 "essay": {
  "q": "컨테이너 생명주기에 대하여 가. 상태 전이와 docker stop·kill의 신호 처리 과정 나. PID 1 문제(신호·좀비)의 원인과 해결 방안 다. 종료 코드 기반의 장애 분석 방법을 설명하시오.",
  "intro": "컨테이너의 수명은 PID 1 프로세스의 수명이며, 정상 종료는 신호 전달 경로가 올바를 때만 보장된다.",
  "body": [
   "상태 전이: created·running·paused(freezer cgroup)·restarting·exited·dead, 재시작 정책(no·on-failure·always·unless-stopped)",
   "신호: stop = STOPSIGNAL(SIGTERM) → 유예(10초) → SIGKILL, kill = SIGKILL, 셸 형식은 sh가 PID 1이라 신호 미전달",
   "PID 1: 처리기 없는 신호 무시, 고아 재부모화로 좀비 수거 책임 → exec 형식·exec \"$@\"·--init(tini)·STOPSIGNAL",
   "종료 코드: 125·126·127(실행 전 실패), 137(유예 초과·kill·OOM — OOMKilled로 구분), 139·143, 1(앱)"
  ],
  "concl": "정상 종료는 런타임이 아니라 이미지 설계의 책임이므로, 플랫폼 팀이 exec 형식·init·STOPSIGNAL을 베이스 이미지 표준과 린트 규칙으로 강제하는 것이 무중단 배포의 전제다.",
  "kw": [
   "SIGTERM",
   "SIGKILL",
   "유예 시간",
   "PID 1",
   "좀비",
   "tini",
   "exec 형식",
   "137",
   "OOMKilled"
  ]
 },
 "rel": [
  "ct-namespaces",
  "im-entrypoint-cmd",
  "op-health-restart"
 ]
}
);
