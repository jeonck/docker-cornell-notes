/* Docker 코넬 노트 데이터 (op3) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "op-logging",
 "s": "op",
 "area": "운영·관측",
 "title": "컨테이너 로깅",
 "kw": [
  "stdout/stderr",
  "json-file",
  "local 드라이버",
  "max-size·max-file",
  "non-blocking",
  "dual logging",
  "gelf·fluentd",
  "디스크 고갈"
 ],
 "cues": [
  [
   "컨테이너 로깅에서 \"stdout/stderr로 쓰라\"는 원칙의 이유는?",
   "① 프로세스는 로그 위치·회전을 몰라도 되고 엔진(로깅 드라이버)이 수집·전송을 맡는다(12-Factor의 로그=이벤트 스트림) ② 컨테이너는 일회성이라 내부 파일 로그는 삭제와 함께 사라지고 쓰기 레이어(copy-up)를 키운다 ③ docker logs·kubectl logs·수집기가 같은 경로로 읽을 수 있다. 파일로만 쓰는 앱은 /dev/stdout 심볼릭 링크로 우회한다."
  ],
  [
   "기본 로깅 드라이버 json-file의 저장 위치·형식과 가장 흔한 장애는?",
   "/var/lib/docker/containers/<ID>/<ID>-json.log에 줄마다 {\"log\",\"stream\",\"time\"} JSON으로 쓴다. 기본값은 회전이 없어(max-size 미설정) 장기 실행·수다스러운 컨테이너가 호스트 디스크를 채워 dockerd·다른 컨테이너까지 멈추는 디스크 고갈 장애가 가장 흔하다. daemon.json log-opts에 max-size·max-file을 두거나 local 드라이버를 쓴다."
  ],
  [
   "local 드라이버와 json-file의 차이는?",
   "local은 기본으로 회전한다(max-size 20m × max-file 5, 회전 파일 압축 → 컨테이너당 약 100MB). 형식은 dockerd 전용 내부 형식(local-logs/container.log)이라 외부 도구가 직접 읽으면 안 된다. json-file은 사람·수집기가 파일을 직접 꼬리 읽기(tail) 할 수 있지만 기본 회전이 없다. Docker 문서는 디스크 고갈 방지를 위해 local을 권장한다."
  ],
  [
   "로그 전달 모드 blocking과 non-blocking의 트레이드오프는?",
   "blocking(기본)은 드라이버에 직접 동기 전달 → 원격 수집기가 느리거나 죽으면 앱의 write(2)가 막혀 서비스 지연·정지로 번진다. non-blocking은 컨테이너별 링 버퍼(max-buffer-size, 기본 1m)에 넣고 비동기 전송 → 앱은 보호되지만 버퍼가 차면 새 메시지를 버린다(로그 유실). 감사 로그는 blocking·로컬 우선, 일반 앱 로그는 non-blocking이 보통의 선택이다."
  ],
  [
   "원격 드라이버(gelf·fluentd·syslog 등)를 써도 docker logs가 되는 이유와 한계는?",
   "Docker 20.10부터 dual logging: 원격 드라이버로 보내면서 local 형식 캐시(container-cached.log, cache-max-size 20m·cache-max-file 5·압축)를 함께 쓴다. cache-disabled=true나 none 드라이버면 \"configured logging driver does not support reading\" 오류가 난다. 캐시는 링 버퍼를 거쳐 일부 유실될 수 있고, 원격 쪽 네트워크 문제는 캐시에 남지 않는다."
  ],
  [
   "쿠버네티스에서는 Docker 로깅 드라이버 설정이 왜 적용되지 않나?",
   "쿠버네티스는 CRI 런타임(containerd·CRI-O)이 컨테이너 stdout/stderr를 노드의 /var/log/pods/... 파일(CRI 로그 형식)로 쓰고, 회전은 kubelet(containerLogMaxSize·containerLogMaxFiles)이 맡는다. dockerd를 거치지 않으므로 log-driver·log-opts는 무관하며, 수집은 노드 DaemonSet(Fluent Bit·Vector·Promtail/Alloy 등)이 그 파일을 읽어 Loki·OpenSearch로 보낸다."
  ]
 ],
 "notes": "## 1. 개념: 로그는 파일이 아니라 스트림\n- 컨테이너 안 프로세스는 stdout/stderr로만 쓰고, 수집·저장·회전·전송은 엔진의 **로깅 드라이버(logging driver)** 가 맡는다. 애플리케이션은 로그 경로·회전 정책을 몰라도 된다(12-Factor의 로그 원칙은 소프트웨어공학 노트 참고).\n- 흐름: 프로세스 fd 1·2 → containerd-shim이 잡은 FIFO → dockerd 로그 복사기 → 드라이버(파일·원격) → docker logs 또는 수집 백엔드.\n- nginx 공식 이미지는 /var/log/nginx/access.log를 /dev/stdout 심볼릭 링크로 바꿔 이 원칙을 맞춘다. 파일 로그를 그대로 두면 쓰기 레이어가 커지고 컨테이너 삭제와 함께 사라진다.\n\n~~~text\napp(fd1/fd2) ─FIFO→ containerd-shim ─→ dockerd copier ─→ [링 버퍼(non-blocking)] ─→ driver\n                                                                     ├ json-file/local → docker logs\n                                                                     └ gelf/fluentd/syslog/awslogs → 원격 (+ dual logging 캐시)\n~~~\n\n## 2. 로깅 드라이버 비교\n| 드라이버 | 저장·전송 대상 | docker logs | 기본 회전 | 비고 |\n|---|---|---|---|---|\n| json-file (기본) | 호스트 JSON 파일 | 가능 | 없음 | 수집기가 꼬리 읽기 쉬움, 디스크 고갈 위험 |\n| local | 내부 형식 파일 | 가능 | 20m × 5, 압축 | Docker 문서 권장, 외부 도구 직접 읽기 금지 |\n| journald | systemd journal | 가능 | journald 정책 | 메타데이터 필드(CONTAINER_NAME 등) |\n| syslog | syslog 서버(UDP/TCP/TLS) | 캐시로 가능 | 해당 없음 | RFC 5424 형식 선택 |\n| fluentd | Fluentd/Fluent Bit forward | 캐시로 가능 | 해당 없음 | 수집기 다운 시 시작 실패 주의(fluentd-async) |\n| awslogs·gcplogs | CloudWatch·Cloud Logging | 캐시로 가능 | 해당 없음 | 자격 증명은 데몬 쪽 |\n| gelf | Graylog·Logstash(UDP/TCP) | 캐시로 가능 | 해당 없음 | UDP는 유실 가능, 기본 gzip 압축 |\n| none | 버림 | 불가 | — | 보안·성능상 의도적 폐기 |\n\n- 데몬 기본값은 daemon.json의 log-driver·log-opts, 컨테이너별로는 **--log-driver**·**--log-opt**. 기본값 변경은 이후 생성되는 컨테이너에만 적용된다(기존 컨테이너는 재생성 필요).\n\n## 3. 회전과 디스크 고갈\n- json-file은 하위 호환 때문에 기본 회전이 없다. **max-size=10m, max-file=3** 같은 값을 데몬 기본으로 넣는 것이 운영 표준이다. 회전 파일은 <ID>-json.log.1, .2 … 로 밀리고 max-file을 넘으면 가장 오래된 것부터 삭제된다.\n- 장애 시나리오: 디버그 로그를 켠 컨테이너 하나가 /var/lib/docker를 가득 채움 → 이미지 pull·컨테이너 생성 실패, 같은 파티션을 쓰는 데몬·DB까지 정지. 대응은 회전 설정 + /var/lib/docker 별도 파티션 + 디스크 사용률 경보.\n\n~~~sh\n# json-file 회전: 1k × 3개로 제한하고 200줄을 쓰면 오래된 줄은 지워진다\ndocker run -d --name \"$TID-rot\" --log-opt max-size=1k --log-opt max-file=3 busybox \\\n  sh -c 'i=0; while [ $i -lt 200 ]; do echo \"line $i padding-padding\"; i=$((i+1)); done' >/dev/null\ndocker wait \"$TID-rot\" >/dev/null\nLP=$(docker inspect -f '{{.LogPath}}' \"$TID-rot\")\nls \"$(dirname \"$LP\")\" | grep -c 'json.log'                    # → 3\nhead -n1 \"$LP\" | jq -c 'keys'                                  # → [\"log\",\"stream\",\"time\"]\nn=$(docker logs \"$TID-rot\" | wc -l); [ \"$n\" -lt 200 ] && echo \"앞부분 유실(회전됨)\"   # → 앞부분 유실(회전됨)\ndocker logs --tail 1 \"$TID-rot\"                                # → line 199 padding-padding\ndocker inspect -f '{{json .HostConfig.LogConfig}}' \"$TID-rot\"  # → {\"Type\":\"json-file\",\"Config\":{\"max-file\":\"3\",\"max-size\":\"1k\"}}\n~~~\n\n## 4. docker logs의 동작 범위와 dual logging\n- docker logs는 **드라이버가 읽기를 지원할 때만** 동작한다(json-file·local·journald). Docker 20.10부터는 원격 드라이버에도 local 형식 캐시를 함께 써서(dual logging) 읽을 수 있다. 캐시 기본값은 cache-max-size 20m, cache-max-file 5, cache-compress true.\n- stdout과 stderr는 다른 스트림으로 저장되며 docker logs도 각각 자신의 stdout·stderr로 내보낸다. **--since·--until**(RFC 3339 또는 10m 같은 상대값), **--tail**, **-t**(타임스탬프), **-f**(follow)를 조합한다.\n\n~~~sh\n# local 드라이버 + stdout/stderr 분리 + --since/--until\ndocker run -d --name \"$TID-loc\" --log-driver local busybox \\\n  sh -c 'echo first; echo warn >&2; sleep 3; echo second' >/dev/null\nuntil docker logs \"$TID-loc\" 2>/dev/null | grep -q first; do sleep 0.2; done\nsleep 1; T=$(date -u +%Y-%m-%dT%H:%M:%SZ); docker wait \"$TID-loc\" >/dev/null\nd=$(docker inspect -f '{{.Id}}' \"$TID-loc\")\nls /var/lib/docker/containers/$d/local-logs                    # → container.log\ndocker logs \"$TID-loc\" 2>/dev/null | tr '\\n' ' '; echo        # → first second\ndocker logs \"$TID-loc\" 2>&1 >/dev/null                        # → warn\ndocker logs --since \"$T\" \"$TID-loc\" 2>/dev/null               # → second\ndocker logs --until \"$T\" \"$TID-loc\" 2>/dev/null               # → first\ndocker run -d --name \"$TID-none\" --log-driver none busybox true >/dev/null\ndocker logs \"$TID-none\" 2>&1 || true                          # → Error response from daemon: configured logging driver does not support reading\n~~~\n\n## 5. 블로킹 vs non-blocking, 중앙 수집\n- **mode=blocking**(기본): 드라이버 전송이 느려지면 앱의 write가 막힌다. 원격 수집기 장애가 곧 서비스 장애가 된다.\n- **mode=non-blocking**, **max-buffer-size**(기본 1m): 컨테이너별 링 버퍼. 버퍼가 차면 새 메시지를 버린다. \"로그 유실 대 서비스 가용성\"을 명시적으로 고르는 설정이다.\n- 아래는 gelf(UDP, 압축 끔)를 같은 네트워크의 작은 수신기로 보내 GELF 필드를 직접 본다. stdout은 level 6(info), stderr는 level 3(error)으로 매핑된다. 원격 드라이버라도 dual logging 캐시 덕에 docker logs가 된다.\n\n~~~sh\ndocker network create \"$TID-net\" >/dev/null\ndocker run -d --name \"$TID-rx\" --network \"$TID-net\" python:3.13-slim python -u -c '\nimport socket, json\ns = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.bind((\"0.0.0.0\", 12201))\nwhile True:\n    m = json.loads(s.recvfrom(65535)[0]); print(m[\"version\"], m[\"level\"], m[\"short_message\"])' >/dev/null\nsleep 1\nIP=$(docker inspect -f \"{{(index .NetworkSettings.Networks \\\"$TID-net\\\").IPAddress}}\" \"$TID-rx\")\ndocker run --name \"$TID-tx\" --log-driver gelf --log-opt gelf-address=udp://$IP:12201 \\\n  --log-opt gelf-compression-type=none --log-opt mode=non-blocking --log-opt max-buffer-size=4m \\\n  busybox sh -c 'echo hello-gelf; echo oops >&2' >/dev/null 2>&1\nsleep 1\ndocker logs \"$TID-rx\" | sort          # → 1.1 3 oops\n                                      # → 1.1 6 hello-gelf\ndocker logs \"$TID-tx\" 2>/dev/null     # → hello-gelf\ndocker inspect -f '{{index .HostConfig.LogConfig.Config \"mode\"}}' \"$TID-tx\"   # → non-blocking\n~~~\n\n## 6. 실무 연결·최신 동향\n- 플랫폼 표준: 노드(호스트)에 수집 에이전트(Fluent Bit·Vector·Grafana Alloy) 하나를 두고 json-file 파일이나 journald를 읽어 Loki·OpenSearch·클라우드 로깅으로 보낸다. 컨테이너마다 사이드카 수집기를 두는 방식보다 자원 효율이 좋다.\n- 구조화 로그(JSON 한 줄 한 이벤트)와 trace_id 필드를 넣어 메트릭·추적과 연결한다(관측성 노트 op-monitoring).\n- 쿠버네티스: dockerd를 거치지 않으므로 Docker 로깅 드라이버는 무관하고, CRI 런타임이 /var/log/pods에 쓰며 kubelet이 회전한다. \"Docker에서 되던 log-opts가 K8s에서 안 먹는다\"는 흔한 오해의 원인이다.\n- 보안: 로그에 토큰·개인정보가 섞이면 수집 파이프라인 전체가 유출 경로가 된다. 마스킹은 앱 또는 수집기 필터에서 한다(상세는 정보보안 노트).\n\n> 기술사 포인트: \"로그는 stdout 스트림, 회전·전송은 드라이버\" 원칙 → 드라이버 비교표 → 디스크 고갈(json-file 무회전)과 back-pressure(blocking) 두 장애 지점 → 노드 수집기·K8s CRI 로그로 확장하는 순서로 쓰면 원리·비교·적용·한계가 모두 들어간다.\n> 기술사 포인트: non-blocking은 \"가용성을 위해 로그 유실을 허용하는 설계 결정\"이라고 명시하고, 감사 로그는 별도 경로(로컬 파일·blocking)로 분리하는 견해를 덧붙인다.",
 "sum": "컨테이너 로그는 stdout/stderr 스트림으로 내보내고 수집·회전·전송은 로깅 드라이버가 맡는다. 기본 json-file은 회전이 없어 디스크 고갈의 주원인이므로 max-size·max-file이나 local 드라이버를 쓰고, 원격 드라이버는 dual logging 캐시로 docker logs를 유지하되 blocking/non-blocking으로 가용성과 유실 사이를 고른다. 쿠버네티스에서는 CRI 런타임과 kubelet이 로그를 맡아 Docker 드라이버 설정이 적용되지 않는다.",
 "essay": {
  "q": "컨테이너 환경의 로그 관리에 대하여 가. stdout/stderr 원칙과 Docker 로깅 드라이버 구조 나. 로그 회전·전달 모드(blocking/non-blocking)에 따른 장애 유형과 대응 다. 중앙 집중 로그 수집 아키텍처와 쿠버네티스 환경으로의 확장을 설명하시오.",
  "intro": "컨테이너는 일회성·불변이므로 로그를 내부 파일이 아닌 이벤트 스트림으로 다루고 수집·보존 책임을 플랫폼으로 옮겨야 한다.",
  "body": [
   "stdout/stderr → shim FIFO → dockerd → 로깅 드라이버 구조, json-file·local·journald·syslog·fluentd·gelf·awslogs 비교표",
   "json-file 무회전으로 인한 디스크 고갈과 max-size·max-file·local 드라이버 대응, /var/lib/docker 분리·경보",
   "blocking의 back-pressure 전파 vs non-blocking 링 버퍼(max-buffer-size)의 유실, dual logging 캐시와 docker logs 범위",
   "노드 수집기(Fluent Bit·Vector)→Loki/OpenSearch 아키텍처, K8s CRI 로그(/var/log/pods)와 kubelet 회전, 구조화 로그·마스킹"
  ],
  "concl": "로그는 \"앱은 쓰기만, 플랫폼이 회전·전송·보존\"으로 책임을 나누고, 유실 허용 여부를 로그 등급별로 명시하는 것이 운영 안정성과 감사 요구를 함께 만족시키는 방법이라고 본다.",
  "kw": [
   "stdout/stderr",
   "로깅 드라이버",
   "json-file",
   "local",
   "max-size",
   "non-blocking",
   "max-buffer-size",
   "dual logging",
   "Fluent Bit"
  ]
 },
 "rel": [
  "op-monitoring",
  "ct-docker-arch",
  "op-volumes"
 ]
},
{
 "id": "op-resources",
 "s": "op",
 "area": "운영·관측",
 "title": "자원 제한·성능과 런타임 인식",
 "kw": [
  "--cpus",
  "CFS quota·period",
  "CPU 쓰로틀링",
  "--memory·--memory-swap",
  "docker update",
  "GOMAXPROCS",
  "noisy neighbor",
  "cgroupns"
 ],
 "cues": [
  [
   "--cpus 0.5와 --cpu-shares 512의 차이는?",
   "--cpus는 CFS 대역폭 제어(하드 상한): 기간(cpu.cfs_period_us, 기본 100000µs)마다 쿼터(cfs_quota_us 50000µs)만 쓰고 넘으면 다음 기간까지 쓰로틀링(v2 cpu.max \"50000 100000\"). --cpu-shares는 경합 시에만 작동하는 상대 가중치(v1 cpu.shares, v2 cpu.weight로 변환)라 CPU가 놀면 제한이 없다. 지연 민감 서비스는 shares·request 기반, 비용 상한이 필요하면 quota를 쓴다."
  ],
  [
   "CFS 쓰로틀링이 평균 CPU 사용률이 낮아도 꼬리 지연을 키우는 이유는?",
   "쿼터는 기간 단위로 모든 스레드 합계에 적용된다. --cpus 1(100ms당 100ms)에서 스레드 4개가 동시에 돌면 25ms 만에 쿼터를 다 쓰고 남은 75ms 동안 멈춘다. 평균 사용률은 낮게 보여도 요청 지연에 수십 ms가 더해진다. cpu.stat의 nr_throttled/nr_periods와 throttled_time으로 진단하고, 쿼터 상향·스레드 수 조정(GOMAXPROCS 등)·quota 제거로 대응한다."
  ],
  [
   "--memory 64m만 주고 --memory-swap을 생략하면 cgroup에는 어떻게 쓰이나?",
   "v1에서는 memory.limit_in_bytes=67108864, memory.memsw.limit_in_bytes=134217728(메모리+스왑 합계가 2배)로 스왑을 메모리만큼 더 쓸 수 있다. --memory-swap을 --memory와 같게 주면 스왑 금지, -1이면 무제한. v2에서는 memory.max와 memory.swap.max(=swap 부분만)로 나뉜다. --memory-reservation은 v1 soft_limit_in_bytes(v2 memory.low)인 소프트 한도다."
  ],
  [
   "컨테이너 안에서 nproc·/proc/meminfo가 한도를 반영하지 않는 이유와 영향은?",
   "/proc/meminfo·/proc/cpuinfo는 네임스페이스화되지 않아 호스트 값을 보이고, nproc·sched_getaffinity는 cpuset만 반영하고 CFS 쿼터는 모른다. 이를 보고 스레드 풀·힙 크기를 정하는 런타임은 과대 설정 → 쓰로틀링·OOMKilled가 난다. JVM(UseContainerSupport), Go 1.25+(GOMAXPROCS), .NET처럼 cgroup을 읽는 런타임을 쓰거나 환경 변수(GOMAXPROCS, PYTHON_CPU_COUNT 등)로 명시한다."
  ],
  [
   "Go 1.25의 컨테이너 인식 GOMAXPROCS는 어떻게 동작하나?",
   "go.mod의 go 버전이 1.25 이상이면 cgroup CPU 대역폭 한도(quota/period)가 논리 CPU 수보다 작을 때 그 값을 올림해 GOMAXPROCS 기본값으로 쓰고(1.5 → 2), 한도 변경을 주기적으로 다시 읽는다. CPU request(shares)는 보지 않는다. GOMAXPROCS 환경 변수·runtime.GOMAXPROCS 호출이나 GODEBUG containermaxprocs=0·updatemaxprocs=0으로 끈다. 이 환경(cgroup v1 하이브리드, cgroupns=host)에서는 한도가 반영되지 않고 cgroupns private에서만 반영되어, 시작 시 실제 값을 로그로 확인해야 한다."
  ],
  [
   "docker update로 바꿀 수 있는 자원과 운영상 주의점은?",
   "실행 중 컨테이너의 --cpus·--cpu-shares·--cpuset-cpus·--memory·--memory-swap·--memory-reservation·--pids-limit·--blkio-weight·재시작 정책을 바꾸면 dockerd가 runc update로 cgroup 파일을 즉시 고친다(재시작 불필요). 다만 메모리를 현재 사용량 아래로 줄이면 회수 실패·OOM이 날 수 있고, 시작 시 한도를 한 번만 읽는 런타임(JVM 힙 등)은 새 한도를 모른다. 변경은 HostConfig에 저장되어 재시작 후에도 유지된다."
  ]
 ],
 "notes": "## 1. 개념: 제한·예약·가중치\n- Docker의 자원 옵션은 모두 **cgroup 파일 쓰기**로 바뀐다(cgroup 원리는 ct-cgroups 노트). 운영 관점에서는 세 종류로 나눈다: ① 하드 상한(quota·memory limit·pids) ② 소프트 예약(memory-reservation) ③ 상대 가중치(cpu-shares·blkio-weight).\n- 상한은 noisy neighbor를 막지만 쓰로틀링·OOM이라는 새 장애 지점을 만든다. 런타임이 한도를 인식하지 못하면 상한이 곧 성능 장애가 된다.\n\n| docker 옵션 | cgroup v1 파일 | cgroup v2 파일 | 성격 |\n|---|---|---|---|\n| --cpus 0.5 | cpu.cfs_quota_us=50000, cfs_period_us=100000 | cpu.max \"50000 100000\" | 하드 상한 |\n| --cpu-shares 512 | cpu.shares=512 | cpu.weight(변환값) | 경합 시 가중치 |\n| --cpuset-cpus 0,1 | cpuset.cpus | cpuset.cpus | 코어 고정 |\n| --memory 64m | memory.limit_in_bytes | memory.max | 하드 상한(OOM) |\n| --memory-swap | memory.memsw.limit_in_bytes(합계) | memory.swap.max(스왑분) | 생략 시 메모리의 2배 합계 |\n| --memory-reservation | memory.soft_limit_in_bytes | memory.low | 소프트 |\n| --pids-limit 50 | pids.max | pids.max | fork 폭탄 방어 |\n| --device-read-bps 등 | blkio.throttle.* | io.max | v1은 direct I/O만 확실히 제한 |\n| --ulimit nofile | (cgroup 아님) setrlimit | 동일 | 프로세스 rlimit |\n\n~~~sh\n# 옵션 → cgroup 파일 확인 후 docker update로 실행 중 변경 (v1/v2 자동 감지)\ndocker run -d --name \"$TID-c\" --cpus 0.5 --memory 64m --cpu-shares 512 --pids-limit 50 busybox sleep 60 >/dev/null\nshow() { docker exec \"$TID-c\" sh -c '\nif [ -f /sys/fs/cgroup/cpu.max ]; then echo \"v2 cpu.max=$(cat /sys/fs/cgroup/cpu.max) mem=$(cat /sys/fs/cgroup/memory.max)\"\nelse echo \"v1 quota=$(cat /sys/fs/cgroup/cpu/cpu.cfs_quota_us)/$(cat /sys/fs/cgroup/cpu/cpu.cfs_period_us) mem=$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes) memsw=$(cat /sys/fs/cgroup/memory/memory.memsw.limit_in_bytes) shares=$(cat /sys/fs/cgroup/cpu/cpu.shares) pids=$(cat /sys/fs/cgroup/pids/pids.max)\"; fi'; }\nshow     # → v1 quota=50000/100000 mem=67108864 memsw=134217728 shares=512 pids=50\ndocker update --cpus 1.5 --memory 128m --memory-swap 128m \"$TID-c\" >/dev/null\nshow     # → v1 quota=150000/100000 mem=134217728 memsw=134217728 shares=512 pids=50\ndocker inspect -f '{{.HostConfig.NanoCpus}} {{.HostConfig.CpuQuota}}' \"$TID-c\"   # → 1500000000 0\ndocker stats --no-stream --format '{{.MemUsage}}' \"$TID-c\" | sed 's#.*/ *##'      # → 128MiB\n~~~\n- --cpus는 HostConfig.NanoCpus로 저장되고 CpuQuota/CpuPeriod(--cpu-quota·--cpu-period 직접 지정용)는 0으로 남는다. 둘은 함께 쓸 수 없다.\n\n## 2. CPU 쓰로틀링: 평균은 낮은데 p99가 튀는 이유\n- CFS 대역폭 제어는 **기간(period)마다 모든 스레드 합계**에 쿼터를 적용한다. 멀티스레드 앱은 기간 초반에 쿼터를 다 쓰고 나머지 시간 동안 정지한다.\n- 진단: cpu.stat의 nr_periods·nr_throttled·throttled_time(v1 ns, v2 throttled_usec). 커널 5.14+의 cpu.cfs_burst_us(v2 cpu.max.burst)는 남은 쿼터를 이월해 순간 폭주를 흡수한다.\n\n~~~sh\n# --cpus 0.2에서 바쁜 루프 → 거의 모든 기간이 쓰로틀링됨 (성질만 검증)\ndocker run -d --name \"$TID-busy\" --cpus 0.2 busybox sh -c 'while :; do :; done' >/dev/null\nsleep 2\ndocker exec \"$TID-busy\" cat /sys/fs/cgroup/cpu/cpu.stat > stat.txt\np=$(awk '$1==\"nr_periods\"{print $2}' stat.txt); t=$(awk '$1==\"nr_throttled\"{print $2}' stat.txt)\n[ \"$p\" -gt 0 ] && [ $((t * 100 / p)) -ge 80 ] && echo \"쓰로틀링 비율 80% 이상\"   # → 쓰로틀링 비율 80% 이상\n~~~\n\n~~~python\n# 쓰로틀링 계산: 쿼터를 다 쓴 뒤 기간 끝까지 멈추는 시간 = 요청 지연에 더해지는 최악값\nperiod_ms = 100\nfor cpus, threads in [(1.0, 1), (1.0, 4), (2.0, 8), (0.5, 2)]:\n    quota_ms = cpus * period_ms\n    burn_ms = quota_ms / threads            # 스레드가 모두 바쁠 때 쿼터 소진 시간(벽시계)\n    stall_ms = max(0.0, period_ms - burn_ms)\n    print(f\"cpus={cpus} threads={threads}: 소진 {burn_ms:.1f}ms, 정지 {stall_ms:.1f}ms/100ms\")\n# → cpus=1.0 threads=1: 소진 100.0ms, 정지 0.0ms/100ms\n# → cpus=1.0 threads=4: 소진 25.0ms, 정지 75.0ms/100ms\n# → cpus=2.0 threads=8: 소진 25.0ms, 정지 75.0ms/100ms\n# → cpus=0.5 threads=2: 소진 25.0ms, 정지 75.0ms/100ms\n~~~\n\n## 3. 런타임 인식: 컨테이너 안에서 보이는 값\n- /proc/meminfo·/proc/cpuinfo는 호스트 값(lxcfs로 가리는 방법은 있으나 기본 아님). nproc·Python os.process_cpu_count()(3.13)는 cpuset(affinity)만 보고 CFS 쿼터는 모른다.\n- JVM은 UseContainerSupport로 cgroup을 읽는다(상세는 Java 노트). Go 1.25부터 cgroup CPU 한도를 올림한 값을 GOMAXPROCS 기본값으로 쓰고 주기적으로 갱신한다(go.mod go 1.25 이상일 때).\n- 아래는 이 환경(cgroup v1 하이브리드, 기본 cgroupns=host)에서 Go가 한도를 놓치고, **--cgroupns private**에서는 잡는 것을 보여 준다. 원인은 경로 해석 차이로 보이나 상세는 (확인 필요). 교훈: 시작 로그에 실제 GOMAXPROCS를 남기고, 필요하면 환경 변수로 명시한다.\n\n~~~go\n// file: main.go\npackage main\n\nimport (\n\t\"fmt\"\n\t\"runtime\"\n)\n\nfunc main() { fmt.Println(runtime.NumCPU(), runtime.GOMAXPROCS(0)) }\n~~~\n\n~~~go\n// file: go.mod\nmodule maxprocs\n\ngo 1.25\n~~~\n\n~~~sh\ndocker run --rm -v \"$PWD\":/src -w /src -e GOCACHE=/tmp/gc -e CGO_ENABLED=0 golang:1.25-alpine go build -o mp .\nH=$(nproc)\nrun() { docker run --rm -v \"$PWD\":/app:ro \"$@\" busybox /app/mp | awk '{print $2}'; }\ndocker run -d --name \"$TID-ns\" busybox sleep 5 >/dev/null\ndocker inspect -f '{{.HostConfig.CgroupnsMode}}' \"$TID-ns\"                     # → host\n[ \"$(run --cpus 1.5)\" = \"$H\" ] && echo \"cgroupns=host: GOMAXPROCS=호스트 CPU 수\"   # → cgroupns=host: GOMAXPROCS=호스트 CPU 수\nrun --cpus 1.5 --cgroupns private                                              # → 2\nrun --cpus 0.5 --cgroupns private                                              # → 2\nrun --cpus 1.5 --cgroupns private -e GOMAXPROCS=1                              # → 1\ndocker run --rm --cpus 0.5 busybox nproc | grep -qx \"$H\" && echo \"nproc는 쿼터 무시\"    # → nproc는 쿼터 무시\ndocker run --rm --cpus 1 --cpuset-cpus 0,1 python:3.13-slim python -c \\\n  'import os; print(os.cpu_count() == int(\"'\"$H\"'\"), os.process_cpu_count())'   # → True 2\ndocker run --rm --memory 64m busybox sh -c \\\n  '[ $(awk \"/MemTotal/{print \\$2}\" /proc/meminfo) -gt 65536 ] && echo \"meminfo는 호스트 값\"'   # → meminfo는 호스트 값\n~~~\n\n## 4. noisy neighbor와 설계 원칙\n- CPU: shares만 쓰면 놀고 있는 CPU를 활용하지만 이웃 폭주 때 지연이 흔들린다. quota는 예측 가능하지만 쓰로틀링을 만든다. 지연 민감 서비스는 cpuset 고정(전용 코어)도 선택지.\n- 메모리: 상한 없이 두면 호스트 전역 OOM killer가 엉뚱한 프로세스(dockerd 포함)를 죽일 수 있다. 상한은 반드시, 스왑은 금지(--memory-swap = --memory)가 운영 기본.\n- 기타 공유 자원: PID(pids-limit), 파일 디스크립터(ulimit nofile), 디스크 I/O(v1은 buffered write 제한이 약함, v2는 io.max + writeback 연동), conntrack 테이블·inode·로그 디스크도 이웃 간섭 경로다.\n\n## 5. 실무 연결·최신 동향\n- 쿠버네티스 requests→cpu.shares/weight·스케줄링, limits→quota·memory.max로 같은 원리가 이어진다. \"CPU limit은 빼고 request만 둔다\"는 지연 중심 정책과 \"limit 필수\"라는 비용·격리 정책 사이 논쟁이 있으며, Go 1.25 같은 런타임 인식 개선이 이 판단에 영향을 준다.\n- Docker는 cgroup v1 지원 중단을 예고했다(이 환경 dockerd 경고: 늦어도 2029년 5월 제거 예정, moby/moby#51111). v2에서는 PSI(memory.pressure·cpu.pressure)로 쓰로틀링·회수 압박을 직접 관찰할 수 있다.\n- 관측: docker stats(메모리는 캐시 일부를 뺀 값), cAdvisor·노드 익스포터로 throttled 비율 경보를 둔다(op-monitoring).\n\n> 기술사 포인트: 옵션→cgroup 파일 매핑표 하나로 \"원리\"를 증명하고, CFS 쓰로틀링 계산(스레드 수 × 기간)으로 \"한계\"를, 런타임 인식(JVM·Go 1.25·Python)으로 \"적용\"을 쓰면 답안이 단단해진다.\n> 기술사 포인트: 견해에는 \"상한은 격리의 도구이자 장애의 원인 — 런타임이 한도를 인식하는지 검증하고 throttled 비율을 SLO 지표로 관리해야 한다\"를 넣는다.",
 "sum": "Docker 자원 옵션은 cgroup 파일 쓰기로, --cpus는 CFS quota/period 하드 상한, --cpu-shares는 경합 시 가중치, --memory·--memory-swap은 메모리·스왑 상한이 되고 docker update로 실행 중에 바꿀 수 있다. 쿼터는 기간마다 모든 스레드 합계에 적용되어 평균 사용률이 낮아도 쓰로틀링으로 꼬리 지연을 만들며, 컨테이너 안의 nproc·/proc/meminfo는 한도를 반영하지 않으므로 JVM·Go 1.25처럼 cgroup을 읽는 런타임이나 명시적 설정이 필요하다.",
 "essay": {
  "q": "컨테이너 자원 제어에 대하여 가. CPU·메모리 제한 옵션과 cgroup 매핑 나. CFS 쓰로틀링이 지연에 미치는 영향과 진단 방법 다. 애플리케이션 런타임의 컨테이너 한도 인식 문제와 대응 방안을 설명하시오.",
  "intro": "자원 상한은 noisy neighbor를 막는 격리 수단이지만 런타임이 이를 인식하지 못하면 쓰로틀링·OOM이라는 새로운 성능 장애를 만든다.",
  "body": [
   "--cpus·--cpu-shares·--cpuset-cpus·--memory·--memory-swap·--memory-reservation·--pids-limit와 v1/v2 cgroup 파일 매핑표",
   "CFS quota/period 동작, 멀티스레드 쿼터 소진 계산, cpu.stat nr_throttled·throttled_time 진단, burst·쿼터 조정",
   "/proc 값과 cgroup 한도의 불일치, JVM UseContainerSupport·Go 1.25 GOMAXPROCS·Python process_cpu_count, cgroupns에 따른 차이",
   "docker update 운용, noisy neighbor 유형(CPU·메모리·I/O·PID), 쿠버네티스 requests/limits로의 연결"
  ],
  "concl": "자원 정책은 \"상한 설정\"이 아니라 \"런타임 인식 검증 + 쓰로틀링·OOM 지표 관측\"까지 포함한 폐루프로 운영해야 한다고 본다.",
  "kw": [
   "CFS",
   "cfs_quota_us",
   "쓰로틀링",
   "cpu.shares",
   "memory.max",
   "memory-swap",
   "GOMAXPROCS",
   "docker update",
   "noisy neighbor"
  ]
 },
 "rel": [
  "ct-cgroups",
  "op-monitoring",
  "op-health-restart"
 ]
},
{
 "id": "op-health-restart",
 "s": "op",
 "area": "운영·관측",
 "title": "헬스체크·재시작 정책·정상 종료",
 "kw": [
  "HEALTHCHECK",
  "start-period·start-interval",
  "healthy·unhealthy",
  "--restart",
  "on-failure",
  "STOPSIGNAL",
  "--stop-timeout",
  "SIGTERM"
 ],
 "cues": [
  [
   "HEALTHCHECK의 옵션과 기본값, 상태 전이는?",
   "--interval 30s, --timeout 30s, --start-period 0s, --start-interval 5s(Engine 25.0+), --retries 3. 컨테이너 시작 시 starting → 검사 성공 시 healthy → 연속 retries회 실패 시 unhealthy. 종료 코드 0=성공, 1=실패, 2=예약. start-period 동안의 실패는 retries에 세지 않고 start-interval 간격으로 검사한다. 출력은 앞 4096바이트만 State.Health.Log에 남는다(이 환경에서 최근 5개 보관 관찰)."
  ],
  [
   "Docker 단독 엔진에서 unhealthy가 되면 컨테이너는 어떻게 되나?",
   "아무 조치도 하지 않는다. 상태 표시·health_status 이벤트만 바뀌고 --restart always여도 재시작하지 않는다(재시작 정책은 프로세스 종료에만 반응). Swarm 서비스는 unhealthy 태스크를 교체하고, Compose는 depends_on condition: service_healthy로 시작 순서에 쓴다. 쿠버네티스는 이미지의 HEALTHCHECK를 무시하고 liveness·readiness·startup probe를 따로 정의한다."
  ],
  [
   "재시작 정책 no·on-failure[:N]·always·unless-stopped의 차이는?",
   "no(기본) 재시작 안 함. on-failure[:N]은 0이 아닌 종료 코드일 때만, 최대 N회. always는 종료 이유와 무관하게 재시작하며 수동 stop 후엔 데몬 재시작 시 다시 켠다. unless-stopped는 always와 같으나 수동 stop한 컨테이너는 데몬 재시작 후에도 꺼 둔다. 수동 stop하면 정책은 다음 수동 시작·데몬 재시작 전까지 무시된다."
  ],
  [
   "재시작 백오프는 어떻게 동작하나?",
   "재시작마다 지연을 100ms에서 시작해 두 배씩 늘려(100→200→400ms…) 최대 1분까지 둔다. 컨테이너가 성공적으로 시작(최소 10초 이상 실행)하면 지연이 100ms로 초기화된다. 크래시 루프가 호스트를 폭주시키지 않게 하는 장치이며, 상태는 restarting, RestartCount로 관찰한다."
  ],
  [
   "docker stop의 신호 순서와 종료 코드 137·143·0의 의미는?",
   "STOPSIGNAL(기본 SIGTERM)을 PID 1에 보내고 --stop-timeout(기본 리눅스 10초, 윈도 30초) 안에 끝나지 않으면 SIGKILL. 137=128+9(SIGKILL, 유예 초과 또는 OOM — OOMKilled 필드로 구분), 143=128+15(SIGTERM 기본 동작으로 종료), 0=앱이 신호를 잡아 정리 후 정상 종료. 정상 종료 설계의 목표는 0 또는 의도한 코드다."
  ],
  [
   "sleep 같은 프로그램이 PID 1이면 docker stop이 왜 10초 걸리나?",
   "커널은 PID 네임스페이스의 init(PID 1)에 대해 핸들러를 등록하지 않은 신호의 기본 동작(종료)을 적용하지 않는다. 그래서 SIGTERM이 무시되고 유예 후 SIGKILL(137)로 끝난다. --init(tini)을 쓰면 tini가 PID 1로 신호를 자식에게 전달·좀비 회수하여 143으로 즉시 끝나고, 앱이 SIGTERM 핸들러를 두면 0으로 끝난다. 셸 형식 ENTRYPOINT는 sh가 PID 1이 되어 신호가 앱에 전달되지 않는 함정이 있다."
  ]
 ],
 "notes": "## 1. 개념: 살아 있음·준비됨·정상 종료\n- 프로세스가 살아 있다고 서비스가 정상인 것은 아니다(교착·연결 풀 고갈). **HEALTHCHECK**는 컨테이너 안에서 주기적으로 명령을 실행(exec)해 상태를 판정하고, **재시작 정책**은 프로세스 종료에 반응하며, **정상 종료(graceful shutdown)** 는 STOPSIGNAL과 유예 시간으로 진행 중 요청을 마무리한다.\n- 세 기능은 서로 독립이다. 특히 Docker 단독 엔진에서 unhealthy는 재시작을 일으키지 않는다.\n\n~~~text\n시작 ─→ starting ─(성공)→ healthy ─(연속 retries 실패)→ unhealthy ─(성공 1회)→ healthy\n        └ start-period 동안 실패는 미집계, start-interval 간격 검사\n프로세스 종료 ─→ 재시작 정책 판단(no / on-failure[:N] / always / unless-stopped) ─→ 백오프 후 재시작\ndocker stop ─→ STOPSIGNAL(기본 SIGTERM) ─(stop-timeout 경과)→ SIGKILL\n~~~\n\n## 2. HEALTHCHECK\n| 옵션 | 기본값 | 의미 |\n|---|---|---|\n| --interval | 30s | 검사 간격 |\n| --timeout | 30s | 한 번 검사의 최대 시간(초과 시 실패) |\n| --start-period | 0s | 초기화 유예, 이 기간 실패는 retries에 미집계 |\n| --start-interval | 5s | start-period 동안 검사 간격(Engine 25.0+, API 1.44+) |\n| --retries | 3 | unhealthy 판정에 필요한 연속 실패 수 |\n\n- 형식: HEALTHCHECK CMD [\"/app/healthcheck\"] 또는 셸 형식, HEALTHCHECK NONE으로 상속 해제. docker run의 **--health-cmd** 등으로 덮어쓰고 **--no-healthcheck**로 끈다.\n- 설계 요령: 의존 서비스(DB)까지 검사하면 DB 장애 한 번에 모든 앱이 unhealthy가 된다(연쇄). 자기 프로세스의 핵심 루프만 가볍게 검사하고, distroless처럼 셸·curl이 없으면 정적 바이너리 헬스체커를 넣는다. 검사도 exec이므로 자원·PID를 쓴다.\n\n~~~sh\n# healthy → unhealthy 전이 관찰. restart=always여도 unhealthy만으로는 재시작하지 않는다\ndocker run -d --name \"$TID-hc\" --restart always \\\n  --health-cmd 'test -f /tmp/ok' --health-interval 1s --health-timeout 1s --health-retries 2 \\\n  --health-start-period 5s --health-start-interval 500ms busybox sh -c 'touch /tmp/ok; sleep 60' >/dev/null\nst() { docker inspect -f '{{.State.Health.Status}}' \"$TID-hc\"; }\nwait_for() { for i in $(seq 1 40); do [ \"$(st)\" = \"$1\" ] && return 0; sleep 0.5; done; return 1; }\nst                                                   # → starting\nwait_for healthy && echo healthy                     # → healthy\ndocker exec \"$TID-hc\" rm /tmp/ok\nwait_for unhealthy && echo unhealthy                 # → unhealthy\ndocker inspect -f '{{.State.Status}} {{.RestartCount}}' \"$TID-hc\"            # → running 0\ndocker inspect -f '{{json .State.Health.Log}}' \"$TID-hc\" | jq '.[-1].ExitCode'  # → 1\n[ \"$(docker inspect -f '{{len .State.Health.Log}}' \"$TID-hc\")\" -le 5 ] && echo \"로그 최대 5개\"   # → 로그 최대 5개\ndocker inspect -f '{{json .Config.Healthcheck}}' \"$TID-hc\" | jq -c '{Retries, StartInterval}'   # → {\"Retries\":2,\"StartInterval\":500000000}\n~~~\n\n## 3. 재시작 정책과 백오프\n| 정책 | 재시작 조건 | 수동 stop 후 데몬 재시작 | 용도 |\n|---|---|---|---|\n| no (기본) | 없음 | 꺼진 채 | 일회성 작업 |\n| on-failure[:N] | 종료 코드 ≠ 0, 최대 N회 | 꺼진 채 | 배치·크래시 재시도 |\n| always | 항상 | 다시 켬 | 단일 호스트 상주 서비스 |\n| unless-stopped | 항상 | 꺼진 채 | 운영자 의도를 존중하는 상주 서비스 |\n\n- 백오프: 재시작 전 지연이 100ms에서 두 배씩 늘어 최대 1분, 성공적으로 시작(최소 10초 실행)하면 100ms로 초기화. 상태는 restarting, 횟수는 RestartCount.\n- 재시작 정책은 컨테이너에만 적용되고 Swarm 서비스는 --restart-condition 등 별도 설정을 쓴다.\n\n~~~sh\n# on-failure:2 — 종료 코드 3으로 두 번 재시작한 뒤 멈춘다\ndocker run -d --name \"$TID-rf\" --restart on-failure:2 busybox sh -c 'exit 3' >/dev/null\nfor i in $(seq 1 50); do\n  [ \"$(docker inspect -f '{{.State.Status}}' \"$TID-rf\")\" = exited ] && \\\n  [ \"$(docker inspect -f '{{.RestartCount}}' \"$TID-rf\")\" = 2 ] && break; sleep 0.2; done\ndocker inspect -f '{{.State.Status}} restarts={{.RestartCount}} exit={{.State.ExitCode}}' \"$TID-rf\"   # → exited restarts=2 exit=3\ndocker inspect -f '{{.HostConfig.RestartPolicy.Name}}:{{.HostConfig.RestartPolicy.MaximumRetryCount}}' \"$TID-rf\"   # → on-failure:2\n~~~\n\n## 4. 정상 종료: STOPSIGNAL·stop-timeout·PID 1\n- docker stop: STOPSIGNAL(기본 SIGTERM) → **--stop-timeout**(기본 리눅스 10초) → SIGKILL. Dockerfile의 STOPSIGNAL이나 **--stop-signal**로 바꾼다(nginx는 SIGQUIT로 우아한 종료).\n- PID 1 함정: 커널은 PID 네임스페이스 init에 핸들러 없는 신호의 기본 동작을 적용하지 않는다. 핸들러 없는 프로그램이 PID 1이면 SIGTERM이 무시되어 유예 시간을 다 기다린 뒤 SIGKILL(137). 해결은 ① exec 형식 ENTRYPOINT ② 앱의 SIGTERM 핸들러 ③ **--init**(tini) — 상세는 ct-lifecycle 노트.\n\n~~~sh\n# a: sleep이 PID 1(핸들러 없음) b: --init(tini가 전달) c: SIGTERM 트랩 d: STOPSIGNAL을 USR1로\ndocker run -d --name \"$TID-a\" busybox sleep 300 >/dev/null\ndocker run -d --name \"$TID-b\" --init busybox sleep 300 >/dev/null\ndocker run -d --name \"$TID-c\" busybox sh -c 'trap \"echo graceful; exit 0\" TERM; while :; do sleep 0.2; done' >/dev/null\ndocker run -d --name \"$TID-d\" --stop-signal SIGUSR1 busybox sh -c 'trap \"echo got-usr1; exit 0\" USR1; while :; do sleep 0.2; done' >/dev/null\nsleep 1\nfor c in a b c d; do docker stop -t 2 \"$TID-$c\" >/dev/null\n  echo \"$c $(docker inspect -f 'exit={{.State.ExitCode}} oom={{.State.OOMKilled}}' \"$TID-$c\")\"; done\n# → a exit=137 oom=false\n# → b exit=143 oom=false\n# → c exit=0 oom=false\n# → d exit=0 oom=false\ndocker logs \"$TID-c\"; docker logs \"$TID-d\"     # → graceful\n                                               # → got-usr1\n~~~\n\n- 정상 종료 설계: SIGTERM 수신 → 새 요청 거절(readiness 해제) → 진행 중 요청 마무리 → 연결·파일 정리 → 종료 코드 0. 유예 시간은 최장 요청 시간보다 길게, 단 배포 속도와 균형.\n\n## 5. 실무 연결·최신 동향\n- Compose: healthcheck + depends_on condition: service_healthy로 기동 순서를 맞추고, restart: unless-stopped로 단일 호스트 상주 서비스를 운영한다.\n- 쿠버네티스: 이미지 HEALTHCHECK는 무시된다. liveness(실패 시 재시작)·readiness(엔드포인트 제외)·startup probe(초기화 유예, start-period에 대응)를 분리하고, terminationGracePeriodSeconds(기본 30초)와 preStop 훅이 stop-timeout에 대응한다. 재시작 백오프는 CrashLoopBackOff(최대 5분)로 이어진다.\n- 장애 사례: ① 헬스체크가 DB까지 확인해 DB 순단 때 전 서비스 연쇄 교체 ② 셸 형식 ENTRYPOINT로 SIGTERM 미전달 → 배포마다 10초 지연·강제 종료로 요청 유실 ③ always 정책 크래시 루프가 로그 디스크를 채움(op-logging).\n\n> 기술사 포인트: \"헬스체크(판정) ≠ 재시작 정책(종료 반응) ≠ 정상 종료(신호·유예)\"를 구분하고, Docker 단독은 unhealthy에 아무 조치를 하지 않는다는 점과 Swarm·K8s의 차이를 비교표로 보이면 변별력이 생긴다.\n> 기술사 포인트: 종료 코드 137·143·0과 OOMKilled 필드를 함께 해석하는 능력이 운영 진단의 핵심이라는 견해로 마무리한다.",
 "sum": "HEALTHCHECK는 컨테이너 안에서 주기적으로 명령을 실행해 starting·healthy·unhealthy를 판정하지만 Docker 단독 엔진은 unhealthy에 아무 조치도 하지 않고, 재시작 정책(no·on-failure[:N]·always·unless-stopped)은 프로세스 종료에만 반응하며 100ms부터 두 배씩 늘어나는 백오프를 둔다. docker stop은 STOPSIGNAL 후 stop-timeout이 지나면 SIGKILL을 보내므로, PID 1 신호 처리(exec 형식·핸들러·--init)를 갖춰야 137이 아닌 0으로 정상 종료한다.",
 "essay": {
  "q": "컨테이너 가용성 관리에 대하여 가. HEALTHCHECK의 동작 원리와 상태 전이 나. 재시작 정책의 종류와 백오프, 오케스트레이터(Swarm·쿠버네티스)와의 차이 다. 정상 종료(graceful shutdown)를 위한 신호 처리와 PID 1 문제를 설명하시오.",
  "intro": "컨테이너 가용성은 \"상태 판정·종료 반응·정상 종료\"라는 서로 독립된 세 메커니즘의 조합으로 만들어진다.",
  "body": [
   "HEALTHCHECK 옵션(interval·timeout·start-period·start-interval·retries)과 starting→healthy→unhealthy 전이, 검사 설계 원칙(의존성 제외·경량)",
   "재시작 정책 비교표(no·on-failure[:N]·always·unless-stopped), 100ms→1분 백오프·10초 규칙, unhealthy 미재시작",
   "Swarm 태스크 교체, Compose service_healthy, K8s liveness·readiness·startup probe와 CrashLoopBackOff 비교",
   "STOPSIGNAL·stop-timeout·SIGKILL 순서, 종료 코드 137·143·0과 OOMKilled, PID 1 신호 무시와 exec 형식·--init 해법"
  ],
  "concl": "단일 엔진의 헬스체크는 관찰 수단일 뿐이므로 자동 복구는 오케스트레이터에 맡기고, 애플리케이션은 SIGTERM 기반 정상 종료를 계약으로 구현해야 무중단 배포가 가능하다고 본다.",
  "kw": [
   "HEALTHCHECK",
   "start-period",
   "unhealthy",
   "on-failure",
   "unless-stopped",
   "백오프",
   "STOPSIGNAL",
   "SIGTERM",
   "PID 1"
  ]
 },
 "rel": [
  "ct-lifecycle",
  "im-entrypoint-cmd",
  "op-swarm"
 ]
}
);
