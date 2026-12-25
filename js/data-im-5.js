/* Docker 코넬 노트 데이터 (im5) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "im-tagging",
 "s": "im",
 "area": "레지스트리·배포",
 "title": "태그 전략·다이제스트 고정과 이미지 수명주기",
 "kw": [
  "가변 태그",
  "latest 안티패턴",
  "다이제스트 고정(@sha256)",
  "불변 태그",
  "프로모션(재빌드 금지)",
  "보존 정책",
  "레지스트리 GC",
  "롤백"
 ],
 "cues": [
  [
   "태그와 다이제스트의 본질적 차이는?",
   "태그는 레지스트리 안에서 매니페스트를 가리키는 \"이름표(가변 포인터)\"라 같은 태그를 다시 push하면 다른 매니페스트로 옮겨진다. 다이제스트(sha256:…)는 매니페스트 바이트의 SHA-256 값인 내용 주소라 내용이 1바이트라도 바뀌면 값이 달라지므로 불변이다. 따라서 \"무엇을 배포했나\"의 증거는 다이제스트다."
  ],
  [
   "latest가 안티패턴인 이유 세 가지는?",
   "① latest는 태그를 생략했을 때 붙는 기본 이름일 뿐 \"최신\"을 보장하지 않는다. ② 노드·시점마다 다른 이미지가 실행될 수 있어 재현성·감사 추적이 깨진다. ③ 롤백 대상이 사라지고, 쿠버네티스에서는 :latest면 imagePullPolicy 기본값이 Always가 되어 배포 동작까지 달라진다."
  ],
  [
   "다이제스트 고정 시 멀티 플랫폼 이미지에서는 어떤 다이제스트를 써야 하나?",
   "이미지 인덱스(매니페스트 리스트)의 다이제스트를 고정한다. 인덱스 다이제스트는 모든 플랫폼 매니페스트와 attestation을 함께 묶으므로 amd64·arm64 노드가 각자 맞는 이미지를 받으면서도 내용이 고정된다. 플랫폼 매니페스트 다이제스트를 쓰면 다른 아키텍처 노드에서 실패한다."
  ],
  [
   "프로모션에서 \"재빌드 금지\" 원칙의 근거는?",
   "① 재빌드는 베이스 이미지·패키지·타임스탬프가 달라 다른 다이제스트를 만든다(테스트한 것과 배포한 것이 다름). ② 서명·SBOM·출처 증명은 다이제스트에 묶이므로 재빌드하면 무효가 된다. ③ 매니페스트를 그대로 복사해 새 태그(prod)를 붙이면 다이제스트가 같아 \"한 번 빌드, 여러 번 승격\"이 성립한다."
  ],
  [
   "불변 태그 정책은 어디서 어떻게 거나?",
   "Docker Hub는 저장소 설정의 Tag mutability에서 전체 불변 또는 정규식(Go RE2)으로 지정한 태그만 불변으로 둘 수 있고, Amazon ECR은 tag immutability, Harbor는 immutability rule, GitLab은 immutable container tags로 건다. 불변 태그는 덮어쓰기·삭제가 막혀 버전마다 새 태그가 필요하다."
  ],
  [
   "레지스트리에서 이미지를 지우면 디스크가 바로 줄지 않는 이유와 대응은?",
   "Distribution 계열 레지스트리에서 매니페스트 삭제는 태그·매니페스트 링크만 지우고 블롭은 다른 매니페스트가 공유할 수 있어 남긴다. 실제 회수는 mark & sweep 방식의 garbage-collect(오프라인·읽기 전용 권장)가 한다. 보존 정책(최근 N개, 릴리스 태그 유지, 무태그 N일 후 삭제)과 GC를 함께 운영하고, 실행 중인 워크로드가 참조하는 다이제스트는 지우지 않는다."
  ]
 ],
 "notes": "## 1. 개념: 태그는 포인터, 다이제스트는 내용 주소\n- 이미지 참조 문법: [레지스트리/]저장소[:태그][@sha256:다이제스트]. 태그 규칙은 영숫자·밑줄로 시작, 최대 128자(OCI distribution-spec).\n- **태그**: 저장소 안에서 매니페스트를 가리키는 가변 이름. 같은 태그로 다시 push하면 포인터만 옮겨진다.\n- **다이제스트**: 매니페스트 바이트의 SHA-256(내용 주소). 매니페스트가 config·레이어 다이제스트를 담고 있으므로 다이제스트 하나가 이미지 전체를 머클 트리처럼 고정한다.\n- 태그와 다이제스트를 함께 쓰면(repo:1.4@sha256:…) 실제 해석은 다이제스트가 하고 태그는 사람이 읽는 주석 역할이다.\n- **latest 안티패턴**: 태그 생략 시 붙는 기본값일 뿐 \"최신\"이 아니다. 시점·노드마다 다른 이미지가 돌 수 있어 재현성·감사·롤백이 깨진다.\n\n## 2. 구성과 원리: 레지스트리 안의 태그\n~~~text\n태그 latest ──(링크 파일 교체)──▶ 매니페스트 sha256:B (새 push)\n                     ╲\n                      ╲ (이전)  매니페스트 sha256:A ← 여전히 @sha256:A로 pull 가능\n매니페스트 → config 블롭 + 레이어 블롭 (다른 이미지와 공유 가능)\n~~~\n- Distribution(registry:2) 저장소에서 태그는 \"태그 → 매니페스트 다이제스트\" 링크다. 덮어쓰기는 링크 교체이고 옛 매니페스트는 무태그(untagged)로 남는다.\n- 아래 실행: 같은 latest를 두 번 push하면 다이제스트가 바뀌지만, 옛 다이제스트 참조는 그대로 v1을 돌려준다.\n\n~~~sh\ndocker run -d --name ${TID}-reg -p 127.0.0.1::5000 -e REGISTRY_STORAGE_DELETE_ENABLED=true registry:2 >/dev/null\nP=$(docker port ${TID}-reg 5000/tcp | head -1); R=127.0.0.1:${P##*:}\nfor i in $(seq 40); do curl -sf http://$R/v2/ >/dev/null && break; sleep 0.5; done\nIMG=$R/${TID}/app\nACC='Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json'\ndig() { curl -sI -H \"$ACC\" http://$R/v2/${TID}/app/manifests/$1 | tr -d '\\r' | awk -F': ' 'tolower($1)==\"docker-content-digest\"{print $2}'; }\nprintf 'FROM busybox\\nCOPY ver /ver\\n' > Dockerfile\necho v1 > ver; docker build -q -t $IMG:latest . >/dev/null; docker push -q $IMG:latest >/dev/null; D1=$(dig latest)\necho v2 > ver; docker build -q -t $IMG:latest . >/dev/null; docker push -q $IMG:latest >/dev/null; D2=$(dig latest)\n[ \"$D1\" != \"$D2\" ] && echo \"같은 태그 latest, 다이제스트 바뀜\"   # → 같은 태그 latest, 다이제스트 바뀜\ndocker rmi -f $IMG:latest >/dev/null                       # 로컬 사본 삭제 → 레지스트리에서 다시 받음\ndocker run --rm -q $IMG:latest cat /ver                    # → v2\ndocker run --rm -q $IMG@$D1 cat /ver                       # → v1\ncurl -s -H \"$ACC\" http://$R/v2/${TID}/app/manifests/$D1 | sha256sum | awk '{print \"sha256:\"$1}' | grep -qx \"$D1\" \\\n  && echo \"sha256(매니페스트 바이트) = 다이제스트\"          # → sha256(매니페스트 바이트) = 다이제스트\ndocker rmi -f $IMG:latest $IMG@$D1 >/dev/null 2>&1 || true\n~~~\n\n## 3. 태그 전략 비교\n| 전략 | 예 | 가변성 | 추적성 | 용도 |\n|---|---|---|---|---|\n| latest | app:latest | 가변 | 없음 | 로컬 실험만 |\n| semver 이동 태그 | app:1, app:1.4 | 가변 | 약함 | 소비자 편의(패치 자동 수용) |\n| semver 고정 | app:1.4.2 | 불변으로 운영 | 릴리스 단위 | 릴리스 배포 |\n| git SHA | app:sha-3f9c2e1 | 불변 | 커밋까지 | CI 산출물·프로모션 원본 |\n| 날짜·빌드 번호 | app:20261225.42 | 불변 | 빌드까지 | 야간 빌드·정렬 |\n| 환경 태그 | app:dev, app:prod | 가변 | 없음(이력 별도) | 승격 표시 |\n- 권장 조합: 고유 불변 태그(semver + git SHA)로 push → 배포 매니페스트는 **다이제스트 고정** → 이동 태그는 편의용으로만.\n\n## 4. 불변 태그·프로모션(재빌드 금지)\n- 불변 태그: Docker Hub 저장소 설정 Tag mutability(전체 불변 또는 Go RE2 정규식으로 특정 태그만), Amazon ECR tag immutability, Harbor immutability rule, GitLab immutable container tags.\n- 프로모션: dev에서 검증한 **같은 다이제스트**를 stage·prod로 옮긴다. 매니페스트 바이트를 새 태그나 다른 저장소로 복사(crane copy·skopeo copy·docker buildx imagetools create 원리)하면 다이제스트가 같아 서명·SBOM·출처 증명이 그대로 유효하다. 재빌드는 다른 다이제스트를 만든다.\n\n~~~sh\ndocker run -d --name ${TID}-reg -p 127.0.0.1::5000 -e REGISTRY_STORAGE_DELETE_ENABLED=true registry:2 >/dev/null\nP=$(docker port ${TID}-reg 5000/tcp | head -1); R=127.0.0.1:${P##*:}\nfor i in $(seq 40); do curl -sf http://$R/v2/ >/dev/null && break; sleep 0.5; done\nIMG=$R/${TID}/app; MT=application/vnd.oci.image.index.v1+json\ndig() { curl -sI -H \"Accept: $MT\" http://$R/v2/${TID}/app/manifests/$1 | tr -d '\\r' | awk -F': ' 'tolower($1)==\"docker-content-digest\"{print $2}'; }\nprintf 'FROM busybox\\nRUN echo build > /b\\n' > Dockerfile\ndocker build -q -t $IMG:sha-3f9c2e1 . >/dev/null; docker push -q $IMG:sha-3f9c2e1 >/dev/null\n# 승격: 매니페스트 바이트를 그대로 prod 태그로 PUT\ncurl -sf -H \"Accept: $MT\" -o idx.json http://$R/v2/${TID}/app/manifests/sha-3f9c2e1\ncurl -s -o /dev/null -w '%{http_code}\\n' -X PUT -H \"Content-Type: $MT\" --data-binary @idx.json \\\n  http://$R/v2/${TID}/app/manifests/prod                   # → 201\n[ \"$(dig sha-3f9c2e1)\" = \"$(dig prod)\" ] && echo \"승격 prod 다이제스트 = 원본\"   # → 승격 prod 다이제스트 = 원본\ndocker build -q --no-cache -t $IMG:rebuilt . >/dev/null; docker push -q $IMG:rebuilt >/dev/null\n[ \"$(dig rebuilt)\" != \"$(dig prod)\" ] && echo \"재빌드 다이제스트 ≠ 승격 다이제스트\"   # → 재빌드 다이제스트 ≠ 승격 다이제스트\ncurl -s http://$R/v2/${TID}/app/tags/list | jq -c '.tags|sort'   # → [\"prod\",\"rebuilt\",\"sha-3f9c2e1\"]\n# 수명주기: 다이제스트로 삭제 → 그 다이제스트를 가리키던 태그가 모두 사라짐\ncurl -s -o /dev/null -w '%{http_code}\\n' -X DELETE http://$R/v2/${TID}/app/manifests/$(dig rebuilt)   # → 202\ncurl -s http://$R/v2/${TID}/app/tags/list | jq -c '.tags|sort'   # → [\"prod\",\"sha-3f9c2e1\"]\nN=$(docker exec ${TID}-reg registry garbage-collect /etc/docker/registry/config.yml 2>&1 | grep -c 'blob eligible for deletion' || true)\n[ \"$N\" -gt 0 ] && echo \"GC(mark & sweep)가 참조 끊긴 블롭 회수\"   # → GC(mark & sweep)가 참조 끊긴 블롭 회수\ndocker rmi -f $IMG:sha-3f9c2e1 $IMG:rebuilt >/dev/null\n~~~\n\n## 5. 수명주기: 보존·정리·롤백\n- 보존 정책 예: 릴리스 태그(semver)는 영구, git SHA 태그는 최근 N개 또는 N일, 무태그 매니페스트는 N일 후 삭제(ECR lifecycle policy, Harbor tag retention).\n- GC: Distribution은 매니페스트 삭제 후 garbage-collect(mark & sweep)로 블롭을 회수한다. 인덱스만 지우면 하위 플랫폼 매니페스트는 무태그로 남아 표시(mark)되므로 --delete-untagged 옵션이 따로 있다. 쓰기 중 GC는 경합 위험이 있어 읽기 전용 모드 권장.\n- 롤백 = 이전 다이제스트 재배포. 그래서 보존 정책은 \"롤백 창(최근 N개 릴리스)\"과 \"실행 중 참조\"를 반드시 보호해야 한다. 지운 다이제스트를 쓰는 파드가 재스케줄되면 ImagePullBackOff가 난다.\n- 풀 한도도 수명주기 비용이다: Docker Hub는 비인증 IP당 6시간 100회, Personal 인증 6시간 200회(멀티 아키텍처는 아키텍처마다 1회) → 사내 미러·pull-through 캐시.\n\n## 6. 실무 연결·최신 동향\n- 쿠버네티스(다음 계층): image: repo@sha256:… 고정, Kyverno verifyImages의 다이제스트 변환(mutateDigest)으로 태그를 다이제스트로 바꿔 넣는 정책이 흔하다.\n- Dockerfile FROM도 다이제스트 고정 + Renovate·Dependabot의 다이제스트 갱신 PR로 \"고정하되 썩지 않게\" 운영.\n- Docker Content Trust(Notary v1)는 2026-12-08 완전 종료. Docker 공식 이전 안내는 다이제스트 고정(무결성) + Cosign·Notation 서명(게시자 신원)이다. 상세는 im-oci-artifacts·op-supply-chain.\n\n> 기술사 포인트: \"태그=가변 포인터, 다이제스트=내용 주소\"를 첫 문장에 두고, 전략 비교표 → 한 번 빌드·다이제스트 승격 → 보존·GC·롤백 창을 수명주기 그림으로 묶으면 답안이 선다. 견해는 \"배포 매니페스트에 태그를 쓰지 않는 조직 규칙 + 불변 태그 정책\"으로.",
 "sum": "태그는 레지스트리 안의 가변 포인터이고 다이제스트는 매니페스트 바이트의 SHA-256인 불변 내용 주소다. 운영 원칙은 고유 불변 태그로 push, 배포는 다이제스트 고정, 승격은 재빌드 없이 매니페스트 복사(다이제스트 동일)이며, 보존 정책·GC는 롤백 창과 실행 중 참조를 보호하도록 설계한다.",
 "essay": {
  "q": "컨테이너 이미지 버전 관리에 대하여 가. 태그와 다이제스트의 차이와 latest의 문제점 나. 태그 전략 비교와 프로모션(재빌드 금지) 원칙 다. 이미지 보존·정리·롤백을 포함한 수명주기 관리 방안을 설명하시오.",
  "intro": "같은 태그가 시점마다 다른 이미지를 가리키는 순간 재현성·감사·롤백이 무너지므로, 이미지 식별의 기준을 내용 주소(다이제스트)로 옮기는 것이 수명주기 관리의 출발점이다.",
  "body": [
   "가변 포인터(태그)와 내용 주소(다이제스트)의 구조, 매니페스트 머클 트리, latest·이동 태그의 위험",
   "태그 전략 비교표(semver·git SHA·날짜·환경 태그)와 불변 태그 정책(Docker Hub·ECR·Harbor)",
   "한 번 빌드·다이제스트 승격: 매니페스트 복사로 서명·SBOM 유효성 유지, 재빌드 시 다이제스트 변화",
   "보존 정책·레지스트리 GC(mark & sweep, 무태그 처리)·롤백 창 보호, 풀 한도와 미러"
  ],
  "concl": "배포 매니페스트에는 다이제스트만 허용하고 불변 태그·자동 다이제스트 갱신·보존 정책을 하나의 정책 코드로 묶어 플랫폼 팀이 강제하는 것이 바람직하다.",
  "kw": [
   "가변 포인터",
   "내용 주소",
   "다이제스트 고정",
   "latest",
   "불변 태그",
   "프로모션",
   "재빌드 금지",
   "보존 정책",
   "가비지 컬렉션"
  ]
 },
 "rel": [
  "im-registry",
  "im-oci-artifacts",
  "op-supply-chain"
 ]
},
{
 "id": "im-oci-artifacts",
 "s": "im",
 "area": "레지스트리·배포",
 "title": "OCI 아티팩트·레퍼러와 ORAS",
 "kw": [
  "OCI 아티팩트",
  "artifactType",
  "subject",
  "referrers API",
  "태그 스키마 폴백",
  "empty descriptor",
  "ORAS",
  "attestation 매니페스트"
 ],
 "cues": [
  [
   "OCI 아티팩트란 무엇이고 레지스트리는 이를 어떻게 구분하나?",
   "컨테이너 이미지가 아닌 콘텐츠(Helm 차트·SBOM·서명·Wasm 모듈·AI 모델)를 OCI 이미지 매니페스트 형식에 담아 레지스트리에 저장한 것이다. 종류는 매니페스트의 artifactType(OCI 1.1) 또는 config.mediaType으로, 내용은 레이어의 mediaType으로 구분한다. 레지스트리는 이를 블롭·매니페스트로만 다루므로 인증·복제·캐시 인프라를 그대로 재사용한다."
  ],
  [
   "OCI image-spec·distribution-spec 1.1에서 추가된 핵심 네 가지는?",
   "① artifactType 필드(아티팩트 종류 표시) ② subject 필드(다른 매니페스트를 가리키는 연결) ③ referrers API(GET /v2/<name>/referrers/<digest>, subject가 그 다이제스트인 매니페스트 목록을 OCI 인덱스로 반환, artifactType 필터) ④ referrers API가 없는 레지스트리를 위한 태그 스키마 폴백(sha256-<hex> 태그). 1.1.0은 2024-02-15 공개."
  ],
  [
   "empty descriptor란?",
   "내용이 필요 없는 config나 레이어 자리에 넣는 표준 자리표시자다. mediaType application/vnd.oci.empty.v1+json, 내용은 2바이트 {}이고 다이제스트는 sha256:44136fa3…로 고정이며 data 필드에 base64 e30=를 내장할 수 있다. 도구가 \"의미 없는 내용\"임을 알게 해 준다."
  ],
  [
   "referrers API 지원 여부를 클라이언트는 어떻게 판단하고, 미지원이면 어떻게 하나?",
   "subject가 있는 매니페스트를 push했을 때 응답에 OCI-Subject 헤더가 오면 레지스트리가 referrers를 인덱싱한 것이다. 헤더가 없거나 referrers 조회가 404면 클라이언트가 subject 다이제스트에서 콜론을 하이픈으로 바꾼 태그(sha256-<hex>)에 레퍼러 목록 인덱스를 직접 읽고-수정-쓰기로 관리한다. 이 폴백은 동시 갱신 경합과 태그 목록 오염이 단점이다."
  ],
  [
   "Docker(BuildKit)는 SBOM·출처 증명을 어디에 저장하나?",
   "이미지 인덱스의 manifests 목록에 플랫폼 unknown/unknown인 attestation 매니페스트를 추가한다. 디스크립터 annotation vnd.docker.reference.type=attestation-manifest, vnd.docker.reference.digest=대상 이미지 매니페스트 다이제스트이고, 레이어는 application/vnd.in-toto+json(predicate-type 주석: SPDX, SLSA provenance)이다. OCI 아티팩트 저장이 켜지면 artifactType application/vnd.docker.attestation.manifest.v1+json, empty config, subject까지 넣는다."
  ],
  [
   "ORAS의 역할과 대표 명령은?",
   "OCI Registry As Storage. 임의 파일을 OCI 아티팩트로 push/pull하고 attach로 subject 연결 레퍼러를 붙이며 discover로 레퍼러 그래프를 조회하는 CLI·라이브러리다. referrers API가 없으면 태그 스키마 폴백을 자동 사용하고, cp -r로 레퍼러까지 복사한다. CNCF Sandbox 프로젝트(2021-07 채택)."
  ]
 ],
 "notes": "## 1. 개념: 레지스트리를 범용 콘텐츠 저장소로\n- **OCI 아티팩트**: 이미지가 아닌 콘텐츠를 OCI 이미지 매니페스트 형식에 담아 저장한 것. 레지스트리는 블롭과 매니페스트만 알면 되므로 인증·복제·미러·캐시를 그대로 재사용한다.\n- 종류 식별: **artifactType**(OCI 1.1) → 없으면 **config.mediaType**. 내용 식별: 레이어 mediaType.\n\n| 아티팩트 | config 또는 artifactType | 레이어 mediaType | 대표 도구 |\n|---|---|---|---|\n| 컨테이너 이미지 | application/vnd.oci.image.config.v1+json | ...image.layer.v1.tar+gzip | docker, buildx |\n| Helm 차트 | application/vnd.cncf.helm.config.v1+json | ...helm.chart.content.v1.tar+gzip | helm push oci:// |\n| Docker 모델 | application/vnd.docker.ai.model.config.v0.1+json | application/vnd.docker.ai.gguf.v3 등 | docker model |\n| BuildKit attestation | application/vnd.docker.attestation.manifest.v1+json | application/vnd.in-toto+json | buildx --sbom/--provenance |\n| SBOM·서명(일반) | application/spdx+json 등 | 형식별 | oras, cosign, notation |\n\n## 2. OCI 1.1(2024-02-15)의 연결 모델\n~~~text\n이미지 매니페스트 sha256:S  ◀──subject──  SBOM 아티팩트 (artifactType=application/spdx+json)\n                           ◀──subject──  서명 아티팩트\nGET /v2/<name>/referrers/sha256:S  → OCI 인덱스 [SBOM 디스크립터, 서명 디스크립터]\n미지원(404) → 태그 sha256-<S의 hex> 에 같은 모양의 인덱스를 클라이언트가 직접 관리\n~~~\n- **empty descriptor**: mediaType application/vnd.oci.empty.v1+json, 내용 {} 2바이트, data 필드에 e30= 내장 가능.\n- **OCI-Subject 응답 헤더**: subject가 있는 매니페스트 push 시 레지스트리가 referrers를 인덱싱했다는 신호. 없으면 클라이언트가 폴백해야 한다.\n- 레퍼러는 subject 다이제스트에만 묶이므로 원본 이미지 다이제스트가 바뀌지 않는다(이미지를 고치지 않고 나중에 SBOM·서명 추가).\n\n## 3. Docker의 attestation 저장 방식(실행)\n- BuildKit은 이미지 인덱스 안에 플랫폼 **unknown/unknown** attestation 매니페스트를 넣는다(런타임이 실행하지 않도록). annotation vnd.docker.reference.type·reference.digest로 대상을 가리키고, 이 환경(buildx v0.39.1)에서는 artifactType·empty config·subject까지 들어간다.\n\n~~~dockerfile\n# file: Dockerfile\nFROM busybox\nRUN echo hi > /hi\n~~~\n\n~~~python\n# file: walk.py\nimport json, os, hashlib\nJ = lambda d: json.load(open(os.path.join('lay', 'blobs', *d.split(':'))))\ntop = json.load(open('lay/index.json'))['manifests']\nprint('index.json:', len(top), top[0]['mediaType'])\nms = J(top[0]['digest'])['manifests']\nimg = [m for m in ms if m['platform']['os'] != 'unknown'][0]\natt = [m for m in ms if m['platform']['os'] == 'unknown'][0]\na, an = J(att['digest']), att['annotations']\nprint('attestation 플랫폼:', att['platform']['os'], an['vnd.docker.reference.type'])\nprint('reference.digest·subject = 이미지:', an['vnd.docker.reference.digest'] == img['digest'] == a['subject']['digest'])\nprint(a['artifactType'], a['config']['mediaType'], a['config'].get('data'))\nprint(sorted(l['annotations']['in-toto.io/predicate-type'] for l in a['layers']))\nprint('sha256(블롭) = 파일 이름:', all(hashlib.sha256(open(os.path.join(r, f), 'rb').read()).hexdigest() == f\n      for r, _, fs in os.walk('lay/blobs/sha256') for f in fs))\n~~~\n\n~~~sh\ndocker buildx build -q --sbom=true --provenance=mode=max -o type=oci,dest=out.tar . >/dev/null\nmkdir lay && tar -xf out.tar -C lay && python3 walk.py\n# → index.json: 1 application/vnd.oci.image.index.v1+json\n# → attestation 플랫폼: unknown attestation-manifest\n# → reference.digest·subject = 이미지: True\n# → application/vnd.docker.attestation.manifest.v1+json application/vnd.oci.empty.v1+json e30=\n# → ['https://slsa.dev/provenance/v1', 'https://spdx.dev/Document']\n# → sha256(블롭) = 파일 이름: True\n~~~\n\n## 4. referrers API와 태그 스키마 폴백(실행)\n- registry:2에 이미지를 올리고 SBOM·서명 아티팩트를 subject로 붙인다. OCI-Subject 헤더가 없고 referrers가 404이므로(이 환경 registry:3도 404) 클라이언트가 sha256-<hex> 태그로 폴백한다. ORAS·Cosign이 내부에서 하는 일을 손으로 재현했다.\n\n~~~python\n# file: attach.py\nimport json, hashlib, sys, urllib.request as U, urllib.error\nR, REPO, TAG = sys.argv[1:4]\nOM, OI = 'application/vnd.oci.image.manifest.v1+json', 'application/vnd.oci.image.index.v1+json'\ndef req(m, path, data=None, h={}):\n    try:\n        with U.urlopen(U.Request(f'http://{R}/v2/{REPO}/{path}', data, h, method=m)) as f: return f.status, f.headers, f.read()\n    except urllib.error.HTTPError as e: return e.code, e.headers, e.read()\ndef desc(b, mt): return {'mediaType': mt, 'digest': 'sha256:' + hashlib.sha256(b).hexdigest(), 'size': len(b)}\ndef blob(b, mt):\n    loc = req('POST', 'blobs/uploads/')[1]['Location'].split(f'/v2/{REPO}/')[1]\n    req('PUT', f'{loc}&digest={desc(b, mt)[\"digest\"]}', b, {'Content-Type': 'application/octet-stream'})\n    return desc(b, mt)\ndef put(ref, obj, mt):\n    b = json.dumps(obj).encode(); d = desc(b, mt)\n    st, h, _ = req('PUT', 'manifests/' + (ref or d['digest']), b, {'Content-Type': mt}); return st, h, d\n_, h, body = req('GET', 'manifests/' + TAG, h={'Accept': OI})\nsubj = desc(body, OI); empty = blob(b'{}', 'application/vnd.oci.empty.v1+json'); refs = []\nfor at in ['application/spdx+json', 'application/vnd.example.signature']:\n    st, h, d = put(None, {'schemaVersion': 2, 'mediaType': OM, 'artifactType': at, 'config': empty,\n                          'layers': [blob(at.encode(), at)], 'subject': subj}, OM)\n    print(at, st, 'OCI-Subject:', 'OCI-Subject' in h); refs.append(dict(d, artifactType=at))\nprint('referrers API:', req('GET', 'referrers/' + subj['digest'])[0])\nftag = subj['digest'].replace(':', '-')\nprint('폴백 태그 push:', put(ftag, {'schemaVersion': 2, 'mediaType': OI, 'manifests': refs}, OI)[0])\nprint('발견:', [m['artifactType'] for m in json.loads(req('GET', 'manifests/' + ftag, h={'Accept': OI})[2])['manifests']])\nprint('태그:', sorted('sha256-<hex>' if t == ftag else t for t in json.loads(req('GET', 'tags/list')[2])['tags']))\n~~~\n\n~~~sh\ndocker run -d --name ${TID}-reg -p 127.0.0.1::5000 registry:2 >/dev/null\nP=$(docker port ${TID}-reg 5000/tcp | head -1); R=127.0.0.1:${P##*:}\nfor i in $(seq 40); do curl -sf http://$R/v2/ >/dev/null && break; sleep 0.5; done\nprintf 'FROM busybox\\nRUN echo app > /app\\n' > Dockerfile\ndocker build -q -t $R/${TID}/app:1.0 . >/dev/null; docker push -q $R/${TID}/app:1.0 >/dev/null\npython3 attach.py $R ${TID}/app 1.0\n# → application/spdx+json 201 OCI-Subject: False\n# → application/vnd.example.signature 201 OCI-Subject: False\n# → referrers API: 404\n# → 폴백 태그 push: 201\n# → 발견: ['application/spdx+json', 'application/vnd.example.signature']\n# → 태그: ['1.0', 'sha256-<hex>']\ndocker rmi -f $R/${TID}/app:1.0 >/dev/null\n~~~\n\n## 5. ORAS와 저장 방식 비교\n(이 환경에서는 실행하지 않음: oras 바이너리가 없고 ghcr.io 블롭이 차단됨)\n~~~sh-norun\noras push reg.example.com/app/sbom:1 sbom.spdx.json:application/spdx+json\noras attach --artifact-type application/spdx+json reg.example.com/app@sha256:... sbom.spdx.json\noras discover -o tree reg.example.com/app@sha256:...\noras cp -r reg.example.com/app:1.0 mirror.example.com/app:1.0   # 레퍼러까지 복사\n~~~\n| 방식 | 연결 표현 | 조회 | 장점 | 한계 |\n|---|---|---|---|---|\n| OCI 1.1 referrers | subject 필드 | referrers API | 레지스트리가 인덱싱, 필터 | 레지스트리 지원 필요 |\n| 태그 스키마 폴백 | subject + sha256-hex 태그 | 태그 GET | 어디서나 동작 | 쓰기 경합, 태그 오염 |\n| BuildKit attestation | 인덱스 내 unknown/unknown | 인덱스 열람 | 이미지와 원자적으로 이동 | 추가하면 인덱스 다이제스트 변경 |\n| 구 Cosign 태그 | sha256-hex.sig 태그 | 태그 GET | 단순 | 비표준 관례 |\n\n## 6. 실무 연결·최신 동향\n- 복제·미러링 시 레퍼러를 함께 옮기지 않으면 서명·SBOM이 사라진다(oras cp -r, 레지스트리 복제 정책 확인).\n- Docker Content Trust 종료(2026-12-08) 후 서명은 Cosign·Notation이 OCI 아티팩트로 저장하는 방식이 표준 경로다. 쿠버네티스에서는 Kyverno·Ratify가 레퍼러를 조회해 검증한다.\n- AI 모델: docker model package가 GGUF·safetensors·DDUF를 OCI 아티팩트로 패키징하고 --format cncf(CNCF ModelPack)도 지원한다. 상세 생태계는 신기술 노트.\n\n> 기술사 포인트: \"레지스트리 = 내용 주소 저장소\"에서 출발해 artifactType·subject·referrers·empty descriptor 네 요소와 폴백을 그림 한 장으로 그리고, Docker attestation(인덱스 내장)과 OCI referrers(외부 연결)의 트레이드오프를 비교표로 정리한다.",
 "sum": "OCI 아티팩트는 이미지 외 콘텐츠(Helm·SBOM·서명·모델)를 OCI 매니페스트에 담아 레지스트리 인프라를 재사용하는 방식이다. OCI 1.1(2024-02)이 artifactType·subject·referrers API·empty descriptor와 sha256-<hex> 태그 폴백을 표준화했고, BuildKit은 attestation을 인덱스 안 unknown/unknown 매니페스트로 저장한다. ORAS는 이를 다루는 범용 CLI다.",
 "essay": {
  "q": "OCI 아티팩트에 대하여 가. 개념과 OCI 1.1의 artifactType·subject·referrers API 나. referrers 미지원 레지스트리의 폴백 방식과 한계 다. 이미지 서명·SBOM 관리에의 적용(Docker attestation 저장 방식, ORAS 포함)을 설명하시오.",
  "intro": "공급망 보안 요구로 이미지에 서명·SBOM·출처 증명이 따라다녀야 하면서, 레지스트리를 이미지 전용 저장소가 아닌 내용 주소 기반 범용 아티팩트 저장소로 쓰는 표준이 필요해졌다.",
  "body": [
   "OCI 아티팩트 정의, artifactType·config.mediaType 식별, empty descriptor, 아티팩트 유형 비교표",
   "subject 연결과 referrers API(OCI-Subject 헤더, artifactType 필터), 태그 스키마 폴백의 경합·태그 오염",
   "BuildKit attestation 저장(unknown/unknown, reference annotation, in-toto 레이어)과 referrers 방식의 트레이드오프",
   "ORAS·Cosign·Notation 활용, 레퍼러 포함 복제, 정책 엔진 검증, 모델 아티팩트"
  ],
  "concl": "레지스트리 선정 기준에 OCI 1.1 referrers 지원과 레퍼러 포함 복제를 넣고, 서명·SBOM을 다이제스트 기준으로 강제 검증하는 것이 DCT 이후 공급망 표준이다.",
  "kw": [
   "OCI 아티팩트",
   "artifactType",
   "subject",
   "referrers API",
   "태그 스키마 폴백",
   "empty descriptor",
   "attestation",
   "ORAS",
   "in-toto"
  ]
 },
 "rel": [
  "im-registry",
  "op-supply-chain",
  "ct-oci-image-spec"
 ]
},
{
 "id": "im-compose",
 "s": "im",
 "area": "개발 워크플로",
 "title": "Docker Compose 모델과 명세",
 "kw": [
  "Compose Specification",
  "프로젝트 이름",
  "서비스 DNS",
  "depends_on 조건",
  "profiles",
  "다중 파일 병합",
  "변수 보간",
  "compose config"
 ],
 "cues": [
  [
   "Compose v1·v2·v5의 차이는?",
   "v1(2014)은 파이썬 docker-compose 실행 파일, v2(2020 발표)는 Go로 재작성한 docker compose CLI 플러그인으로 version 필드를 무시한다. v5(5.0.0, 2025-12-02)는 기능상 v2와 같고 공식 Go SDK 제공·내장 빌더 제거(빌드는 Docker Bake에 위임)가 핵심이며, 파일 형식 v2/v3과의 혼동을 피하려 번호를 5로 건너뛰었다."
  ],
  [
   "프로젝트 이름은 어떻게 정해지고 무엇에 쓰이나?",
   "우선순위 ① -p ② COMPOSE_PROJECT_NAME ③ 최상위 name ④ 첫 Compose 파일의 디렉터리 이름. 모든 리소스 이름의 접두어(<프로젝트>_default 네트워크, <프로젝트>-<서비스>-<번호> 컨테이너, <프로젝트>_<볼륨>)이자 com.docker.compose.project 레이블이 되어 프로젝트 단위 격리·정리를 가능하게 한다."
  ],
  [
   "Compose에서 서비스 이름으로 통신이 되는 원리는?",
   "Compose가 프로젝트 기본 사용자 정의 브리지 네트워크를 만들고 각 컨테이너를 서비스 이름 별칭으로 연결한다. 컨테이너의 resolv.conf는 Docker 내장 DNS 127.0.0.11을 가리키고, 내장 DNS가 서비스 이름을 해당 컨테이너 IP(레플리카가 여럿이면 여러 IP)로 응답한다. 기본 bridge 네트워크에는 이 이름 해석이 없다."
  ],
  [
   "depends_on의 세 가지 condition과 up --wait의 역할은?",
   "① service_started(기동만) ② service_healthy(healthcheck가 healthy가 될 때까지) ③ service_completed_successfully(일회성 작업이 종료 코드 0으로 끝날 때까지, 마이그레이션·초기화용). restart·required 옵션도 있다. up --wait는 서비스가 running/healthy가 될 때까지 기다렸다가 반환해 CI·스크립트에서 \"준비됨\"을 보장한다."
  ],
  [
   "다중 파일 병합 규칙과 include·extends의 차이는?",
   "-f 순서대로 병합하며 -f가 없으면 compose.yaml에 compose.override.yaml이 자동 병합된다. 단일 값(image·command)은 뒤 파일이 덮어쓰고, environment·labels 같은 매핑은 키 단위 병합, ports·expose 같은 목록은 합친다. include는 다른 Compose 앱을 자기 프로젝트 디렉터리·.env와 함께 가져오고 이름 충돌 시 경고만 하며 병합하지 않는다. extends는 서비스 하나의 설정을 상속한다."
  ],
  [
   ".env와 컨테이너 환경 변수의 관계, 우선순위는?",
   ".env는 Compose 파일 보간(${VAR})용이며 그 자체로 컨테이너에 들어가지 않는다. 보간 값은 셸 환경이 .env보다 우선한다. 컨테이너 변수 우선순위는 ① run -e ② 보간된 environment·env_file ③ environment ④ env_file ⑤ 이미지 ENV 순이다. ${VAR:-기본값}, ${VAR:?오류} 문법으로 기본값·필수값을 강제한다."
  ]
 ],
 "notes": "## 1. 개념: 선언형 다중 컨테이너 모델\n- **Compose Specification**: 롤링 명세. version 필드는 선택(무시됨). 최상위 요소 services·networks·volumes·configs·secrets, 그리고 name·include·models 등.\n- 실행 단위는 **프로젝트**. 프로젝트 이름 우선순위: -p → COMPOSE_PROJECT_NAME → 최상위 name → 첫 파일의 디렉터리 이름. 이름은 소문자·숫자·하이픈·밑줄만.\n- 리소스 이름 규칙: 네트워크 <프로젝트>_default, 컨테이너 <프로젝트>-<서비스>-<번호>, 볼륨 <프로젝트>_<이름>. 레이블 com.docker.compose.project·service로 추적.\n\n| 세대 | 구현 | 실행 | 특징 |\n|---|---|---|---|\n| v1 (2014) | Python | docker-compose | 파일 version 2.x·3.x |\n| v2 (2020 발표) | Go 재작성 | docker compose 플러그인 | version 무시, Compose 명세 |\n| v5 (5.0.0, 2025-12-02) | Go | docker compose | 공식 Go SDK, 내장 빌더 제거 → Bake 위임 |\n- 이 환경: Compose v5.8.1. v2에서 v5로 건너뛴 이유는 옛 파일 형식 v2·v3과의 혼동 방지(Docker 문서).\n\n## 2. 구성과 원리: 네트워크·DNS·시작 순서\n~~~text\ndocker compose -p P up\n  ├─ 네트워크 P_default (사용자 정의 bridge, 내장 DNS 127.0.0.11)\n  ├─ 볼륨 P_site\n  ├─ init (일회성) ──exit 0──▶ web 시작 (service_completed_successfully)\n  ├─ web ──healthcheck healthy──▶ client 시작 (service_healthy)\n  └─ client: wget http://web:8080  (서비스 이름 → 내장 DNS → 컨테이너 IP)\n~~~\n- depends_on condition: service_started / service_healthy / service_completed_successfully, 추가로 restart(의존 서비스 재시작 시 함께 재시작)·required.\n- up --wait: running/healthy까지 기다린 후 반환(CI에서 sleep 대신).\n\n~~~yaml\n# file: compose.yaml\nservices:\n  init:\n    image: busybox\n    command: [\"sh\", \"-c\", \"echo 'hello from web' > /data/index.html\"]\n    volumes: [site:/data]\n  web:\n    image: busybox\n    command: [\"httpd\", \"-f\", \"-p\", \"8080\", \"-h\", \"/www\"]\n    volumes: [site:/www:ro]\n    depends_on:\n      init: {condition: service_completed_successfully}\n    healthcheck:\n      test: [\"CMD\", \"wget\", \"-q\", \"-O\", \"/dev/null\", \"http://127.0.0.1:8080/\"]\n      interval: 1s\n      timeout: 2s\n      retries: 30\n  client:\n    image: busybox\n    command: [\"sleep\", \"infinity\"]\n    init: true\n    depends_on:\n      web: {condition: service_healthy}\nvolumes:\n  site: {}\n~~~\n\n~~~sh\nP=${TID}-up\ndocker compose -p $P up -d --wait --wait-timeout 90 >/dev/null 2>&1\ndocker compose -p $P ps -a --format '{{.Service}} {{.State}} {{.ExitCode}}' | sort\n# → client running 0\n# → init exited 0\n# → web running 0\ndocker inspect -f '{{.State.Health.Status}}' $P-web-1           # → healthy\ndocker compose -p $P exec -T client wget -qO- http://web:8080/   # → hello from web\ndocker compose -p $P exec -T client grep nameserver /etc/resolv.conf   # → nameserver 127.0.0.11\ndocker inspect -f '{{json .NetworkSettings.Networks}}' $P-web-1 | jq -r 'keys[0]'   # → im-compose-up_default\ndocker volume ls -q --filter name=^$P                            # → im-compose-up_site\ndocker compose -p $P down -v >/dev/null 2>&1\necho \"down -v 후 남은 볼륨: $(docker volume ls -q --filter name=^$P | wc -l)\"   # → down -v 후 남은 볼륨: 0\n~~~\n\n## 3. 다중 파일·보간·profiles와 compose config\n- 병합: -f 순서대로. -f가 없으면 compose.yaml + compose.override.yaml 자동. 단일 값(image·command)은 덮어쓰기, 매핑(environment·labels)은 키 단위 병합, 목록(ports·expose)은 합침.\n- **include**(Compose 2.20부터): 다른 앱을 그 디렉터리·.env 기준으로 가져옴, 이름 충돌은 경고만. **extends**: 서비스 단위 상속.\n- 보간: ${VAR:-기본값}, ${VAR:?오류문}. 값의 출처는 셸 환경 > .env(또는 --env-file). .env는 컨테이너에 자동 주입되지 않는다.\n- 컨테이너 변수 우선순위: run -e > 보간된 environment·env_file > environment > env_file > 이미지 ENV.\n- **compose config**: 병합·보간·profiles·단위 정규화(64M → 67108864)를 끝낸 \"실제 모델\"을 출력. 리뷰·CI 검증의 기준점.\n\n~~~yaml\n# file: compose.yaml\nname: im-compose-cfg\nservices:\n  web:\n    image: \"busybox:${WEB_TAG:-latest}\"\n    command: [\"httpd\", \"-f\", \"-p\", \"8080\"]\n    environment:\n      LOG_LEVEL: ${LOG_LEVEL:?LOG_LEVEL 필요}\n  debug:\n    image: nicolaka/netshoot\n    profiles: [debug]\n~~~\n\n~~~yaml\n# file: compose.override.yaml\nservices:\n  web:\n    environment:\n      LOG_LEVEL: debug\n      DEV: \"1\"\n~~~\n\n~~~yaml\n# file: compose.prod.yaml\nservices:\n  web:\n    command: [\"httpd\", \"-f\", \"-p\", \"9090\"]\n    deploy:\n      resources:\n        limits: {memory: 64M}\n~~~\n\n~~~ini\n# file: .env\nWEB_TAG=1.37\nLOG_LEVEL=info\n~~~\n\n~~~sh\ndocker compose config --format json | jq -c '.services.web | {image, environment}'\n# → {\"image\":\"busybox:1.37\",\"environment\":{\"DEV\":\"1\",\"LOG_LEVEL\":\"debug\"}}\ndocker compose -f compose.yaml -f compose.prod.yaml config --format json \\\n  | jq -c '.services.web | {command, environment, mem: .deploy.resources.limits.memory}'\n# → {\"command\":[\"httpd\",\"-f\",\"-p\",\"9090\"],\"environment\":{\"LOG_LEVEL\":\"info\"},\"mem\":\"67108864\"}\nWEB_TAG=latest docker compose config --images                     # → busybox:latest\ndocker compose config --services                                  # → web\ndocker compose --profile debug config --services | sort | paste -sd' '   # → debug web\nout=$(docker compose --env-file /dev/null config -q 2>&1 || true)\necho \"$out\" | grep -o 'required variable LOG_LEVEL is missing a value'   # → required variable LOG_LEVEL is missing a value\nWEB_TAG=latest docker compose run --rm -e LOG_LEVEL=cli web env 2>/dev/null | grep '^LOG_LEVEL'   # → LOG_LEVEL=cli\ndocker compose down >/dev/null 2>&1\n~~~\n\n## 4. 비교와 한계\n| 항목 | docker run 스크립트 | Compose | Swarm stack | 쿠버네티스 |\n|---|---|---|---|---|\n| 정의 | 명령 나열 | 선언형 YAML | Compose 파일 + deploy | 매니페스트·컨트롤러 |\n| 범위 | 단일 호스트 | 단일 호스트 | 다중 노드 | 다중 노드 |\n| 의존·준비 | 수동 sleep | depends_on 조건·--wait | 없음(재시작으로 수렴) | 프로브·init 컨테이너 |\n| 자가 치유 | restart 정책 | restart 정책 | 조정 루프 | 조정 루프 |\n- 한계: 단일 호스트, 롤링 업데이트·스케줄링 없음. depends_on은 시작 시점 순서일 뿐 실행 중 장애 전파를 막지 못하므로 애플리케이션 재시도가 여전히 필요하다.\n\n## 5. 실무 연결·최신 동향\n- 로컬 개발·통합 테스트·CI 서비스 컨테이너의 표준. develop.watch(파일 동기화·재빌드), secrets는 /run/secrets/<이름> 파일로 마운트.\n- 최상위 models·provider 서비스 등 AI 워크로드 연동 요소가 명세에 들어왔다(상세는 Docker 문서·신기술 노트).\n- 쿠버네티스(다음 계층): compose config로 정규화한 모델을 Kompose 등으로 매니페스트 초안으로 변환하되, healthcheck → readiness/liveness, depends_on → init 컨테이너·재시도로 의미를 다시 설계해야 한다.\n\n> 기술사 포인트: \"프로젝트 = 이름 접두어로 묶인 네트워크·볼륨·컨테이너 집합\"을 정의하고, 서비스 DNS(127.0.0.11)·depends_on 조건·병합/보간 규칙을 구조도와 표로 보인 뒤 compose config를 \"검증 가능한 단일 진실\"로 제시하면 깊이가 드러난다.",
 "sum": "Compose는 Compose Specification에 따라 서비스·네트워크·볼륨을 프로젝트 단위로 선언·관리하는 단일 호스트 도구다(v1 파이썬 → v2 Go 플러그인 → v5 SDK·Bake 위임). 프로젝트 기본 네트워크의 내장 DNS로 서비스 이름 통신, depends_on 조건과 up --wait로 준비 순서를 보장하고, 다중 파일 병합·보간·profiles의 결과는 compose config로 정규화해 검증한다.",
 "essay": {
  "q": "Docker Compose에 대하여 가. Compose 명세와 프로젝트 모델(이름·네트워크·서비스 DNS) 나. 서비스 의존성 제어(depends_on 조건, healthcheck, --wait) 다. 다중 파일 병합·변수 보간·profiles를 활용한 환경별 구성 관리 방안을 설명하시오.",
  "intro": "여러 컨테이너로 이루어진 애플리케이션을 명령 나열이 아닌 선언형 모델로 재현하려는 요구가 Compose Specification이라는 표준 모델로 정리되었다.",
  "body": [
   "Compose 명세의 최상위 요소, v1→v2→v5 변화, 프로젝트 이름 우선순위와 리소스 이름 규칙",
   "프로젝트 기본 네트워크와 내장 DNS(127.0.0.11)에 의한 서비스 이름 해석",
   "depends_on 세 조건(service_started·service_healthy·service_completed_successfully)과 up --wait, 한계",
   "다중 파일 병합 규칙·include·extends, 보간 우선순위와 .env, profiles, compose config 정규화"
  ],
  "concl": "Compose 파일을 compose config 결과 기준으로 리뷰·CI 검증하고, 쿠버네티스 이관 시 healthcheck·depends_on의 의미를 프로브·재시도로 재설계하는 것이 바람직하다.",
  "kw": [
   "Compose Specification",
   "프로젝트 이름",
   "내장 DNS",
   "depends_on",
   "service_healthy",
   "service_completed_successfully",
   "병합",
   "보간",
   "profiles"
  ]
 },
 "rel": [
  "im-dev-workflow",
  "op-network-model",
  "op-health-restart"
 ]
}
);
