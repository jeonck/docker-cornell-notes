/* Docker 코넬 노트 데이터 (op6) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "op-supply-chain",
 "s": "op",
 "area": "컨테이너 보안",
 "title": "SBOM·서명·출처 증명(SLSA)",
 "kw": [
  "SBOM",
  "SPDX",
  "CycloneDX",
  "in-toto",
  "SLSA provenance",
  "cosign",
  "Notation",
  "Docker Content Trust"
 ],
 "cues": [
  [
   "컨테이너 공급망 보안의 세 가지 증거는 무엇이고 각각 어떤 질문에 답하나?",
   "① SBOM: 무엇으로 만들어졌나(패키지·버전·라이선스 목록) ② 출처 증명(provenance): 어떤 소스·베이스·빌더·파라미터로 어디서 빌드했나 ③ 서명: 내용이 바뀌지 않았고 누가 보증하나(무결성+신원). 셋 다 이미지 다이제스트를 subject로 묶어야 검증 가능합니다."
  ],
  [
   "in-toto Statement의 구조와 BuildKit 증명이 이미지에 저장되는 방식은?",
   "Statement는 _type, subject(대상 다이제스트), predicateType, predicate로 구성됩니다. BuildKit은 SBOM(predicateType https://spdx.dev/Document)과 provenance(https://slsa.dev/provenance/v1)를 각각 in-toto 레이어로 담은 attestation 매니페스트를 만들고, 이미지 인덱스 안에 platform unknown/unknown, 주석 vnd.docker.reference.type=attestation-manifest·reference.digest=이미지 매니페스트 다이제스트로 함께 넣습니다."
  ],
  [
   "SPDX와 CycloneDX를 비교하라.",
   "SPDX는 Linux Foundation 주관, ISO/IEC 5962:2021(2.2.1)로 국제표준화, 라이선스 준수와 관계 표현에 강하고 BuildKit --sbom 기본 출력이 SPDX 2.3입니다. CycloneDX는 OWASP 주관, ECMA-424로 표준화(1.6), VEX·서비스·암호 자산 등 보안 용도에 강하며 1.7이 2025년 10월 공개됐습니다."
  ],
  [
   "SLSA Build 트랙 L1~L3의 요구와 최신 버전 상태는?",
   "L1: 빌드 과정을 설명하는 provenance가 존재, L2: 호스팅 빌드 플랫폼이 생성·서명한 provenance, L3: 강화된 빌드 플랫폼(빌드 간 격리, 사용자 빌드 단계가 서명 비밀에 접근 불가로 위조 방지). v1.0(2023) → v1.1(2025.4, 명확화·VSA 검증자 메타데이터) → v1.2(2025.11, Source 트랙 추가)가 최신 승인판입니다."
  ],
  [
   "BuildKit provenance의 mode=min과 mode=max 차이와 주의점은?",
   "min(기본)은 타임스탬프·프런트엔드·materials(베이스 이미지 다이제스트 등)·소스 저장소·플랫폼 정도만 담아 모든 빌드에 안전합니다. max는 LLB 정의·Dockerfile·소스맵·build-arg 값까지 담아 분석에 유리하지만 ARG로 넘긴 값이 노출되므로 비밀은 반드시 --secret 마운트로 넘겨야 합니다."
  ],
  [
   "Docker Content Trust(DCT)의 현재 상태와 대안은?",
   "DCT(Notary v1·TUF 기반)는 2025년 7월 은퇴가 발표됐고, 공식 문서 기준 notary.docker.io Notary v1 서비스는 2026년 12월 8일 종료 일정입니다. 대안은 키리스 서명의 Sigstore cosign(Fulcio 단기 인증서+Rekor 투명성 로그)과 X.509 PKI 기반 Notation이며, 둘 다 서명을 OCI 아티팩트로 저장하고 Kyverno·Ratify 같은 어드미션 정책으로 강제합니다."
  ]
 ],
 "notes": "## 1. 정의와 범위\n- 소프트웨어 공급망 보안: 산출물(이미지)이 **무엇으로(SBOM)**, **어떻게·어디서(출처 증명, provenance)** 만들어졌고 **누가 보증하는지(서명)**를 기계가 검증할 수 있게 만드는 체계. 일반론(SolarWinds·Log4Shell, 미국 EO 14028)은 정보보안 노트, 여기서는 Docker/OCI 구현 관점.\n- 증명(attestation) = in-toto Statement: subject(대상 다이제스트) + predicateType + predicate. 서명은 \"이 Statement를 누가 썼나\"를 보증하는 별도 계층.\n\n## 2. 구성과 원리\n~~~text\n소스(git SHA) ──────┐\n베이스(@sha256) ─────┼─> BuildKit ─> 이미지 매니페스트 (subject)\nDockerfile·build-arg ┘       ├─> SBOM 증명   (spdx.dev/Document, SPDX 2.3)\n                             └─> 출처 증명   (slsa.dev/provenance/v1)\n  → 인덱스에 attestation-manifest(unknown/unknown)로 동봉\n  → cosign / Notation 서명 (OCI 아티팩트: 태그 폴백 또는 referrers API)\n  → 배포 게이트(Kyverno verifyImages, Ratify+Gatekeeper)에서 검증\n~~~\n\n| 항목 | SPDX | CycloneDX |\n|---|---|---|\n| 주관·표준 | Linux Foundation, ISO/IEC 5962:2021(2.2.1) | OWASP, ECMA-424(1판 2024.6 = 1.6) |\n| 최신 | 3.0(2024, 프로필 구조) — 도구 출력은 2.3이 주류 | 1.7(2025.10) |\n| 강점 | 라이선스 준수, relationships | VEX·서비스·CBOM 등 보안 |\n| Docker | BuildKit --sbom 기본 출력 | syft -o cyclonedx-json |\n\n| SLSA Build | 요구 | Docker 구현 |\n|---|---|---|\n| L1 | provenance 존재 | --provenance(기본 min) |\n| L2 | 호스팅 빌드 플랫폼이 생성·서명 | CI 러너 + 서명된 증명 |\n| L3 | 빌드 간 격리, 빌드 단계가 서명 비밀에 접근 불가 | 격리 러너, 위조 불가 provenance |\n- 버전: v1.0(2023) → v1.1(2025.4.21, 명확화·VSA 검증자 메타데이터) → v1.2(2025.11.24, Source 트랙 추가, 현 최신 승인판).\n\n## 3. 실행: 증명을 직접 풀어 보기\n~~~dockerfile\n# file: Dockerfile\nFROM busybox:latest\nARG BUILD_REF\nCOPY app.sh /app.sh\nCMD [\"sh\", \"/app.sh\"]\n~~~\n\n~~~sh\necho 'echo hello' > app.sh\ndocker buildx build -q --sbom=true --provenance=mode=max --build-arg BUILD_REF=git-abc123 \\\n  --output type=oci,dest=out.tar . >/dev/null\nmkdir oci && tar -xf out.tar -C oci\nBASE=$(docker image inspect busybox:latest --format '{{.Id}}' | cut -d: -f2)\npython3 - \"$BASE\" <<'EOF'\nimport json, hashlib, glob, os, sys\nB = 'oci/blobs/sha256/'\nassert all(hashlib.sha256(open(f, 'rb').read()).hexdigest() == os.path.basename(f) for f in glob.glob(B + '*'))\nprint('모든 블롭: 파일 sha256 = 이름')\ndef j(d): return json.load(open(B + d.split(':')[1]))\nidx = j(json.load(open('oci/index.json'))['manifests'][0]['digest'])\nimg = [m for m in idx['manifests'] if m.get('platform', {}).get('os') == 'linux'][0]\natt = [m for m in idx['manifests'] if m.get('platform', {}).get('os') == 'unknown'][0]\nassert att['annotations']['vnd.docker.reference.digest'] == img['digest']\nprint('attestation 매니페스트 → 이미지 매니페스트 참조 일치')\nst = {l['annotations']['in-toto.io/predicate-type']: j(l['digest']) for l in j(att['digest'])['layers']}\nprint(sorted(st))\nsbom, prov = st['https://spdx.dev/Document'], st['https://slsa.dev/provenance/v1']\nprint('SBOM 패키지에 busybox:', any(p['name'] == 'busybox' for p in sbom['predicate']['packages']))\ndeps = prov['predicate']['buildDefinition']['resolvedDependencies']\nprint('provenance 베이스 = 로컬 busybox 다이제스트:', any('busybox' in d['uri'] and d['digest']['sha256'] == sys.argv[1] for d in deps))\nprint('mode=max가 build-arg 기록:', 'build-arg:BUILD_REF' in json.dumps(prov['predicate']))\nEOF\n# → 모든 블롭: 파일 sha256 = 이름\n# → attestation 매니페스트 → 이미지 매니페스트 참조 일치\n# → ['https://slsa.dev/provenance/v1', 'https://spdx.dev/Document']\n# → SBOM 패키지에 busybox: True\n# → provenance 베이스 = 로컬 busybox 다이제스트: True\n# → mode=max가 build-arg 기록: True\n~~~\n\n~~~sh\n# syft로 같은 이미지를 SPDX·CycloneDX 두 형식으로 — 패키지 집합(purl)은 같아야 한다\ndocker save alpine:3.22 -o alpine.tar\ndocker run --rm -e SYFT_CHECK_FOR_APP_UPDATE=false -v \"$PWD\":/w anchore/syft:latest \\\n  docker-archive:/w/alpine.tar -q -o spdx-json=/w/s.json -o cyclonedx-json=/w/c.json\npython3 - <<'EOF'\nimport json\ns, c = json.load(open('s.json')), json.load(open('c.json'))\nps = {r['referenceLocator'].split('@')[0] for p in s['packages'] for r in p.get('externalRefs', [])\n      if r['referenceType'] == 'purl' and r['referenceLocator'].startswith('pkg:apk/')}\npc = {x['purl'].split('@')[0] for x in c['components'] if x.get('purl', '').startswith('pkg:apk/')}\nprint(s['spdxVersion'], '/', c['bomFormat'])\nprint('apk 패키지 집합 동일:', ps == pc and len(ps) > 0)\nprint('musl·busybox·apk-tools 포함:', all(any(n.endswith('/' + k) for n in ps) for k in ('musl', 'busybox', 'apk-tools')))\nEOF\n# → SPDX-2.3 / CycloneDX\n# → apk 패키지 집합 동일: True\n# → musl·busybox·apk-tools 포함: True\n~~~\n\n## 4. 서명과 검증 게이트\n| 방식 | 신뢰 모델 | 저장 위치 | 상태 |\n|---|---|---|---|\n| DCT(Notary v1, TUF) | 저장소별 키, 태그 단위 | 별도 Notary 서버 | 은퇴 — 2025.7 발표, notary.docker.io 2026.12.8 종료 일정 |\n| Sigstore cosign | 키리스: OIDC → Fulcio 단기 인증서, Rekor 투명성 로그 | OCI 아티팩트(태그 폴백·referrers) | 사실상 표준 |\n| Notation(Notary Project) | X.509 PKI + 신뢰 정책 | OCI 아티팩트(referrers) | Ratify·Gatekeeper 연동 |\n\n(이 환경에서는 실행하지 않음: cosign 이미지 풀 차단, 외부 OIDC·Rekor 접근 불가)\n~~~sh-norun\ncosign sign registry.example.com/app@sha256:DIGEST          # 키리스: 브라우저/CI OIDC 토큰\ncosign verify registry.example.com/app@sha256:DIGEST \\\n  --certificate-identity-regexp 'https://github.com/myorg/.+' \\\n  --certificate-oidc-issuer https://token.actions.githubusercontent.com\ncosign attest --type spdxjson --predicate s.json registry.example.com/app@sha256:DIGEST\n~~~\n- 서명·검증은 **태그가 아니라 다이제스트**에. 태그는 가변 포인터라 서명 후 바꿔치기 가능(상세 im-tagging).\n\n## 5. 실무 연결·최신 동향\n- 쿠버네티스 연결: Kyverno verifyImages(cosign), Ratify+Gatekeeper(Notation)로 \"서명·provenance 없는 이미지 거부\". 상세는 정보보안 노트.\n- Docker 공식 마이그레이션 안내는 DCT 대신 다이제스트 고정 + cosign/Notation + 어드미션 정책, 그리고 서명·provenance·SBOM이 내장된 Docker Hardened Images를 제시.\n- 함정: provenance mode=max는 build-arg 값을 그대로 담음(위 실행 확인) → 비밀은 --secret(op-secrets). registry:2(distribution v2)처럼 referrers API가 없는 레지스트리는 cosign이 sha256-다이제스트.sig 태그 폴백을 씀.\n- SBOM은 만들기보다 **소비**가 어렵다: 스캐너 입력(op-image-scan)·VEX로 영향 없음 표시·배포 시점 정책 평가까지 이어져야 의미.\n\n> 기술사 포인트: \"SBOM=재료, provenance=제조 이력, 서명=보증 도장\"으로 정의한 뒤, in-toto Statement 구조도와 SLSA L1~L3 표, DCT 은퇴→cosign·Notation 전환을 묶어 쓰고, 견해로 \"다이제스트 기준 검증을 배포 게이트에서 강제해야 증거가 통제가 된다\"를 제시.",
 "sum": "공급망 보안은 SBOM(구성)·provenance(빌드 출처)·서명(무결성+신원)을 이미지 다이제스트에 묶어 배포 시점에 검증하는 체계다. BuildKit은 SPDX SBOM과 SLSA v1 provenance를 in-toto 증명으로 인덱스에 동봉하고, 서명은 DCT 은퇴 이후 cosign(키리스)·Notation(PKI)이 OCI 아티팩트로 담당한다. mode=max는 build-arg를 노출하므로 비밀은 --secret으로 넘긴다.",
 "essay": {
  "q": "컨테이너 이미지 공급망 보안에 대하여 가. SBOM·출처 증명·서명의 개념과 상호 관계 나. SLSA Build 수준과 Docker BuildKit 구현 방법 다. 서명 기술 비교(DCT·Sigstore·Notation)와 배포 단계 검증 체계를 설명하시오.",
  "intro": "이미지는 수백 개 패키지와 빌드 과정의 산물이므로 \"무엇으로·어떻게·누가\"를 검증 가능한 증거로 남겨야 한다.",
  "body": [
   "in-toto Statement(subject·predicateType·predicate) 구조, SBOM(SPDX·CycloneDX)·provenance·서명의 역할 구조도",
   "SLSA v1.x Build L1~L3 요구와 BuildKit --sbom·--provenance(min/max), attestation-manifest(unknown/unknown) 저장 방식",
   "DCT(Notary v1) 은퇴 일정과 cosign 키리스(Fulcio·Rekor)·Notation(X.509) 비교표",
   "다이제스트 고정 + Kyverno/Ratify 어드미션 정책, VEX·스캐너 연계와 mode=max 비밀 노출 함정"
  ],
  "concl": "증거 생성보다 다이제스트 기준의 자동 검증을 배포 게이트에 강제하는 것이 공급망 보안의 완성이다.",
  "kw": [
   "SBOM",
   "SPDX",
   "CycloneDX",
   "in-toto",
   "SLSA",
   "provenance",
   "cosign",
   "Rekor",
   "Notation"
  ]
 },
 "rel": [
  "im-oci-artifacts",
  "op-image-scan",
  "im-reproducible"
 ]
},
{
 "id": "op-secrets",
 "s": "op",
 "area": "컨테이너 보안",
 "title": "비밀정보 관리",
 "kw": [
  "ARG 노출",
  "ENV",
  "/proc/1/environ",
  "whiteout",
  "RUN --mount=type=secret",
  "Compose secrets",
  "Swarm secrets",
  "비밀 회전"
 ],
 "cues": [
  [
   "Docker에서 비밀정보가 새는 대표 경로 5가지는?",
   "① Dockerfile ARG: docker history의 ARG·RUN 줄과 provenance mode=max에 값이 남음 ② ENV: 이미지 config에 평문 ③ docker run -e: docker inspect의 Config.Env와 /proc/1/environ, 자식 프로세스 상속 ④ COPY 후 RUN rm: 이전 레이어 tar에 원본이 남고 위 레이어엔 whiteout만 ⑤ 빌드 컨텍스트(.env·.git)·로그 출력."
  ],
  [
   "COPY한 비밀 파일을 다음 RUN에서 지워도 이미지에 남는 이유는?",
   "레이어는 불변인 tar 차분이라 COPY 레이어에 파일 원본이 그대로 기록되고, 삭제는 위 레이어에 .wh.<파일명> whiteout 항목을 추가해 merged 뷰에서 가릴 뿐입니다. docker save로 레이어를 풀면 원본을 꺼낼 수 있으므로 멀티 스테이지나 RUN --mount=type=secret을 써야 합니다."
  ],
  [
   "RUN --mount=type=secret의 동작과 장점은?",
   "빌드 시 --secret id=X,src=파일(또는 env=변수)로 넘긴 값을 해당 RUN 단계에만 /run/secrets/X(기본 경로)로 tmpfs 마운트합니다. 레이어·이미지 config·history에 남지 않고 캐시 키에도 비밀 내용이 들어가지 않습니다. SSH 키는 type=ssh로 에이전트 소켓만 전달합니다."
  ],
  [
   "환경 변수 대신 파일로 비밀을 주입하는 것이 권장되는 이유는?",
   "환경 변수는 docker inspect(데몬 API 접근자 누구나), /proc/<pid>/environ, 자식 프로세스 상속, 오류 리포트·디버그 덤프로 쉽게 퍼집니다. 파일은 권한·마운트 범위로 접근을 좁히고 교체도 쉬워, 이미지들은 DB_PASSWORD_FILE 같은 _FILE 관례로 경로만 env로 받습니다."
  ],
  [
   "Compose secrets와 Swarm secrets의 차이는?",
   "Compose의 file 기반 secrets는 스웜 없이 호스트 파일을 /run/secrets/<이름>에 읽기 전용 bind mount하는 것으로 암호화는 없습니다. Swarm secrets는 Raft 로그에 암호화 저장되고 해당 서비스를 실행하는 노드에만 TLS로 전달되어 tmpfs인 /run/secrets에 마운트되며, 불변이라 회전은 새 이름의 secret으로 교체합니다."
  ],
  [
   "비밀이 이미지에 새어 레지스트리에 푸시됐다면 대응 순서는?",
   "① 즉시 해당 자격 증명 폐기·회전(이미 pull된 복사본·캐시·미러는 회수 불가하므로 최우선) ② 영향 범위 조사(접근 로그) ③ 해당 태그·다이제스트 삭제와 재빌드(--secret·멀티 스테이지로 수정) ④ CI에 비밀 스캐닝(trivy --scanners secret, gitleaks) 게이트 추가 ⑤ 재발 방지 교육·정책."
  ]
 ],
 "notes": "## 1. 정의와 원칙\n- 비밀정보(secret): 노출되면 권한이 넘어가는 값 — 비밀번호·API 토큰·TLS 개인 키·클라우드 자격 증명·SSH 키.\n- 원칙 ① 이미지에 굽지 않는다(이미지는 배포·공유되는 산출물) ② 환경 변수보다 파일 ③ 필요한 단계·프로세스에만 ④ 짧은 수명·회전 ⑤ 새면 \"삭제\"가 아니라 \"폐기·회전\".\n\n## 2. 새는 경로\n| 경로 | 남는 곳 | 볼 수 있는 사람 | 대책 |\n|---|---|---|---|\n| ARG | docker history의 ARG·RUN 줄, provenance mode=max | 이미지를 받은 누구나 | RUN --mount=type=secret |\n| ENV(Dockerfile) | 이미지 config Env | 이미지 소비자 | 런타임 주입 |\n| docker run -e | Config.Env(inspect), /proc/1/environ, 자식 상속 | 데몬 API 접근자 | 파일 마운트, _FILE 관례 |\n| COPY 후 RUN rm | 이전 레이어 tar 원본 + 위 레이어 whiteout | 이미지 소비자 | 멀티 스테이지, --secret |\n| 빌드 컨텍스트 | COPY . 로 .env·.git 포함 | 이미지 소비자 | .dockerignore |\n| 로그·덤프 | stdout, 예외 메시지 | 로그 플랫폼 | 마스킹, 구조화 로깅 |\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox:latest\nARG DB_PASS\nENV API_KEY=demo-api-key-123\nRUN echo configured > /etc/app.conf\nCMD [\"sleep\", \"300\"]\n~~~\n\n~~~sh\n# ARG·ENV·-e 세 경로가 각각 어디에 보이는지 (값은 모두 데모용 가짜)\ndocker build -q --build-arg DB_PASS=demo-db-pass-456 -t op-secrets-env . >/dev/null\ndocker history --no-trunc --format '{{.CreatedBy}}' op-secrets-env | grep -c demo-db-pass-456   # → 2\ndocker image inspect op-secrets-env --format '{{json .Config.Env}}' | grep -o 'API_KEY=[^\"]*'    # → API_KEY=demo-api-key-123\ndocker run -d --name op-secrets-env -e RUNTIME_TOKEN=demo-runtime-789 op-secrets-env >/dev/null\ndocker inspect op-secrets-env --format '{{json .Config.Env}}' | grep -o 'RUNTIME_TOKEN=[^\"]*'   # → RUNTIME_TOKEN=demo-runtime-789\ndocker exec op-secrets-env cat /proc/1/environ | tr '\\0' '\\n' | grep -c '^RUNTIME_TOKEN='      # → 1\ndocker container rm -f op-secrets-env >/dev/null\ndocker image rm op-secrets-env >/dev/null\n~~~\n- ARG 값은 \"ARG DB_PASS=값\" 줄과, 그 ARG를 쓰는 RUN 줄(\"RUN 1 DB_PASS=값 ...\") 두 곳의 history에 남는다.\n\n## 3. 런타임 비밀 주입 비교\n| 방식 | 컨테이너 안 형태 | 저장 | 특징 |\n|---|---|---|---|\n| 환경 변수 -e | env | 컨테이너 config 평문 | 간편, 누출 경로 최다 |\n| Compose secrets(file) | /run/secrets/이름, 읽기 전용 bind | 호스트 파일 그대로 | 스웜 불필요, 암호화 아님 |\n| Swarm secrets | /run/secrets tmpfs | Raft 로그 암호화, 필요한 노드에만 TLS 전달 | 불변 — 회전은 새 이름 |\n| 외부 저장소 | 에이전트·사이드카·CSI | Vault·클라우드 KMS 중앙 | 동적 비밀·임대·감사(다음 계층: External Secrets) |\n\n~~~yaml\n# file: compose.yaml\nservices:\n  app:\n    image: busybox:latest\n    command: [\"sleep\", \"300\"]\n    secrets: [db_pass]\n    environment:\n      DB_PASS_FILE: /run/secrets/db_pass\nsecrets:\n  db_pass:\n    file: ./db_pass.txt\n~~~\n\n~~~sh\nprintf 'demo-db-pass-456' > db_pass.txt\ndocker compose -p op-secrets-demo up -d --wait >/dev/null 2>&1\ndocker compose -p op-secrets-demo exec -T app sh -c 'cat \"$DB_PASS_FILE\"; echo\n  env | grep -c demo-db-pass || true\n  awk \"\\$2==\\\"/run/secrets/db_pass\\\"{split(\\$4,o,\\\",\\\"); print o[1]}\" /proc/self/mounts'\n# → demo-db-pass-456\n# → 0\n# → ro\ndocker inspect op-secrets-demo-app-1 | grep -c demo-db-pass-456 || true    # → 0\ndocker compose -p op-secrets-demo down >/dev/null 2>&1\n~~~\n- 값은 파일로만 보이고 env·inspect에는 없다(경로만 노출). 단 Compose file 방식은 호스트 파일을 bind할 뿐이므로 호스트 파일 권한·디스크 암호화가 실제 보호선.\n\n## 4. 빌드 비밀: 삭제 함정 vs --secret (상세 im-buildkit-mounts)\n~~~dockerfile\n# file: Dockerfile.bad\nFROM busybox:latest\nCOPY id_demo.key /tmp/id_demo.key\nRUN wc -c < /tmp/id_demo.key > /size.txt && rm /tmp/id_demo.key\n~~~\n\n~~~dockerfile\n# file: Dockerfile.good\n# syntax=docker/dockerfile:1\nFROM busybox:latest\nRUN --mount=type=secret,id=deploykey wc -c < /run/secrets/deploykey > /size.txt\n~~~\n\n~~~python\n# file: scan_layers.py\nimport io, json, sys, tarfile\ndef layers(path):\n    t = tarfile.open(path)\n    blob = lambda d: t.extractfile('blobs/sha256/' + d.split(':')[1]).read()\n    m = json.loads(blob(json.load(t.extractfile('index.json'))['manifests'][0]['digest']))\n    if 'manifests' in m:\n        m = json.loads(blob(m['manifests'][0]['digest']))\n    for n, l in enumerate(m['layers']):\n        yield n, tarfile.open(fileobj=io.BytesIO(blob(l['digest'])), mode='r:*')\nfor p in sys.argv[1:]:\n    hits, wh = [], []\n    for n, lt in layers(p):\n        for mem in lt.getmembers():\n            if '.wh.id_demo.key' in mem.name:\n                wh.append(n)\n            elif mem.isfile() and b'FAKE-PRIVATE-KEY' in lt.extractfile(mem).read():\n                hits.append((n, mem.name))\n    print(p, '원본:', hits, 'whiteout 레이어:', wh)\n~~~\n\n~~~sh\nprintf 'FAKE-PRIVATE-KEY-demo-only\\n' > id_demo.key\ndocker build -q -f Dockerfile.bad -t op-secrets-bad . >/dev/null\ndocker build -q -f Dockerfile.good --secret id=deploykey,src=id_demo.key -t op-secrets-good . >/dev/null\ndocker run --rm op-secrets-bad sh -c 'test -e /tmp/id_demo.key || echo \"실행 중에는 파일 없음\"'   # → 실행 중에는 파일 없음\ndocker save op-secrets-bad -o bad.tar\ndocker save op-secrets-good -o good.tar\npython3 scan_layers.py bad.tar good.tar\n# → bad.tar 원본: [(1, 'tmp/id_demo.key')] whiteout 레이어: [2]\n# → good.tar 원본: [] whiteout 레이어: []\ndocker image rm op-secrets-bad op-secrets-good >/dev/null\n~~~\n\n## 5. 실무 연결·최신 동향\n- 스캐닝: CI에서 이미지(trivy image --scanners secret, 상세 op-image-scan)와 저장소(gitleaks 등)를 둘 다. 비밀 탐지 시 빌드 실패 게이트.\n- 회전 설계: 수명이 짧을수록 누출 피해가 작다 — Vault 동적 DB 자격 증명, 클라우드 워크로드 아이덴티티(OIDC)로 장기 키 자체를 없애는 방향.\n- 쿠버네티스 Secret은 기본 base64(암호화 아님) → etcd 암호화·External Secrets·CSI Secrets Store가 다음 계층(정보보안 노트).\n- 레이어를 squash해도 이미 푸시된 과거 다이제스트·캐시·미러는 남는다. 사고 대응의 1순위는 언제나 폐기·회전.\n\n> 기술사 포인트: 누출 경로표(ARG·ENV·-e·레이어·컨텍스트·로그)를 먼저 제시하고 빌드 비밀(--secret·ssh)과 런타임 비밀(파일·Swarm·외부 저장소)을 나눠 비교한 뒤, \"삭제가 아닌 회전\" 사고 대응 절차와 동적 비밀로의 전환을 견해로 쓴다.",
 "sum": "비밀은 ARG(history·provenance), ENV·-e(inspect·/proc/1/environ), COPY 후 삭제(이전 레이어 원본+whiteout), 빌드 컨텍스트·로그로 샌다. 빌드에는 RUN --mount=type=secret·ssh, 런타임에는 파일 주입(Compose·Swarm secrets, 외부 저장소)을 쓰고, 누출 시에는 이미지 삭제가 아니라 즉시 폐기·회전이 1순위다.",
 "essay": {
  "q": "컨테이너 환경의 비밀정보 관리에 대하여 가. 비밀정보 누출 경로 나. 빌드 시점과 런타임 비밀 주입 방식 비교 다. 누출 사고 대응과 비밀 수명주기 관리 방안을 설명하시오.",
  "intro": "이미지는 복제·배포되는 산출물이므로 한 번 구워진 비밀은 회수할 수 없고, 주입 방식 선택이 곧 보안 경계다.",
  "body": [
   "누출 경로표: ARG(history·mode=max), ENV·-e(inspect·/proc/1/environ), 레이어 불변성과 whiteout, 빌드 컨텍스트·로그",
   "빌드 비밀: RUN --mount=type=secret·ssh(tmpfs, 레이어·캐시 키 미포함), 멀티 스테이지",
   "런타임 비밀: 환경 변수 vs 파일(_FILE 관례) vs Compose·Swarm secrets(Raft 암호화·tmpfs) vs Vault·KMS 비교표",
   "사고 대응(폐기·회전→영향 조사→재빌드→스캐닝 게이트)과 동적 비밀·워크로드 아이덴티티로 수명 단축"
  ],
  "concl": "비밀은 이미지 밖에서 짧게 살게 하고, 탐지보다 폐기·회전이 빠른 체계를 갖추는 것이 핵심이다.",
  "kw": [
   "ARG",
   "docker history",
   "whiteout",
   "type=secret",
   "/run/secrets",
   "Swarm secrets",
   "Vault",
   "회전"
  ]
 },
 "rel": [
  "im-buildkit-mounts",
  "im-compose",
  "op-security-model"
 ]
},
{
 "id": "op-escape",
 "s": "op",
 "area": "컨테이너 보안",
 "title": "컨테이너 탈출 사례와 런타임 보안",
 "kw": [
  "컨테이너 탈출",
  "CVE-2019-5736",
  "CVE-2024-21626",
  "runc 2025 CVE",
  "docker.sock",
  "--privileged",
  "Falco",
  "Tetragon"
 ],
 "cues": [
  [
   "컨테이너 탈출의 세 가지 유형과 대표 사례는?",
   "① 커널 취약점: 커널을 공유하므로 Dirty COW(CVE-2016-5195)·Dirty Pipe(CVE-2022-0847) 같은 버그가 곧 탈출 ② 런타임 취약점: 고권한으로 도는 runc의 버그(CVE-2019-5736, CVE-2024-21626, 2025년 11월 3건) ③ 구성 오류: docker.sock 마운트, --privileged, 호스트 경로·CAP_SYS_ADMIN·--pid=host 부여."
  ],
  [
   "CVE-2019-5736과 CVE-2024-21626(Leaky Vessels)의 메커니즘은?",
   "CVE-2019-5736은 컨테이너 안 프로세스가 /proc/self/exe를 통해 호스트의 runc 바이너리를 덮어써 다음 runc 실행 때 호스트 root로 코드를 실행하게 한 것(runc 1.0-rc6까지)입니다. CVE-2024-21626은 runc가 호스트 cgroup 디렉터리 fd를 닫지 않고 넘겨, WORKDIR을 /proc/self/fd/<N>로 두면 작업 디렉터리가 호스트 파일시스템에 놓이는 것으로 1.1.12에서 수정됐습니다."
  ],
  [
   "2025년 11월 공개된 runc 취약점 3건의 공통점과 수정 버전은?",
   "CVE-2025-31133(maskedPaths용 /dev/null을 심볼릭 링크로 바꿔치기), CVE-2025-52565(/dev/console bind 대상 /dev/pts/$n 경쟁), CVE-2025-52881(procfs 쓰기 리다이렉트로 LSM 라벨 쓰기 우회)은 모두 runc가 마운트·쓰기 대상을 경로로 다루는 틈을 이용해 core_pattern·sysrq-trigger 같은 procfs 파일을 쓰기 가능하게 만드는 문제로, CVSS 4.0 7.3이며 1.2.8·1.3.3·1.4.0-rc.3에서 함께 수정됐습니다."
  ],
  [
   "docker.sock 마운트가 호스트 root와 같은 이유와 :ro가 소용없는 이유는?",
   "소켓 너머는 root로 도는 dockerd의 전체 API이므로, 컨테이너가 privileged 컨테이너나 호스트 / 를 bind한 컨테이너를 만들게 요청하면 호스트 root 권한을 얻습니다. :ro는 소켓 파일 자체의 쓰기만 막을 뿐 connect와 API 요청은 막지 못합니다. 대안은 소켓 비노출, API를 걸러 주는 프록시, rootless 데몬, 원격 빌더입니다."
  ],
  [
   "--privileged가 해제하는 보호 장치는?",
   "① 모든 capability 부여 ② seccomp 필터 해제(Seccomp: 0) ③ AppArmor/SELinux 미적용 ④ 호스트 /dev 디바이스 전부 노출(블록 디바이스 포함) ⑤ /proc/sys 등 readonlyPaths와 /proc/keys 같은 maskedPaths 해제. 사실상 격리가 네임스페이스만 남습니다."
  ],
  [
   "런타임 탈출에 대한 다층 대응 체계는?",
   "예방: 커널·runc 패치(버전 감사), 최소 권한(cap-drop·no-new-privileges·비루트·read-only), user 네임스페이스(호스트 root 미매핑)·rootless. 격리 강화: gVisor·Kata 샌드박스 런타임. 탐지: Falco(시스템 콜·eBPF 규칙), Tetragon(eBPF 커널 내 관측·차단). 대응: 격리·포렌식(docker diff·export)·재배포. 쿠버네티스에서는 PSS restricted·어드미션 정책으로 구성 오류를 원천 차단."
  ]
 ],
 "notes": "## 1. 정의와 유형\n- 컨테이너 탈출(escape/breakout): 컨테이너 프로세스가 네임스페이스·cgroup·LSM 경계를 넘어 호스트(또는 다른 컨테이너)의 자원·권한을 얻는 것. 근본 원인은 **커널 공유**와 **고권한 런타임**.\n\n| 유형 | 원인 | 사례 | 1차 방어 |\n|---|---|---|---|\n| 커널 취약점 | 호스트 커널 공유 | Dirty COW(CVE-2016-5195), Dirty Pipe(CVE-2022-0847) | 커널 패치, seccomp, 샌드박스 런타임 |\n| 런타임 취약점 | root로 도는 runc 버그 | CVE-2019-5736, CVE-2024-21626, 2025 runc 3건 | runc 패치, userns, LSM |\n| 구성 오류 | 과도한 권한 | docker.sock, --privileged, 호스트 경로, CAP_SYS_ADMIN, --pid=host | 정책, 최소 권한 |\n\n## 2. 런타임 취약점 사례 (메커니즘은 개념만)\n| CVE | 공개 | 메커니즘 | 수정 runc |\n|---|---|---|---|\n| CVE-2019-5736 | 2019.2 | /proc/self/exe 경유로 호스트 runc 바이너리 덮어쓰기 → 다음 실행 때 호스트 root 코드 실행 | 1.0-rc6까지 영향, 이후 봉인된 memfd 복사본으로 재실행 |\n| CVE-2024-21626 Leaky Vessels | 2024.1 | 호스트 cgroup 디렉터리 fd 누수 + WORKDIR /proc/self/fd/N → 작업 디렉터리가 호스트 파일시스템 | 1.1.12 |\n| CVE-2025-31133 | 2025.11 | maskedPaths용 /dev/null을 심볼릭 링크로 바꿔 core_pattern·sysrq-trigger를 쓰기 가능 bind | 1.2.8 · 1.3.3 · 1.4.0-rc.3 |\n| CVE-2025-52565 | 2025.11 | /dev/console bind 대상(/dev/pts/$n) 경쟁 바꿔치기 | 위와 같음 |\n| CVE-2025-52881 | 2025.11 | procfs 쓰기 리다이렉트로 LSM 라벨 쓰기(/proc/self/attr) 우회·임의 procfs 쓰기 | 위와 같음 |\n| CVE-2026-41579 | 2026.6 | 이미지의 /dev 심볼릭 링크로 호스트 ptmx 삭제·고정 링크 생성(CVSS 3.3). Docker는 읽기 전용 최상위 레이어로 /dev를 가려 비해당 | 1.3.6 · 1.4.3 · 1.5.0-rc.3 |\n- 2025년 3건(CVSS 4.0 7.3)은 수정이 겹쳐 함께 패치되고, 공지는 \"호스트 root를 매핑하지 않는 user 네임스페이스\"를 완화책으로 제시. LSM은 일부만 막는다.\n\n~~~sh\n# 이 호스트 runc가 위 수정들을 포함하는지 버전으로 감사(같은 브랜치의 수정 이상이거나 더 새 브랜치면 포함)\ndocker info --format '{{.DefaultRuntime}}'           # → runc\nRUNC=$(runc --version | awk 'NR==1{print $3}')\npython3 - \"$RUNC\" <<'EOF'\nimport re, sys\ndef v(s):\n    m = re.match(r'(\\d+)\\.(\\d+)\\.(\\d+)(?:-rc\\.?(\\d+))?', s)\n    a, b, c, rc = m.groups()\n    return (int(a), int(b), int(c), 0 if rc else 1, int(rc or 0))\nFIX = {'CVE-2019-5736': ['1.0.0-rc7'], 'CVE-2024-21626': ['1.1.12'],\n       'CVE-2025-31133/52565/52881': ['1.2.8', '1.3.3', '1.4.0-rc.3'],\n       'CVE-2026-41579': ['1.3.6', '1.4.3', '1.5.0-rc.3']}\ncur = v(sys.argv[1])\nprint('runc', sys.argv[1])\nfor cve, fixes in FIX.items():\n    fx = [v(f) for f in fixes]\n    same = [f for f in fx if f[:2] == cur[:2]]\n    ok = cur >= same[0] if same else cur[:2] > max(fx)[:2]\n    print(cve, '수정 포함' if ok else '취약 — 업그레이드 필요')\nEOF\n# → runc 1.5.3\n# → CVE-2019-5736 수정 포함\n# → CVE-2024-21626 수정 포함\n# → CVE-2025-31133/52565/52881 수정 포함\n# → CVE-2026-41579 수정 포함\n~~~\n\n## 3. 구성 오류: docker.sock = 호스트 root\n- 소켓 너머는 root dockerd의 **전체 API**. 컨테이너가 \"privileged + 호스트 / bind\" 컨테이너 생성을 요청하는 순간 호스트 root다(여기서는 그 요청을 하지 않고, 자기 이름 접두 컨테이너만 만들고 지워 API 권한만 확인).\n\n~~~sh\nHOSTD=$(docker info --format '{{.Name}}')\ndocker run --rm -i -v /var/run/docker.sock:/var/run/docker.sock:ro -e HOSTD=\"$HOSTD\" \\\n  nicolaka/netshoot sh -s <<'EOF'\nS=/var/run/docker.sock; API=http://d/v1.57\n[ \"$(curl -s --unix-socket $S $API/info | jq -r .Name)\" = \"$HOSTD\" ] && echo \"소켓 너머 = 호스트 dockerd\"\ncurl -s --unix-socket $S -H 'Content-Type: application/json' \\\n  -d '{\"Image\":\"busybox:latest\",\"Cmd\":[\"true\"]}' \"$API/containers/create?name=op-escape-child\" \\\n  | jq -r 'if .Id then \"읽기 전용(:ro) 마운트인데도 컨테이너 생성 성공\" else .message end'\ncurl -s -o /dev/null -w 'DELETE %{http_code}\\n' --unix-socket $S -X DELETE \"$API/containers/op-escape-child?force=1\"\nEOF\n# → 소켓 너머 = 호스트 dockerd\n# → 읽기 전용(:ro) 마운트인데도 컨테이너 생성 성공\n# → DELETE 204\ndocker ps -aq --filter name=op-escape-child | wc -l   # → 0\n~~~\n- 대안: 소켓 비노출, 허용 API만 통과시키는 소켓 프록시, rootless 데몬(op-rootless), CI는 원격 BuildKit·rootless 빌더(im-cicd).\n\n## 4. --privileged가 푸는 것 (상세 op-kernel-security)\n| 보호 장치 | 기본 컨테이너 | --privileged |\n|---|---|---|\n| capability | 기본 허용 목록만 | 전부 |\n| seccomp | 기본 프로필(Seccomp: 2) | 해제(0) |\n| /dev | 최소 노드(null·zero·tty 등) | 호스트 디바이스 전부(블록 포함) |\n| /proc/sys 등 | 읽기 전용 재마운트 | 쓰기 가능 |\n| maskedPaths(/proc/keys 등) | /dev/null·tmpfs로 가림 | 해제 |\n\n~~~sh\nprobe='printf \"%s \" $(ls /dev | wc -l) $(ls /dev | grep -cE \"^(sd|vd|nvme|xvd|loop)\" || true) \\\n  $(grep -c \" /proc/[a-z_]* \" /proc/self/mounts || true) $(awk \"/^Seccomp:/{print \\$2}\" /proc/self/status)'\nread -r d1 b1 p1 s1 <<< \"$(docker run --rm busybox sh -c \"$probe\")\"\nread -r d2 b2 p2 s2 <<< \"$(docker run --rm --privileged busybox sh -c \"$probe\")\"\n[ \"$d2\" -gt \"$d1\" ] && echo \"/dev 항목: privileged가 더 많음\"            # → /dev 항목: privileged가 더 많음\n[ \"$b1\" -eq 0 ] && [ \"$b2\" -gt 0 ] && echo \"호스트 블록 디바이스: 기본 0개, privileged 노출\"   # → 호스트 블록 디바이스: 기본 0개, privileged 노출\n[ \"$p1\" -gt 0 ] && [ \"$p2\" -eq 0 ] && echo \"/proc 하위 보호 마운트: privileged에서 사라짐\"  # → /proc 하위 보호 마운트: privileged에서 사라짐\necho \"Seccomp 모드: 기본 $s1 → privileged $s2\"                          # → Seccomp 모드: 기본 2 → privileged 0\n~~~\n- 블록 디바이스가 보이면 mount로 호스트 디스크를 열 수 있다는 뜻(여기서는 개수만 확인).\n\n## 5. 탐지·대응과 최신 동향\n- 런타임 탐지: Falco(시스템 콜·eBPF 기반 규칙 — 컨테이너 내 셸, /etc 쓰기, 민감 마운트, setns), Tetragon(Cilium 계열, eBPF로 커널 안에서 관측·차단). 탐지는 패치·최소 권한의 대체가 아니라 보완.\n- 대응 체계: 예방(커널·runc 패치 SLA, cap-drop·no-new-privileges·비루트·read-only) → 격리 강화(userns·rootless, 다중 테넌트는 gVisor·Kata, ct-runtimes) → 탐지 → 대응(격리·docker diff·export 포렌식·재배포).\n- 쿠버네티스 다음 계층: PSS restricted·어드미션 정책으로 privileged·hostPath·hostPID를 원천 거부(정보보안 노트).\n\n> 기술사 포인트: 탈출을 \"커널·런타임·구성 오류\" 3유형으로 나누고 CVE 표(2019→2024→2025→2026)로 runc가 경로·fd·procfs를 다루는 지점이 반복 공격면임을 보인 뒤, 예방·격리·탐지·대응 4단 체계와 \"패치 SLA + userns + 정책 강제\"를 견해로 제시.",
 "sum": "컨테이너 탈출은 커널 공유(커널 취약점)·root 런타임(runc 취약점)·과도한 권한(docker.sock·--privileged·호스트 경로)에서 나온다. runc는 2019년 /proc/self/exe 덮어쓰기, 2024년 fd 누수(Leaky Vessels), 2025년 procfs 쓰기 우회 3건처럼 경로·fd 처리 지점이 반복 공격면이었다. 대응은 패치 감사·최소 권한·userns/rootless·샌드박스 런타임으로 예방하고 Falco·Tetragon으로 탐지하는 다층 체계다.",
 "essay": {
  "q": "컨테이너 탈출(Container Escape)에 대하여 가. 탈출 유형과 원인 나. 주요 runc 취약점 사례(CVE-2019-5736, CVE-2024-21626, 2025년 runc 취약점)의 메커니즘 다. 구성 오류 위험과 런타임 보안 대응 체계를 설명하시오.",
  "intro": "컨테이너는 커널을 공유하는 격리된 프로세스이므로, 커널·런타임·구성 중 한 곳만 뚫려도 호스트 전체가 위험해진다.",
  "body": [
   "탈출 3유형(커널 취약점·런타임 취약점·구성 오류)과 신뢰 경계 구조도",
   "runc 사례표: /proc/self/exe 덮어쓰기, cgroup fd 누수+WORKDIR, maskedPaths·/dev/console·procfs 리다이렉트(2025), 수정 버전",
   "구성 오류: docker.sock(:ro 무력)·--privileged가 푸는 capability·seccomp·/dev·maskedPaths 비교표",
   "대응 체계: 패치 SLA·최소 권한·userns/rootless·gVisor/Kata·Falco/Tetragon·PSS/어드미션 정책"
  ],
  "concl": "런타임 패치 감사와 user 네임스페이스, 정책 강제를 기본값으로 만들고 탐지는 마지막 방어선으로 두어야 한다.",
  "kw": [
   "커널 공유",
   "runc",
   "/proc/self/exe",
   "Leaky Vessels",
   "procfs",
   "docker.sock",
   "privileged",
   "user 네임스페이스",
   "Falco"
  ]
 },
 "rel": [
  "op-kernel-security",
  "ct-runtimes",
  "ct-docker-arch"
 ]
}
);
