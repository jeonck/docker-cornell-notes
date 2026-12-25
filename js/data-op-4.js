/* Docker 코넬 노트 데이터 (op4) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "op-monitoring",
 "s": "op",
 "area": "운영·관측",
 "title": "컨테이너 관측성: 메트릭·이벤트·추적",
 "kw": [
  "docker stats",
  "docker events",
  "system df",
  "metrics-addr",
  "cAdvisor",
  "OpenTelemetry",
  "레이블",
  "prune --filter"
 ],
 "cues": [
  [
   "컨테이너 환경의 관측 대상을 계층별로 나누고 각 계층의 대표 신호·도구를 말하면?",
   "① 호스트: CPU·메모리·디스크·커널(node_exporter) ② 엔진: dockerd·containerd 상태, API 지연(metrics-addr의 Prometheus 메트릭, docker events, OTel 추적) ③ 컨테이너: cgroup 기반 자원 사용량(docker stats, cAdvisor) ④ 애플리케이션: 요청률·오류율·지연(RED), 앱이 직접 내보내는 메트릭·로그·추적. 엔진 메트릭 엔드포인트는 Docker 자신만 보여 주므로 앱 관측은 별도로 계측해야 한다."
  ],
  [
   "docker stats의 값은 어디에서 오며, CPU % 계산과 메모리 사용량 표시에서 주의할 점은?",
   "dockerd가 컨테이너의 cgroup 통계(v1: memory.usage_in_bytes·cpuacct, v2: memory.current·cpu.stat)를 읽어 /containers/{id}/stats API로 내보낸 값이다. CPU %는 직전 샘플과의 컨테이너 CPU 시간 증가분 ÷ 시스템 CPU 시간 증가분 × online_cpus×100이며, online_cpus는 --cpus 할당량이 아니라 호스트 CPU 수다(이 환경 4). 메모리는 CLI가 페이지 캐시(inactive_file 등)를 빼고 보여 주므로 cgroup 원값과 다를 수 있다."
  ],
  [
   "docker events는 어떤 이벤트를 주며 운영 자동화에 어떻게 쓰는가?",
   "컨테이너(create·start·health_status·kill·die·destroy·oom·exec_*), 이미지(pull·tag·delete), 네트워크·볼륨·데몬·플러그인 이벤트를 스트림으로 준다. --since/--until로 구간을 재생하고 --filter(container·label·event·type)로 좁히며 --format으로 JSON을 뽑는다. die의 exitCode, kill의 signal, oom으로 재시작 원인을 분석하고 이벤트 수집기로 감사·알림 파이프라인을 만든다. 데몬 메모리에 보존되는 과거 이벤트는 제한적이라 장기 보관은 외부로 수집해야 한다."
  ],
  [
   "dockerd의 Prometheus 메트릭과 cAdvisor의 차이는?",
   "dockerd는 daemon.json의 metrics-addr(예: 127.0.0.1:9323) 설정 시 /metrics로 엔진 자체 메트릭(engine_daemon_* 등)을 내보내며, 공식 문서는 \"Docker 자신만 모니터링 가능\"하고 이름이 바뀔 수 있다고 명시한다. cAdvisor는 cgroup을 직접 읽어 컨테이너별 container_cpu_usage_seconds_total·container_memory_working_set_bytes 등을 내보내며 kubelet에도 내장돼 있다. 엔진 건강은 dockerd, 워크로드 자원은 cAdvisor로 나눠 본다."
  ],
  [
   "Docker 구성요소의 OpenTelemetry 지원을 공식 출처 기준으로 정리하면?",
   "① dockerd: Engine 25.0 릴리스 노트에 \"Add OpenTelemetry tracing\"(moby#45652)이 있고, 데몬 프로세스에 OTEL_EXPORTER_OTLP_ENDPOINT를 주면 OTLP로 추적을 보낸다(moby contrib/otel) ② Docker CLI: Engine 26.1.0부터 DOCKER_CLI_OTEL_EXPORTER_OTLP_ENDPOINT 설정 시 command.time 메트릭 전송, 기본 꺼짐 ③ Buildx·BuildKit: docker-container 빌더에 env.JAEGER_TRACE driver-opt로 추적 전송, buildx history trace로 빌드 추적 열람."
  ],
  [
   "레이블과 system df를 이용한 용량 관리 정책을 설계하면?",
   "system df로 Images·Containers·Local Volumes·Build Cache별 크기와 회수 가능량(Reclaimable)을 보고, 객체에 owner·team·ttl 같은 레이블을 붙여 prune --filter label=…·until=24h로 범위를 한정해 정리한다. Engine 23.0(API 1.42)부터 volume prune은 익명 볼륨만 지우고, 이름 있는 볼륨은 -a(CLI 23.0.5에 추가)가 필요하다. 빌드 캐시는 builder prune(--keep-storage 등)이나 BuildKit GC 설정으로 상한을 둔다. 전역 prune은 공유 호스트에서 남의 객체를 지우므로 금지한다."
  ]
 ],
 "notes": "## 1. 개념\n- 관측성(observability)은 메트릭(metrics)·로그(logs)·추적(traces) 세 신호와 **이벤트**로 \"외부 출력만 보고 내부 상태를 추론\"하는 능력이다. 컨테이너는 수명이 짧고 수가 많아 사람이 docker ps로 보는 방식이 통하지 않으므로, 신호를 **레이블(메타데이터)로 묶어 수집**하는 것이 핵심이다. 로그는 로깅 노트(op-logging) 참조.\n\n## 2. 계층별 관측 대상과 도구\n| 계층 | 신호 | 출처 | 대표 도구 |\n|---|---|---|---|\n| 호스트 | CPU·메모리·디스크·inode | /proc, 커널 | node_exporter |\n| 엔진 | API 지연, 작업 수, 데몬 상태 | dockerd metrics-addr, events | Prometheus, 이벤트 수집기 |\n| 컨테이너 | cgroup 자원 사용량, OOM, 재시작 | cgroup 파일, stats API | docker stats, cAdvisor |\n| 앱 | RED(요청률·오류·지연), 비즈니스 지표 | 앱 계측 | OTel SDK, Prometheus 클라이언트 |\n| 용량 | 이미지·볼륨·빌드 캐시 크기 | system df | prune 정책, BuildKit GC |\n\n~~~text\ncgroup 파일 ──▶ dockerd ──▶ /containers/{id}/stats ──▶ docker stats·수집기\n상태 변화  ──▶ dockerd 이벤트 버스 ──▶ /events ──▶ docker events·감사 파이프라인\ndockerd 내부 ──▶ metrics-addr /metrics(엔진 메트릭) · OTLP(추적, OTEL_EXPORTER_OTLP_ENDPOINT)\n~~~\n\n## 3. 이벤트: 생명주기를 재생하기\n- docker events는 과거 구간을 --since/--until로 재생할 수 있다. docker stop은 kill(signal=15) → 유예 → kill(signal=9) → die → stop 순으로, docker kill은 kill(9) → die(137)로 나타난다. 헬스체크도 exec_create·exec_die와 health_status 이벤트를 내므로 이벤트 종류로 필터링하자.\n\n~~~sh\n# 헬스체크가 붙은 컨테이너의 생명주기 이벤트를 구간 재생\nS=$(date +%s)\ndocker run -d --name $TID-ev --label obs.team=$TID --health-cmd true --health-interval 1s busybox sleep 60 >/dev/null\nuntil [ \"$(docker inspect -f '{{.State.Health.Status}}' $TID-ev)\" = healthy ]; do sleep 0.3; done\ndocker kill $TID-ev >/dev/null; docker wait $TID-ev >/dev/null; docker rm $TID-ev >/dev/null\nE=$(( $(date +%s) + 1 ))\nF=$(for e in create start health_status kill die destroy; do printf -- '--filter event=%s ' $e; done)\ndocker events --since $S --until $E --filter label=obs.team=$TID $F \\\n  --format '{{.Action}} {{with .Actor.Attributes.signal}}signal={{.}}{{end}}{{with .Actor.Attributes.exitCode}}exitCode={{.}}{{end}}' | sed 's/ $//'\n# → create\n# → start\n# → health_status: healthy\n# → kill signal=9\n# → die exitCode=137\n# → destroy\n~~~\n\n## 4. 메트릭: stats API와 cgroup 원값 대조\n- docker stats는 stats API의 연속 샘플(precpu_stats·cpu_stats)로 CPU %를 계산한다. online_cpus는 할당량이 아니라 **호스트 CPU 수**이므로 --cpus 0.5 컨테이너의 CPU %는 최대 50%가 아니라 \"호스트 1코어=100%\" 기준으로 읽어야 한다.\n\n~~~sh\ndocker run -d --name $TID-st --memory 64m --cpus 0.5 --pids-limit 50 busybox sleep 120 >/dev/null\ndocker stats --no-stream --format '{{.Name}}|{{.MemUsage}}|{{.PIDs}}' $TID-st \\\n  | awk -F'|' '{split($2,a,\" / \"); print $1, \"한도=\"a[2], \"PIDs=\"$3}'       # → op-monitoring-st 한도=64MiB PIDs=1\ncurl -s --unix-socket /var/run/docker.sock \\\n  \"http://localhost/v1.57/containers/$TID-st/stats?stream=false&one-shot=true\" \\\n  | jq -r '\"limit=\\(.memory_stats.limit) pids.limit=\\(.pids_stats.limit) online_cpus=\\(.cpu_stats.online_cpus)\"'\n# → limit=67108864 pids.limit=50 online_cpus=4\ndocker exec $TID-st sh -c 'if [ -f /sys/fs/cgroup/cgroup.controllers ]; then\n  echo \"v2 memory.max=$(cat /sys/fs/cgroup/memory.max) cpu.max=$(cat /sys/fs/cgroup/cpu.max)\"; else\n  echo \"v1 memory.limit_in_bytes=$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes) cfs=$(cat /sys/fs/cgroup/cpu/cpu.cfs_quota_us)/$(cat /sys/fs/cgroup/cpu/cpu.cfs_period_us)\"; fi'\n# → v1 memory.limit_in_bytes=67108864 cfs=50000/100000\n~~~\n\n## 5. 엔진 메트릭·추적\n- **metrics-addr**: daemon.json에 \"metrics-addr\": \"127.0.0.1:9323\"을 넣고 재시작하면 /metrics가 열린다. 0.0.0.0은 네트워크 노출이므로 피한다. 공식 문서는 Docker 자신만 모니터링되며 메트릭 이름이 바뀔 수 있다고 경고한다.\n- **추적**: Engine 25.0에서 dockerd에 OpenTelemetry 추적이 들어갔고(moby#45652) 데몬 환경 변수 OTEL_EXPORTER_OTLP_ENDPOINT로 켠다. CLI는 26.1.0부터 DOCKER_CLI_OTEL_EXPORTER_OTLP_ENDPOINT로 command.time 메트릭을 보낸다. Buildx·BuildKit은 env.JAEGER_TRACE driver-opt로 추적을 보내며, buildx history trace로 지난 빌드의 추적을 열 수 있다.\n- **cAdvisor**: cgroup을 직접 읽는 컨테이너 메트릭 수집기로, kubelet이 내장해 쿠버네티스 /metrics/cadvisor가 같은 데이터를 준다.\n\n## 6. 용량 관리: system df·레이블·필터 prune\n- Engine 23.0(API 1.42)부터 docker volume prune은 **익명 볼륨만** 지우며, 이름 있는 볼륨까지 지우려면 -a(CLI 23.0.5에 추가)가 필요하다. 공유 호스트에서는 레이블·until 필터로 범위를 반드시 좁힌다.\n\n~~~sh\ndocker volume create --label obs.owner=$TID $TID-vol >/dev/null\ndocker run -d --name $TID-a --label obs.owner=$TID -v $TID-vol:/data busybox sleep 60 >/dev/null\ndocker system df --format '{{.Type}}' | paste -sd, -                       # → Images,Containers,Local Volumes,Build Cache\ndocker system df -v --format '{{json .Volumes}}' \\\n  | jq -r --arg p \"$TID\" '.[] | select(.Name|startswith($p)) | \"\\(.Name) links=\\(.Links)\"'   # → op-monitoring-vol links=1\ndocker stop -t 0 $TID-a >/dev/null\ndocker container prune -f --filter label=obs.owner=$TID | grep -c '^[0-9a-f]\\{64\\}$'      # → 1\ndocker volume prune -f --filter label=obs.owner=$TID | grep -c \"^$TID-vol$\" || true       # → 0\ndocker volume prune -af --filter label=obs.owner=$TID | grep -c \"^$TID-vol$\"              # → 1\n~~~\n\n## 7. 실무 연결·최신 동향\n- 플랫폼 팀 표준: 모든 객체에 소유자·서비스·환경 레이블, OCI 주석(org.opencontainers.image.source·revision)으로 이미지 출처 추적, 이벤트는 외부로 수집(데몬 메모리 보존분은 제한적), 빌드 캐시는 GC 상한.\n- 쿠버네티스에서는 kubelet(cAdvisor)·kube-state-metrics·OTel Collector가 같은 역할을 하는 다음 계층이다.\n\n> 기술사 포인트: \"관측 계층표 → 데이터 경로(cgroup→stats API, 이벤트 버스, metrics-addr, OTLP) → 실행 근거(events 재생, stats와 cgroup 대조) → 용량 정책(레이블·필터 prune)\" 순서로 쓰고, 엔진 메트릭이 앱을 대신하지 못한다는 한계를 견해로 붙인다.",
 "sum": "컨테이너 관측은 호스트·엔진·컨테이너·앱·용량 계층으로 나누고, docker stats(cgroup 기반 stats API), docker events(생명주기 재생), metrics-addr(엔진 메트릭), OTel 추적(dockerd 25.0, CLI 26.1, BuildKit)을 조합한다. 컨테이너 자원은 cAdvisor, 앱 지표는 앱 계측으로 따로 수집하며, 용량은 system df와 레이블·필터 prune으로 관리한다.",
 "essay": {
  "q": "대규모 컨테이너 운영 환경의 관측성 체계를 구축하려 한다. 가. 관측 대상 계층과 신호 나. Docker 엔진이 제공하는 관측 수단(stats·events·메트릭·추적)의 원리 다. 용량 관리 정책 라. 쿠버네티스로의 확장 방안을 논하시오.",
  "intro": "컨테이너는 짧은 수명과 높은 밀도 때문에 개별 확인이 불가능하므로, 레이블로 묶인 메트릭·이벤트·추적을 자동 수집하는 관측 체계가 필요하다.",
  "body": [
   "관측 계층: 호스트·엔진·컨테이너·앱·용량, RED/USE 지표, 레이블·OCI 주석 메타데이터",
   "엔진 수단: cgroup→stats API(CPU % 계산·online_cpus), events 재생과 필터, metrics-addr 엔진 메트릭, dockerd·CLI·BuildKit OTel 추적",
   "용량 정책: system df 회수 가능량, 레이블·until 필터 prune, 익명 볼륨 prune 기본값, BuildKit GC 상한",
   "확장: cAdvisor·kube-state-metrics·OTel Collector, 이벤트 외부 보관, 경보·SLO 연계"
  ],
  "concl": "엔진이 주는 신호는 플랫폼의 건강을 보여 줄 뿐이므로 앱 계측과 레이블 표준을 함께 강제해야 관측성이 완성된다.",
  "kw": [
   "docker stats",
   "cgroup",
   "docker events",
   "metrics-addr",
   "cAdvisor",
   "OpenTelemetry",
   "레이블",
   "system df",
   "prune"
  ]
 },
 "rel": [
  "op-logging",
  "op-resources",
  "op-health-restart"
 ]
},
{
 "id": "op-swarm",
 "s": "op",
 "area": "운영·관측",
 "title": "Docker Swarm과 오케스트레이션 개념",
 "kw": [
  "swarm init",
  "Raft 쿼럼",
  "서비스·태스크",
  "라우팅 메시",
  "VIP",
  "롤링 업데이트",
  "docker secret",
  "docker stack"
 ],
 "cues": [
  [
   "Swarm 모드의 구성 요소(매니저·워커)와 매니저 사이 합의 방식은?",
   "매니저는 클러스터 상태(서비스·태스크·시크릿)를 Raft 합의로 복제·저장하고 스케줄링과 API를 담당하며, 워커는 배정받은 태스크(컨테이너)를 실행한다. 리더 매니저 하나가 로그를 복제하고 과반 확인 시 커밋한다. Raft 로그는 /var/lib/docker/swarm 아래에 저장되고 저장 시 암호화되며, --autolock으로 그 키를 잠글 수 있다. 노드 간 통신은 상호 TLS(mTLS)이고 인증서는 자동 회전한다."
  ],
  [
   "매니저 수 N에 대한 쿼럼과 장애 허용 수 공식, 그리고 홀수 권장의 이유는?",
   "쿼럼 = ⌊N/2⌋+1, 허용 장애 수 = ⌊(N−1)/2⌋. N=3은 1대, 5는 2대, 7은 3대 장애를 견딘다. N=4는 쿼럼 3으로 허용 장애가 1대뿐이라 3대와 같으면서 장애 확률·합의 비용만 늘어나므로 홀수를 쓴다. 쿼럼을 잃으면 기존 태스크는 계속 돌지만 서비스 생성·변경 같은 관리 작업이 불가능해지고, 복구는 --force-new-cluster로 한다."
  ],
  [
   "서비스·태스크·컨테이너의 관계와 replicated·global 모드 차이는?",
   "서비스는 원하는 상태(이미지·복제 수·네트워크·업데이트 정책)의 선언이고, 오케스트레이터가 이를 태스크(스케줄링 단위, 슬롯)로 쪼개 노드에 배정하며 태스크마다 컨테이너 하나가 실행된다. replicated는 지정한 복제 수만큼, global은 조건에 맞는 노드마다 하나씩 실행한다(모니터링 에이전트 등). 일회성 작업용 replicated-job·global-job 모드도 있다."
  ],
  [
   "라우팅 메시와 VIP 로드밸런싱의 동작 원리는?",
   "서비스를 -p로 공개하면 ingress 오버레이 네트워크와 IPVS로 모든 노드의 해당 포트가 서비스 태스크로 분산된다(태스크가 없는 노드로 들어와도 전달). 서비스 내부 이름은 내장 DNS에서 가상 IP(VIP) 하나로 풀리고 커널 IPVS가 태스크 IP로 분산하며, tasks.<서비스> 이름은 태스크 IP 전체를 준다. --endpoint-mode dnsrr이면 VIP 없이 DNS 라운드로빈을 쓴다."
  ],
  [
   "Swarm 롤링 업데이트·롤백의 주요 파라미터는?",
   "--update-parallelism(동시 교체 수), --update-delay(배치 간격), --update-order(stop-first 기본, start-first), --update-monitor(실패 관찰 시간, 기본 5s), --update-failure-action(pause 기본, continue, rollback), --update-max-failure-ratio. 롤백은 docker service rollback 또는 실패 시 자동 롤백으로 PreviousSpec(직전 명세)으로 되돌리고 --rollback-* 파라미터를 따른다."
  ],
  [
   "Swarm 시크릿·컨피그의 저장·전달 방식과 쿠버네티스 Secret과의 차이는?",
   "시크릿은 매니저의 Raft 로그에 암호화되어 저장되고, 그 시크릿이 필요한 태스크가 배정된 노드에만 mTLS로 전달되어 컨테이너의 /run/secrets/<이름>에 tmpfs로 마운트된다(디스크에 평문으로 남지 않음). 컨피그는 비밀이 아닌 설정 파일용으로 컨테이너 파일시스템 경로에 마운트된다. 둘 다 불변이라 교체는 새 이름으로 만들고 서비스를 업데이트한다. 쿠버네티스 Secret은 etcd 저장 시 암호화가 별도 설정(EncryptionConfiguration)이다."
  ]
 ],
 "notes": "## 1. 개념\n- **Swarm 모드**는 Docker Engine에 내장된 오케스트레이터(SwarmKit)로, docker swarm init 한 번으로 매니저가 되고 docker service로 \"원하는 상태(desired state)\"를 선언하면 조정 루프(reconciliation loop)가 실제 상태를 맞춘다. 쿠버네티스와 같은 선언형·조정 모델을 더 작은 개념 집합으로 구현했다.\n\n## 2. 구성과 원리\n~~~text\n            ┌──────── 매니저(Raft 3대: 리더 1 + 팔로워 2) ────────┐\ndocker CLI ─▶ API → 오케스트레이터 → 할당자(IP) → 스케줄러 → 디스패처\n            └─────────────── mTLS(2377/tcp) ────────────────────┘\n                     │ 태스크 배정                │\n               워커(에이전트 → 실행기 → 컨테이너)   워커 ...\n노드 간: 7946 tcp/udp(gossip), 4789/udp(VXLAN 데이터), 암호화 오버레이는 ESP\n~~~\n- **Raft**: 리더가 로그를 복제하고 과반(쿼럼) 확인 후 커밋한다. 쿼럼 상실 시 실행 중인 태스크는 유지되지만 관리 작업은 멈춘다.\n- **보안 기본값**: 노드 인증서 기반 mTLS, 인증서 자동 회전(기본 90일), 조인 토큰(매니저용·워커용 분리), Raft 저장 암호화와 --autolock.\n- **네트워크**: ingress(라우팅 메시용) 오버레이와 docker_gwbridge가 자동 생성된다. 서비스 이름 → VIP(IPVS), tasks.<서비스> → 태스크 IP 목록. VXLAN 일반론은 네트워크 노트.\n\n~~~python\n# 매니저 수에 따른 쿼럼과 허용 장애 수\nfor n in range(1, 8):\n    q = n // 2 + 1\n    f = (n - 1) // 2\n    print(f'매니저 {n}대: 쿼럼 {q}, 허용 장애 {f}' + (' (짝수: 이득 없음)' if n % 2 == 0 else ''))\n# → 매니저 1대: 쿼럼 1, 허용 장애 0\n# → 매니저 2대: 쿼럼 2, 허용 장애 0 (짝수: 이득 없음)\n# → 매니저 3대: 쿼럼 2, 허용 장애 1\n# → 매니저 4대: 쿼럼 3, 허용 장애 1 (짝수: 이득 없음)\n# → 매니저 5대: 쿼럼 3, 허용 장애 2\n# → 매니저 6대: 쿼럼 4, 허용 장애 2 (짝수: 이득 없음)\n# → 매니저 7대: 쿼럼 4, 허용 장애 3\n~~~\n\n## 3. 실행: 단일 노드 swarm에서 서비스·VIP·롤링 업데이트·롤백\n- 단일 노드라 장애 허용은 0이지만 서비스 → 태스크 조정, VIP DNS, 업데이트·롤백의 PreviousSpec을 관찰할 수 있다. 끝나면 trap으로 swarm을 떠난다.\n\n~~~sh\ntrap 'docker swarm leave --force >/dev/null 2>&1 || true; docker network rm docker_gwbridge >/dev/null 2>&1 || true' EXIT\ndocker swarm init --advertise-addr 127.0.0.1 >/dev/null\ndocker info --format '{{.Swarm.LocalNodeState}} 매니저={{.Swarm.ControlAvailable}} 매니저수={{.Swarm.Managers}} 노드수={{.Swarm.Nodes}}'\n# → active 매니저=true 매니저수=1 노드수=1\ndocker node ls --format '{{.Self}} {{.Status}} {{.Availability}} {{.ManagerStatus}}'   # → true Ready Active Leader\ndocker network create -d overlay --attachable $TID-net >/dev/null\nS=$TID-web\ndocker service create -q --name $S --network $TID-net --replicas 3 --no-resolve-image \\\n  --stop-grace-period 1s --update-parallelism 2 --update-delay 0s --update-monitor 1s \\\n  --rollback-parallelism 2 --rollback-monitor 1s \\\n  busybox sh -c 'trap \"exit 0\" TERM; while :; do sleep 1; done' >/dev/null\ndocker service ls --filter name=$S --format '{{.Name}} {{.Mode}} {{.Replicas}}'      # → op-swarm-web replicated 3/3\ndocker run --rm --network $TID-net nicolaka/netshoot sh -c \"\n  for i in \\$(seq 20); do [ \\$(dig +short tasks.$S | wc -l) -eq 3 ] && break; sleep 0.5; done\n  echo 서비스이름=\\$(dig +short $S | wc -l)개IP tasks=\\$(dig +short tasks.$S | wc -l)개IP\"\n# → 서비스이름=1개IP tasks=3개IP\ndocker service scale $S=5 >/dev/null\ndocker service ls --filter name=$S --format '{{.Replicas}}'                            # → 5/5\ndocker service update -q --image alpine:3.22 --no-resolve-image $S >/dev/null\ndocker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}} prev={{.PreviousSpec.TaskTemplate.ContainerSpec.Image}}' $S\n# → alpine:3.22 prev=busybox:latest\ndocker service rollback -q $S >/dev/null\ndocker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}} {{.UpdateStatus.State}}' $S\n# → busybox:latest rollback_completed\ndocker service rm $S >/dev/null\n~~~\n\n## 4. 스택·시크릿\n- **스택**: docker stack deploy -c compose.yaml 이름 — Compose 명세의 deploy 키(replicas·update_config·resources·placement)를 Swarm 서비스로 변환한다. docker compose와 달리 build는 무시되므로 이미지는 레지스트리에 있어야 한다.\n- 같은 compose.yaml을 swarm 없이 docker compose로 올리면 deploy.replicas·resources는 반영되지만 VIP가 없어 서비스 이름이 컨테이너 IP 여러 개(DNS 라운드로빈)로 풀린다 — 위 swarm 실행의 \"1개 IP(VIP)\"와 대조된다.\n\n~~~yaml\n# file: compose.yaml\nservices:\n  web:\n    image: busybox\n    command: [\"sh\", \"-c\", \"trap 'exit 0' TERM; while :; do sleep 1; done\"]\n    deploy:\n      replicas: 3\n      update_config: {parallelism: 1, order: start-first, failure_action: rollback}\n      resources:\n        limits: {memory: 32M}\n~~~\n\n~~~sh\ndocker stack config -c compose.yaml | grep -E '^version|replicas|memory:'   # swarm 없이 스택 형식으로 변환만\n# → version: \"3.13\"\n# →       replicas: 3\n# →           memory: \"33554432\"\ndocker compose -p $TID up -d --wait >/dev/null 2>&1\ndocker compose -p $TID ps --format '{{.Name}}' | sort\n# → op-swarm-web-1\n# → op-swarm-web-2\n# → op-swarm-web-3\ndocker inspect -f '{{.HostConfig.Memory}}' $TID-web-1                       # → 33554432\ndocker run --rm --network ${TID}_default nicolaka/netshoot sh -c 'echo web=$(dig +short web | wc -l)개IP'   # → web=3개IP\ndocker compose -p $TID down >/dev/null 2>&1\n~~~\n- **시크릿**: Raft에 암호화 저장, 필요한 노드에만 전달, 컨테이너 /run/secrets/<이름>에 tmpfs 마운트. 컨피그는 비밀 아닌 설정 파일. 둘 다 불변이라 회전은 새 이름 + service update(상세는 op-secrets).\n\n## 5. Swarm vs Kubernetes\n| 구분 | Swarm 모드 | Kubernetes |\n|---|---|---|\n| 설치·구성 | 엔진 내장, swarm init 한 줄 | 컨트롤 플레인·CNI·CSI 등 조립 |\n| 상태 저장 | 매니저 내장 Raft | etcd(Raft) 별도 |\n| 단위 | 서비스·태스크·스택 | Pod·Deployment·StatefulSet 등 |\n| 서비스 노출 | 라우팅 메시(ingress+IPVS)·VIP | Service(kube-proxy/eBPF)·Ingress·Gateway API |\n| 보안 기본값 | mTLS·인증서 회전 자동 | 구성 의존(RBAC·PSS·NetworkPolicy) |\n| 확장성 | CRD·오퍼레이터 없음 | CRD·오퍼레이터 생태계 |\n| 적합 영역 | 소규모·엣지·단순 운영 | 대규모·멀티테넌트·플랫폼 구축 |\n\n## 6. 실무 연결·최신 동향\n- 2026년 Swarm 모드는 Docker Engine(29.x)에 계속 포함되어 있고 docs.docker.com에 문서가 유지된다. Mirantis는 2025년 7월 1일 Swarm 지원을 \"5년 더\" 연장한다고 발표했다(MKE의 핵심 구성요소, 정확한 종료 연도는 보도자료에 명시 없음).\n- 장애 사례: 매니저 짝수 배치, 매니저를 한 가용 영역에 몰아 동시 상실, 매니저에 무거운 워크로드 배치(--availability drain 권장), 조인 토큰 유출(토큰 회전: docker swarm join-token --rotate).\n- 쿠버네티스는 같은 조정 루프를 확장 가능한 API(CRD)로 일반화한 다음 계층이다(im-to-k8s).\n\n> 기술사 포인트: \"선언형 조정 모델 → 구성도(매니저 Raft·워커·포트) → 쿼럼 공식과 홀수 근거 → 라우팅 메시·VIP → 롤링 업데이트 파라미터 → K8s 비교표\" 순서로 쓰고, 조직 규모·운영 역량에 따른 선택 기준을 견해로 제시한다.",
 "sum": "Swarm 모드는 엔진 내장 오케스트레이터로, 매니저가 Raft로 상태를 합의하고(쿼럼 ⌊N/2⌋+1, 홀수 배치) 서비스를 태스크로 나눠 워커에 배정한다. 라우팅 메시와 VIP(IPVS)로 부하를 분산하고, 롤링 업데이트·롤백·시크릿을 기본 제공한다. 단순 운영에는 강하지만 확장 API가 없어 대규모 플랫폼은 쿠버네티스가 다음 계층이 된다.",
 "essay": {
  "q": "컨테이너 오케스트레이션 도입을 검토하고 있다. 가. Docker Swarm 모드의 구성과 Raft 기반 합의(쿼럼 계산 포함) 나. 서비스 디스커버리·로드밸런싱(라우팅 메시·VIP) 다. 무중단 배포(롤링 업데이트·롤백) 라. Swarm과 Kubernetes 비교 및 선택 기준을 논하시오.",
  "intro": "오케스트레이터는 원하는 상태를 선언하면 조정 루프가 실제 상태를 맞추는 제어 시스템이며, Swarm은 이를 엔진 내장 형태로 가장 단순하게 구현한다.",
  "body": [
   "구성: 매니저(API·오케스트레이터·스케줄러·디스패처)·워커, Raft 리더·로그 복제, 쿼럼 ⌊N/2⌋+1·허용 장애 ⌊(N−1)/2⌋, mTLS·autolock",
   "디스커버리: 내장 DNS, 서비스 이름→VIP(IPVS), tasks.<서비스>, ingress 라우팅 메시, dnsrr",
   "배포: update-parallelism·delay·order·monitor·failure-action, PreviousSpec 롤백, 헬스체크 연계",
   "비교: 설치·상태 저장·확장성(CRD)·보안 기본값·생태계, Mirantis 지원 연장 등 2026년 위치"
  ],
  "concl": "소규모·엣지에는 Swarm의 단순성이, 플랫폼 표준화와 확장에는 쿠버네티스가 유리하므로 운영 역량과 요구 규모로 선택해야 한다.",
  "kw": [
   "매니저",
   "Raft",
   "쿼럼",
   "태스크",
   "라우팅 메시",
   "VIP",
   "롤링 업데이트",
   "롤백",
   "Kubernetes"
  ]
 },
 "rel": [
  "op-overlay",
  "im-to-k8s",
  "op-secrets"
 ]
},
{
 "id": "op-security-model",
 "s": "op",
 "area": "컨테이너 보안",
 "title": "컨테이너 보안 위협 모델과 다층 방어",
 "kw": [
  "NIST SP 800-190",
  "신뢰 경계",
  "커널 공유",
  "CIS Docker Benchmark",
  "docker-bench-security",
  "--cap-drop ALL",
  "no-new-privileges",
  "docker.sock"
 ],
 "cues": [
  [
   "NIST SP 800-190의 컨테이너 위험 5분류와 각 대표 위협은?",
   "① 이미지: 취약점, 설정 오류, 악성코드, 내장 비밀정보, 신뢰할 수 없는 이미지 ② 레지스트리: 평문 연결, 오래된 이미지, 인증·인가 부족 ③ 오케스트레이터: 관리 접근 무제한, 무단 접근, 워크로드 간 네트워크 분리 미흡, 민감도가 다른 워크로드 혼합 ④ 컨테이너(런타임): 런타임 취약점, 무제한 네트워크 접근, 안전하지 않은 런타임 설정, 앱 취약점, 비인가 컨테이너 ⑤ 호스트 OS: 큰 공격 면, 커널 공유, OS 구성요소 취약점, 사용자 접근 권한, 호스트 파일시스템 변조."
  ],
  [
   "컨테이너의 핵심 신뢰 경계가 가상머신보다 약한 이유와 그 함의는?",
   "모든 컨테이너가 호스트 커널 하나를 공유하므로 커널 취약점 하나가 격리 전체를 무너뜨린다(VM은 하이퍼바이저라는 작은 경계). 네임스페이스는 \"보이는 것\"을, cgroup은 \"쓰는 양\"을 제한할 뿐 시스템 콜 공격 면은 그대로다. 따라서 capabilities 축소·seccomp·LSM·비루트 사용자·user 네임스페이스로 커널 공격 면을 줄이고, 신뢰 수준이 다른 워크로드는 gVisor·Kata 같은 샌드박스나 별도 노드로 분리한다."
  ],
  [
   "Docker 데몬 소켓(docker.sock)과 docker 그룹이 위험한 이유는?",
   "dockerd는 root로 실행되고 소켓 API는 인증 없이 \"호스트 루트 디렉터리를 마운트한 privileged 컨테이너 생성\"까지 허용하므로, 소켓에 접근할 수 있으면 사실상 호스트 root다. 컨테이너에 -v /var/run/docker.sock을 주거나 사용자를 docker 그룹에 넣는 것은 root 권한 위임과 같다. 대안은 rootless 모드, 소켓 프록시로 API 제한, 인가 플러그인, TCP 노출 시 mTLS, CI에서 데몬리스 빌더 사용이다."
  ],
  [
   "다층 방어를 빌드·배포·런타임·호스트 단계별로 정리하면?",
   "① 빌드: 최소 베이스 이미지, 멀티스테이지, USER 비루트, 비밀정보는 --mount=type=secret, SBOM·취약점 스캔 ② 배포: 레지스트리 인증·TLS, 다이제스트 고정, 서명·출처 증명 검증(admission) ③ 런타임: --cap-drop ALL 후 필요한 것만 추가, no-new-privileges, --read-only+tmpfs, seccomp·AppArmor/SELinux, 자원 한도(memory·pids), privileged·호스트 네임스페이스·민감 마운트 금지 ④ 호스트: 최소 OS, 커널 패치, 데몬 소켓 보호, rootless/userns-remap, 감사 로그, CIS 점검."
  ],
  [
   "CIS Docker Benchmark의 구성과 최신 판, docker-bench-security의 관계는?",
   "CIS Docker Benchmark는 호스트 구성, 데몬 구성, 데몬 설정 파일 권한, 이미지·빌드 파일, 컨테이너 런타임, 보안 운영 등의 장으로 Level 1·2 권고를 제시한다. CIS 월간 공지 기준 v1.8.0이 2025년 8월 공지에, v1.9.0(Docker v29.x 지원)이 2026년 11월 공지에 실렸다. docker-bench-security는 Docker가 공개한 점검 스크립트로 README상 CIS v1.6.0 기반이라 최신 판 항목과 차이가 있다."
  ],
  [
   "\"안전하지 않은 기본 실행\"과 \"하드닝 실행\"을 /proc/self/status로 비교하면 무엇이 달라지는가?",
   "기본 실행은 UID 0, CapEff 0x00000000a80425fb(14개 capability), NoNewPrivs 0, 루트 FS 쓰기 가능, pids 무제한이다. --user 65534:65534 --cap-drop ALL --security-opt no-new-privileges --read-only --pids-limit 64를 주면 UID 65534, CapEff 0, NoNewPrivs 1, 루트 FS 읽기 전용(쓰기 시 Read-only file system), pids.max 64가 된다. 두 경우 모두 Seccomp 2(필터 모드)로 기본 seccomp 프로필은 켜져 있다."
  ]
 ],
 "notes": "## 1. 개념\n- 컨테이너 보안 위협 모델은 \"무엇을(자산) 누가(공격자) 어디로(공격 면·신뢰 경계) 공격하나\"를 컨테이너 수명주기 전체에 대해 정리한 것이다. 출발점은 NIST SP 800-190(Application Container Security Guide)의 5분류이고, 대응은 단일 통제가 아니라 **다층 방어(defense in depth)** 로 설계한다. 이 노트는 Docker 구현 관점(옵션·파일·필드)에 집중하며 쿠버네티스 4C·PSS 등은 정보보안 노트 참조.\n\n## 2. 위협 모델: 5분류와 신뢰 경계\n| 분류(SP 800-190) | 대표 위협 | Docker 구현 관점 대응 |\n|---|---|---|\n| 이미지 | 취약점, 내장 비밀, 악성 베이스 | 최소 베이스, 스캔(op-image-scan), --mount=type=secret |\n| 레지스트리 | 평문 통신, 오래된 이미지, 약한 인증 | TLS, 다이제스트 고정, 서명 검증(op-supply-chain) |\n| 오케스트레이터 | 과도한 관리 권한, 워크로드 혼합 | 데몬 소켓 보호, 인가, 노드 분리 |\n| 컨테이너 | 런타임 취약점, 위험한 실행 옵션 | cap-drop, no-new-privileges, read-only, seccomp |\n| 호스트 OS | 커널 공유, 큰 공격 면 | 최소 OS, 패치, rootless·userns, 감사 |\n- SP 800-190(2017.9)은 대응책을 위 5계층에 하드웨어(신뢰 부팅·이미지까지 이어지는 신뢰 체인)를 더한 6계층으로 제시한다.\n\n~~~text\n[공격자] → 이미지 공급망 → 레지스트리 → (docker.sock = 호스트 root) → dockerd(root)\n                                                     ↓\n                    컨테이너 프로세스 ── 시스템 콜 ──▶ [공유 커널]  ← 가장 중요한 신뢰 경계\n                    (ns: 보이는 것 · cgroup: 쓰는 양 · caps/seccomp/LSM: 할 수 있는 일)\n~~~\n- 핵심은 ① 커널 공유(커널 취약점 = 격리 붕괴, 상세는 op-escape) ② 데몬 소켓(접근 = 호스트 root) ③ 위험한 기본값(root 사용자, 쓰기 가능 루트 FS, 자원 무제한)이다.\n\n## 3. 실행: 기본 실행 vs 하드닝 실행\n- 이 환경의 Security Options는 seccomp(builtin)뿐이며 AppArmor·SELinux는 없다(/sys/module/apparmor 없음) → LSM은 설명만.\n\n~~~sh\n# 같은 명령을 기본 옵션과 하드닝 옵션으로 실행해 커널이 보는 권한 상태를 비교\nprobe='printf \"uid=%s \" $(id -u)\nawk \"/^(CapEff|NoNewPrivs|Seccomp):/{printf \\\"%s%s \\\", \\$1, \\$2}\" /proc/self/status\ntouch /x 2>/dev/null && printf \"rootfs=rw \" || printf \"rootfs=ro \"\necho \"pids.max=$(cat /sys/fs/cgroup/pids/pids.max 2>/dev/null || cat /sys/fs/cgroup/pids.max)\"'\ndocker run --rm busybox sh -c \"$probe\"\n# → uid=0 CapEff:00000000a80425fb NoNewPrivs:0 Seccomp:2 rootfs=rw pids.max=max\ndocker run --rm --user 65534:65534 --cap-drop ALL --security-opt no-new-privileges \\\n  --read-only --tmpfs /tmp:rw,noexec,nosuid,size=16m --pids-limit 64 --memory 64m busybox sh -c \"$probe\"\n# → uid=65534 CapEff:0000000000000000 NoNewPrivs:1 Seccomp:2 rootfs=ro pids.max=64\npython3 -c \"\nfor name, h in [('기본', 0xa80425fb), ('하드닝', 0), ('privileged(커널 6.18)', (1 << 41) - 1)]:\n    print(f'{name}: capability {h.bit_count()}개')\"\n# → 기본: capability 14개\n# → 하드닝: capability 0개\n# → privileged(커널 6.18): capability 41개\n~~~\n\n## 4. 실행: 신뢰 경계 확인과 미니 CIS 점검\n- docker.sock을 받은 컨테이너는 데몬에 \"호스트 / 를 마운트한 컨테이너\"를 요청할 수 있다. 아래는 읽기만 하지만, 같은 방법으로 호스트를 변경할 수 있다.\n\n~~~sh\ndocker run -d --name $TID-bad --privileged --pid host -v /var/run/docker.sock:/var/run/docker.sock busybox sleep 60 >/dev/null\ndocker run -d --name $TID-good --read-only --cap-drop ALL --security-opt no-new-privileges \\\n  --user 65534:65534 --pids-limit 64 --memory 64m busybox sleep 60 >/dev/null\n# ① 소켓 = 호스트 root: 소켓을 마운트한 docker:cli 컨테이너가 호스트 파일시스템을 읽음\ndocker run --rm --name $TID-sock -v /var/run/docker.sock:/var/run/docker.sock docker:cli sh -c '\n  echo \"자기 OS: $(grep ^ID= /etc/os-release)\"\n  echo \"호스트 OS: $(docker run --rm -v /:/host busybox grep ^ID= /host/etc/os-release)\"'\n# → 자기 OS: ID=alpine\n# → 호스트 OS: ID=ubuntu\n# ② docker inspect로 CIS 5장(컨테이너 런타임) 성격의 항목 점검\nfor c in $TID-bad $TID-good; do\n  docker inspect $c | jq -r --arg n \"${c#$TID-}\" '.[0] as $i | $i.HostConfig as $h |\n   [ (if $h.Privileged then \"privileged\" else empty end),\n     (if $h.PidMode == \"host\" then \"pid=host\" else empty end),\n     (if any($i.Mounts[]?; .Source == \"/var/run/docker.sock\") then \"docker.sock\" else empty end),\n     (if ($i.Config.User == \"\" or $i.Config.User == \"0\" or $i.Config.User == \"root\") then \"root사용자\" else empty end),\n     (if $h.ReadonlyRootfs then empty else \"rootfs쓰기\" end),\n     (if any($h.SecurityOpt[]?; startswith(\"no-new-privileges\")) then empty else \"NNP없음\" end),\n     (if ($h.Memory // 0) == 0 then \"메모리무제한\" else empty end),\n     (if ($h.PidsLimit // 0) <= 0 then \"pids무제한\" else empty end) ]\n   | \"\\($n): 실패 \\(length)건 \\(join(\",\"))\" | sub(\" $\"; \"\")'\ndone\n# → bad: 실패 8건 privileged,pid=host,docker.sock,root사용자,rootfs쓰기,NNP없음,메모리무제한,pids무제한\n# → good: 실패 0건\n~~~\n\n## 5. 다층 방어와 CIS Docker Benchmark\n| 단계 | 통제 | Docker 구현 |\n|---|---|---|\n| 빌드 | 최소 이미지, 비루트, 비밀 분리 | 멀티스테이지, USER, RUN --mount=type=secret, SBOM |\n| 배포 | 무결성·출처 | 다이제스트 고정, 서명·provenance 검증 |\n| 런타임 | 최소 권한 | --cap-drop ALL(+필요분 --cap-add), no-new-privileges, --read-only, seccomp, --memory·--pids-limit |\n| 호스트 | 공격 면·권한 축소 | rootless·userns-remap, 소켓 권한, icc=false, live-restore, 감사 로그 |\n- **CIS Docker Benchmark**: CIS 월간 공지 기준 v1.8.0(2025년 8월 공지), v1.9.0(2026년 11월 공지, Docker v29.x 지원). 전통적 장 구성(v1.6.0)은 ① 호스트 구성 ② 데몬 구성 ③ 데몬 설정 파일 ④ 이미지·빌드 파일 ⑤ 컨테이너 런타임 ⑥ 보안 운영 ⑦ Swarm 구성이다. 최신 판의 장 구성 변화는 (확인 필요).\n- **docker-bench-security**: README상 CIS v1.6.0 기반 점검 스크립트 → 최신 판 대비 공백이 있으므로 정책 엔진·스캐너와 병행한다.\n- 최소 권한 체크리스트: 비루트 USER, cap-drop ALL, no-new-privileges, read-only+tmpfs, memory·pids 한도, privileged·--pid/--network host·docker.sock·민감 경로 마운트 금지, 기본 seccomp 유지(unconfined 금지).\n\n## 6. 실무 연결·최신 동향\n- 정보보안기사 2027 출제기준에 클라우드·컨테이너 구성 오류·과도한 권한 위협이 들어갔다(시리즈 정보보안 작업에서 확인). 위 미니 점검처럼 \"구성 오류를 기계적으로 찾는 것\"이 출제·실무 공통 요구다.\n- 쿠버네티스에서는 같은 통제가 securityContext(runAsNonRoot·readOnlyRootFilesystem·allowPrivilegeEscalation=false·capabilities.drop)와 Pod Security Standards restricted로 강제된다(다음 계층).\n\n> 기술사 포인트: \"SP 800-190 5분류 → 신뢰 경계 그림(커널 공유·데몬 소켓) → 단계별 다층 방어표 → CIS 항목과 실행 근거(CapEff·NoNewPrivs 비교) → 한계(커널 0-day는 샌드박스·노드 분리)\" 순서로 쓰고, 기본값을 안전하게 만드는 플랫폼 표준(골든 패스)을 견해로 제시한다.",
 "sum": "컨테이너 위협은 NIST SP 800-190의 이미지·레지스트리·오케스트레이터·컨테이너·호스트 5분류로 정리하며, 가장 약한 신뢰 경계는 공유 커널과 root 권한 데몬 소켓이다. 빌드·배포·런타임·호스트 단계마다 최소 권한 통제(비루트, cap-drop ALL, no-new-privileges, read-only, 자원 한도, 서명 검증)를 겹쳐 적용하고, CIS Docker Benchmark(v1.9.0, Docker 29.x 지원)로 구성 오류를 점검한다.",
 "essay": {
  "q": "컨테이너 기반 서비스의 보안 체계를 수립하려 한다. 가. NIST SP 800-190 기반 위협 모델과 신뢰 경계 나. 단계별(빌드·배포·런타임·호스트) 다층 방어 방안 다. CIS Docker Benchmark 주요 점검 항목 라. 최소 권한 실행 설정과 그 효과 검증 방법을 논하시오.",
  "intro": "컨테이너는 커널을 공유하는 프로세스 격리이므로 단일 통제로는 안전을 보장할 수 없고, 수명주기 전 단계에 걸친 다층 방어가 필요하다.",
  "body": [
   "위협 모델: 이미지·레지스트리·오케스트레이터·컨테이너·호스트 5분류, 커널 공유와 docker.sock(=호스트 root) 신뢰 경계",
   "다층 방어: 빌드(최소 이미지·USER·비밀 분리·SBOM), 배포(다이제스트·서명 검증), 런타임(caps·NNP·read-only·seccomp·한도), 호스트(rootless·userns·감사)",
   "CIS: 호스트·데몬·설정 파일·이미지·런타임·운영 장, v1.9.0(Docker 29.x), docker-bench-security(v1.6.0 기반)의 공백",
   "검증: /proc/self/status의 CapEff·NoNewPrivs·Seccomp, 읽기 전용 FS 쓰기 실패, docker inspect 기반 자동 점검"
  ],
  "concl": "보안은 개별 옵션이 아니라 안전한 기본값을 강제하는 플랫폼 표준과 자동 점검으로 유지되며, 커널 공유 한계는 샌드박스·노드 분리로 보완해야 한다.",
  "kw": [
   "NIST SP 800-190",
   "신뢰 경계",
   "커널 공유",
   "docker.sock",
   "cap-drop",
   "no-new-privileges",
   "read-only",
   "CIS Docker Benchmark",
   "seccomp"
  ]
 },
 "rel": [
  "op-kernel-security",
  "op-escape",
  "op-rootless"
 ]
}
);
