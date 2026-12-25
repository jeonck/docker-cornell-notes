/* Docker 코넬 노트 데이터 (im4) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "im-reproducible",
 "s": "im",
 "area": "BuildKit·빌드 최적화",
 "title": "재현 가능한 이미지 빌드",
 "kw": [
  "재현 가능 빌드",
  "SOURCE_DATE_EPOCH",
  "rewrite-timestamp",
  "다이제스트 고정",
  "스냅숏 저장소",
  "provenance 첨부",
  "diffoci",
  "독립 재빌드 검증"
 ],
 "cues": [
  [
   "재현 가능 빌드(reproducible build)를 정의하고 컨테이너 공급망에서 필요한 이유를 설명하라.",
   "같은 소스·빌드 정의·입력(베이스 다이제스트·의존성 버전)이면 누가 언제 빌드해도 비트 단위로 같은 산출물, 즉 같은 매니페스트 다이제스트가 나오는 성질이다. ① 제3자가 독립 재빌드해 레지스트리 다이제스트와 대조할 수 있다. 서명은 \"누가\" 만들었는지를 증명하고, 재현성은 \"무엇으로\" 만들었는지를 검증한다. ② 레이어 다이제스트가 같으면 저장과 전송이 한 번이면 된다. ③ 사고가 나면 그 다이제스트를 다시 만들어 조사할 수 있다."
  ],
  [
   "Docker 이미지 빌드에서 비결정성이 생기는 원인을 4가지 이상 들고, 각각 어디에 반영되는지 말하라.",
   "① 빌드 시각: config.created·history와 레이어 tar의 파일 mtime ② 베이스 태그 이동: FROM 레이어 전체 ③ 패키지 저장소 드리프트: apt·apk·pip 설치 결과 ④ 파일 순서·uid·권한: tar 엔트리 ⑤ 빌드 경로: 바이너리 디버그 정보 ⑥ 압축기 구현·레벨: 압축 후 레이어 digest(diffID는 같을 수 있음) ⑦ provenance 같은 첨부 메타데이터: 이미지 인덱스."
  ],
  [
   "BuildKit에서 SOURCE_DATE_EPOCH 빌드 인자만 줄 때와 rewrite-timestamp=true를 함께 줄 때의 차이는?",
   "SOURCE_DATE_EPOCH만 주면(BuildKit 0.11+) config.created, history의 created, 인덱스 created 어노테이션, local·tar 출력 파일 시각만 고정된다. 레이어 안 파일 mtime은 빌드 시각 그대로라 diffID와 digest가 달라진다. rewrite-timestamp=true(BuildKit v0.13+)를 함께 주면 레이어 안 파일 시각까지 기준값으로 다시 써서 매니페스트 다이제스트가 같아진다."
  ],
  [
   "rewrite-timestamp가 레이어 파일 시각을 바꾸는 규칙과 베이스 이미지 레이어 처리를 실행 결과로 설명하라.",
   "기준 시각보다 새로운 파일만 기준 시각으로 내리는 clamp 방식이다. 2000년 mtime을 가진 COPY 파일은 946684800을 그대로 유지했다. 베이스 이미지 레이어는 다시 쓰지 않아 다이제스트가 변하지 않고, 베이스 history의 created도 원래 값으로 남는다. 따라서 베이스는 다이제스트로 고정해야 한다."
  ],
  [
   "SOURCE_DATE_EPOCH와 rewrite-timestamp를 썼는데도 docker 이미지 저장소의 이미지 ID가 매번 다른 이유와 대응은?",
   "기본 빌드가 mode=min provenance 증명 매니페스트(unknown/unknown 플랫폼)를 인덱스에 붙이기 때문이다. 증명에는 빌드 시각 같은 정보가 들어 있어 인덱스 다이제스트가 바뀐다. 실행해 보면 linux/amd64 플랫폼 매니페스트 다이제스트는 같았다. 비교 기준을 플랫폼 매니페스트로 정하거나, 비교용 빌드에서만 --provenance=false를 쓴다. 배포용 빌드에서는 provenance를 끄지 않는다."
  ],
  [
   "재현성을 검증하는 방법과 SOURCE_DATE_EPOCH만으로 해결되지 않는 한계를 말하라.",
   "검증: ① 서로 다른 러너와 시각에서 독립 빌드한 뒤 플랫폼 매니페스트 다이제스트를 비교한다 ② 다르면 diffoci 같은 도구나 diffID·digest 비교로 어느 레이어·메타데이터인지 좁힌다. 한계: 빌드 중 네트워크로 받는 패키지는 저장소 시점이 바뀌면 달라지므로 버전 고정과 스냅숏 저장소(snapshot.debian.org 등)가 필요하다. 압축기와 BuildKit 버전 차이도 digest를 바꿀 수 있다."
  ]
 ],
 "notes": "## 1. 개념\n- 재현 가능 빌드(reproducible build): 같은 입력이면 언제·어디서 빌드해도 **비트 단위로 같은 산출물**. OCI 이미지에서는 \"같은 매니페스트 다이제스트\"가 판정 기준이다.\n- 필요성: ① 독립 재빌드로 레지스트리 이미지를 검증(서명은 \"누가\", 재현성은 \"무엇으로\") ② SLSA 출처 증명(provenance)의 주장을 제3자가 확인 ③ 같은 레이어 다이제스트는 저장·전송이 한 번 ④ 사고 조사 때 그 다이제스트를 다시 만든다.\n- 공급망 보안 일반론은 정보보안 노트, SBOM·서명은 op-supply-chain에서 다룬다. 여기서는 BuildKit 구현을 다룬다.\n\n## 2. 비결정성 원인과 대응\n| 원인 | 스며드는 곳 | 대응 |\n|---|---|---|\n| 빌드 시각 | config.created·history, 레이어 파일 mtime | SOURCE_DATE_EPOCH + rewrite-timestamp=true |\n| 베이스 태그 이동 | FROM 레이어 전체 | FROM 이미지@sha256 고정 + 자동 갱신 PR(Renovate 등) |\n| 패키지 드리프트 | apt·apk·pip 결과 | 버전 고정·잠금 파일·스냅숏 저장소 |\n| 파일 순서·uid | tar 엔트리 | BuildKit 정규화. 직접 tar를 만들면 --sort=name --owner=0 |\n| 빌드 경로 | 바이너리 디버그 정보 | Go -trimpath 같은 컴파일러 옵션 |\n| 압축기·레벨 | 압축 후 digest(diffID는 같을 수 있음) | 압축 방식과 BuildKit 버전 고정 |\n| 첨부 메타데이터 | 인덱스(provenance 매니페스트) | 플랫폼 매니페스트로 비교 |\n\n## 3. BuildKit의 SOURCE_DATE_EPOCH (moby/buildkit build-repro 문서)\n- BuildKit 0.11+: Dockerfile 프런트엔드가 특수 빌드 인자로 받아 config.created, history의 created, 인덱스의 org.opencontainers.image.created, local·tar 출력 파일 시각을 고정한다.\n- **rewrite-timestamp=true**(BuildKit v0.13+, 익스포터 옵션): 레이어 **안의 파일 시각**까지 다시 쓴다. 이 값이 없으면 레이어가 그대로라 다이제스트가 다르다.\n- buildx 0.10+는 클라이언트의 $SOURCE_DATE_EPOCH 환경 변수를 빌드 인자로 자동 전달한다. Dockerfile에 전역 ARG SOURCE_DATE_EPOCH=… 기본값을 둘 수 있고, 호출자 값이 우선한다. 값이 context면 git 컨텍스트는 커밋 시각을 쓰고, 로컬 디렉터리는 미설정 상태로 남는다. 그래서 CI에서는 git log -1 --pretty=%ct 값을 넣는 관례가 있다.\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox:latest\nCOPY app.txt /app/app.txt\nRUN echo built > /app/built.txt\n~~~\n\n~~~text\n# file: app.txt\nhello\n~~~\n\n~~~sh\n# ① 같은 입력을 --no-cache로 두 번 빌드 → OCI 레이아웃 tar\nfor i in 1 2; do docker buildx build -q --no-cache --output type=oci,dest=o$i.tar . >/dev/null; sleep 1; done\ncmp -s o1.tar o2.tar && exit 1 || echo \"tar 다름\"                           # → tar 다름\nfor i in 1 2; do   # index.json → manifest → config 따라가기\n  M=$(tar -xOf o$i.tar index.json | jq -r '.manifests[0].digest' | cut -c8-)\n  tar -xOf o$i.tar blobs/sha256/$M > m$i.json\n  tar -xOf o$i.tar blobs/sha256/$(jq -r .config.digest m$i.json | cut -c8-) > c$i.json\ndone\n[ \"$(jq .created c1.json)\" != \"$(jq .created c2.json)\" ] && echo \"config.created 다름\"   # → config.created 다름\nL() { jq -r \".layers[$1].digest\" $2; }\n[ \"$(L 0 m1.json)\" = \"$(L 0 m2.json)\" ] && echo \"베이스 레이어 같음\"                   # → 베이스 레이어 같음\n[ \"$(L 2 m1.json)\" != \"$(L 2 m2.json)\" ] && echo \"RUN 레이어 다름(파일 mtime)\"        # → RUN 레이어 다름(파일 mtime)\n~~~\n\n~~~sh\n# ② SOURCE_DATE_EPOCH + rewrite-timestamp → 바이트 단위 동일\nprintf 'FROM busybox:latest\\nCOPY old.txt /app/\\nRUN echo built > /app/built.txt\\n' > Dockerfile\necho old > old.txt && touch -d '2000-01-01 00:00:00 UTC' old.txt     # 기준 시각보다 오래된 파일\nfor i in 1 2; do\n  docker buildx build -q --no-cache --build-arg SOURCE_DATE_EPOCH=1700000000 \\\n    --output type=oci,dest=r$i.tar,rewrite-timestamp=true . >/dev/null; sleep 1\ndone\ncmp -s r1.tar r2.tar && echo \"두 빌드가 바이트 단위로 동일\"           # → 두 빌드가 바이트 단위로 동일\npython3 -I - <<'EOF'\nimport tarfile, json, io\nt = tarfile.open('r1.tar'); rd = lambda d: t.extractfile('blobs/sha256/' + d.split(':')[1]).read()\nm = json.loads(rd(json.load(t.extractfile('index.json'))['manifests'][0]['digest']))\ncfg = json.loads(rd(m['config']['digest']))\nprint(cfg['created'])                                                   # → 2023-11-14T22:13:20Z\nprint('베이스 history 유지:', cfg['history'][0]['created'] != cfg['created'])   # → 베이스 history 유지: True\nfor l in m['layers'][1:]:\n    for e in tarfile.open(fileobj=io.BytesIO(rd(l['digest']))).getmembers():\n        if e.mtime != 1700000000: print('원래 mtime 유지:', e.name, e.mtime)  # → 원래 mtime 유지: app/old.txt 946684800\nEOF\n~~~\n- 해석: 기준보다 **새로운** 파일만 기준 시각으로 내린다(clamp). 베이스 레이어는 다시 쓰지 않는다 → 베이스는 다이제스트로 고정한다.\n\n~~~sh\n# ③ 함정 두 가지: rewrite 누락, provenance 첨부\nprintf 'FROM busybox:latest\\nRUN echo built > /built.txt\\n' > Dockerfile\nb() { docker buildx build -q --no-cache --build-arg SOURCE_DATE_EPOCH=1700000000 \"$@\" . >/dev/null; sleep 1; }\nb --output type=oci,dest=p1.tar; b --output type=oci,dest=p2.tar\ncmp -s p1.tar p2.tar && exit 1 || echo \"rewrite 없음: 다이제스트 다름\"   # → rewrite 없음: 다이제스트 다름\ntrap 'docker rmi -f ${TID}-a ${TID}-b ${TID}-c ${TID}-d >/dev/null 2>&1 || true' EXIT\nb --output type=image,name=${TID}-a,rewrite-timestamp=true\nb --output type=image,name=${TID}-b,rewrite-timestamp=true\nid() { docker image inspect -f '{{.Id}}' $1; }\n[ \"$(id ${TID}-a)\" != \"$(id ${TID}-b)\" ] && echo \"기본 빌드: 이미지 ID(인덱스) 다름\"   # → 기본 빌드: 이미지 ID(인덱스) 다름\npm() { docker save $1 -o x.tar; I=$(tar -xOf x.tar index.json | jq -r '.manifests[0].digest' | cut -c8-)\n  tar -xOf x.tar blobs/sha256/$I | jq -r '.manifests[] | .platform.os + \"/\" + .platform.architecture + \" \" + .digest'; }\npm ${TID}-a > a.txt; pm ${TID}-b > b.txt\ncut -d' ' -f1 a.txt | paste -sd' '                                  # → linux/amd64 unknown/unknown\n[ \"$(head -1 a.txt)\" = \"$(head -1 b.txt)\" ] && echo \"플랫폼 매니페스트는 같음, 증명 매니페스트만 다름\"   # → 플랫폼 매니페스트는 같음, 증명 매니페스트만 다름\nb --provenance=false --output type=image,name=${TID}-c,rewrite-timestamp=true\nb --provenance=false --output type=image,name=${TID}-d,rewrite-timestamp=true\n[ \"$(id ${TID}-c)\" = \"$(id ${TID}-d)\" ] && echo \"--provenance=false: 이미지 ID 같음\"   # → --provenance=false: 이미지 ID 같음\n~~~\n\n## 4. 검증 방법과 운영\n- 독립 재빌드: 다른 러너에서 다른 시각에 빌드한 뒤 **플랫폼 매니페스트 다이제스트**를 비교한다. 인덱스는 provenance 때문에 다를 수 있다. 배포 빌드에서 provenance를 끄면 안 되므로 비교 기준을 정해 두는 것이 실무 해법이다.\n- 원인 좁히기: diffID(압축 전)가 같고 digest만 다르면 압축기 차이, diffID가 다르면 파일 내용이나 시각 차이다. diffoci(reproducible-containers)는 두 이미지의 파일·메타데이터 차이를 보여 준다(이 환경에는 없음).\n- 패키지 입력: 버전 고정만으로는 저장소에서 버전이 사라질 수 있으므로 snapshot.debian.org 같은 시점 고정 저장소나 사내 미러를 쓴다.\n\n## 5. 실무 연결·최신 동향\n- CI 표준: SOURCE_DATE_EPOCH=커밋 시각, rewrite-timestamp=true, FROM @sha256, 잠금 파일. 그 결과 다이제스트가 소스 커밋의 함수가 된다.\n- 쿠버네티스: 다이제스트로 배포하고 admission 정책에서 서명·provenance를 검증한다(상세는 정보보안 노트).\n- 한계: 완전 재현이 어려운 생태계(네이티브 빌드, 외부 다운로드)는 \"기능적 동등 + 출처 증명\"으로 타협한다.\n\n> 기술사 포인트: \"원인(시각·베이스·패키지·순서·압축·메타데이터) → 대응 기술 매핑표 → 검증 체계(독립 재빌드·다이제스트 비교)\"로 쓰고, rewrite-timestamp의 clamp 규칙과 provenance 때문에 인덱스가 달라지는 함정을 실측 근거로 들면 차별화된다.",
 "sum": "재현 가능 빌드는 같은 입력이면 같은 매니페스트 다이제스트가 나오는 성질로, 독립 재빌드로 공급망을 검증하는 기반이다. BuildKit은 SOURCE_DATE_EPOCH로 메타데이터 시각을, rewrite-timestamp=true로 레이어 파일 시각을 고정한다(새 파일만 clamp, 베이스 레이어는 그대로). 베이스 다이제스트·패키지 버전 고정이 함께 필요하고, provenance 첨부로 인덱스가 달라지므로 플랫폼 매니페스트로 비교한다.",
 "essay": {
  "q": "컨테이너 이미지의 재현 가능 빌드(Reproducible Build)에 대하여 가. 개념과 공급망 보안상 필요성 나. 비결정성 원인과 BuildKit의 대응 기술(SOURCE_DATE_EPOCH, rewrite-timestamp) 다. 검증 방법과 한계, 도입 방안을 설명하시오.",
  "intro": "서명은 \"누가\"를 증명하지만 \"무엇으로 만들었나\"는 독립 재빌드로만 검증할 수 있어 재현 가능 빌드가 공급망 신뢰의 마지막 고리가 된다.",
  "body": [
   "개념: 같은 입력이면 같은 매니페스트 다이제스트, 필요성(독립 검증·SLSA provenance 보강·캐시 효율·사고 조사)",
   "비결정성 원인 표: 빌드 시각, 베이스 태그 이동, 패키지 드리프트, 파일 순서·uid, 빌드 경로, 압축기, provenance 첨부",
   "BuildKit 대응: SOURCE_DATE_EPOCH(0.11+, created·history), rewrite-timestamp(v0.13+, 레이어 파일 clamp), FROM @sha256, 스냅숏 저장소",
   "검증: 다중 러너 재빌드 후 플랫폼 매니페스트 다이제스트 비교, diffID·digest로 원인 분리, diffoci. 한계: 네트워크 입력·압축기 버전"
  ],
  "concl": "재현성은 한 번의 설정이 아니라 입력 고정 정책과 CI 검증 잡의 조합이며, 서명·SBOM·provenance와 묶어 다이제스트 기반 배포 체계로 완성해야 한다.",
  "kw": [
   "재현 가능 빌드",
   "매니페스트 다이제스트",
   "SOURCE_DATE_EPOCH",
   "rewrite-timestamp",
   "베이스 다이제스트 고정",
   "스냅숏 저장소",
   "독립 재빌드",
   "provenance",
   "diffID"
  ]
 },
 "rel": [
  "op-supply-chain",
  "im-layer-cache",
  "ct-oci-image-spec"
 ]
},
{
 "id": "im-image-size",
 "s": "im",
 "area": "BuildKit·빌드 최적화",
 "title": "이미지 크기·시작 시간 최적화와 지연 로딩",
 "kw": [
  "이미지 크기",
  "콜드 스타트",
  "docker history",
  "레이어 공유",
  "zstd 압축",
  "eStargz",
  "SOCI",
  "Nydus"
 ],
 "cues": [
  [
   "이미지 크기가 운영에 미치는 영향을 4가지 관점에서 설명하라.",
   "① 풀 시간: 대역폭과 압축 해제 CPU 비용으로 배포·오토스케일 지연이 생긴다 ② 저장 비용: 레지스트리와 노드 디스크, 노드 이미지 GC 압박 ③ 공격 면: 셸·패키지 관리자·불필요한 라이브러리가 취약점 스캔 대상이자 공격 도구가 된다 ④ 콜드 스타트: 서버리스·스케일 아웃에서 시작 시간 대부분을 풀이 차지한다(Slacker, FAST 2016: 풀이 시작 시간의 76%, 실제로 읽은 데이터는 6.4%)."
  ],
  [
   "\"이미지 크기\"의 세 가지 뜻을 구분하라.",
   "① 압축 크기: 매니페스트 layers[].size 합. 레지스트리 저장·전송량이다 ② 압축 해제 크기: 노드에 풀린 스냅숏의 디스크 사용량. docker image ls가 보여 주는 값에 가깝다 ③ 고유 크기: 다른 이미지와 공유하는 레이어를 뺀 실제 추가 비용. docker system df -v의 SHARED SIZE·UNIQUE SIZE로 본다."
  ],
  [
   "순진한 Go 이미지(golang 베이스에서 그대로 실행)가 큰 원인을 실행 결과로 설명하라.",
   "레이어별로 집계하면 1위는 베이스의 Go 툴체인 레이어(COPY /target/), 2위는 go build 레이어다. 2위에는 바이너리 외에 /root/.cache/go-build 빌드 캐시가 수십 MB 남는다. 멀티 스테이지로 정적 바이너리만 scratch에 옮기면 20배 이상 작아진다(실측 약 56배)."
  ],
  [
   "gzip과 zstd 레이어 압축을 비교하고, 압축 방식을 바꿔도 config 다이제스트가 그대로인 이유를 설명하라.",
   "zstd는 압축률과 해제 속도가 대체로 유리하다(실측 텍스트 레이어에서 gzip보다 작음). 미디어 타입은 tar+zstd이고 구형 런타임은 지원하지 않을 수 있다. config의 rootfs.diff_ids는 압축 전 tar의 다이제스트라 압축 방식과 무관하다. 그래서 gzip과 zstd 이미지의 config 다이제스트는 같고 레이어 digest만 다르다."
  ],
  [
   "지연 풀링(lazy pulling)의 원리를 eStargz를 예로 설명하고, 일반 gzip 레이어와의 호환성을 말하라.",
   "파일마다 gzip 멤버로 나누고(큰 파일은 4MiB 청크) 끝에 TOC(stargz.index.json)와 footer를 둔다. 스냅숏터는 TOC만 먼저 받아 파일시스템을 FUSE로 마운트하고, 파일에 처음 접근할 때 HTTP Range 요청으로 그 청크만 받는다. 레이어는 여전히 유효한 gzip tar이므로 일반 런타임은 보통 이미지처럼 풀 수 있다. BuildKit compression=estargz로 만든다."
  ],
  [
   "eStargz·SOCI·Nydus를 비교하고, Docker Engine에서 지연 풀링을 쓰는 조건을 말하라.",
   "eStargz: 레이어 자체를 탐색 가능한 gzip으로 재압축한다(호환 유지, 재빌드 필요). SOCI: 이미지는 그대로 두고 별도 인덱스(zTOC)를 OCI 아티팩트로 저장한다(재빌드 불필요, AWS 주도). Nydus: RAFS 전용 형식으로 변환하고 청크 중복 제거와 P2P(Dragonfly)를 결합한다. Docker Engine은 containerd 이미지 저장소에서 stargz·soci·nydus·overlaybd 스냅숏터를 구성하면 지연 풀링이 켜진다. 기본 overlayfs 스냅숏터는 레이어를 모두 받은 뒤 시작한다."
  ]
 ],
 "notes": "## 1. 왜 크기·시작 시간인가\n- 풀 시간(전송 + gzip 해제 CPU), 저장(레지스트리·노드 디스크·이미지 GC), 공격 면(셸·패키지 관리자), 콜드 스타트(오토스케일·서버리스).\n- Slacker 논문(Harter 외, USENIX FAST 2016): 풀이 컨테이너 시작 시간의 76%를 차지하는데 시작 때 실제로 읽는 데이터는 6.4%였다. 지연 로딩 연구의 출발점이 된 결과다.\n\n| 크기의 뜻 | 측정 | 비용이 드는 곳 |\n|---|---|---|\n| 압축 크기 | 매니페스트 layers[].size 합 | 레지스트리 저장·네트워크 |\n| 압축 해제 크기 | docker image ls, 스냅숏 디스크 | 노드 디스크·압축 해제 CPU |\n| 고유 크기 | docker system df -v (SHARED·UNIQUE) | 공유 레이어를 뺀 실질 증분 |\n\n## 2. 분석 도구와 기법\n- 분석: docker history(명령별 레이어 크기), docker save 결과 파싱, dive(레이어별 파일 트리·낭비 점수, 이 환경에는 없음), Docker Scout·syft(패키지 인벤토리).\n- 기법: ① 멀티 스테이지 + 정적 링크 → scratch·distroless ② 캐시는 RUN --mount=type=cache로 레이어 밖에 둔다 ③ 설치와 정리를 같은 RUN에서 한다(다음 레이어에서 지워도 크기는 줄지 않음) ④ .dockerignore ⑤ -trimpath, -ldflags \"-s -w\" ⑥ 자주 바뀌는 것은 위 레이어로 ⑦ zstd 압축.\n\n~~~go\n// file: main.go\npackage main\n\nimport (\n\t\"fmt\"\n\t\"net/http\"\n\t\"os\"\n)\n\nfunc main() {\n\tif len(os.Args) > 1 && os.Args[1] == \"version\" {\n\t\tfmt.Println(\"app v1\")\n\t\treturn\n\t}\n\thttp.HandleFunc(\"/\", func(w http.ResponseWriter, r *http.Request) { fmt.Fprintln(w, \"ok\") })\n\thttp.ListenAndServe(\":8080\", nil)\n}\n~~~\n\n~~~text\n# file: go.mod\nmodule example.com/app\n\ngo 1.25\n~~~\n\n~~~text\n# file: .dockerignore\nDockerfile*\n.run.sh\n*.tar\n~~~\n\n~~~dockerfile\n# file: Dockerfile.naive\nFROM golang:1.25-alpine\nWORKDIR /src\nCOPY . .\nRUN go build -o /usr/local/bin/app .\nCMD [\"app\"]\n~~~\n\n~~~dockerfile\n# file: Dockerfile.slim\n# syntax=docker/dockerfile:1\nFROM golang:1.25-alpine AS build\nWORKDIR /src\nCOPY go.mod main.go ./\nRUN CGO_ENABLED=0 go build -trimpath -ldflags=\"-s -w\" -o /app .\nFROM scratch\nCOPY --from=build /app /app\nUSER 65532:65532\nENTRYPOINT [\"/app\"]\n~~~\n\n~~~sh\ntrap 'docker rmi -f ${TID}-naive ${TID}-slim >/dev/null 2>&1 || true' EXIT\ndocker build -q -f Dockerfile.naive -t ${TID}-naive . >/dev/null\ndocker build -q -f Dockerfile.slim -t ${TID}-slim . >/dev/null\ndocker run --rm ${TID}-naive app version                  # → app v1\ndocker run --rm ${TID}-slim version                       # → app v1\nN=$(docker image inspect -f '{{.Size}}' ${TID}-naive); S=$(docker image inspect -f '{{.Size}}' ${TID}-slim)\n[ $((N / S)) -ge 20 ] && echo \"최적화 이미지가 20배 이상 작음\"                  # → 최적화 이미지가 20배 이상 작음\nC=$(docker run --rm ${TID}-naive du -sm /root/.cache/go-build | cut -f1)\n[ \"$C\" -ge 10 ] && echo \"순진한 이미지에 Go 빌드 캐시 10MB 이상 잔존\"           # → 순진한 이미지에 Go 빌드 캐시 10MB 이상 잔존\ndocker save ${TID}-naive -o naive.tar        # containerd 저장소: OCI 레이아웃(압축 블롭)\npython3 -I - <<'EOF'\nimport tarfile, json\nt = tarfile.open('naive.tar')\nrd = lambda d: json.load(t.extractfile('blobs/sha256/' + d.split(':')[1]))\nd = json.load(t.extractfile('index.json'))['manifests'][0]\nwhile 'index' in d['mediaType']:        # 인덱스 → amd64 매니페스트\n    d = next(m for m in rd(d['digest'])['manifests'] if m.get('platform', {}).get('architecture') == 'amd64')\nm = rd(d['digest']); cfg = rd(m['config']['digest'])\nhist = [h['created_by'] for h in cfg['history'] if not h.get('empty_layer')]   # 레이어 있는 history만\nrows = sorted(zip([l['size'] for l in m['layers']], hist), reverse=True)\nfor rank, (sz, by) in enumerate(rows[:2], 1):\n    print(rank, 'COPY /target/ (Go 툴체인)' if 'target' in by else 'RUN go build (바이너리+캐시)' if 'go build' in by else by)\n# → 1 COPY /target/ (Go 툴체인)\n# → 2 RUN go build (바이너리+캐시)\nown = sum(s for s, b in rows if 'go build' in b or 'COPY . .' in b or 'WORKDIR /src' in b)\nprint('압축 크기 중 베이스 몫 50% 초과:', own * 2 < sum(s for s, _ in rows))   # → 압축 크기 중 베이스 몫 50% 초과: True\nEOF\n~~~\n\n## 3. 압축 형식과 지연 풀링(lazy pulling)\n| 방식 | 원리 | 호환성·조건 |\n|---|---|---|\n| gzip | 레이어 tar 전체를 하나의 스트림으로 | 모든 런타임. 해제가 CPU 병목이 되기 쉽다 |\n| zstd | tar+zstd 미디어 타입 | 압축률·해제 속도 유리. 구형 클라이언트는 지원하지 않을 수 있다 |\n| eStargz | 파일별 gzip 멤버 + TOC + footer, Range 요청 | 유효한 gzip tar라 일반 런타임도 실행. stargz-snapshotter 필요 |\n| SOCI | 원본 이미지는 두고 zTOC 인덱스를 아티팩트로 저장 | 재빌드 불필요. soci-snapshotter(AWS 주도) |\n| Nydus | RAFS 형식 변환, 청크 중복 제거 | 전용 변환 필요. Dragonfly P2P와 결합 |\n- Docker Engine 29: containerd 이미지 저장소에서 nydus·overlaybd·soci·stargz 스냅숏터로 구성하면 지연 풀링이 기본으로 켜진다(공식 문서). 기본 overlayfs 스냅숏터는 레이어를 모두 받은 뒤 시작한다. 스냅숏터 변경은 데몬 설정이라 여기서는 형식만 관찰한다.\n\n~~~sh\nprintf 'FROM busybox:latest\\nRUN seq 1 1000000 > /data.txt\\n' > Dockerfile    # 약 6.9MB 텍스트\nfor c in gzip zstd estargz; do\n  docker buildx build -q --output type=oci,dest=$c.tar,compression=$c,force-compression=true,oci-mediatypes=true . >/dev/null\ndone\npython3 -I - <<'EOF'\nimport tarfile, json, gzip, io\nr = {}\nfor c in ('gzip', 'zstd', 'estargz'):\n    t = tarfile.open(c + '.tar'); blob = lambda d: t.extractfile('blobs/sha256/' + d.split(':')[1]).read()\n    m = json.loads(blob(json.load(t.extractfile('index.json'))['manifests'][0]['digest']))\n    L = m['layers'][-1]; r[c] = (m['config']['digest'], L['size'])\n    print(c, L['mediaType'].rsplit('.', 1)[1], sorted(L.get('annotations', {})))\n    if c == 'estargz':     # 파일별 gzip 멤버를 이어 풀면 TOC 엔트리가 보인다\n        tt = tarfile.open(fileobj=io.BytesIO(gzip.decompress(blob(L['digest']))), ignore_zeros=True)\n        toc = json.load(tt.extractfile('stargz.index.json'))\n        print([(e['name'], e['type'], e.get('chunkOffset', 0)) for e in toc['entries'] if e['name'] == 'data.txt'])\nprint('gzip·zstd config 같음:', r['gzip'][0] == r['zstd'][0], '/ zstd가 더 작음:', r['zstd'][1] < r['gzip'][1])\nEOF\n# → gzip v1.tar+gzip []\n# → zstd v1.tar+zstd []\n# → estargz v1.tar+gzip ['containerd.io/snapshot/stargz/toc.digest', 'io.containers.estargz.uncompressed-size']\n# → [('data.txt', 'reg', 0), ('data.txt', 'chunk', 4194304)]\n# → gzip·zstd config 같음: True / zstd가 더 작음: True\n~~~\n- 해석: diff_ids는 압축 전 다이제스트라 압축만 바꾸면 config가 같다. eStargz는 TOC 엔트리가 tar에 추가되므로 diffID 자체가 달라진다. 큰 파일은 4MiB 청크로 나뉘어 필요한 청크만 Range로 받는다.\n\n## 4. 실무 연결·최신 동향\n- 레이어 공유: 사내 골든 베이스를 통일하면 노드에는 베이스가 한 번만 있고, 배포마다 위쪽 앱 레이어만 받는다. 베이스 종류가 늘면 공유 이득이 사라진다.\n- 쿠버네티스: 노드 이미지 GC 임계값, 사전 풀(DaemonSet), 지연 풀링 스냅숏터가 시작 시간 단축 수단이다. 거대한 AI 이미지는 모델 가중치를 이미지 밖(볼륨·OCI 아티팩트)으로 뺀다.\n- 한계: 지연 풀링은 실행 중 레지스트리에 의존한다. 첫 접근이 지연되고, 레지스트리 장애가 파일 I/O 오류로 번진다. zstd·eStargz는 소비자(런타임·스캐너) 호환을 확인해야 한다.\n\n> 기술사 포인트: 크기를 \"압축·해제·고유\" 세 가지로 구분하고, 원인 분석(history·레이어 집계) → 기법표 → 지연 풀링 비교(eStargz·SOCI·Nydus) → 한계(런타임 네트워크 의존) 순서로 쓴다. Slacker의 76%·6.4% 수치를 근거로 들면 설득력이 높다.",
 "sum": "이미지 크기는 풀 시간·저장·공격 면·콜드 스타트를 좌우하며 압축·해제·고유 크기를 구분해 측정한다. 멀티 스테이지·정적 링크·캐시 마운트로 줄이고, 레이어 압축(zstd)은 diffID와 config를 바꾸지 않는다. 지연 풀링(eStargz·SOCI·Nydus)은 TOC와 Range 요청으로 필요한 파일만 받아 시작 시간을 줄이지만, 실행 중 레지스트리 의존이라는 대가가 있다.",
 "essay": {
  "q": "컨테이너 이미지 최적화에 대하여 가. 이미지 크기가 운영에 미치는 영향과 측정 관점 나. 크기 최적화 기법(멀티 스테이지, 레이어 설계, 압축) 다. 지연 풀링(Lazy Pulling) 기술 비교(eStargz, SOCI, Nydus)와 도입 시 고려사항을 설명하시오.",
  "intro": "오토스케일·서버리스 환경에서 컨테이너 시작 시간의 대부분은 이미지 풀이 차지하므로, 이미지 크기 최적화는 비용·보안·가용성을 함께 다루는 플랫폼 과제다.",
  "body": [
   "영향: 풀 시간·저장·공격 면·콜드 스타트, 측정: 압축·해제·고유 크기, docker history·레이어 집계",
   "기법: 멀티 스테이지·정적 링크(scratch·distroless), 캐시 마운트, 같은 RUN에서 정리, .dockerignore, 레이어 순서·공유",
   "압축: gzip vs zstd(diffID 불변·config 동일, 호환성), eStargz TOC·청크",
   "지연 풀링 비교: eStargz(재압축·호환)·SOCI(별도 인덱스·재빌드 불필요)·Nydus(RAFS·P2P), Docker 29 containerd 스냅숏터 조건, 한계"
  ],
  "concl": "크기 최적화를 빌드 표준(골든 베이스·멀티 스테이지·CI 크기 게이트)으로 고정하고, 시작 시간이 핵심인 워크로드에만 지연 풀링을 선택 적용하는 단계적 전략이 바람직하다.",
  "kw": [
   "콜드 스타트",
   "압축 크기",
   "멀티 스테이지",
   "레이어 공유",
   "zstd",
   "diffID",
   "eStargz",
   "SOCI",
   "스냅숏터"
  ]
 },
 "rel": [
  "im-multistage",
  "im-layer-cache",
  "im-base-image"
 ]
},
{
 "id": "im-registry",
 "s": "im",
 "area": "레지스트리·배포",
 "title": "레지스트리와 OCI 배포 명세",
 "kw": [
  "OCI Distribution Spec",
  "레지스트리 API v2",
  "토큰 인증",
  "콘텐츠 협상",
  "교차 저장소 마운트",
  "referrers API",
  "풀스루 캐시",
  "가비지 컬렉션"
 ],
 "cues": [
  [
   "OCI 배포 명세(Distribution Spec)의 목적과 적합성(conformance) 4범주를 설명하라.",
   "Docker Registry HTTP API V2를 표준화한 레지스트리 HTTP API 명세다. v1.0은 2021년, referrers API를 넣은 v1.1은 2024년에 나왔다. 적합성 범주: ① Pull(모든 레지스트리 필수) ② Push ③ Content Discovery(태그 목록·referrers) ④ Content Management(삭제, 비활성화 가능). 블롭은 다이제스트로 주소를 정하고, 매니페스트는 태그나 다이제스트로 참조한다."
  ],
  [
   "docker pull이 레지스트리와 주고받는 단계를 인증부터 순서대로 쓰라.",
   "① GET /v2/ → 401과 WWW-Authenticate: Bearer realm·service·scope ② 토큰 서버에서 repository:이름:pull 범위 토큰 발급 ③ HEAD·GET /v2/<name>/manifests/<tag>(Accept에 인덱스·매니페스트 미디어 타입) ④ 인덱스면 플랫폼에 맞는 매니페스트를 다이제스트로 GET ⑤ config와 레이어 블롭을 GET /v2/<name>/blobs/<digest>로 받는다 ⑥ 받은 바이트의 sha256을 다이제스트와 대조하고 압축 해제본을 config의 diff_ids와 대조한다."
  ],
  [
   "블롭 푸시 과정(업로드 세션)과 교차 저장소 마운트를 설명하라.",
   "POST /v2/<name>/blobs/uploads/ → 202와 Location(세션 URL). 청크 방식은 PATCH(Content-Range)로 이어 보내고, 마지막에 PUT <Location>?digest=<sha256>으로 완료해 201을 받는다. 한 번에 PUT하는 모놀리식 방식도 있다. 이미 같은 레지스트리 다른 저장소에 있는 블롭은 POST ?mount=<digest>&from=<저장소>로 연결해 201을 받는다. 실패하면 202가 오고 일반 업로드로 넘어간다. 블롭을 모두 올린 뒤 매니페스트를 PUT하면 태그가 생긴다."
  ],
  [
   "콘텐츠 협상(Accept 헤더)이 왜 중요한지 실행 결과로 설명하라.",
   "클라이언트는 Accept에 받을 수 있는 미디어 타입(OCI 인덱스·매니페스트, Docker manifest v2·list)을 밝히고, 레지스트리는 Content-Type과 다이제스트로 응답한다. registry:2(2.8.3)에 OCI 인덱스로 저장된 태그를 Accept 없이 요청하면 MANIFEST_UNKNOWN(404)이 나왔다. Docker-Content-Digest는 레거시 선택 헤더라 클라이언트가 직접 sha256을 계산해 검증해야 한다."
  ],
  [
   "referrers API와 태그 스키마 폴백을 설명하라.",
   "OCI 1.1의 GET /v2/<name>/referrers/<digest>는 subject 필드로 그 다이제스트를 가리키는 매니페스트들(서명·SBOM 등)을 이미지 인덱스로 돌려준다. artifactType 필터도 있다. 지원하지 않는 레지스트리(registry:2는 404)에서는 클라이언트가 <alg>-<다이제스트> 이름의 태그에 인덱스를 직접 관리한다. 이 방식은 동시 갱신 경합에 취약하다."
  ],
  [
   "Docker Hub 풀 한도의 현행 기준과 레지스트리 가비지 컬렉션의 동작을 설명하라.",
   "Docker Hub(공식 문서): 6시간 단위로 비인증은 IPv4 주소 또는 IPv6 /64당 100회, Personal 200회, Pro·Team·Business는 무제한(공정 사용)이다. 멀티 아키 이미지는 아키텍처마다 1회로 세고 HEAD는 세지 않는다. 2025년 4월 예정 변경은 시행되지 않았다. GC: 매니페스트를 삭제해도 블롭 공간은 남는다. registry garbage-collect가 mark-and-sweep으로 참조 없는 블롭을 지우고, 실행 중 push와 경합하므로 읽기 전용 모드에서 돌린다."
  ]
 ],
 "notes": "## 1. 개념\n- 레지스트리 = **다이제스트로 주소를 정하는 블롭 저장소** + 이름·태그 → 매니페스트 매핑. 이미지 형식(OCI Image Spec)과 짝을 이루는 것이 OCI Distribution Spec이다. v1.0은 2021년, v1.1(referrers API·subject)은 2024년에 나왔다.\n- 적합성 범주: Pull(필수) / Push / Content Discovery / Content Management(삭제는 비활성화 가능).\n\n| 동작 | 메서드·경로 | 성공 |\n|---|---|---|\n| 지원 확인 | GET /v2/ | 200 (인증 필요 시 401) |\n| 매니페스트 | GET·HEAD /v2/이름/manifests/태그·다이제스트 | 200 |\n| 블롭 | GET·HEAD /v2/이름/blobs/다이제스트 | 200 |\n| 업로드 시작 | POST /v2/이름/blobs/uploads/ | 202 + Location |\n| 청크·완료 | PATCH(Content-Range) → PUT 세션?digest= | 202 → 201 |\n| 교차 마운트 | POST uploads/?mount=다이제스트&from=저장소 | 201 (실패 시 202) |\n| 매니페스트 등록 | PUT /v2/이름/manifests/태그 | 201 |\n| 태그 목록 | GET /v2/이름/tags/list?n=&last= | 200 |\n| 삭제 | DELETE manifests/다이제스트, blobs/다이제스트 | 202 |\n| 레퍼러 | GET /v2/이름/referrers/다이제스트 | 200 (이미지 인덱스) |\n- 인증: 401 + WWW-Authenticate: Bearer realm·service·scope(repository:이름:pull,push) → 토큰 서버에서 JWT 발급 → Authorization: Bearer. _catalog는 명세 밖의 distribution 구현 확장이다.\n\n~~~sh\n# ① pull 경로를 curl로 따라가며 다이제스트를 직접 검증\ndocker run -d --name ${TID}-reg -p 127.0.0.1::5000 registry:2 >/dev/null\nH=$(docker port ${TID}-reg 5000/tcp | head -1); R=http://$H        # 무작위 포트(출력 안 함)\nfor i in $(seq 30); do curl -fs $R/v2/ >/dev/null && break; sleep 0.3; done\ntrap 'docker rmi -f $H/${TID}/demo:1 >/dev/null 2>&1 || true' EXIT\ncurl -sI $R/v2/ | tr -d '\\r' | grep -i '^docker-distribution-api-version'   # → Docker-Distribution-Api-Version: registry/2.0\nprintf 'FROM busybox:latest\\nRUN echo hi > /hi.txt\\n' > Dockerfile\ndocker build -q -t $H/${TID}/demo:1 . >/dev/null && docker push -q $H/${TID}/demo:1 >/dev/null\ncurl -s $R/v2/_catalog; curl -s $R/v2/${TID}/demo/tags/list\n# → {\"repositories\":[\"im-registry/demo\"]}\n# → {\"name\":\"im-registry/demo\",\"tags\":[\"1\"]}\ncurl -s $R/v2/${TID}/demo/manifests/1 | jq -r '.errors[0].code'          # → MANIFEST_UNKNOWN (Accept 없음)\ncurl -s -D h.txt -H 'Accept: application/vnd.oci.image.index.v1+json' $R/v2/${TID}/demo/manifests/1 -o idx.json\nsha() { echo sha256:$(sha256sum < $1 | cut -d' ' -f1); }\nD=$(tr -d '\\r' < h.txt | awk -F': ' 'tolower($1)==\"docker-content-digest\"{print $2}')\n[ \"$D\" = \"$(sha idx.json)\" ] && echo \"인덱스 다이제스트 검증 OK\"         # → 인덱스 다이제스트 검증 OK\njq -r '.manifests[].platform | .os + \"/\" + .architecture' idx.json | paste -sd' '   # → linux/amd64 unknown/unknown\nM=$(jq -r '.manifests[] | select(.platform.architecture==\"amd64\") | .digest' idx.json)\ncurl -s -H 'Accept: application/vnd.oci.image.manifest.v1+json' $R/v2/${TID}/demo/manifests/$M -o m.json\ncurl -s $R/v2/${TID}/demo/blobs/$(jq -r .config.digest m.json) -o cfg.json\n[ \"$M\" = \"$(sha m.json)\" ] && [ \"$(jq -r .config.digest m.json)\" = \"$(sha cfg.json)\" ] && echo \"매니페스트·config 검증 OK\"   # → 매니페스트·config 검증 OK\ni=0; for L in $(jq -r '.layers[].digest' m.json); do\n  curl -s $R/v2/${TID}/demo/blobs/$L -o l.gz\n  [ \"$L\" = \"$(sha l.gz)\" ] || exit 1                                      # 압축 블롭 = digest\n  [ \"$(jq -r \".rootfs.diff_ids[$i]\" cfg.json)\" = \"sha256:$(gzip -dc l.gz | sha256sum | cut -d' ' -f1)\" ] || exit 1   # 해제본 = diffID\n  i=$((i+1)); done; echo \"레이어 $i개 digest·diffID 검증 OK\"            # → 레이어 2개 digest·diffID 검증 OK\n~~~\n- 인덱스의 unknown/unknown은 BuildKit이 붙인 provenance 증명 매니페스트다. registry:2(2.8.3)는 OCI 인덱스를 Accept 없이 요청하면 내주지 않는다. 이것이 콘텐츠 협상이 실패하는 전형적인 경우다.\n\n~~~sh\n# ② docker 없이 curl만으로 push: 교차 마운트 → 블롭 → config → 매니페스트\ndocker run -d --name ${TID}-reg -p 127.0.0.1::5000 registry:2 >/dev/null\nH=$(docker port ${TID}-reg 5000/tcp | head -1); R=http://$H\nfor i in $(seq 30); do curl -fs $R/v2/ >/dev/null && break; sleep 0.3; done\ntrap 'docker rmi -f $H/${TID}/hand:v1 $H/${TID}/base:1 >/dev/null 2>&1 || true' EXIT\nOM=application/vnd.oci.image.manifest.v1+json; GZ=application/vnd.oci.image.layer.v1.tar+gzip\ndocker tag busybox:latest $H/${TID}/base:1 && docker push -q --platform linux/amd64 $H/${TID}/base:1 >/dev/null\ncurl -s -H \"Accept: $OM\" $R/v2/${TID}/base/manifests/1 > base.json; BL=$(jq -r '.layers[0].digest' base.json)\ncurl -s $R/v2/${TID}/base/blobs/$(jq -r .config.digest base.json) > basecfg.json\nsha() { echo sha256:$(sha256sum < $1 | cut -d' ' -f1); }\nup() {  # POST로 세션 → PUT ?digest= 로 한 번에 완료(모놀리식 업로드)\n  local loc s; loc=$(curl -s -D - -o /dev/null -X POST $R/v2/${TID}/hand/blobs/uploads/ | tr -d '\\r' | awk -F': ' 'tolower($1)==\"location\"{print $2}')\n  [[ $loc == http* ]] || loc=$R$loc; [[ $loc == *\\?* ]] && s='&' || s='?'\n  curl -s -o /dev/null -w \"$2 %{http_code}\\n\" -X PUT -H 'Content-Type: application/octet-stream' --data-binary @$1 \"$loc${s}digest=$(sha $1)\"; }\nmkdir rootfs && echo 'hello from curl' > rootfs/hello.txt\ntar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C rootfs -cf layer.tar hello.txt && gzip -n -c layer.tar > layer.tgz\ncurl -s -o /dev/null -w 'mount %{http_code}\\n' -X POST \"$R/v2/${TID}/hand/blobs/uploads/?mount=$BL&from=${TID}/base\"   # → mount 201\nup layer.tgz blob                                                          # → blob 201\njq -c --arg d \"$(sha layer.tar)\" '{architecture:\"amd64\",os:\"linux\",config:{Cmd:[\"cat\",\"/hello.txt\"]},rootfs:{type:\"layers\",diff_ids:(.rootfs.diff_ids+[$d])}}' basecfg.json > cfg.json\nup cfg.json config                                                         # → config 201\njq -n --arg mt $OM --arg gz $GZ --arg cd \"$(sha cfg.json)\" --argjson cs $(stat -c%s cfg.json) --arg bl $BL --argjson bs $(jq '.layers[0].size' base.json) --arg ld \"$(sha layer.tgz)\" --argjson ls $(stat -c%s layer.tgz) \\\n '{schemaVersion:2,mediaType:$mt,config:{mediaType:\"application/vnd.oci.image.config.v1+json\",digest:$cd,size:$cs},layers:[{mediaType:$gz,digest:$bl,size:$bs},{mediaType:$gz,digest:$ld,size:$ls}]}' > man.json\ncurl -s -o /dev/null -w 'manifest %{http_code}\\n' -X PUT -H \"Content-Type: $OM\" --data-binary @man.json $R/v2/${TID}/hand/manifests/v1   # → manifest 201\ndocker pull -q $H/${TID}/hand:v1 >/dev/null && docker run --rm $H/${TID}/hand:v1   # → hello from curl\n~~~\n- 주의: 블롭 PUT에 Content-Type을 빼면 curl이 폼 인코딩 타입을 붙이고, 레지스트리가 본문을 폼으로 읽어 DIGEST_INVALID(400)가 난다(실행 중 겪은 함정).\n\n~~~sh\n# ③ 삭제·GC·referrers: 매니페스트를 지워도 공간은 GC 전까지 남는다\ndocker run -d --name ${TID}-gc -e REGISTRY_STORAGE_DELETE_ENABLED=true -p 127.0.0.1::5000 registry:2 >/dev/null\nR=http://$(docker port ${TID}-gc 5000/tcp | head -1); w() { for i in $(seq 30); do curl -fs $R/v2/ >/dev/null && break; sleep 0.3; done; }; w\nprintf 'FROM busybox:latest\\nRUN head -c 1048576 /dev/zero > /blob.bin\\n' > Dockerfile\nREF=${R#http://}/${TID}/gc:1; trap 'docker rmi -f $REF >/dev/null 2>&1 || true' EXIT\ndocker build -q --provenance=false -t $REF . >/dev/null && docker push -q $REF >/dev/null\nM=application/vnd.oci.image.manifest.v1+json; U=$R/v2/${TID}/gc\nMD=$(curl -sI -H \"Accept: $M\" $U/manifests/1 | tr -d '\\r' | awk -F': ' 'tolower($1)==\"docker-content-digest\"{print $2}')\nLD=$(curl -s -H \"Accept: $M\" $U/manifests/1 | jq -r '.layers[-1].digest')\nc() { curl -s -o /dev/null -w \"$1 %{http_code}\\n\" \"${@:2}\"; }\nc referrers $U/referrers/$MD                    # → referrers 404 (2.8.3 미지원 → 태그 스키마 폴백 대상)\nc del-tag -X DELETE $U/manifests/1              # → del-tag 400 (2.8은 태그로 삭제 불가)\nc del-digest -X DELETE $U/manifests/$MD         # → del-digest 202\nc blob-before-gc $U/blobs/$LD                   # → blob-before-gc 200\ndocker exec ${TID}-gc registry garbage-collect /etc/docker/registry/config.yml 2>/dev/null | grep -o '[0-9]* blobs and [0-9]* manifests eligible for deletion'\n# → 4 blobs and 0 manifests eligible for deletion\ndocker restart ${TID}-gc >/dev/null; R=http://$(docker port ${TID}-gc 5000/tcp | head -1); U=$R/v2/${TID}/gc; w\nc blob-after-gc $U/blobs/$LD                    # → blob-after-gc 404\n~~~\n- 해석: 4개 블롭 = 레이어 2 + config + 매니페스트 자신(매니페스트도 블롭으로 저장). 블롭 정보가 메모리 캐시에 남아 있어 재시작 뒤에야 404가 된다. 운영 GC는 읽기 전용 모드에서 돌리고 push와 겹치지 않게 한다.\n\n## 2. Docker Hub 정책(docs.docker.com 확인)\n| 사용자 | 6시간당 풀 한도 |\n|---|---|\n| 비인증 | IPv4 주소 또는 IPv6 /64당 100 |\n| Personal(인증) | 200 |\n| Pro·Team·Business | 무제한(공정 사용) |\n- 멀티 아키 이미지는 아키텍처마다 1회로 센다. HEAD는 세지 않는다. 응답의 ratelimit-limit·ratelimit-remaining 헤더로 남은 횟수를 확인한다. 2025-04-01 예정이던 변경은 시행되지 않았고, 시행 시 6개월 전에 공지한다고 했다(Docker 블로그 2025-04-08 갱신).\n- 대응: CI는 인증 풀, 풀스루 캐시(registry:2 proxy.remoteurl, Harbor 프록시 캐시, ECR pull-through cache, ACR artifact cache, Artifactory remote), dockerd registry-mirrors(Docker Hub 전용).\n\n## 3. 레지스트리 제품 비교\n| 제품 | 성격 | 강점 |\n|---|---|---|\n| Harbor | CNCF 졸업 오픈소스 | 프로젝트 RBAC·복제·Trivy 스캔·프록시 캐시 |\n| ECR | AWS 관리형 | IAM·수명주기 정책·pull-through, OCI 1.1(2024) |\n| ACR | Azure 관리형 | Entra ID·지역 복제·artifact cache |\n| GAR | Google 관리형 | IAM·remote·virtual 저장소 |\n| Artifactory | 다중 형식 저장소 | Maven·npm 등과 통합, virtual 저장소 |\n| distribution | 참조 구현 | registry:2(2.8.x), v3.0.0은 2025년 4월. v3의 referrers 지원 범위 (확인 필요) |\n\n## 4. 실무 연결·최신 동향\n- 쿠버네티스 노드(containerd)는 같은 API로 풀한다. 이미지는 다이제스트로 고정하고 imagePullSecrets와 미러로 가용성을 확보한다. 레지스트리 장애는 곧 스케일 아웃 장애다.\n- 서명·SBOM은 referrers로 이미지에 붙는다(im-oci-artifacts). 레지스트리를 고를 때는 OCI 1.1 지원 여부를 확인한다.\n\n> 기술사 포인트: \"인증(토큰) → 매니페스트 협상 → 블롭 다이제스트 검증\"과 \"업로드 세션 → 마운트 → 매니페스트 PUT\"을 흐름도와 엔드포인트 표로 그리고, referrers·GC·풀 한도(현행 수치)를 운영 관점 결론으로 묶는다.",
 "sum": "레지스트리는 다이제스트로 주소를 정하는 블롭 저장소에 태그 → 매니페스트 매핑을 더한 것이고, OCI Distribution Spec(v1.1: referrers)이 HTTP API를 표준화한다. pull은 토큰 인증 → Accept 협상으로 매니페스트 → 블롭 GET과 다이제스트 검증, push는 업로드 세션(POST → PATCH·PUT ?digest=)·교차 마운트·매니페스트 PUT 순서다. 운영에서는 Docker Hub 풀 한도(비인증 100, Personal 200/6h), 풀스루 캐시, 삭제 후 GC가 핵심이다.",
 "essay": {
  "q": "OCI 배포 명세(Distribution Specification) 기반 컨테이너 레지스트리에 대하여 가. 레지스트리 API의 pull·push 동작 절차 나. 콘텐츠 주소 지정과 무결성 검증, referrers API 다. 운영 관점의 고려사항(풀 한도, 미러·캐시, 가비지 컬렉션, 제품 선택)을 설명하시오.",
  "intro": "컨테이너 배포의 신뢰성과 속도는 레지스트리가 좌우하며, OCI 배포 명세는 이를 HTTP 기반 콘텐츠 주소 저장소로 표준화했다.",
  "body": [
   "pull 절차: /v2/ → 401·Bearer 토큰 → manifests(Accept 협상) → 인덱스에서 플랫폼 선택 → blobs GET",
   "push 절차: POST uploads(202·Location) → PATCH 청크 → PUT ?digest=(201), 교차 저장소 마운트(mount·from), 매니페스트 PUT",
   "무결성: sha256 다이제스트(압축 블롭)와 diffID(해제본) 검증, Docker-Content-Digest는 참고용, referrers API와 태그 스키마 폴백",
   "운영: Docker Hub 풀 한도(비인증 100·Personal 200/6h), 풀스루 캐시·미러, 삭제 후 GC(mark-and-sweep·읽기 전용), Harbor·ECR·ACR·GAR 비교"
  ],
  "concl": "레지스트리는 배포 경로의 단일 장애점이므로 미러·캐시로 가용성을 확보하고, OCI 1.1 지원 레지스트리를 골라 서명·SBOM을 이미지와 함께 관리하는 공급망 허브로 운영해야 한다.",
  "kw": [
   "OCI Distribution Spec",
   "토큰 인증",
   "콘텐츠 협상",
   "다이제스트",
   "업로드 세션",
   "교차 저장소 마운트",
   "referrers",
   "풀스루 캐시",
   "가비지 컬렉션"
  ]
 },
 "rel": [
  "ct-oci-image-spec",
  "im-tagging",
  "im-oci-artifacts"
 ]
}
);
