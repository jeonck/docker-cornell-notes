/* Docker 코넬 노트 데이터 (op1) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "op-network-model",
 "s": "op",
 "area": "네트워킹",
 "title": "Docker 네트워크 모델과 드라이버",
 "kw": [
  "CNM",
  "libnetwork",
  "Sandbox·Endpoint·Network",
  "veth pair",
  "docker0",
  "내장 DNS 127.0.0.11",
  "--network container:",
  "none 네트워크"
 ],
 "cues": [
  [
   "CNM(Container Network Model)의 세 구성요소와 리눅스에서의 실제 구현은?",
   "① Sandbox: 컨테이너의 네트워크 스택(인터페이스·라우팅·DNS 설정) = 네트워크 네임스페이스(/var/run/docker/netns/<키>) ② Endpoint: Sandbox를 네트워크에 잇는 접점 = veth 한쪽 끝 + IP·MAC ③ Network: 서로 직접 통신 가능한 Endpoint 묶음 = 리눅스 브리지(br-<ID 12자리>)나 VXLAN 등. libnetwork가 네트워크 드라이버와 IPAM 드라이버를 호출해 이를 만든다."
  ],
  [
   "기본 브리지(bridge/docker0)와 사용자 정의 브리지의 차이 4가지는?",
   "① 이름 해석: 사용자 정의 브리지만 내장 DNS(127.0.0.11)로 컨테이너명·별칭을 해석, 기본 브리지는 IP 또는 레거시 --link(29.6부터 경고) ② 격리: 기본 브리지는 무관한 컨테이너가 모두 섞임 ③ 실행 중 connect/disconnect 가능 여부 ④ 설정: 네트워크별 옵션(MTU·ICC·서브넷) vs daemon.json 전역 설정+재시작."
  ],
  [
   "컨테이너 eth0와 짝을 이루는 호스트 쪽 veth를 찾는 방법은?",
   "컨테이너의 /sys/class/net/eth0/iflink 값이 짝(호스트 veth)의 ifindex다. 호스트에서 ifindex가 같은 vethXXXX를 찾고, /sys/class/net/vethXXXX/master가 br-<네트워크 ID 앞 12자리>를 가리키는지 확인한다. ip link의 eth0@ifNNN 표기도 같은 정보다."
  ],
  [
   "--network container:<대상> 모드의 동작과 쓰임새는?",
   "새 Endpoint를 만들지 않고 대상 컨테이너의 Sandbox(net 네임스페이스)에 합류해 인터페이스·IP·포트 공간·localhost를 공유한다(hostname·resolv.conf도 대상 것을 따름). netshoot 같은 디버깅 사이드카, 프록시 사이드카에 쓰이며 쿠버네티스 Pod(pause 컨테이너가 netns 보유)의 원형이다. 포트 충돌과 대상 수명 종속에 주의."
  ],
  [
   "host·none 드라이버의 특징과 위험은?",
   "host: net 네임스페이스를 분리하지 않아 NAT·veth 비용이 없고 -p가 무의미, 대신 포트 충돌·격리 상실·호스트 인터페이스 노출(관리 포트 등) 위험. none: lo만 있는 Sandbox로 네트워크가 필요 없는 배치·보안 민감 작업에 쓰며, 외부 통신이 원천 차단된다."
  ],
  [
   "내장 DNS 127.0.0.11은 어떻게 동작하는가?",
   "사용자 정의 네트워크의 컨테이너 resolv.conf에 nameserver 127.0.0.11이 들어가고, 컨테이너 netns 안의 iptables DOCKER_OUTPUT 체인이 127.0.0.11:53을 dockerd 리스너(임의 포트)로 DNAT한다. dockerd는 같은 네트워크의 컨테이너명·별칭·서비스명을 답하고, 나머지는 호스트의 업스트림 DNS로 대신 질의한다."
  ]
 ],
 "notes": "## 1. 개념: CNM과 libnetwork\n- Docker 네트워킹은 **CNM(Container Network Model)** 이라는 추상 모델을 **libnetwork**(현재 moby 저장소 안에 통합)가 구현한다. 쿠버네티스의 CNI와 같은 층위의 \"플러그인 계약\"이지만, CNI가 런타임이 호출하는 실행 파일 규약이라면 CNM은 dockerd 내부 객체 모델이다.\n- 세 객체: **Sandbox**(컨테이너 하나의 네트워크 스택 = net 네임스페이스), **Endpoint**(Sandbox를 Network에 붙이는 접점 = veth 한쪽 + IP·MAC), **Network**(직접 통신 가능한 Endpoint 묶음 = 리눅스 브리지, VXLAN 등).\n- 한 Sandbox는 여러 Endpoint를 가질 수 있다(docker network connect로 eth1, eth2 추가). 반대로 한 Endpoint는 한 Network에만 속한다.\n\n~~~text\n 컨테이너 A (Sandbox = netns)        컨테이너 B\n   eth0 (Endpoint) 172.x.0.2           eth0 172.x.0.3\n     │ veth pair                         │\n   vethXXXX ──────┬───────────────── vethYYYY      ← 호스트 netns\n                  br-<네트워크ID12> (Network, 게이트웨이 172.x.0.1)\n                  │  라우팅 + iptables MASQUERADE\n                 eth0 (호스트 NIC) → 외부\n~~~\n\n## 2. 드라이버 비교\n| 드라이버 | 범위 | 구현 | 주 용도 | 주의점 |\n|---|---|---|---|---|\n| bridge | 단일 호스트 | 리눅스 브리지 + veth + NAT | 기본값, 대부분의 단일 호스트 서비스 | 외부 공개는 -p(DNAT) 필요 |\n| host | 단일 호스트 | netns 미분리 | 고성능·호스트 네트워크 감시 | 격리 상실, 포트 충돌 |\n| none | 단일 호스트 | lo만 | 배치·격리 작업 | 외부 통신 없음 |\n| overlay | 다중 호스트 | VXLAN(UDP 4789) | Swarm 서비스 간 통신 | Swarm 필요 |\n| macvlan | 물리망 직결 | 부모 NIC에 MAC 추가 | 레거시 앱에 LAN IP 부여 | 프라미스큐어스, 클라우드 차단 |\n| ipvlan | 물리망 직결 | 부모 NIC MAC 공유(L2·L3) | MAC 수 제한 환경 | 호스트↔컨테이너 통신 불가 |\n\n- 사용자 정의 브리지 vs 기본 브리지: 이름 해석(내장 DNS), 격리, 실행 중 연결·해제, 네트워크별 옵션에서 차이가 난다. 기본 브리지의 --link는 레거시이며 Docker 29.6.0부터 기본 브리지에서 링크를 지정하면 엔진이 지원 중단(deprecation) 경고를 돌려준다.\n- 내장 DNS는 **127.0.0.11** 이다. 컨테이너 netns 안의 nat 테이블에 DOCKER_OUTPUT·DOCKER_POSTROUTING 체인을 두고 53번 포트를 dockerd가 연 임의 포트로 DNAT·SNAT한다. 그래서 컨테이너 안에서 iptables를 비우면 이름 해석이 깨진다.\n\n## 3. 실행으로 관찰하기\n~~~sh\n# 사용자 정의 브리지 vs 기본 브리지: 이름 해석 비교, Sandbox·내장 DNS 규칙 확인\ndocker network create $TID-net >/dev/null\ndocker run -d --name $TID-web --network $TID-net busybox sleep 300 >/dev/null\ndocker run -d --name $TID-def busybox sleep 300 >/dev/null      # --network 생략 = 기본 bridge(docker0)\ndocker run --rm --network $TID-net busybox grep nameserver /etc/resolv.conf   # → nameserver 127.0.0.11\ndocker run --rm --network $TID-net busybox ping -c1 -W1 $TID-web >/dev/null && echo \"사용자 정의 브리지: 이름 해석·통신 성공\"   # → 사용자 정의 브리지: 이름 해석·통신 성공\ndocker run --rm busybox ping -c1 -W1 $TID-def >/dev/null 2>&1 || echo \"기본 브리지: 이름 해석 실패(bad address)\"   # → 기본 브리지: 이름 해석 실패(bad address)\nsbox=$(docker inspect -f '{{.NetworkSettings.SandboxKey}}' $TID-web)\ncase $sbox in /var/run/docker/netns/*) echo \"Sandbox = /var/run/docker/netns/<키>\";; esac   # → Sandbox = /var/run/docker/netns/<키>\nnsenter --net=\"$sbox\" iptables -t nat -S DOCKER_OUTPUT | grep -cF -- '-d 127.0.0.11/32 -p udp -m udp --dport 53 -j DNAT'   # → 1\n~~~\n\n~~~sh\n# veth 짝 찾기(ifindex), container: 공유, none·host 비교\ndocker network create $TID-veth >/dev/null\ndocker run -d --name $TID-a --network $TID-veth busybox sleep 300 >/dev/null\npeer=$(docker exec $TID-a cat /sys/class/net/eth0/iflink)        # 짝(호스트 쪽)의 ifindex\nhost_if=\"\"\nfor f in /sys/class/net/*/ifindex; do\n  if [ \"$(cat \"$f\" 2>/dev/null)\" = \"$peer\" ]; then host_if=$(basename \"$(dirname \"$f\")\"); fi\ndone\ncase $host_if in veth*) echo \"eth0의 짝: 호스트 netns의 veth\";; esac     # → eth0의 짝: 호스트 netns의 veth\nnetid=$(docker network inspect -f '{{.Id}}' $TID-veth | cut -c1-12)\n[ \"$(basename \"$(readlink /sys/class/net/$host_if/master)\")\" = \"br-$netid\" ] && echo \"veth의 master = br-<네트워크 ID 12자리>\"   # → veth의 master = br-<네트워크 ID 12자리>\ndocker run -d --name $TID-side --network container:$TID-a busybox sleep 300 >/dev/null\n[ \"$(docker exec $TID-a readlink /proc/self/ns/net)\" = \"$(docker exec $TID-side readlink /proc/self/ns/net)\" ] && echo \"container: 모드 = 같은 net 네임스페이스\"   # → container: 모드 = 같은 net 네임스페이스\n[ \"$(docker exec $TID-a readlink /proc/self/ns/net)\" != \"$(readlink /proc/self/ns/net)\" ] && echo \"호스트와는 다른 net 네임스페이스\"   # → 호스트와는 다른 net 네임스페이스\ndocker run --rm --network none busybox ls /sys/class/net          # → lo\ndocker run --rm --network host busybox ls /sys/class/net | grep -cx docker0   # → 1\n~~~\n\n~~~sh\n# 하나의 Sandbox, 여러 Endpoint: 실행 중 네트워크 연결·해제\ndocker network create $TID-front >/dev/null\ndocker network create $TID-back >/dev/null\ndocker run -d --name $TID-app --network $TID-front busybox sleep 300 >/dev/null\ndocker network connect $TID-back $TID-app\ndocker exec $TID-app ls /sys/class/net | tr '\\n' ' '; echo        # → eth0 eth1 lo\ndocker inspect -f '{{len .NetworkSettings.Networks}}' $TID-app    # → 2\ne1=$(docker inspect -f \"{{(index .NetworkSettings.Networks \\\"$TID-front\\\").EndpointID}}\" $TID-app)\ne2=$(docker inspect -f \"{{(index .NetworkSettings.Networks \\\"$TID-back\\\").EndpointID}}\" $TID-app)\n[ -n \"$e1\" ] && [ \"$e1\" != \"$e2\" ] && echo \"네트워크마다 Endpoint 1개씩\"   # → 네트워크마다 Endpoint 1개씩\ndocker network disconnect $TID-back $TID-app\ndocker exec $TID-app ls /sys/class/net | tr '\\n' ' '; echo        # → eth0 lo\n~~~\n\n## 4. 한계와 장애 지점\n- 기본 브리지에 서비스를 올리면 이름 해석이 안 되고 무관한 컨테이너끼리 통신된다 → 애플리케이션마다 사용자 정의 네트워크(Compose는 프로젝트별 default 네트워크를 자동 생성).\n- 브리지 MTU는 호스트 NIC MTU를 자동으로 따라가지 않는다(네트워크 옵션 com.docker.network.driver.mtu). 클라우드·VPN에서 큰 패킷만 멈추는 블랙홀 증상의 흔한 원인이다.\n- host 네트워크는 편하지만 컨테이너가 호스트의 모든 인터페이스·포트에 바인딩할 수 있어 공격 표면이 커진다.\n- 서브넷 충돌: 기본 주소 풀(172.17~172.31, 192.168.x)이 사내망·VPN 대역과 겹치면 라우팅이 깨진다 → daemon.json의 default-address-pools로 조정.\n\n## 5. 실무 연결·최신 동향\n- 쿠버네티스는 CNM 대신 CNI를 쓰고, Pod 하나가 Sandbox 하나(pause 컨테이너가 netns 보유)다. --network container:가 그 원형이므로 \"Pod 내부 localhost 통신\"을 설명할 때 연결하면 좋다.\n- 플랫폼 팀 관점: 네트워크별 옵션(ICC·MTU·바인딩 주소)을 표준 템플릿으로 강제하고, 디버깅은 netshoot을 --network container:로 붙여 대상 netns에서 수행한다. 상세 프로토콜(NAT·DNS)은 네트워크 노트.\n\n> 기술사 포인트: \"CNM 3요소 → 리눅스 구현(netns·veth·bridge) → 드라이버 비교표 → 기본 vs 사용자 정의 브리지 → 한계(MTU·서브넷 충돌·host 위험)\" 순으로 쓰고, ifindex 짝·127.0.0.11 DNAT 같은 관찰 근거를 한 줄 넣으면 차별화된다.",
 "sum": "Docker 네트워킹은 CNM(Sandbox=netns, Endpoint=veth+IP, Network=브리지·VXLAN)을 libnetwork가 드라이버(bridge·host·none·overlay·macvlan·ipvlan)로 구현한다. 사용자 정의 브리지는 내장 DNS 127.0.0.11로 이름 해석과 네트워크 단위 격리를 제공하므로 기본 브리지 대신 써야 한다. container: 모드는 netns를 공유해 쿠버네티스 Pod의 원형이 된다.",
 "essay": {
  "q": "Docker 컨테이너 네트워킹에 대하여 가. CNM(Container Network Model)의 구성요소와 리눅스 구현 나. 네트워크 드라이버 비교(bridge·host·none·overlay·macvlan·ipvlan) 다. 기본 브리지와 사용자 정의 브리지의 차이 및 운영상 고려사항을 설명하시오.",
  "intro": "컨테이너는 net 네임스페이스로 네트워크 스택을 분리하므로, 이를 외부와 잇는 표준 모델(CNM)과 드라이버 선택이 서비스 연결성과 보안을 좌우한다.",
  "body": [
   "CNM 3요소: Sandbox(netns)·Endpoint(veth+IP·MAC)·Network(브리지·VXLAN), libnetwork와 IPAM 드라이버, 구조도",
   "드라이버 비교표: 범위·구현·용도·주의점(host 격리 상실, overlay의 Swarm 의존, macvlan 프라미스큐어스·클라우드 제약)",
   "기본 vs 사용자 정의 브리지: 내장 DNS 127.0.0.11, 격리, 실행 중 연결, 네트워크별 옵션, --link 지원 중단 경고",
   "운영 고려: MTU 불일치, 주소 풀 충돌, container: 모드와 Pod, 쿠버네티스 CNI로의 연결"
  ],
  "concl": "애플리케이션 단위 사용자 정의 네트워크와 표준 옵션 템플릿을 기본으로 삼고, host·macvlan은 근거가 있을 때만 예외로 승인하는 것이 바람직하다.",
  "kw": [
   "CNM",
   "Sandbox",
   "Endpoint",
   "libnetwork",
   "veth",
   "내장 DNS",
   "127.0.0.11",
   "사용자 정의 브리지",
   "MTU"
  ]
 },
 "rel": [
  "op-bridge-nat",
  "op-overlay",
  "ct-namespaces"
 ]
},
{
 "id": "op-bridge-nat",
 "s": "op",
 "area": "네트워킹",
 "title": "브리지·NAT·포트 공개의 내부 동작",
 "kw": [
  "DNAT",
  "MASQUERADE",
  "docker-proxy",
  "DOCKER-USER",
  "nftables 백엔드",
  "127.0.0.1 바인딩",
  "ICC",
  "--internal"
 ],
 "cues": [
  [
   "-p 127.0.0.1:8080:80으로 공개했을 때 패킷이 컨테이너에 도달하는 경로는?",
   "① 외부·호스트 발신 패킷이 nat PREROUTING/OUTPUT → DOCKER 체인에서 DNAT(호스트IP:8080 → 컨테이너IP:80) ② 라우팅으로 br-<ID>로 전달, filter FORWARD → DOCKER-USER → DOCKER-FORWARD → DOCKER 체인의 ACCEPT ③ 응답은 conntrack으로 역변환. 단 호스트에서 127.0.0.1로 접속하면 OUTPUT 규칙이 127.0.0.0/8을 제외하므로 userland proxy(docker-proxy)가 받아 중계한다."
  ],
  [
   "컨테이너가 외부로 나갈 때의 NAT와 관련 규칙은?",
   "nat POSTROUTING의 \"-s <서브넷> ! -o br-<ID> -j MASQUERADE\"로 출발지를 호스트 NIC 주소로 바꾼다(SNAT). 이를 위해 ip_forward=1이 필요하며, Docker가 포워딩을 켤 때 filter FORWARD 정책을 DROP으로 두고 자기 체인에서 필요한 것만 허용한다."
  ],
  [
   "Docker 포트 공개가 ufw 같은 호스트 방화벽을 우회하는 이유와 대책은?",
   "DNAT가 nat 테이블에서 먼저 일어나 패킷이 INPUT이 아니라 FORWARD 경로로 가므로 ufw의 INPUT 규칙이 보지 못한다. 대책: ① 127.0.0.1 등 특정 주소에만 바인딩 ② 네트워크 옵션 host_binding_ipv4로 기본 바인딩 변경 ③ DOCKER-USER 체인에 제한 규칙(원래 목적지는 conntrack --ctorigdst로 매칭) ④ 공개 자체를 리버스 프록시 하나로 집약."
  ],
  [
   "iptables 백엔드와 nftables 백엔드의 차이(Docker 29 기준)는?",
   "기본은 iptables(배포판에 따라 iptables-nft로 nf_tables에 기록). Docker 29.0.0부터 firewall-backend=nftables를 실험적으로 지원해 ip/ip6 docker-bridges 테이블을 직접 만든다. nftables 모드에는 DOCKER-USER가 없고(별도 테이블·base chain 우선순위로 제어), Docker가 ip_forward를 켜지 않으며 오버레이 규칙은 아직 iptables 기반이다."
  ],
  [
   "ICC 비활성화와 --internal 네트워크는 각각 무엇을 막는가?",
   "ICC(com.docker.network.bridge.enable_icc=false): 같은 브리지 안 컨테이너 간 통신을 FORWARD의 \"-i br -o br -j DROP\"으로 차단(br_netfilter 필요), 외부 통신은 허용. --internal: 기본 경로·MASQUERADE를 만들지 않고 DOCKER-INTERNAL에서 서브넷 밖 출입을 DROP해 외부와 단절, 내부 통신은 허용."
  ],
  [
   "Docker 28부터 강화된 \"직접 라우팅 차단\"은 무엇인가?",
   "같은 L2의 원격 호스트가 컨테이너 IP로 직접 패킷을 보내 공개하지 않은 포트에 접근하던 문제를 막기 위해, raw PREROUTING에 \"-d <컨테이너IP> ! -i br-<ID> -j DROP\"과 루프백 공개 포트용 DROP 규칙을 둔다. raw 테이블이라 DOCKER-USER로 허용할 수 없고, 필요하면 gateway_mode(nat-unprotected·routed)나 trusted_host_interfaces·allow-direct-routing을 쓴다."
  ]
 ],
 "notes": "## 1. 개념\n- 브리지 네트워크의 외부 연결은 리눅스 커널의 **라우팅 + netfilter NAT**로 이루어진다. Docker는 네트워크·컨테이너 이벤트마다 방화벽 규칙을 프로그래밍하는 \"규칙 관리자\"다.\n- 두 방향: **나가는 트래픽**은 MASQUERADE(SNAT), **들어오는 트래픽**은 포트 공개(-p)에 따른 DNAT. 여기에 루프백·헤어핀 경로를 처리하는 **userland proxy(docker-proxy)** 가 보조한다(기본 활성, 이 환경 docker info의 EnableUserlandProxy=true).\n\n## 2. 구성과 원리\n~~~text\n[인바운드] 클라이언트 → 호스트IP:P\n  nat PREROUTING → DOCKER: DNAT → 컨테이너IP:80\n  raw PREROUTING: 브리지 밖에서 컨테이너IP로 직접 온 패킷 DROP (직접 라우팅 차단)\n  filter FORWARD → DOCKER-USER → DOCKER-FORWARD → (DOCKER-CT / DOCKER-INTERNAL / DOCKER-BRIDGE → DOCKER) → ACCEPT\n[호스트 자신이 127.0.0.1:P 로 접속]\n  nat OUTPUT 규칙은 127.0.0.0/8 을 제외 → docker-proxy 가 127.0.0.1:P 에서 받아 컨테이너로 새 연결\n[아웃바운드] 컨테이너 → 외부\n  nat POSTROUTING: -s 서브넷 ! -o br-ID -j MASQUERADE\n~~~\n\n| 항목 | iptables 백엔드(기본) | nftables 백엔드(29.0.0부터 실험적) |\n|---|---|---|\n| 규칙 위치 | nat·filter·raw 테이블의 DOCKER 계열 체인 | ip·ip6 docker-bridges 테이블 |\n| 사용자 규칙 | DOCKER-USER 체인 | DOCKER-USER 없음, 자체 테이블과 base chain 우선순위 |\n| IP 포워딩 | 필요하면 Docker가 켜고 FORWARD 정책 DROP | Docker가 켜지 않음(꺼져 있으면 오류) |\n| 오버레이·Swarm | 지원 | 오버레이 규칙은 아직 iptables, Swarm 참여는 29.10.0부터 실험적 |\n| 켜는 법 | 기본값 | daemon 옵션 firewall-backend=nftables |\n\n- 이 환경: docker info의 Firewall Backend는 iptables이고, iptables 바이너리는 nf_tables 변형(iptables-nft)이다. 즉 규칙은 커널 nf_tables에 들어가지만 \"Docker의 nftables 백엔드\"는 아니다. 데몬 로그의 \"Deleting nftables IPv4 rules ... docker-bridges\" 메시지는 iptables 모드로 시작하면서 이전 nftables 테이블을 지우려다 없어서 나는 정보 로그다.\n- 체인 구성(이 환경 29.10.2에서 관찰): FORWARD → DOCKER-USER → DOCKER-FORWARD, 그 아래 DOCKER-CT(conntrack)·DOCKER-INTERNAL·DOCKER-BRIDGE·DOCKER. 예전의 DOCKER-ISOLATION-STAGE-1/2 구조에서 이 형태로 바뀐 시점은 28.x 계열로 보인다(확인 필요).\n\n## 3. 실행으로 관찰하기\n~~~sh\n# 루프백 전용 무작위 포트 공개 → 접속 → DNAT·ACCEPT·raw DROP·MASQUERADE·docker-proxy 확인\ndocker network create $TID-net >/dev/null\ndocker run -d --name $TID-web --network $TID-net -p 127.0.0.1::80 busybox sh -c 'mkdir -p /www && echo hello-nat > /www/index.html && exec httpd -f -v -p 80 -h /www' >/dev/null\nhp=$(docker port $TID-web 80/tcp); port=${hp##*:}\nip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $TID-web)\ngw=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}' $TID-web)\nbr=br-$(docker network inspect -f '{{.Id}}' $TID-net | cut -c1-12)\nsub=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' $TID-net)\ncase $hp in 127.0.0.1:*) echo \"공개 주소: 127.0.0.1:<무작위 포트>\";; esac        # → 공개 주소: 127.0.0.1:<무작위 포트>\nfor i in $(seq 30); do curl --noproxy '*' -fs \"http://$hp/\" && break; sleep 0.2; done   # → hello-nat\niptables -t nat -S DOCKER | grep -cF -- \"-d 127.0.0.1/32 ! -i $br -p tcp -m tcp --dport $port -j DNAT --to-destination $ip:80\"   # → 1\niptables -S DOCKER | grep -cF -- \"-d $ip/32 ! -i $br -o $br -p tcp -m tcp --dport 80 -j ACCEPT\"   # → 1\niptables -t raw -S PREROUTING | grep -cF -- \"-d $ip/32 ! -i $br -j DROP\"                         # → 1\niptables -t raw -S PREROUTING | grep -cF -- \"-d 127.0.0.1/32 ! -i lo -p tcp -m tcp --dport $port -j DROP\"   # → 1\niptables -t nat -S POSTROUTING | grep -cF -- \"-s $sub ! -o $br -j MASQUERADE\"                    # → 1\npgrep -af docker-proxy | grep -cF -- \"-host-ip 127.0.0.1 -host-port $port -container-ip $ip -container-port 80\"   # → 1\ndocker logs $TID-web 2>&1 | grep -qF \"$gw:\" && echo \"컨테이너가 본 클라이언트 = 브리지 게이트웨이(docker-proxy 중계)\"   # → 컨테이너가 본 클라이언트 = 브리지 게이트웨이(docker-proxy 중계)\n~~~\n\n~~~sh\n# 방화벽 백엔드 확인 + 네트워크 단위 \"안전한 기본 바인딩\"(host_binding_ipv4)\ndocker info -f '{{.FirewallBackend.Driver}}'                 # → iptables\niptables -V | grep -o 'nf_tables'                            # → nf_tables\nnft list tables | grep -c 'docker-bridges' || true          # → 0\ndocker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 $TID-lo >/dev/null\ndocker run -d --name $TID-lo1 --network $TID-lo -p 80 busybox httpd -f -p 80 >/dev/null\ndocker port $TID-lo1 | sed 's/:[0-9]*$/:<무작위>/'          # → 80/tcp -> 127.0.0.1:<무작위>\nip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $TID-lo1)\nnft list chain ip nat DOCKER 2>/dev/null | grep -cF \"dnat to $ip:80\"   # → 1\n~~~\n\n~~~sh\n# --internal(외부 단절)과 ICC=false(내부 단절) 비교\ndocker network create --internal $TID-int >/dev/null\ndocker network inspect -f '{{.Internal}}' $TID-int                       # → true\ndocker run --rm --network $TID-int busybox ip route | grep -c default || true   # → 0\ndocker run --rm --network $TID-int busybox nc -w 2 1.1.1.1 80 </dev/null >/dev/null 2>&1 || echo \"internal: 외부 연결 실패(기본 경로 없음)\"   # → internal: 외부 연결 실패(기본 경로 없음)\nib=br-$(docker network inspect -f '{{.Id}}' $TID-int | cut -c1-12)\nisub=$(docker network inspect -f '{{(index .IPAM.Config 0).Subnet}}' $TID-int)\niptables -S DOCKER-INTERNAL | grep -cF -- \"$ib -j DROP\"                  # → 2\niptables -t nat -S POSTROUTING | grep -cF -- \"-s $isub \" || true         # → 0\ndocker network create -o com.docker.network.bridge.enable_icc=false $TID-noicc >/dev/null\ndocker run -d --name $TID-s1 --network $TID-noicc busybox sleep 300 >/dev/null\ndocker run --rm --network $TID-noicc busybox ping -c1 -W1 $TID-s1 >/dev/null 2>&1 || echo \"ICC=false: 같은 네트워크끼리 ping 차단\"   # → ICC=false: 같은 네트워크끼리 ping 차단\ndocker run --rm --network $TID-noicc busybox nslookup $TID-s1 127.0.0.11 >/dev/null && echo \"이름 해석은 성공(내장 DNS는 netns 안에서 처리)\"   # → 이름 해석은 성공(내장 DNS는 netns 안에서 처리)\nnb=br-$(docker network inspect -f '{{.Id}}' $TID-noicc | cut -c1-12)\niptables -S DOCKER-FORWARD | grep -cF -- \"-i $nb -o $nb -j DROP\"          # → 1\n~~~\n\n(이 환경에서는 실행하지 않음: 호스트 방화벽 규칙 변경은 금지) DOCKER-USER로 외부 인터페이스 접근을 제한하는 공식 문서 형태의 예:\n~~~sh-norun\niptables -I DOCKER-USER -i ext_if ! -s 192.0.2.0/24 -j DROP\niptables -I DOCKER-USER -m state --state RELATED,ESTABLISHED -j ACCEPT\n# DNAT 이후라 원래 목적지로 매칭하려면 conntrack 사용\niptables -I DOCKER-USER -p tcp -m conntrack --ctorigdst 198.51.100.2 --ctorigdstport 80 -j ACCEPT\n~~~\n\n## 4. 위험과 한계\n- **0.0.0.0 기본 공개**: -p 8080:80은 모든 IPv4·IPv6 주소(0.0.0.0과 [::])에 공개된다. 공식 문서도 \"기본적으로 안전하지 않다\"고 적는다. 개발 DB·관리 콘솔은 127.0.0.1 바인딩이 기본이어야 한다.\n- **ufw 우회**: DNAT가 nat 테이블에서 먼저 일어나 INPUT을 거치지 않는다. firewalld는 docker 존(target ACCEPT)을 따로 만든다.\n- 28.0.0 이전에는 127.0.0.1에 공개한 포트도 같은 L2의 다른 호스트가 접근할 수 있었다(공식 문서, moby/moby#45610). 이 환경의 raw \"-d 127.0.0.1/32 ! -i lo ... DROP\" 규칙이 그 방어다.\n- docker-proxy는 연결마다 사용자 공간 복사를 하므로 대량 트래픽에서 비용이 있고, 컨테이너가 보는 클라이언트 IP가 게이트웨이로 바뀐다(위 실행에서 확인). userland-proxy=false로 끄면 hairpin NAT와 route_localnet 설정으로 대체된다.\n- ICC=false는 br_netfilter가 브리지 트래픽을 iptables로 보내야 동작한다. ipvlan·macvlan·host 네트워크에는 Docker가 방화벽 규칙을 만들지 않는다.\n\n## 5. 실무 연결·최신 동향\n- 쿠버네티스에서는 kube-proxy(iptables·IPVS·nftables 모드)나 eBPF CNI가 같은 DNAT 역할을 하고, hostPort가 -p에 대응한다. \"Docker -p = 노드 단위 DNAT\"로 연결하면 NodePort 이해가 쉽다.\n- 플랫폼 팀 관점: ① 서버 표준 이미지에 host_binding_ipv4나 daemon의 ip 설정으로 기본 바인딩을 루프백으로 ② 외부 공개는 리버스 프록시 하나로 ③ nftables 백엔드는 29.x에서 실험적이므로 DOCKER-USER 의존 정책을 먼저 목록화한 뒤 시험 전환. NAT 프로토콜 일반론은 네트워크 노트.\n\n> 기술사 포인트: 포트 공개를 \"nat DNAT → filter FORWARD(DOCKER-USER 우선) → conntrack 역변환\"과 \"루프백은 docker-proxy\"로 두 경로를 나눠 그리고, ufw 우회·0.0.0.0 위험·직접 라우팅 차단(28.0)·nftables 백엔드(29.0 실험적)를 한계와 동향으로 묶으면 고득점 구조가 된다.",
 "sum": "포트 공개(-p)는 nat 테이블의 DNAT와 filter FORWARD의 DOCKER 체인 ACCEPT로, 아웃바운드는 POSTROUTING MASQUERADE로 구현되며 호스트의 루프백 접속은 docker-proxy가 중계한다. DNAT가 INPUT보다 먼저라 ufw를 우회하고 기본 공개 주소가 0.0.0.0이므로 127.0.0.1 바인딩·DOCKER-USER·host_binding_ipv4로 통제해야 한다. Docker 28은 직접 라우팅 차단(raw DROP)을, 29.0은 실험적 nftables 백엔드를 도입했다.",
 "essay": {
  "q": "Docker 브리지 네트워크의 포트 공개에 대하여 가. 인바운드·아웃바운드 NAT 동작 원리(DNAT·MASQUERADE·userland proxy) 나. 호스트 방화벽 우회 문제와 보안 대책 다. iptables 백엔드와 nftables 백엔드 비교 및 최신 동향을 설명하시오.",
  "intro": "컨테이너 포트 공개는 커널 netfilter 규칙을 Docker가 자동 생성하는 방식이라, 원리를 모르면 방화벽 정책과 충돌하거나 의도치 않은 노출이 생긴다.",
  "body": [
   "인바운드: PREROUTING/OUTPUT DNAT → FORWARD(DOCKER-USER → DOCKER-FORWARD → DOCKER ACCEPT) → conntrack, 루프백은 docker-proxy 중계",
   "아웃바운드: ip_forward, POSTROUTING MASQUERADE, FORWARD 정책 DROP, raw PREROUTING 직접 라우팅 차단(28.0)",
   "방화벽 우회와 대책: ufw INPUT 미경유, 0.0.0.0 기본 공개, 127.0.0.1 바인딩, host_binding_ipv4, DOCKER-USER와 ctorigdst, ICC·--internal",
   "nftables 백엔드(29.0.0 실험적): docker-bridges 테이블, DOCKER-USER 부재, 포워딩 미설정, 오버레이 미이전"
  ],
  "concl": "포트 공개는 \"기본 거부·루프백 바인딩·단일 진입점\"을 표준으로 정하고, nftables 전환은 기존 DOCKER-USER 정책을 이관 설계한 뒤 단계적으로 시험하는 것이 바람직하다.",
  "kw": [
   "DNAT",
   "MASQUERADE",
   "docker-proxy",
   "DOCKER-USER",
   "ufw",
   "127.0.0.1",
   "nftables",
   "ICC",
   "conntrack"
  ]
 },
 "rel": [
  "op-network-model",
  "op-net-troubleshoot",
  "op-security-model"
 ]
},
{
 "id": "op-overlay",
 "s": "op",
 "area": "네트워킹",
 "title": "멀티호스트 네트워크: overlay·macvlan·ipvlan",
 "kw": [
  "VXLAN",
  "UDP 4789",
  "VNI",
  "gossip(7946)",
  "attachable overlay",
  "macvlan",
  "ipvlan L2·L3",
  "MTU 오버헤드"
 ],
 "cues": [
  [
   "Docker overlay 네트워크의 데이터 평면과 제어 평면은?",
   "데이터 평면: 컨테이너 L2 프레임을 VXLAN(VNI로 네트워크 구분)으로 감싸 UDP 4789로 노드 간 전송. 제어 평면: Swarm 관리자(2377/tcp)가 네트워크 할당을 관리하고, 노드 간 7946/tcp·udp gossip으로 엔드포인트 위치(어느 컨테이너 IP·MAC이 어느 노드에 있는지)를 퍼뜨려 VXLAN FDB·ARP를 미리 채운다."
  ],
  [
   "overlay를 쓰기 위한 전제와 attachable 옵션의 의미는?",
   "호스트가 Swarm에 참여해야 하며 단독 컨테이너를 붙일 때도 마찬가지다. --attachable로 만든 overlay에만 docker run --network로 단독 컨테이너가 붙을 수 있고, 아니면 Swarm 서비스 전용이다. 노드 사이에 2377/tcp, 7946/tcp·udp, 4789/udp(--data-path-port로 변경 가능)가 열려 있어야 한다."
  ],
  [
   "VXLAN 캡슐화 오버헤드와 언더레이 MTU 1500에서의 오버레이 MTU는?",
   "바깥 IPv4 20 + UDP 8 + VXLAN 8 + 안쪽 이더넷 14 = 50바이트 → 오버레이 MTU 1450, 안쪽 TCP MSS 1410. 바깥이 IPv6면 40바이트라 70바이트 → 1430. 언더레이가 1400(클라우드·VPN)이면 1350이 된다. 안 맞추면 큰 패킷만 사라지는 PMTU 블랙홀이 생긴다."
  ],
  [
   "macvlan과 ipvlan의 차이는?",
   "macvlan: 컨테이너마다 고유 MAC을 부모 NIC에 추가, 모드 bridge·vepa·passthru·private, 802.1q 서브인터페이스(eth0.50)로 트렁크. 스위치·하이퍼바이저가 다중 MAC(프라미스큐어스)을 허용해야 하고 대부분의 클라우드가 차단. ipvlan: 부모 MAC을 공유, L2(같은 서브넷)·L3(라우팅, 브로드캐스트 없음)·L3S 모드, MAC 고갈·포트 보안 환경에 유리. 둘 다 호스트↔컨테이너 직접 통신은 커널이 막는다."
  ],
  [
   "macvlan 컨테이너가 호스트와 통신하지 못하는 이유와 우회책은?",
   "리눅스 macvlan은 부모 인터페이스와 그 위의 macvlan 인터페이스 사이 트래픽을 커널에서 전달하지 않는다. 우회: 호스트에 같은 부모로 macvlan 인터페이스를 하나 만들어 같은 서브넷 IP를 주거나, 컨테이너를 브리지 네트워크에도 함께 붙인다."
  ],
  [
   "Docker overlay와 쿠버네티스 CNI의 관계는?",
   "Docker overlay는 Swarm 전용 CNM 드라이버이고, 쿠버네티스는 CNI 플러그인(Flannel VXLAN, Calico IPIP·VXLAN·BGP, Cilium VXLAN·Geneve·네이티브 라우팅 등)이 같은 역할을 한다. 캡슐화·MTU·VNI 개념은 그대로 이어지므로 Docker overlay는 \"다음 계층\" 이해의 기초다."
  ]
 ],
 "notes": "## 1. 개념\n- 단일 호스트 브리지는 노드 밖으로 나가면 NAT를 거쳐 컨테이너 IP가 사라진다. **멀티호스트 네트워크**는 여러 노드의 컨테이너가 같은 L2·L3 공간처럼 통신하게 하는 방법으로, 두 계열이 있다.\n- **오버레이(overlay)**: 물리망(언더레이) 위에 터널로 가상망을 덧씌운다. Docker overlay 드라이버는 **VXLAN**(RFC 7348, 24비트 VNI, UDP 4789)을 쓴다.\n- **언더레이 직결**: macvlan·ipvlan으로 컨테이너를 물리 LAN에 직접 붙인다. 캡슐화가 없지만 물리망의 MAC·IP 정책에 종속된다.\n\n## 2. overlay 구성과 원리\n~~~text\n 노드1                                         노드2\n 컨테이너 10.0.1.5 ─ br0(overlay netns) ─ vxlan0      vxlan0 ─ br0 ─ 컨테이너 10.0.1.6\n                                 │ VNI 4097                 │\n                    eth0 192.0.2.11 ── UDP 4789 ──► eth0 192.0.2.12\n [바깥 Ethernet|바깥 IP|UDP 4789|VXLAN(VNI)|안쪽 Ethernet|안쪽 IP|데이터]\n 제어 평면: Swarm 관리자 2377/tcp, 노드 간 gossip 7946/tcp·udp → 원격 MAC·IP 위치를 FDB·ARP에 미리 기록\n~~~\n- 전제: 호스트가 **Swarm에 참여**해야 한다(단독 컨테이너를 붙일 때도). **--attachable** 로 만든 overlay에만 docker run --network로 단독 컨테이너를 붙일 수 있다.\n- 포트: 2377/tcp(관리), 7946/tcp·udp(노드 간 통신, 변경 불가), 4789/udp(데이터, docker swarm init --data-path-port로 변경).\n- 부가 네트워크: ingress(라우팅 메시용 기본 overlay), docker_gwbridge(overlay 컨테이너의 외부 출구 브리지).\n- **--opt encrypted**: VXLAN 수준에서 IPsec을 켠다. 성능 비용이 크고 Windows 노드에서는 지원하지 않는다.\n- 공식 문서는 한 호스트에 컨테이너가 약 1,000개에 이르면 커널 한계로 overlay가 불안정해질 수 있다고 적는다.\n\n## 3. macvlan·ipvlan 비교\n| 항목 | macvlan | ipvlan L2 | ipvlan L3 |\n|---|---|---|---|\n| MAC | 컨테이너마다 고유 | 부모 MAC 공유 | 부모 MAC 공유 |\n| 동작 계층 | L2 | L2(같은 서브넷) | L3 라우팅, 브로드캐스트·멀티캐스트 없음 |\n| 물리망 요구 | 다중 MAC 허용(프라미스큐어스) | 일반 스위치 | 상위 라우터에 경로 필요 |\n| 호스트↔컨테이너 | 커널이 차단 | 차단 | 차단 |\n| 클라우드 | 대부분 차단 | 제한적 | 상대적으로 유리 |\n| 커널 | 3.9 이상(4.0+ 권장) | 4.2 이상 | 4.2 이상 |\n| 트렁크 | parent=eth0.50 → 802.1q 서브인터페이스 자동 생성 | 동일 | 동일 |\n\n- 공통: Docker는 macvlan·ipvlan·host 네트워크에 방화벽 규칙을 만들지 않는다. 즉 -p와 NAT가 없고, 보안은 물리망 ACL·스위치 정책에 맡겨진다.\n\n## 4. MTU와 캡슐화 오버헤드 계산\n~~~python\n# VXLAN 캡슐화 오버헤드와 오버레이 MTU·TCP MSS 계산\nH = {'outer_ipv4': 20, 'outer_ipv6': 40, 'udp': 8, 'vxlan': 8, 'inner_eth': 14}\n\ndef overhead(ipv6=False):\n    return (H['outer_ipv6'] if ipv6 else H['outer_ipv4']) + H['udp'] + H['vxlan'] + H['inner_eth']\n\nassert overhead() == 50 and overhead(ipv6=True) == 70\nfor under in (1500, 1400, 9001):\n    v4, v6 = under - overhead(), under - overhead(ipv6=True)\n    print(f'언더레이 {under}: VXLAN MTU {v4}(IPv4 바깥) / {v6}(IPv6 바깥), 안쪽 TCP MSS {v4 - 40}')\nprint('IPv6 바깥 헤더 추가분:', overhead(True) - overhead(), '바이트')\nprint(f'1500 언더레이에서 TCP 데이터 효율: 직결 {(1500 - 40) / 1500:.1%} → VXLAN {(1500 - 50 - 40) / 1500:.1%}')\n# → 언더레이 1500: VXLAN MTU 1450(IPv4 바깥) / 1430(IPv6 바깥), 안쪽 TCP MSS 1410\n# → 언더레이 1400: VXLAN MTU 1350(IPv4 바깥) / 1330(IPv6 바깥), 안쪽 TCP MSS 1310\n# → 언더레이 9001: VXLAN MTU 8951(IPv4 바깥) / 8931(IPv6 바깥), 안쪽 TCP MSS 8911\n# → IPv6 바깥 헤더 추가분: 20 바이트\n# → 1500 언더레이에서 TCP 데이터 효율: 직결 97.3% → VXLAN 94.0%\n~~~\n- 이 20바이트 차이가 실제 버그로도 나타났다: Docker 29.10.0 릴리스 노트에 \"Swarm 데이터 경로가 IPv6일 때 overlay 인터페이스 MTU가 20바이트 크게 잡히던 문제 수정\"이 있다.\n\n## 5. 실행으로 관찰하기\nSwarm은 쓰지 않고, 두 컨테이너 사이에 VXLAN 터널을 손으로 만들어 overlay 데이터 평면을 재현한다(언더레이 MTU 1400 가정).\n~~~sh\n# 언더레이(브리지, MTU 1400) 위에 VNI 4242 VXLAN 터널 → MTU 자동 계산·캡슐화·DF 경계 확인\ndocker network create -o com.docker.network.driver.mtu=1400 $TID-underlay >/dev/null\nfor n in a b; do docker run -d --name $TID-$n --network $TID-underlay --cap-add NET_ADMIN --cap-add NET_RAW nicolaka/netshoot sleep 300 >/dev/null; done\nipa=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $TID-a)\nipb=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $TID-b)\nmk() { docker exec $1 ip link add vx0 type vxlan id 4242 remote $2 dstport 4789 dev eth0\n       docker exec $1 ip addr add $3/24 dev vx0; docker exec $1 ip link set vx0 up; }\nmk $TID-a $ipb 10.42.0.1; mk $TID-b $ipa 10.42.0.2\ndocker exec $TID-a cat /sys/class/net/eth0/mtu /sys/class/net/vx0/mtu | tr '\\n' ' '; echo   # → 1400 1350\ndocker exec -d $TID-b sh -c 'timeout 20 tcpdump -c1 -ni eth0 udp port 4789 > /tmp/cap.txt 2>/dev/null'\nsleep 2\ndocker exec $TID-a ping -c2 -W2 10.42.0.2 >/dev/null && echo \"오버레이 10.42.0.0/24 통신 성공\"   # → 오버레이 10.42.0.0/24 통신 성공\nfor i in $(seq 20); do if docker exec $TID-b grep -q VXLAN /tmp/cap.txt 2>/dev/null; then break; fi; sleep 0.5; done\ndocker exec $TID-b grep -o 'VXLAN, flags \\[I\\] (0x08), vni 4242' /tmp/cap.txt   # → VXLAN, flags [I] (0x08), vni 4242\ndocker exec $TID-a ping -c1 -W2 -M do -s 1322 10.42.0.2 >/dev/null && echo \"1322+28=1350B: DF로 통과\"   # → 1322+28=1350B: DF로 통과\ndocker exec $TID-a ping -c1 -W2 -M do -s 1323 10.42.0.2 >/dev/null 2>&1 || echo \"1323+28=1351B: Message too large\"   # → 1323+28=1351B: Message too large\n~~~\n\n~~~sh\n# macvlan: 부모 NIC 직결·고유 MAC·방화벽 규칙 없음 / ipvlan: 이 커널 지원 여부\ndocker network create -d macvlan -o parent=eth0 --subnet 198.18.142.0/24 $TID-mv >/dev/null\ndocker run -d --name $TID-m1 --network $TID-mv --ip 198.18.142.10 busybox sleep 300 >/dev/null\n[ \"$(docker exec $TID-m1 cat /sys/class/net/eth0/iflink)\" = \"$(cat /sys/class/net/eth0/ifindex)\" ] && echo \"컨테이너 eth0의 상위 링크 = 호스트 eth0(veth·브리지 없음)\"   # → 컨테이너 eth0의 상위 링크 = 호스트 eth0(veth·브리지 없음)\n[ \"$(docker exec $TID-m1 cat /sys/class/net/eth0/address)\" != \"$(cat /sys/class/net/eth0/address)\" ] && echo \"macvlan: 컨테이너 고유 MAC\"   # → macvlan: 컨테이너 고유 MAC\ndocker run --rm --network $TID-mv nicolaka/netshoot sh -c 'ip -d link show eth0 | grep -o \"macvlan mode [a-z]*\"; ping -c1 -W1 198.18.142.10 >/dev/null && echo \"같은 macvlan끼리 통신 성공\"'   # → macvlan mode bridge / 같은 macvlan끼리 통신 성공\n{ iptables -S; iptables -t nat -S; } | grep -c '198\\.18\\.142\\.' || true   # → 0\ndocker network create -d ipvlan -o parent=eth0 -o ipvlan_mode=l2 --subnet 198.18.143.0/24 $TID-iv >/dev/null\nif docker run --rm --network $TID-iv busybox true 2>/dev/null; then echo \"ipvlan L2 기동 성공\"; else echo \"ipvlan: 이 커널에서 미지원(operation not supported)\"; fi   # → ipvlan: 이 커널에서 미지원(operation not supported)\n~~~\n- 이 환경 커널에는 ipvlan 모듈이 없어 네트워크 객체는 만들어지지만 컨테이너 연결 시 \"operation not supported\"가 난다. ipvlan L2라면 컨테이너 MAC이 부모 eth0와 같게 보이는 것이 핵심 관찰점이다.\n\n## 6. 한계와 실무 연결\n- overlay: Swarm 의존, 방화벽에서 4789/udp 미개방 시 제어 평면은 정상인데 데이터만 안 되는 \"반쪽 장애\", 암호화 시 성능 저하. VXLAN은 인증이 없어 언더레이에서 4789를 외부에 노출하면 프레임 주입 위험이 있다.\n- macvlan: 클라우드 대부분이 차단, MAC 폭증, 호스트와 통신 불가. ipvlan L3는 상위 라우터에 경로 설정이 필요하다.\n- 쿠버네티스로: Docker overlay 대신 CNI(Flannel VXLAN, Calico, Cilium VXLAN·Geneve(UDP 6081)·네이티브 라우팅)가 같은 역할을 하며 MTU·캡슐화 계산은 그대로 적용된다. VXLAN 프로토콜 일반론은 네트워크 노트.\n\n> 기술사 포인트: overlay는 \"VXLAN 헤더 구조도 + 데이터 평면(UDP 4789)/제어 평면(2377·7946 gossip) 분리 + MTU 50바이트 계산\"을 반드시 넣고, macvlan·ipvlan은 MAC 정책·클라우드 제약·호스트 통신 불가를 비교표로 정리한 뒤 CNI로 이어 결론을 맺는다.",
 "sum": "Docker overlay는 Swarm 제어 평면(2377, gossip 7946)이 엔드포인트 위치를 퍼뜨리고 데이터는 VXLAN(UDP 4789, VNI)으로 캡슐화해 노드 간 L2를 잇는다. VXLAN은 IPv4 바깥 기준 50바이트를 더하므로 언더레이 MTU 1500이면 1450으로 맞춰야 PMTU 블랙홀을 피한다. macvlan(고유 MAC)·ipvlan(MAC 공유, L2·L3)은 캡슐화 없이 물리망에 직결하지만 물리망 정책·클라우드 제약·호스트 통신 불가의 한계가 있다.",
 "essay": {
  "q": "컨테이너 멀티호스트 네트워크에 대하여 가. Docker overlay 네트워크의 구조(VXLAN 데이터 평면과 제어 평면) 나. macvlan과 ipvlan의 비교 다. 캡슐화에 따른 MTU 설계와 쿠버네티스 CNI로의 확장을 설명하시오.",
  "intro": "노드 경계를 넘는 컨테이너 통신은 터널로 가상망을 덧씌우는 오버레이와 물리망에 직결하는 언더레이 방식으로 나뉘며, 선택에 따라 성능·운영 제약이 크게 달라진다.",
  "body": [
   "overlay 구조: VXLAN 헤더(VNI 24비트, UDP 4789), Swarm 관리자 2377·gossip 7946, FDB·ARP 사전 기록, attachable, ingress·docker_gwbridge, IPsec 암호화",
   "macvlan vs ipvlan 비교표: MAC 정책, L2·L3 모드, 802.1q 트렁크, 프라미스큐어스·클라우드 제약, 호스트 통신 불가와 우회",
   "MTU 설계: 50·70바이트 오버헤드 계산, 1450·1350 사례, PMTU 블랙홀 증상과 MSS, 점보 프레임",
   "CNI 확장: Flannel·Calico·Cilium의 VXLAN·Geneve·네이티브 라우팅, 같은 원리의 적용"
  ],
  "concl": "온프레미스 L2 통합이 필요할 때만 macvlan·ipvlan을, 그 외에는 오버레이를 쓰되 MTU·방화벽 포트를 설계 단계 체크리스트로 고정하는 것이 장애를 줄이는 길이다.",
  "kw": [
   "VXLAN",
   "VNI",
   "UDP 4789",
   "gossip",
   "Swarm",
   "macvlan",
   "ipvlan",
   "MTU",
   "CNI"
  ]
 },
 "rel": [
  "op-network-model",
  "op-swarm",
  "op-net-troubleshoot"
 ]
}
);
