/* Docker 코넬 노트 데이터 (op2) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "op-net-troubleshoot",
 "s": "op",
 "area": "네트워킹",
 "title": "컨테이너 네트워크 문제 해결",
 "kw": [
  "nsenter -n",
  "--network container:",
  "netshoot",
  "tcpdump",
  "127.0.0.11 내장 DNS",
  "ndots",
  "MTU·MSS",
  "port is already allocated"
 ],
 "cues": [
  [
   "컨테이너 네트워크 장애를 진단하는 표준 순서와 각 단계의 대표 도구는?",
   "① 이름 해석(DNS): dig·getent, /etc/resolv.conf 확인 ② 경로(라우팅): ip route, 같은 네트워크 소속 여부(docker network inspect) ③ 포트·리슨 주소: ss -ltn으로 0.0.0.0인지 127.0.0.1인지 ④ 방화벽·NAT: iptables/nft 규칙, 포트 공개(-p) 여부 ⑤ MTU: ping -M do로 경로 MTU 확인. 아래 계층(이름→경로→포트)부터 위로 올라가며 한 번에 하나씩 배제한다."
  ],
  [
   "최소 이미지 컨테이너(ss·tcpdump 없음)를 이미지 변경 없이 진단하는 두 가지 방법은?",
   "① 호스트에서 nsenter -t <PID> -n 으로 컨테이너 네트워크 네임스페이스에만 들어가 호스트 도구를 실행(마운트 네임스페이스는 호스트 그대로라 호스트 바이너리 사용) ② docker run --network container:<대상> nicolaka/netshoot 처럼 같은 넷 네임스페이스를 공유하는 디버그 사이드카를 붙인다. 둘 다 대상 컨테이너 재시작이나 이미지 수정이 필요 없다."
  ],
  [
   "같은 네트워크의 다른 컨테이너는 접속 못 하지만 컨테이너 안 curl localhost는 되는 증상의 원인과 확인 방법은?",
   "앱이 127.0.0.1(루프백)에만 리슨하고 있어서다. 컨테이너의 lo는 그 넷 네임스페이스 전용이므로 eth0로 들어온 연결은 거부(RST, curl 종료 코드 7)된다. ss -ltn 또는 /proc/net/tcp에서 로컬 주소가 0100007F(127.0.0.1)인지 확인하고, 0.0.0.0(또는 ::)에 바인드하도록 고친다. -p로 공개해도 DNAT 대상이 컨테이너 eth0 IP라 같은 이유로 실패한다."
  ],
  [
   "기본 bridge와 사용자 정의 bridge 네트워크의 DNS 동작 차이는?",
   "사용자 정의 네트워크는 resolv.conf에 nameserver 127.0.0.11(내장 DNS)이 들어가 컨테이너 이름·--network-alias를 해석하고, 외부 이름은 호스트의 업스트림으로 전달한다. 기본 bridge는 내장 DNS가 없어 호스트 resolv.conf 복사본을 쓰므로 컨테이너 이름이 해석되지 않는다(레거시 --link 제외). docker network connect로 사용자 정의 네트워크에 붙이면 resolv.conf가 다시 생성된다."
  ],
  [
   "ndots 설정이 DNS 지연·실패를 일으키는 원리는?",
   "이름의 점 개수가 ndots보다 적으면 리졸버가 search 도메인을 먼저 붙여 질의한다. 쿠버네티스 기본 ndots:5에서는 api.example.com(점 2개)도 search 도메인 수만큼 NXDOMAIN 질의를 먼저 보내 지연이 생긴다. 이 환경(Engine 29.10.2)의 사용자 정의 네트워크는 ndots:0을 쓰며, --dns-option ndots:N·--dns-search로 덮어쓸 수 있다."
  ],
  [
   "MTU 불일치가 \"작은 요청은 되고 큰 응답만 멈추는\" 증상을 내는 이유와 진단법은?",
   "오버레이·VPN 구간의 실제 MTU가 컨테이너 eth0 MTU(기본 1500)보다 작으면 DF가 켜진 큰 패킷이 중간에서 버려지고, ICMP Fragmentation Needed가 차단되면 PMTUD가 실패해 핸드셰이크·작은 요청만 성공한다. ping -M do -s (MTU−28)로 통과 크기를 찾고, tcpdump로 SYN의 MSS(MTU−40)를 본다. 대책은 네트워크 MTU를 맞추거나(com.docker.network.driver.mtu) MSS 클램핑."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너 네트워크 문제 해결은 **넷 네임스페이스 하나 = 독립된 네트워크 스택**이라는 사실에서 출발한다. 컨테이너마다 lo·eth0·라우팅 표·소켓 표·resolv.conf가 따로 있으므로, 호스트에서 보이는 것과 컨테이너 안에서 보이는 것이 다르다.\n- 원칙: 아래 계층부터 하나씩 배제(이름 → 경로 → 포트 → 필터 → MTU). 증상(타임아웃·거부·이름 없음)이 어느 계층 신호인지 먼저 구분한다.\n\n## 2. 진단 절차표\n| 단계 | 확인 질문 | 도구·파일 | 대표 증상 |\n|---|---|---|---|\n| ① DNS | 이름이 IP로 풀리나 | dig, getent hosts, /etc/resolv.conf | getent 종료 코드 2, NXDOMAIN, 지연 |\n| ② 라우팅 | 같은 네트워크인가, 경로가 있나 | docker network inspect, ip route | No route, 타임아웃 |\n| ③ 포트 | 0.0.0.0에 리슨하나, -p 공개했나 | ss -ltn, /proc/net/tcp, docker port | 연결 거부(curl 7) |\n| ④ 방화벽 | DROP 규칙·DOCKER-USER·nft | iptables -S, nft list ruleset | 타임아웃(무응답) |\n| ⑤ MTU | 큰 패킷만 막히나 | ping -M do -s, tcpdump(MSS) | 큰 응답만 멈춤 |\n\n- 거부(RST)는 \"상대가 살아 있지만 그 포트에 리슨이 없음\", 타임아웃은 \"패킷이 사라짐(필터·경로·MTU)\"이라는 구분이 진단 속도를 결정한다.\n\n## 3. 네임스페이스 진입 기법\n~~~text\n호스트 셸 ── nsenter -t PID -n ──▶ [컨테이너 netns] + [호스트 mnt ns] → 호스트 바이너리 사용\n디버그 컨테이너 ── --network container:대상 ──▶ [대상 netns 공유] + [netshoot 파일시스템]\n~~~\n- nsenter -n은 네트워크 네임스페이스만 바꾸므로 /proc/net/tcp를 읽으면 컨테이너 소켓이 보인다(/proc/net → /proc/self/net). 16진수 리틀엔디언이라 0100007F:1F40은 127.0.0.1:8000, 상태 0A는 LISTEN.\n- 사이드카 방식은 distroless 같은 셸 없는 이미지에도 쓸 수 있고, 쿠버네티스의 kubectl debug(에페메럴 컨테이너)가 같은 발상이다.\n\n~~~sh\n# 고장 ①: 앱이 127.0.0.1에만 리슨 → 같은 네트워크의 다른 컨테이너가 접속 못 함\nN=$TID-net; docker network create $N >/dev/null\ndocker run -d --name $TID-srv --network $N python:3.13-slim \\\n  python -m http.server --bind 127.0.0.1 8000 >/dev/null\nP=$(docker inspect -f '{{.State.Pid}}' $TID-srv)\nfor i in $(seq 50); do nsenter -t $P -n awk '$4==\"0A\"' /proc/net/tcp | grep -q ':1F40' && break; sleep 0.2; done\nnsenter -t $P -n awk '$4==\"0A\"{print $2}' /proc/net/tcp | grep ':1F40'   # → 0100007F:1F40\nrc=0; docker run --rm --network $N nicolaka/netshoot \\\n  curl -s -o /dev/null --max-time 3 http://$TID-srv:8000/ || rc=$?\necho \"curl 종료 코드 $rc\"                                                  # → curl 종료 코드 7\ndocker run --rm --network container:$TID-srv nicolaka/netshoot ss -Hltn \\\n  | awk '{print $4}' | grep ':8000$'                                       # → 127.0.0.1:8000\n# 수정: 0.0.0.0에 리슨\ndocker rm -f $TID-srv >/dev/null\ndocker run -d --name $TID-srv --network $N python:3.13-slim python -m http.server --bind 0.0.0.0 8000 >/dev/null\ndocker run --rm --network $N nicolaka/netshoot curl -s -o /dev/null -w '%{http_code}\\n' \\\n  --retry 10 --retry-connrefused --retry-delay 1 http://$TID-srv:8000/   # → 200\n~~~\n\n## 4. DNS 문제: 내장 DNS·ndots\n- 사용자 정의 네트워크의 컨테이너는 nameserver 127.0.0.11을 받는다. 실제로는 컨테이너 netns 안의 NAT 규칙이 127.0.0.11:53을 dockerd가 연 임의 포트로 넘기며(ss에 127.0.0.11:임의포트 LISTEN이 보임), dockerd가 컨테이너 이름·별칭을 답하고 나머지는 호스트 업스트림으로 전달한다. 상세 프로토콜은 네트워크 노트.\n- 기본 bridge에는 내장 DNS가 없다. \"이름으로 안 붙는다\"의 1순위 원인이 \"기본 bridge에 붙어 있음\"이다.\n\n~~~sh\n# 고장 ②: 기본 bridge의 클라이언트는 이름으로 서버를 못 찾음\nN=$TID-net; docker network create $N >/dev/null\ndocker run -d --name $TID-srv --network $N --network-alias api busybox sleep 300 >/dev/null\ndocker run -d --name $TID-cli nicolaka/netshoot sleep 300 >/dev/null     # 기본 bridge\ndocker exec $TID-cli grep -q '^nameserver 127.0.0.11' /etc/resolv.conf || echo \"내장 DNS 없음\"  # → 내장 DNS 없음\nrc=0; docker exec $TID-cli getent hosts $TID-srv >/dev/null || rc=$?\necho \"getent 종료 코드 $rc\"                                               # → getent 종료 코드 2\ndocker network connect $N $TID-cli                       # 수정: 같은 사용자 정의 네트워크에 연결\ndocker exec $TID-cli grep -E '^(nameserver|options)' /etc/resolv.conf\n# → nameserver 127.0.0.11\n# → options timeout:2 attempts:3 ndots:0\nSUB=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' $N)\nfor name in $TID-srv api; do\n  ip=$(docker exec $TID-cli dig +short $name)\n  python3 -c \"import ipaddress; assert ipaddress.ip_address('$ip') in ipaddress.ip_network('$SUB')\"\n  echo \"${name#$TID-} → 서브넷 안 IP\"\ndone\n# → srv → 서브넷 안 IP\n# → api → 서브넷 안 IP\ndocker run --rm --network $N --dns-search corp.example --dns-option ndots:5 busybox \\\n  grep -E '^(search|options)' /etc/resolv.conf\n# → search corp.example\n# → options ndots:5\n~~~\n\n## 5. 포트 충돌·hairpin·MTU\n- 포트 충돌: 같은 호스트 주소·포트를 두 번 요청하면 컨테이너는 Created로 남고 \"port is already allocated\"로 시작이 실패한다. 호스트의 다른 프로세스가 점유 중이면 \"address already in use\".\n- hairpin: 컨테이너가 자기 호스트의 공개 포트(호스트IP:공개포트)로 자신이나 이웃에게 되돌아오는 경우. userland-proxy(docker-proxy, 기본값 true)가 처리하거나, 끄면 iptables 규칙과 브리지 포트의 hairpin 모드가 처리한다. 같은 네트워크라면 컨테이너 이름으로 직접 붙는 것이 정답이다.\n- Engine 28.0.0부터 원격 호스트의 컨테이너 IP 직접 라우팅 접근과 루프백 공개 포트에 대한 이웃 호스트 접근이 차단됐다(릴리스 노트). Engine 29.0.0에 nftables 방화벽 백엔드가 실험 기능으로 추가됐고 이 경우 DOCKER-USER 체인이 없다 — 방화벽 계층 진단 도구가 달라진다.\n- MTU: 오버레이·VPN에서 흔하다. MSS = MTU − 40(IPv4·TCP 헤더), ping 페이로드 한계 = MTU − 28.\n\n~~~sh\n# MTU 1400 네트워크: DF 패킷 크기 한계와 SYN의 MSS 관찰, 포트 충돌 재현\nN=$TID-mtu; docker network create -o com.docker.network.driver.mtu=1400 $N >/dev/null\ndocker run -d --name $TID-srv --network $N -p 127.0.0.1::8000 python:3.13-slim python -m http.server 8000 >/dev/null\nP=$(docker inspect -f '{{.State.Pid}}' $TID-srv)\nfor i in $(seq 50); do nsenter -t $P -n awk '$4==\"0A\"' /proc/net/tcp | grep -q ':1F40' && break; sleep 0.2; done\ndocker run --rm --network $N nicolaka/netshoot sh -c '\n  cat /sys/class/net/eth0/mtu\n  gw=$(ip -4 route | awk \"/default/{print \\$3}\")\n  ping -c1 -W1 -M do -s 1372 $gw >/dev/null && echo \"1372+28=1400 통과\"\n  ping -c1 -W1 -M do -s 1373 $gw 2>&1 | grep -o \"Message too large\"'\n# → 1400\n# → 1372+28=1400 통과\n# → Message too large\ndocker run -d --name $TID-cap --network container:$TID-srv nicolaka/netshoot \\\n  tcpdump -i eth0 -nn -l -c 2 'tcp port 8000 and tcp[tcpflags] & tcp-syn != 0' >/dev/null\nfor i in $(seq 50); do docker logs $TID-cap 2>&1 | grep -q 'listening on' && break; sleep 0.2; done\ndocker run --rm --network $N nicolaka/netshoot curl -s -o /dev/null -w '%{http_code}\\n' http://$TID-srv:8000/  # → 200\ndocker wait $TID-cap >/dev/null\ndocker logs $TID-cap 2>/dev/null | sed -E 's/.*Flags \\[([^]]+)\\].*mss ([0-9]+).*/\\1 mss=\\2/'\n# → S mss=1360\n# → S. mss=1360\nHP=$(docker port $TID-srv 8000/tcp | head -1 | sed 's/.*://')\ncurl -s -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:$HP/          # → 200\n{ docker run -d --name $TID-dup -p 127.0.0.1:$HP:8000 busybox sleep 30 2>&1 || true; } | grep -o 'port is already allocated'\ndocker ps -a --filter name=$TID-dup --format '{{.Status}}'                # → Created\n~~~\n\n## 6. 실무 연결·최신 동향\n- 플랫폼 팀 런북에는 \"netshoot 사이드카 명령 한 줄\"과 \"nsenter로 /proc/net/tcp 읽기\"를 표준 절차로 넣는다. 운영 이미지에 디버그 도구를 넣지 않아도 된다(공격 표면 축소).\n- 쿠버네티스에서는 같은 원리가 kubectl debug, ndots:5와 CoreDNS 부하, CNI MTU 설정으로 이어진다. 상세 프로토콜(VXLAN·NAT·DNS)은 네트워크 노트.\n\n> 기술사 포인트: \"진단 절차표(계층별 질문·도구·증상) + 넷 네임스페이스 진입 2기법 + 대표 장애 3종(리슨 주소·DNS·MTU)의 원인과 대책\" 순서로 쓰면 원리와 실무가 한 답안에 묶인다. 거부와 타임아웃의 의미 차이를 꼭 언급한다.",
 "sum": "컨테이너 네트워크 장애는 넷 네임스페이스별로 독립된 스택을 DNS→라우팅→포트→방화벽→MTU 순으로 배제하며 진단한다. nsenter -n과 --network container: 사이드카로 이미지 변경 없이 컨테이너 시점의 소켓·패킷을 본다. 대표 원인은 127.0.0.1 리슨, 기본 bridge의 내장 DNS 부재와 ndots, MTU·PMTUD 실패, 포트 충돌이다.",
 "essay": {
  "q": "운영 중인 컨테이너 기반 서비스에서 \"서비스 간 호출이 간헐적으로 실패한다\"는 장애가 접수되었다. 가. 계층별 진단 절차와 도구 나. 이미지 변경 없이 컨테이너 네트워크를 관찰하는 기법 다. 대표 장애 유형(리슨 주소·DNS·MTU)의 원인과 대책 라. 재발 방지를 위한 운영 체계를 논하시오.",
  "intro": "컨테이너는 넷 네임스페이스마다 독립된 네트워크 스택을 가지므로 호스트 관점이 아닌 컨테이너 관점에서 계층적으로 진단해야 한다.",
  "body": [
   "진단 절차: DNS(getent·dig·resolv.conf) → 라우팅(network inspect·ip route) → 포트(ss·/proc/net/tcp·docker port) → 방화벽(iptables·nftables·DOCKER-USER) → MTU(ping -M do·tcpdump MSS), 거부와 타임아웃 구분",
   "관찰 기법: nsenter -t PID -n(호스트 도구 사용), --network container: netshoot 사이드카, tcpdump로 핸드셰이크 캡처, 쿠버네티스 kubectl debug와의 대응",
   "장애 유형: 127.0.0.1 리슨(0.0.0.0 바인드), 기본 bridge 내장 DNS 부재·ndots 과다(사용자 정의 네트워크·dns-option), 오버레이 MTU·PMTUD 실패(MTU 정합·MSS 클램핑), 포트 충돌(무작위 포트·포트 관리)",
   "운영 체계: 디버그 사이드카 런북, 네트워크 MTU·DNS 표준값 관리, 헬스체크와 메트릭(재전송·DNS 지연) 관측, 변경 관리(Engine 28 포트 공개 보안 변경·29 nftables)"
  ],
  "concl": "진단 도구를 운영 이미지에 넣는 대신 네임스페이스 진입 표준 절차를 플랫폼 런북으로 제공하는 것이 보안과 복구 속도를 함께 얻는 길이다.",
  "kw": [
   "nsenter",
   "netshoot",
   "127.0.0.11",
   "ndots",
   "resolv.conf",
   "MTU",
   "MSS",
   "tcpdump",
   "0.0.0.0"
  ]
 },
 "rel": [
  "op-network-model",
  "op-bridge-nat",
  "op-overlay"
 ]
},
{
 "id": "op-volumes",
 "s": "op",
 "area": "스토리지·데이터",
 "title": "볼륨·bind mount·tmpfs",
 "kw": [
  "named volume",
  "anonymous volume",
  "bind mount",
  "tmpfs",
  "--mount vs -v",
  "volume-nocopy",
  "propagation",
  "type=image"
 ],
 "cues": [
  [
   "volume·bind mount·tmpfs를 관리 주체·위치·수명·이식성 기준으로 비교하면?",
   "① volume: Docker가 관리, /var/lib/docker/volumes/<이름>/_data(local 드라이버), 컨테이너와 독립 수명, 드라이버로 원격 저장소 가능해 이식성 높음 ② bind mount: 사용자가 관리, 호스트 임의 경로, 호스트 디렉터리 구조에 종속 ③ tmpfs: 커널이 메모리에 생성, 컨테이너 정지 시 소멸, 디스크에 남지 않아 비밀·임시 데이터에 적합."
  ],
  [
   "named 볼륨의 초기 복사(populate) 동작이 일어나는 조건과 끄는 방법은?",
   "비어 있는 볼륨을 이미지에 내용이 있는 경로에 마운트하면 Docker가 그 경로의 파일과 소유권·권한을 볼륨으로 복사한다. 볼륨에 이미 내용이 있으면 복사하지 않고, bind mount는 복사 없이 이미지 내용을 가린다. --mount type=volume,...,volume-nocopy로 끈다."
  ],
  [
   "-v 문법과 --mount 문법의 동작 차이(특히 bind 원본 경로가 없을 때)는?",
   "-v는 원본 경로가 없으면 데몬이 root 소유 디렉터리를 만들어 마운트하고, --mount type=bind는 \"bind source path does not exist\" 오류로 실패한다(오타로 빈 디렉터리가 마운트되는 사고 방지). --mount는 key=value로 readonly·volume-nocopy·volume-subpath·tmpfs-size 등 세부 옵션을 명시할 수 있어 권장된다. Engine 29.3.0에 bind-create-src 옵션이 추가됐다."
  ],
  [
   "익명 볼륨은 언제 생기고, 왜 쌓이며, 어떻게 정리하나?",
   "Dockerfile의 VOLUME 경로를 run 시 마운트하지 않거나 -v /경로 처럼 이름 없이 쓰면 해시 이름의 익명 볼륨이 생긴다. docker rm만 하면 남아 디스크를 잠식하므로 docker rm -v 또는 --rm(익명 볼륨도 함께 삭제)으로 지우고, 남은 것은 dangling 필터로 확인해 정리한다."
  ],
  [
   "bind mount 권한 문제(UID 불일치)의 원인과 해결책은?",
   "커널은 이름이 아니라 숫자 UID/GID로 권한을 판단하는데 컨테이너의 --user 1000과 호스트 디렉터리 소유자(root 등)가 다르면 Permission denied가 난다. 해결: 디렉터리 소유권을 컨테이너 UID에 맞추기, --user를 호스트 UID로 실행, 이미지 빌드 시 chown, user 네임스페이스 매핑(idmap 마운트) 활용."
  ],
  [
   "마운트 propagation(rprivate·rslave·rshared)이 의미하는 것과 사용 시 주의점은?",
   "마운트 지점 아래에 새로 생긴 마운트가 호스트와 컨테이너 사이에 전파되는지를 정한다. 기본은 rprivate(전파 없음). rslave는 호스트→컨테이너 단방향, rshared는 양방향으로 CSI 노드 플러그인처럼 컨테이너가 호스트에 마운트를 만들어야 할 때 쓴다. 원본이 shared/slave 마운트여야 하며 아니면 \"not a shared or slave mount\" 오류가 난다."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너의 쓰기 계층(upperdir)은 컨테이너와 함께 사라지고 copy-up 비용이 있다. 오래 남겨야 하거나 성능이 중요한 데이터는 **쓰기 계층 밖**에 둔다. 그 수단이 볼륨(volume)·바인드 마운트(bind mount)·tmpfs 세 가지다.\n- 셋 다 결국 컨테이너 마운트 네임스페이스 안의 **마운트**다. 차이는 원본이 어디이고 누가 수명을 관리하느냐다.\n\n## 2. 세 가지 마운트 비교\n| 구분 | volume | bind mount | tmpfs |\n|---|---|---|---|\n| 관리 주체 | Docker(docker volume) | 사용자(호스트 경로) | 커널(메모리) |\n| 원본 위치 | /var/lib/docker/volumes/이름/_data | 호스트 임의 경로 | RAM(스왑 가능) |\n| 수명 | 컨테이너와 독립 | 호스트 파일 그대로 | 컨테이너 정지 시 소멸 |\n| 초기 복사 | 빈 볼륨이면 이미지 내용 복사 | 없음(이미지 내용을 가림) | 없음 |\n| 성능 | 네이티브 FS(overlay 미경유) | 네이티브 FS | 메모리 속도 |\n| 이식성 | 높음(드라이버로 NFS 등) | 낮음(호스트 구조 의존) | 해당 없음 |\n| 보안 | 격리된 디렉터리 | 호스트 민감 경로 노출 위험 | 디스크에 안 남음 |\n| 대표 용도 | DB 데이터 | 소스 코드·설정 주입 | 비밀·캐시·/tmp |\n\n- 이미지 마운트(--mount type=image)도 있다: Engine 28.0.0에서 추가, 29.7.0에서 실험 딱지를 뗐으며 containerd 이미지 저장소가 필요하고 항상 읽기 전용이다.\n\n## 3. 문법: --mount vs -v\n- -v 원본:대상[:옵션] — 원본이 이름이면 volume, 절대경로면 bind. bind 원본이 없으면 **조용히 디렉터리를 만든다**.\n- --mount type=volume·bind·tmpfs·image,src=,dst=,옵션 — 원본이 없으면 오류(오타 사고 방지). readonly, volume-nocopy, volume-subpath(Engine 26.0.0), tmpfs-size·tmpfs-mode, bind-create-src(Engine 29.3.0)처럼 의미가 명시적이라 Compose 장문 문법과도 일치한다.\n\n~~~sh\n# named 볼륨 초기 복사(소유권 포함), bind는 가림, volume-nocopy, 익명 볼륨 정리\nprintf 'FROM busybox\\nRUN mkdir -p /app/data && echo seed > /app/data/seed.txt && chown -R 1000:1000 /app/data\\nVOLUME /app/data\\n' \\\n  | docker build -q -t $TID-img - >/dev/null\ndocker run --rm -v $TID-v1:/app/data $TID-img sh -c 'cat /app/data/seed.txt; stat -c %u:%g /app/data'\n# → seed\n# → 1000:1000\ndocker volume inspect -f '{{.Driver}} {{.Mountpoint}}' $TID-v1   # → local /var/lib/docker/volumes/op-volumes-v1/_data\nmkdir empty\ndocker run --rm -v \"$PWD/empty\":/app/data $TID-img ls -A /app/data | wc -l                       # → 0\ndocker run --rm --mount type=volume,src=$TID-v2,dst=/app/data,volume-nocopy $TID-img ls -A /app/data | wc -l  # → 0\ndocker run --name $TID-c1 $TID-img true                         # VOLUME 경로 미지정 → 익명 볼륨\nanon=$(docker inspect -f '{{range .Mounts}}{{.Name}}{{end}}' $TID-c1)\ndocker rm -v $TID-c1 >/dev/null                                 # -v: 익명 볼륨도 삭제\ndocker volume inspect $anon >/dev/null 2>&1 || echo \"익명 볼륨 삭제됨\"   # → 익명 볼륨 삭제됨\ndocker run --rm --mount type=image,src=$TID-img,dst=/img,image-subpath=app/data busybox \\\n  sh -c 'cat /img/seed.txt; touch /img/x 2>&1 | grep -o \"Read-only file system\"'\n# → seed\n# → Read-only file system\ndocker volume rm $TID-v1 $TID-v2 >/dev/null; docker rmi $TID-img >/dev/null\n~~~\n\n## 4. tmpfs·읽기 전용·원본 경로 검사\n- tmpfs는 기본으로 nosuid·nodev·noexec가 붙고, 크기를 주지 않으면 상한이 커서 메모리 압박 요인이 되므로 tmpfs-size를 준다. 메모리 cgroup에 계상된다.\n- :ro 또는 readonly는 마운트 단위 읽기 전용이다. 쓰기는 EROFS(Read-only file system)로 실패한다.\n\n~~~sh\n# tmpfs는 재시작 시 소멸·크기 제한, 볼륨은 유지, ro 쓰기 실패, -v와 --mount의 원본 검사 차이\ndocker run -d --name $TID-t --mount type=tmpfs,dst=/scratch,tmpfs-size=1m,tmpfs-mode=1770 \\\n  -v $TID-v:/data busybox sleep 300 >/dev/null\ndocker exec $TID-t sh -c 'grep \" /scratch \" /proc/mounts | cut -d\" \" -f4 | cut -d, -f1-4\n  echo hi > /scratch/a; echo hi > /data/a\n  dd if=/dev/zero of=/scratch/big bs=1k count=2048 2>&1 | grep -o \"No space left on device\"'\n# → rw,nosuid,nodev,noexec\n# → No space left on device\ndocker restart -t 0 $TID-t >/dev/null\ndocker exec $TID-t sh -c 'ls /scratch | wc -l; cat /data/a'\n# → 0\n# → hi\n{ docker run --rm -v $TID-v:/data:ro busybox sh -c 'echo x > /data/b' 2>&1 || true; } | grep -o 'Read-only file system'\n# → Read-only file system\n{ docker run --rm --mount type=bind,src=$PWD/nope,dst=/x busybox true 2>&1 || true; } | grep -o 'bind source path does not exist'\n# → bind source path does not exist\ndocker run --rm -v $PWD/nope2:/x busybox true; [ -d nope2 ] && echo \"-v는 디렉터리를 만들어 버림\"     # → -v는 디렉터리를 만들어 버림\ndocker run --rm --mount type=bind,src=$PWD/nope3,dst=/x,bind-create-src busybox true; [ -d nope3 ] && echo \"bind-create-src 생성\"  # → bind-create-src 생성\n~~~\n\n## 5. 권한·UID 불일치와 propagation\n- 커널은 숫자 UID로 판단한다. 호스트 root 소유 디렉터리를 --user 1000 컨테이너에 bind하면 쓰기가 막힌다. rootless·userns-remap에서는 매핑된 UID로 보이므로 더 헷갈린다(상세는 rootless 주제).\n- propagation 기본값은 rprivate. rshared·rslave는 원본이 shared/slave 마운트여야 하며 CSI 노드 플러그인처럼 컨테이너가 호스트에 마운트를 만들어야 할 때만 쓴다.\n\n~~~sh\n# UID 불일치 재현과 해결(소유권을 컨테이너 UID에 맞춤)\nmkdir own\nrc=0; docker run --rm --user 1000:1000 -v \"$PWD/own\":/w busybox touch /w/new 2>/dev/null || rc=$?\necho \"쓰기 종료 코드 $rc\"                                             # → 쓰기 종료 코드 1\nchown 1000:1000 own\ndocker run --rm --user 1000:1000 -v \"$PWD/own\":/w busybox sh -c 'touch /w/new && stat -c %u /w/new'  # → 1000\n~~~\n\n## 6. 실무 연결·최신 동향\n- 볼륨 드라이버(NFS·클라우드 디스크)는 플러그인으로 붙고, 쿠버네티스에서는 PV·PVC·CSI가 같은 역할을 하는 \"다음 계층\"이다. hostPath는 bind mount에 해당하며 보안 정책(PSS)에서 제한되는 이유도 같다.\n- 장애 사례: -v 오타로 빈 디렉터리가 마운트돼 설정이 사라진 듯 보임, 익명 볼륨 누적으로 디스크 풀, Docker Desktop에서 bind mount 파일 공유 성능 저하.\n\n> 기술사 포인트: 비교표(관리 주체·위치·수명·초기 복사·이식성·보안) 하나로 답안 중심을 잡고, 초기 복사 조건과 -v/--mount 차이, UID 불일치를 \"장애 지점\"으로 덧붙이면 깊이가 드러난다.",
 "sum": "컨테이너 쓰기 계층 밖에 데이터를 두는 방법은 Docker가 관리하는 volume, 호스트 경로를 그대로 보이는 bind mount, 메모리에만 있는 tmpfs다. 빈 named 볼륨은 이미지 내용을 소유권째 복사하고 bind는 가리며, --mount는 원본 누락을 오류로 알려 -v보다 안전하다. 익명 볼륨 누적·UID 불일치·propagation 제약이 대표 장애 지점이다.",
 "essay": {
  "q": "컨테이너 데이터 저장 방식에 대하여 가. volume·bind mount·tmpfs의 구조와 비교 나. 볼륨 초기화(초기 복사) 동작과 익명 볼륨 관리 다. 권한(UID)·propagation 등 운영상 문제와 대책 라. 쿠버네티스 스토리지로의 확장을 설명하시오.",
  "intro": "컨테이너 쓰기 계층은 일회용이며 copy-up 비용이 있으므로 지속·고성능 데이터는 마운트로 쓰기 계층 밖에 두어야 한다.",
  "body": [
   "구조 비교: 관리 주체(Docker·사용자·커널), 원본 위치(/var/lib/docker/volumes·호스트 경로·RAM), 수명, 성능, 이식성, 보안, 이미지 마운트(type=image)",
   "초기 복사: 빈 볼륨+이미지 내용 있는 경로 조건, 소유권 보존, volume-nocopy, bind는 가림, 익명 볼륨 발생(VOLUME)·docker rm -v·--rm",
   "운영 문제: -v의 원본 자동 생성 vs --mount 오류, UID 불일치(chown·--user·idmap), ro 마운트, tmpfs 크기 제한·메모리 계상, propagation 제약",
   "확장: 볼륨 드라이버(NFS), 쿠버네티스 PV·PVC·CSI, hostPath 제한(PSS)"
  ],
  "concl": "데이터의 수명과 소유자를 기준으로 마운트 유형을 고르고, --mount 명시 문법과 정리 정책(rm -v·필터 정리)을 표준화해야 운영 사고가 줄어든다.",
  "kw": [
   "volume",
   "bind mount",
   "tmpfs",
   "초기 복사",
   "volume-nocopy",
   "익명 볼륨",
   "UID",
   "propagation",
   "--mount"
  ]
 },
 "rel": [
  "op-stateful",
  "ct-overlayfs",
  "op-rootless"
 ]
},
{
 "id": "op-stateful",
 "s": "op",
 "area": "스토리지·데이터",
 "title": "상태 저장 서비스와 데이터 보호",
 "kw": [
  "stateless 컨테이너",
  "볼륨 백업 tar",
  "--read-only",
  "tmpfs",
  "SIGTERM·정상 종료",
  "fsync",
  "docker diff",
  "RPO·RTO"
 ],
 "cues": [
  [
   "\"컨테이너는 일회용, 상태는 외부로\" 원칙의 근거와 상태를 두는 위치는?",
   "컨테이너 쓰기 계층은 삭제·재생성·재스케줄링 때 사라지고, 불변 인프라와 수평 확장을 위해 프로세스는 상태를 갖지 않아야 한다(12-Factor의 stateless 프로세스·backing service). 상태는 ① 볼륨(로컬·원격 드라이버) ② 관리형 DB·객체 저장소 같은 외부 서비스 ③ 캐시는 재생성 가능한 tmpfs에 둔다."
  ],
  [
   "DB를 컨테이너로 운영할 때 검토할 항목을 5가지 이상 들면?",
   "① 저장소: 볼륨(쓰기 계층 금지), 디스크 성능·용량 ② 백업·복구: 논리/물리 백업, RPO·RTO, 복원 리허설 ③ 종료 처리: SIGTERM 처리, stop 유예시간(-t)이 체크포인트·flush보다 길어야 함 ④ 업그레이드: 메이저 버전 데이터 형식 호환, 이미지 태그 고정 ⑤ 자원: 메모리 제한과 버퍼 설정 정합 ⑥ 보안: 비밀정보 주입, 네트워크 노출 최소화."
  ],
  [
   "임시 컨테이너+tar를 이용한 볼륨 백업·복원 절차와 검증 방법은?",
   "백업: docker run --rm -v 볼륨:/data:ro -v 호스트경로:/backup busybox tar -czf /backup/b.tgz -C /data . 복원: 새 볼륨을 마운트한 임시 컨테이너에서 tar -xzpf로 풀기(p로 권한 보존, root면 소유권도 보존). 검증: 원본·복원본에서 파일별 sha256sum과 권한·소유자·형식 목록을 만들어 비교한다. 실행 중 DB는 파일 복사가 일관성을 보장하지 않으므로 정지 후 백업하거나 DB 자체 백업 도구를 쓴다."
  ],
  [
   "--read-only 루트 파일시스템의 효과와 함께 써야 하는 설정은?",
   "루트 파일시스템을 ro로 마운트해 공격자가 바이너리 변조·도구 설치·웹셸 작성을 못 하게 하고, 쓰기 계층 드리프트를 막는다. 앱이 써야 하는 경로는 --tmpfs /tmp(임시)나 볼륨(지속)으로 명시적으로 열어 준다. docker diff로 평소 쓰는 경로를 먼저 찾으면 이행이 쉽다. 쿠버네티스의 readOnlyRootFilesystem과 같은 개념이다."
  ],
  [
   "docker stop이 종료 코드 137로 끝나는 원인과 데이터 일관성에 미치는 영향은?",
   "docker stop은 SIGTERM을 보내고 유예시간(기본 10초) 뒤 SIGKILL을 보낸다. PID 1은 핸들러를 등록하지 않은 신호를 커널이 무시하므로, 셸이 PID 1이고 trap이 없으면 SIGTERM이 무시되어 결국 SIGKILL(128+9=137)로 죽는다. 이때 버퍼 flush·fsync·체크포인트를 못 해 데이터 손상·복구 지연이 생긴다. exec 형식, tini(--init), trap 처리로 해결한다."
  ],
  [
   "정상 종료와 fsync가 데이터 일관성에서 하는 역할은?",
   "write()는 페이지 캐시에만 쓰므로 fsync/fdatasync를 해야 저장 장치에 내구성 있게 기록된다. DB는 WAL을 fsync해 커밋을 보장하고, 정상 종료 시 체크포인트로 복구 시간을 줄인다. 강제 종료는 WAL 재생으로 복구 가능하지만 fsync를 끄는 설정은 손상을 부른다. 백업 전 정지·flush가 필요한 이유다."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너 쓰기 계층은 컨테이너 객체에 묶여 있어 rm·재생성·다른 노드로의 이동 때 사라진다. 그래서 **프로세스는 stateless, 상태는 외부(볼륨·백킹 서비스)**가 원칙이다(12-Factor 정의는 소프트웨어공학 노트).\n- 상태 저장 서비스(DB·큐·검색엔진)를 컨테이너로 돌리는 것은 가능하지만, 데이터 보호 책임(백업·일관성·업그레이드)은 컨테이너가 덜어 주지 않는다.\n\n## 2. DB 컨테이너 고려사항표\n| 항목 | 위험 | 대책 |\n|---|---|---|\n| 저장소 | 쓰기 계층에 데이터 → 삭제 시 유실, copy-up 지연 | named 볼륨·전용 디스크, 볼륨 드라이버 |\n| 백업 | 실행 중 파일 복사는 불일치 | DB 백업 도구(논리·물리), 정지 후 tar, 복원 리허설 |\n| 종료 처리 | SIGKILL로 flush·체크포인트 누락 | exec 형식·--init·trap, stop 유예시간 상향(-t, stop_grace_period) |\n| 업그레이드 | 메이저 버전 데이터 형식 비호환 | 태그·다이제스트 고정, 덤프·복원 또는 공식 업그레이드 절차 |\n| 성능 | 메모리 제한과 버퍼 설정 불일치 → OOM | 버퍼를 cgroup 한도에 맞춤, IO 제한 확인 |\n| 보안 | 비밀이 환경변수·레이어에 남음 | 시크릿 파일 주입, 루트 FS 읽기 전용 |\n| 가용성 | 단일 호스트 장애 | 복제·관리형 서비스, 오케스트레이터 |\n\n## 3. 볼륨 백업·복원 패턴\n- 공식 문서 패턴: 대상 볼륨을 마운트한 임시 컨테이너에서 tar로 묶어 bind mount한 호스트 디렉터리로 내보내고, 새 볼륨을 마운트한 임시 컨테이너에서 푼다.\n- 원본은 :ro로 마운트해 백업 중 변경 사고를 막고, 복원 시 tar -p와 root 실행으로 권한·소유권을 보존한다. 검증은 \"파일 내용 해시 + 메타데이터(권한·소유자·형식)\" 두 가지로 한다.\n\n~~~sh\n# 볼륨 백업(tar) → 새 볼륨에 복원 → 내용·메타데이터 비교\ndocker run --rm -v $TID-src:/data busybox sh -c 'mkdir -p /data/sub && echo alpha > /data/a.txt\n  seq 1 1000 > /data/sub/n.txt && ln -s a.txt /data/link && chown 1000:1000 /data/sub/n.txt && chmod 600 /data/a.txt'\ndocker run --rm -v $TID-src:/data:ro -v \"$PWD\":/backup busybox tar -czf /backup/b.tgz -C /data .\ntar -tzf b.tgz | sort | tr '\\n' ' '; echo          # → ./ ./a.txt ./link ./sub/ ./sub/n.txt\ndocker run --rm -v $TID-dst:/data -v \"$PWD\":/backup:ro busybox tar -xzpf /backup/b.tgz -C /data\nmanifest() { docker run --rm -v $1:/data:ro busybox sh -c 'cd /data\n  find . -type f | sort | xargs sha256sum; find . | sort | xargs stat -c \"%n %a %u:%g %F\"'; }\ndiff <(manifest $TID-src) <(manifest $TID-dst) && echo \"원본=복원본\"   # → 원본=복원본\nmanifest $TID-dst | grep -E 'a.txt|n.txt'\n# → b6a98d9ce9a2d9149288fa3df42d377c3e42737afdcdaf714e33c0a100b51060  ./a.txt\n# → 67d4ff71d43921d5739f387da09746f405e425b07d727e4c69d029461d1f051f  ./sub/n.txt\n# → ./a.txt 600 0:0 regular file\n# → ./sub/n.txt 644 1000:1000 regular file\n~~~\n\n## 4. 읽기 전용 루트 파일시스템 + tmpfs\n- --read-only는 루트를 ro로 마운트한다. 쓸 곳은 --tmpfs(임시)·볼륨(지속)으로 **명시적으로만** 연다. docker diff(A 추가·C 변경·D 삭제)로 앱이 평소 어디에 쓰는지 먼저 파악하면 전환이 쉽다.\n\n~~~sh\n# 쓰기 계층 변경 추적(docker diff) → --read-only에서 루트 쓰기 실패, tmpfs·볼륨만 허용\ndocker run -d --name $TID-rw busybox sh -c 'echo x > /etc/added; mkdir -p /var/cache/app; sleep 300' >/dev/null\nfor i in $(seq 50); do docker diff $TID-rw | grep -q /var/cache/app && break; sleep 0.1; done\ndocker diff $TID-rw | sort | tr '\\n' ' '; echo   # → A /etc/added A /var/cache A /var/cache/app C /etc C /var\ndocker run --rm --read-only --tmpfs /tmp -v $TID-d:/data busybox sh -c '\n  touch /etc/x 2>&1 | grep -o \"Read-only file system\"\n  touch /tmp/x && echo \"tmpfs 쓰기 가능\"\n  touch /data/x && echo \"볼륨 쓰기 가능\"\n  grep \" / \" /proc/mounts | cut -d\" \" -f4 | cut -d, -f1'\n# → Read-only file system\n# → tmpfs 쓰기 가능\n# → 볼륨 쓰기 가능\n# → ro\n~~~\n\n## 5. 데이터 일관성: 정상 종료와 fsync\n- write()는 페이지 캐시에만 쓴다. 내구성은 fsync/fdatasync가 보장하며, DB는 WAL fsync로 커밋을 보장하고 정상 종료 시 체크포인트로 재시작 복구 시간을 줄인다.\n- docker stop = SIGTERM → 유예시간(기본 10초) → SIGKILL. PID 1은 핸들러 없는 신호가 무시되므로 셸이 PID 1이면 SIGTERM이 먹히지 않아 137로 끝난다. 상세는 생명주기 주제.\n\n~~~sh\n# PID 1 셸이 SIGTERM을 무시 → 137, trap으로 flush·표식 기록 후 정상 종료 → 0\ndocker run -d --name $TID-bad busybox sh -c 'sleep 300' >/dev/null\nsleep 0.5; docker stop -t 2 $TID-bad >/dev/null\ndocker inspect -f '{{.State.ExitCode}}' $TID-bad              # → 137\ncat > app.sh <<'EOF'\n#!/bin/sh\nterm() { sync; echo clean > /data/shutdown.marker; echo \"flush 완료\"; exit 0; }\ntrap term TERM\necho started\nwhile :; do sleep 1 & wait $!; done\nEOF\nchmod +x app.sh\ndocker run -d --name $TID-good -v $TID-d:/data -v \"$PWD/app.sh\":/app.sh:ro busybox /app.sh >/dev/null\nfor i in $(seq 50); do docker logs $TID-good | grep -q started && break; sleep 0.1; done\ndocker stop -t 10 $TID-good >/dev/null\ndocker inspect -f '{{.State.ExitCode}}' $TID-good             # → 0\ndocker logs $TID-good | tail -1                               # → flush 완료\ndocker run --rm -v $TID-d:/data busybox cat /data/shutdown.marker   # → clean\n~~~\n\n## 6. 실무 연결·최신 동향\n- 백업은 \"복원해 본 것만 백업\"이다. RPO(허용 데이터 손실)·RTO(허용 중단 시간)를 정하고 정기 복원 리허설과 체크섬 검증을 자동화한다.\n- 쿠버네티스에서는 StatefulSet·PVC·VolumeSnapshot·terminationGracePeriodSeconds·readOnlyRootFilesystem이 같은 문제를 다루는 다음 계층이다. 운영 DB는 오퍼레이터나 관리형 서비스로 넘기는 판단도 플랫폼 팀의 몫이다.\n\n> 기술사 포인트: \"stateless 원칙 → DB 컨테이너 고려사항표 → 백업·복원 절차와 검증 → 읽기 전용 루트 FS → 정상 종료·fsync\" 흐름으로 쓰고, RPO·RTO와 복원 리허설을 견해로 붙인다.",
 "sum": "컨테이너는 일회용이므로 상태는 볼륨이나 외부 서비스로 분리하고, 백업·일관성·업그레이드 책임은 운영자가 진다. 볼륨은 임시 컨테이너와 tar로 백업·복원하고 해시와 메타데이터 비교로 검증하며, --read-only와 tmpfs로 쓰기 경로를 최소화한다. SIGTERM을 처리해 flush·fsync 후 정상 종료해야 데이터 손상과 137 종료를 피한다.",
 "essay": {
  "q": "상태 저장 서비스(DB 등)를 컨테이너로 운영하려 한다. 가. 컨테이너와 상태 분리 원칙 나. DB 컨테이너 운영 고려사항 다. 볼륨 백업·복원 절차와 검증 라. 데이터 일관성 확보 방안(정상 종료·fsync·읽기 전용 루트 FS)을 논하시오.",
  "intro": "컨테이너는 불변·일회용 실행 단위이므로 상태를 분리하고, 데이터 보호는 별도의 설계와 검증 체계로 보장해야 한다.",
  "body": [
   "분리 원칙: 쓰기 계층 수명, 12-Factor stateless·backing service, 볼륨·외부 서비스·tmpfs 배치",
   "고려사항: 저장소, 백업, 종료 처리(stop 유예시간), 업그레이드(데이터 형식), 자원(메모리 한도와 버퍼), 보안, 가용성",
   "백업·복원: 임시 컨테이너+tar, :ro 원본, tar -p 권한 보존, sha256·메타데이터 비교, DB 백업 도구, RPO·RTO와 복원 리허설",
   "일관성: SIGTERM→SIGKILL(137), PID 1 신호 무시와 exec·--init·trap, fsync·WAL·체크포인트, --read-only+tmpfs로 드리프트 방지"
  ],
  "concl": "데이터는 복원으로 검증될 때만 보호된 것이며, 상태 저장 서비스는 컨테이너화 여부보다 백업·종료·업그레이드 절차의 자동화 수준으로 판단해야 한다.",
  "kw": [
   "stateless",
   "볼륨",
   "tar",
   "sha256",
   "--read-only",
   "tmpfs",
   "SIGTERM",
   "fsync",
   "RPO"
  ]
 },
 "rel": [
  "op-volumes",
  "ct-lifecycle",
  "op-health-restart"
 ]
}
);
