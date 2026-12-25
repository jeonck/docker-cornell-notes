/* Docker 코넬 노트 데이터 (ct3) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "ct-oci-image-spec",
 "s": "ct",
 "area": "OCI 표준·런타임",
 "title": "OCI 이미지 명세",
 "kw": [
  "OCI image-spec",
  "image index",
  "image manifest",
  "image config",
  "디스크립터(descriptor)",
  "diffID",
  "OCI image layout",
  "artifactType·subject"
 ],
 "cues": [
  [
   "OCI 3대 명세는 무엇이고 각각 무엇을 표준화하는가?",
   "① image-spec: 이미지의 형식(index·manifest·config·layer, 미디어 타입, 다이제스트) ② runtime-spec: 파일시스템 번들(config.json+rootfs)과 컨테이너 생명주기·연산 ③ distribution-spec: 레지스트리 HTTP API(/v2/ 매니페스트·블롭·레퍼러). 2015년 Linux Foundation 산하에서 Docker·CoreOS 등이 설립했고, 이미지 형식은 Docker Image Manifest V2 Schema 2를 바탕으로 했다."
  ],
  [
   "OCI 이미지를 이루는 네 가지 객체와 그 참조 관계를 설명하라.",
   "image index(플랫폼별 매니페스트 목록, platform 필드) → image manifest(config 1개 + layers 배열의 디스크립터) → image config(architecture·os·실행 기본값 Cmd/Env, rootfs.diff_ids, history) + layer(tar 변경분, 보통 gzip/zstd 압축). 모든 참조는 mediaType·digest·size를 담은 디스크립터로 이뤄진다."
  ],
  [
   "콘텐츠 주소 지정(content addressing)이란 무엇이고 어떤 보안·운영 이점이 있는가?",
   "블롭을 이름이 아니라 내용의 해시(sha256:...)로 식별한다. ① 받은 내용을 다시 해시해 무결성 검증 ② 같은 내용은 한 번만 저장·전송(레이어 공유·중복 제거) ③ 하위 객체 다이제스트가 상위 객체 안에 들어가므로 레이어 하나만 바뀌어도 config→manifest→index 다이제스트가 연쇄적으로 바뀌는 머클 DAG가 되어, 다이제스트 고정(@sha256)이 곧 전체 내용 고정이 된다."
  ],
  [
   "diffID와 레이어 다이제스트는 어떻게 다른가?",
   "레이어 다이제스트는 매니페스트의 layers[].digest로, 레지스트리에 저장·전송되는 압축 블롭(tar+gzip 등)의 sha256이다. diffID는 config의 rootfs.diff_ids로, 압축을 푼 tar의 sha256이다. 압축 방식(gzip→zstd)이나 압축 수준이 바뀌면 레이어 다이제스트는 바뀌어도 diffID는 같다. 런타임 스냅숏 식별(ChainID)은 diffID 기반이다."
  ],
  [
   "OCI image layout과 docker save 출력의 관계는?",
   "OCI image layout은 oci-layout(imageLayoutVersion 1.0.0)·index.json·blobs/<알고리즘>/<해시> 구조의 디렉터리(또는 tar) 형식이다. Docker Engine 25.0부터 docker image save 출력이 OCI 규격을 따르며, 하위 호환을 위해 Docker 전용 manifest.json도 함께 넣는다. containerd 이미지 저장소에서는 레지스트리에서 받은 중첩 인덱스까지 그대로 보존된다."
  ],
  [
   "OCI image-spec 1.1(2024)에서 추가된 artifactType·subject·빈 디스크립터의 쓰임은?",
   "이미지 매니페스트를 그대로 재사용해 이미지 아닌 아티팩트(SBOM·서명·출처 증명)를 담기 위한 필드다. artifactType은 아티팩트 종류, subject는 이 아티팩트가 가리키는 대상 매니페스트, 빈 디스크립터(application/vnd.oci.empty.v1+json, 내용 \"{}\")는 config가 필요 없을 때의 자리표시자다. distribution-spec 1.1의 referrers API(GET /v2/<name>/referrers/<digest>)가 subject로 역조회한다."
  ]
 ],
 "notes": "## 1. 개념과 표준화 경과\n- OCI(Open Container Initiative): 2015년 6월 Linux Foundation 산하 설립. Docker가 이미지 형식과 runc를 기증해 \"누가 빌드하든 누가 실행하든\" 호환되는 기반을 만들었다.\n- 이미지 명세는 Docker Image Manifest V2 Schema 2를 바탕으로 하며, 이미지를 **불변·콘텐츠 주소 지정 객체들의 DAG**로 정의한다.\n\n| 명세 | 최신판(공식 릴리스 공지) | 이 주제와의 관계 |\n|---|---|---|\n| image-spec | v1.1.1 (2025-04), v1.1.0 (2024-02) | 이미지 형식 자체 |\n| runtime-spec | v1.3.0 (2025-11) | 이미지 config → config.json 변환 대상 |\n| distribution-spec | v1.1.1 (2025-03) | 매니페스트·블롭 전송 API(상세는 im-registry) |\n\n## 2. 구성과 원리\n~~~text\nindex.json (OCI layout 진입점)\n └─ image index  application/vnd.oci.image.index.v1+json   (platform별 목록)\n     ├─ manifest (linux/amd64)  ...image.manifest.v1+json\n     │    ├─ config  ...image.config.v1+json  → rootfs.diff_ids, Cmd, Env\n     │    └─ layers  ...image.layer.v1.tar+gzip (또는 +zstd)\n     └─ manifest (linux/arm64) ...\n~~~\n\n| 객체 | 핵심 필드 | 다이제스트가 바뀌는 조건 |\n|---|---|---|\n| 디스크립터 | mediaType, digest, size, (platform, annotations, data) | 가리키는 내용이 바뀔 때 |\n| index | manifests[].platform(os·architecture·variant) | 어느 플랫폼이든 매니페스트가 바뀔 때 |\n| manifest | config, layers[], (artifactType, subject) | config나 레이어 하나라도 바뀔 때 |\n| config | architecture, os, config.Cmd·Env·User, rootfs.diff_ids, history | 실행 기본값·diffID 변경 |\n| layer | tar 변경분(whiteout 포함) | 파일 내용·메타데이터·압축 방식 변경 |\n\n- **diffID vs 레이어 다이제스트**: 매니페스트의 layers[].digest는 압축 블롭, config의 diff_ids는 압축 해제 tar의 sha256. ChainID(부모 ChainID와 diffID를 이어 해시)로 스냅숏을 식별해 같은 레이어 스택을 공유한다.\n- **머클 DAG**: 하위 다이제스트가 상위 문서 안에 들어가므로 최상위 다이제스트 하나가 전체 내용을 고정한다.\n\n## 3. 실행: docker save를 풀어 다이제스트를 직접 검증하고, 손으로 이미지 만들기\nDocker Engine 25.0부터 docker image save 출력은 OCI image layout이다(호환용 manifest.json 포함).\n\n~~~python\n# file: oci.py\nimport gzip, hashlib, io, json, os, tarfile\nH = lambda b: 'sha256:' + hashlib.sha256(b).hexdigest()\nB = 'src/blobs/sha256/'\nblob = lambda d: open(B + d[7:], 'rb').read()\nassert all(H(open(B + f, 'rb').read())[7:] == f for f in os.listdir(B))  # 파일명 = 내용 해시\nidx = json.loads(blob(json.load(open('src/index.json'))['manifests'][0]['digest']))\nd = next(m for m in idx['manifests'] if m.get('platform', {}).get('architecture') == 'amd64')\nman = json.loads(blob(d['digest'])); cfg = json.loads(blob(man['config']['digest']))\nlay = man['layers'][0]\ndiff = H(gzip.decompress(blob(lay['digest'])))\nprint('diffID == config.rootfs.diff_ids[0]:', diff == cfg['rootfs']['diff_ids'][0])\nprint('레이어 다이제스트(압축) != diffID(비압축):', lay['digest'] != diff)\nos.makedirs('img/blobs/sha256')\ndef put(b):\n    open('img/blobs/sha256/' + H(b)[7:], 'wb').write(b); return {'digest': H(b), 'size': len(b)}\nput(blob(lay['digest']))                       # busybox 레이어는 그대로 재사용\ntb = io.BytesIO(); data = b'hello from a hand-made OCI image\\n'\nwith tarfile.open(fileobj=tb, mode='w', format=tarfile.PAX_FORMAT) as t:\n    ti = tarfile.TarInfo('hello.txt'); ti.size, ti.mtime, ti.mode = len(data), 0, 0o644\n    t.addfile(ti, io.BytesIO(data))\nmine = tb.getvalue(); L = 'application/vnd.oci.image.layer.v1.tar+gzip'\nc = {'architecture': 'amd64', 'os': 'linux', 'config': {'Cmd': ['cat', '/hello.txt']},\n     'rootfs': {'type': 'layers', 'diff_ids': [diff, H(mine)]}}\nm = {'schemaVersion': 2, 'mediaType': 'application/vnd.oci.image.manifest.v1+json',\n     'config': {'mediaType': 'application/vnd.oci.image.config.v1+json', **put(json.dumps(c).encode())},\n     'layers': [{'mediaType': L, 'digest': lay['digest'], 'size': lay['size']},\n                {'mediaType': L, **put(gzip.compress(mine, mtime=0))}]}\nmd = put(json.dumps(m).encode())\nname = 'docker.io/library/' + os.environ['TID'] + '-hand:1'\njson.dump({'schemaVersion': 2, 'manifests': [{'mediaType': m['mediaType'], **md,\n           'annotations': {'io.containerd.image.name': name}}]}, open('img/index.json', 'w'))\njson.dump({'imageLayoutVersion': '1.0.0'}, open('img/oci-layout', 'w'))\nopen('expect.txt', 'w').write(json.dumps(c['rootfs']['diff_ids'], separators=(',', ':')) + '\\n' + md['digest'])\n~~~\n\n~~~sh\ndocker pull -q busybox:latest >/dev/null\nmkdir src && docker save busybox:latest | tar x -C src\ncat src/oci-layout; echo                       # → {\"imageLayoutVersion\":\"1.0.0\"}\npython3 -I oci.py\n# → diffID == config.rootfs.diff_ids[0]: True\n# → 레이어 다이제스트(압축) != diffID(비압축): True\ntar -C img -cf hand.tar . && docker load -q -i hand.tar >/dev/null\ndocker run --rm $TID-hand:1                    # → hello from a hand-made OCI image\n[ \"$(docker image inspect -f '{{json .RootFS.Layers}}' $TID-hand:1)\" = \"$(sed -n 1p expect.txt)\" ] && echo \"RootFS.Layers = 내가 계산한 diff_ids\"\n[ \"$(docker image inspect -f '{{.Id}}' $TID-hand:1)\" = \"$(sed -n 2p expect.txt)\" ] && echo \"이미지 ID = 매니페스트 다이제스트(containerd 저장소)\"\ndocker rmi -f $TID-hand:1 >/dev/null\n~~~\nDockerfile 없이 JSON 세 개와 tar 하나로 실행 가능한 이미지가 된다는 것이 명세의 본질이다.\n\n## 4. 멀티플랫폼 인덱스와 1.1 아티팩트 필드\n~~~dockerfile\n# file: Dockerfile\nFROM scratch\nCOPY hello.txt /\n~~~\n\n~~~sh\necho hello > hello.txt\ndocker buildx build -q --platform linux/amd64,linux/arm64 -o type=oci,dest=out.tar . >/dev/null\nmkdir o && tar xf out.tar -C o\nI=o/blobs/sha256/$(jq -r '.manifests[0].digest' o/index.json | cut -d: -f2)\njq -r '.manifests[] | \"\\(.platform.os)/\\(.platform.architecture)\"' $I | paste -sd' '\n# → linux/amd64 linux/arm64 unknown/unknown unknown/unknown\nm() { jq -r --arg a $1 '.manifests[] | select(.platform.architecture==$a) | .digest' $I | head -1 | cut -d: -f2; }\nA=o/blobs/sha256/$(m amd64); R=o/blobs/sha256/$(m arm64); T=o/blobs/sha256/$(m unknown)\n[ \"$(jq -r '.layers[0].digest' $A)\" = \"$(jq -r '.layers[0].digest' $R)\" ] && echo \"두 플랫폼이 같은 레이어 블롭 공유\"\n[ \"$(jq -r .config.digest $A)\" != \"$(jq -r .config.digest $R)\" ] && echo \"config(architecture)가 달라 매니페스트도 다름\"\njq -r '.artifactType, .config.mediaType, .config.data' $T\n# → application/vnd.docker.attestation.manifest.v1+json\n# → application/vnd.oci.empty.v1+json\n# → e30=\n[ \"$(jq -r .config.digest $T)\" = \"sha256:$(printf '{}' | sha256sum | cut -d' ' -f1)\" ] && echo \"빈 디스크립터 = sha256('{}')\"\njq -e --arg s \"sha256:$(m amd64)\" --arg t \"sha256:$(m arm64)\" '.subject.digest == $s or .subject.digest == $t' $T >/dev/null && echo \"subject가 이미지 매니페스트를 가리킴\"\n~~~\n- unknown/unknown 항목은 BuildKit이 기본으로 붙이는 출처 증명(SLSA provenance) 매니페스트다. 상세는 im-oci-artifacts·op-supply-chain 노트.\n\n## 5. Docker 형식과의 관계\n| 구분 | Docker V2 Schema 2 | OCI |\n|---|---|---|\n| 목록 | ...distribution.manifest.list.v2+json | ...oci.image.index.v1+json |\n| 매니페스트 | ...distribution.manifest.v2+json | ...oci.image.manifest.v1+json |\n| 레이어 | ...image.rootfs.diff.tar.gzip | ...image.layer.v1.tar+gzip / +zstd |\n| 아티팩트 연결 | 없음 | artifactType, subject, referrers API(1.1) |\n\n## 6. 실무 연결·최신 동향\n- 쿠버네티스는 이미지 형식을 모른다: kubelet→CRI→containerd가 같은 OCI 이미지를 받아 runtime-spec으로 바꿀 뿐이다(ct-oci-runtime-spec).\n- 운영 원칙: 태그 대신 @sha256 고정, 인덱스 다이제스트로 고정하면 모든 플랫폼이 함께 고정된다.\n- 1.1에서 zstd 레이어 미디어 타입, 디스크립터 data 필드, 비배포(non-distributable) 레이어 생성 비권장, referrers API가 들어왔다.\n- 장애 지점: 플랫폼 누락 인덱스(exec format error), 레이어 압축 차이로 다이제스트가 달라져 \"같은 이미지인데 다이제스트가 다름\" 오해.\n\n> 기술사 포인트: \"이미지 = index→manifest→config·layer의 콘텐츠 주소 지정 머클 DAG\"를 구조도로 그리고, diffID와 레이어 다이제스트 차이, 1.1의 artifactType·subject·referrers를 공급망 보안(서명·SBOM 연결)과 묶어 견해로 마무리한다.",
 "sum": "OCI 이미지는 index→manifest→config·layer로 이어지는 디스크립터(mediaType·digest·size) 그래프이며, 모든 블롭을 sha256으로 주소 지정해 무결성·중복 제거·불변성을 얻는다. 레이어 다이제스트는 압축 블롭, diffID는 비압축 tar의 해시이고, image-spec 1.1(2024)은 artifactType·subject·빈 디스크립터로 SBOM·서명 같은 아티팩트를 이미지에 연결한다.",
 "essay": {
  "q": "OCI(Open Container Initiative) 이미지 명세에 대하여 가. 이미지 구성 요소(index·manifest·config·layer)와 참조 구조 나. 콘텐츠 주소 지정과 diffID·레이어 다이제스트의 차이 다. image-spec 1.1의 아티팩트 지원과 공급망 보안 측면의 의의를 설명하시오.",
  "intro": "벤더 중립 이미지 형식이 \"한 번 빌드해 어디서나 실행\"을 가능하게 한 기반이며, 이미지는 불변 객체의 콘텐츠 주소 지정 DAG다.",
  "body": [
   "구조도: index(platform) → manifest → config(rootfs.diff_ids, Cmd) + layers, 디스크립터 3요소(mediaType·digest·size)",
   "콘텐츠 주소 지정: sha256 검증·중복 제거·머클 DAG에 의한 다이제스트 고정, diffID(비압축)와 레이어 다이제스트(압축)·ChainID",
   "OCI image layout(oci-layout·index.json·blobs)과 docker save(Engine 25+), Docker V2 Schema 2 미디어 타입 대응표",
   "image-spec·distribution-spec 1.1: artifactType·subject·빈 디스크립터·referrers API·zstd — SBOM·서명·출처 증명을 이미지에 연결"
  ],
  "concl": "다이제스트 고정과 referrers 기반 서명·SBOM 검증을 배포 게이트에 넣어, 이미지 명세를 공급망 신뢰의 단위로 삼아야 한다.",
  "kw": [
   "image index",
   "manifest",
   "config",
   "descriptor",
   "sha256 다이제스트",
   "diffID",
   "OCI image layout",
   "artifactType",
   "subject"
  ]
 },
 "rel": [
  "ct-oci-runtime-spec",
  "im-registry",
  "im-oci-artifacts"
 ]
},
{
 "id": "ct-oci-runtime-spec",
 "s": "ct",
 "area": "OCI 표준·런타임",
 "title": "OCI 런타임 명세와 runc",
 "kw": [
  "OCI runtime-spec",
  "filesystem bundle",
  "config.json",
  "생명주기(create·start·kill·delete)",
  "hooks",
  "runc init",
  "nsexec",
  "libcontainer"
 ],
 "cues": [
  [
   "OCI 런타임 명세가 정의하는 세 가지는 무엇인가?",
   "① 파일시스템 번들: config.json + 루트 파일시스템(root.path) 디렉터리 ② 설정 형식: process·root·mounts·hooks와 플랫폼별 linux(namespaces·resources·seccomp·maskedPaths 등) 필드 ③ 런타임 동작: 상태(creating·created·running·stopped)와 연산(state·create·start·kill·delete). 이미지 명세의 config를 실행 가능한 config.json으로 바꾸는 것은 상위 런타임(containerd·dockerd)의 몫이다."
  ],
  [
   "config.json의 주요 필드와 각각이 대응하는 커널 기능을 말하라.",
   "process(args·env·cwd·user·capabilities·rlimits·noNewPrivileges) → execve·capset·setrlimit·prctl(PR_SET_NO_NEW_PRIVS), root → pivot_root, mounts → mount(2), linux.namespaces → clone/unshare/setns, linux.resources → cgroup 파일, linux.seccomp → seccomp BPF, maskedPaths·readonlyPaths → /proc 일부를 가리거나 읽기 전용 바인드 마운트."
  ],
  [
   "create와 start를 분리한 이유와 runc의 구현 방식은?",
   "create는 네임스페이스·마운트·cgroup 등 환경을 모두 만들고 사용자 프로세스 실행 직전에서 멈춘 created 상태를 만든다. 그 사이 상위 런타임이 네트워크 설정 같은 준비를 하고 start로 사용자 프로그램을 실행한다. runc는 runc init이 상태 디렉터리의 exec.fifo에 막혀 기다리다가 runc start가 fifo를 열면 execve로 사용자 프로세스가 된다."
  ],
  [
   "OCI 훅의 종류와 실행되는 네임스페이스를 설명하라.",
   "createRuntime(create 중, 런타임 네임스페이스), createContainer(create 중, 컨테이너 네임스페이스에서 실행·경로는 런타임 네임스페이스 기준), startContainer(start 시 사용자 프로세스 직전, 컨테이너 네임스페이스), poststart(start 후), poststop(delete 시). prestart는 폐기(deprecated) 예정이며 createRuntime 등으로 대체한다. 훅은 표준 입력으로 상태 JSON(ociVersion·id·status·pid·bundle)을 받는다."
  ],
  [
   "runc init과 nsexec가 필요한 이유는?",
   "Go 런타임은 시작 즉시 여러 스레드를 만들므로 setns(CLONE_NEWUSER·마운트 네임스페이스)처럼 단일 스레드에서만 되는 조작을 Go 코드로 하기 어렵다. 그래서 runc는 자기 자신을 runc init으로 다시 실행하고, Go 런타임이 뜨기 전 C 생성자(nsexec)가 clone·setns·UID 매핑을 처리한 뒤 libcontainer의 Go 코드가 마운트·pivot_root·capability·seccomp를 적용하고 execve한다."
  ],
  [
   "runc 관련 대표 취약점 세 사례와 교훈은?",
   "① CVE-2019-5736: 컨테이너가 /proc/self/exe로 호스트 runc 바이너리를 덮어씀 → runc가 memfd 복제본으로 실행하도록 수정 ② CVE-2024-21626(1.1.12에서 수정): 내부 파일 디스크립터 누수로 process.cwd를 /proc/self/fd/N에 두면 호스트 파일시스템 접근 ③ 2025년 11월 CVE-2025-31133·52565·52881(1.2.8·1.3.3·1.4.0-rc.3에서 수정): maskedPaths·/dev/console 마운트·procfs 쓰기를 심볼릭 링크로 우회. 교훈: 런타임은 커널과 맞닿은 신뢰 경계라 신속한 패치와 다층 방어(seccomp·LSM·user 네임스페이스)가 필요하다."
  ]
 ],
 "notes": "## 1. 개념\n- OCI runtime-spec은 \"번들을 받아 격리된 프로세스로 실행하는 방법\"을 정한다. 최신판 v1.3.0(2025-11)은 linux.netDevices(호스트 네트워크 장치를 컨테이너 넷 네임스페이스로 이동), linux.memoryPolicy(NUMA), linux.intelRdt.schemata, freebsd 객체(jail 기반), vm.hwConfig를 추가했다.\n- 이 환경 runc 1.5.3은 runc --version에 spec: 1.3.0을, runc features에 ociVersionMax 1.3.0을 보고한다.\n\n## 2. config.json 주요 필드\n| 필드 | 의미 | 커널·구현 |\n|---|---|---|\n| process.args·env·cwd·user | 실행할 프로그램과 신원 | execve, setuid/setgid |\n| process.capabilities | bounding·effective·permitted 등 5개 집합 | capset, prctl |\n| process.noNewPrivileges | setuid 권한 상승 차단 | PR_SET_NO_NEW_PRIVS |\n| root.path·readonly | 루트 파일시스템 | pivot_root, 읽기 전용 재마운트 |\n| mounts | /proc·/dev·/sys 등 | mount(2) |\n| linux.namespaces | 새로 만들거나 path로 합류 | clone, unshare, setns |\n| linux.resources | 메모리·CPU·pids·devices | cgroup v1/v2 파일 |\n| linux.seccomp | 시스템 콜 필터 | seccomp BPF |\n| linux.maskedPaths·readonlyPaths | /proc/kcore 등 가림 | /dev/null 바인드, ro 바인드 |\n| hooks | 생명주기 훅 | 런타임이 실행 |\n\n## 3. 상태와 생명주기\n~~~text\ncreate ─▶ [creating] ─▶ [created] ─ start ─▶ [running] ─ 종료/kill ─▶ [stopped] ─ delete ─▶ (없음)\n          createRuntime            startContainer               poststop\n          createContainer          poststart\n~~~\n\n| 훅 | 시점 | 실행 네임스페이스 |\n|---|---|---|\n| prestart | create 중(폐기 예정) | 런타임 |\n| createRuntime | 네임스페이스 생성 후, pivot_root 전 | 런타임 |\n| createContainer | createRuntime 뒤 | 컨테이너 |\n| startContainer | 사용자 프로세스 실행 직전 | 컨테이너 |\n| poststart | start 후 | 런타임 |\n| poststop | delete 중 | 런타임 |\n\n### 실행: runc로 번들을 직접 돌리며 상태와 훅을 관찰\n~~~sh\n# file: hook.sh\n# 훅은 표준 입력으로 상태(state) JSON을 받는다\njq -r --arg h \"$1\" '\"\\($h): \\(.status)\"' >> \"$(dirname \"$0\")/hooks.log\"\n~~~\n\n~~~sh\ndocker pull -q busybox >/dev/null\ndocker create --name $TID-rootfs busybox >/dev/null\nmkdir rootfs && docker export $TID-rootfs | tar x -C rootfs 2>/dev/null\nrunc spec                                      # 기본 config.json 생성\njq -c '[.ociVersion, .root, [.linux.namespaces[].type]]' config.json\n# → [\"1.3.0\",{\"path\":\"rootfs\",\"readonly\":true},[\"pid\",\"network\",\"ipc\",\"uts\",\"mount\"]]\njq -r '.process.capabilities.bounding | join(\",\")' config.json   # → CAP_AUDIT_WRITE,CAP_KILL,CAP_NET_BIND_SERVICE\nh() { jq -n --arg p \"$PWD/hook.sh\" --arg n $1 '{path:\"/bin/sh\", args:[\"sh\",$p,$n]}'; }\njq --argjson a \"$(h createRuntime)\" --argjson b \"$(h poststart)\" --argjson c \"$(h poststop)\" \\\n  '.process.terminal=false | .hostname=\"oci-demo\" | .process.args=[\"sh\",\"-c\",\"echo pid=$$ host=$(hostname); sleep 60\"]\n   | .hooks={createRuntime:[$a], poststart:[$b], poststop:[$c]}' config.json > c.json && mv c.json config.json\nR=\"runc --root $PWD/state\"; C=$TID-c\ntrap \"$R delete -f $C 2>/dev/null || true\" EXIT\n$R create $C </dev/null >out.txt 2>&1\n$R state $C | jq -r .status                    # → created\n$R start $C\n$R state $C | jq -r .status                    # → running\nfor i in $(seq 50); do grep -q pid= out.txt && break; sleep 0.1; done\ncat out.txt                                    # → pid=1 host=oci-demo\n$R kill $C KILL\nfor i in $(seq 50); do [ \"$($R state $C | jq -r .status)\" = stopped ] && break; sleep 0.1; done\n$R state $C | jq -r .status                    # → stopped\n$R delete $C\ncat hooks.log\n# → createRuntime: creating\n# → poststart: created\n# → poststop: stopped\n~~~\n- runc는 poststart 훅에 상태를 created로 넘긴다(구현 관찰값). 훅은 런타임 네임스페이스의 /bin/sh로 돌았으므로 호스트 경로에 기록할 수 있다.\n\n## 4. runc 내부 구조\n~~~text\nrunc create ─▶ libcontainer ─▶ /proc/self/exe init (runc init 재실행)\n                                 ├─ nsexec(C, Go 런타임 이전): clone·setns·uid_map\n                                 └─ Go: mounts → pivot_root → caps → seccomp → exec.fifo 대기\nrunc start  ─▶ exec.fifo 열기 ─▶ runc init이 execve(사용자 프로그램)  → runc 프로세스는 종료\n~~~\n- 실행 후 runc는 상주하지 않고, 부모는 containerd-shim(서브리퍼)이 된다(ct-runtimes·ct-containerd).\n- 보안 이력: CVE-2019-5736(호스트 runc 덮어쓰기 → memfd 복제 실행), CVE-2024-21626(fd 누수 + process.cwd, 1.1.12 수정), 2025-11 CVE-2025-31133·52565·52881(maskedPaths·/dev/console·procfs 쓰기 우회, 1.2.8·1.3.3·1.4.0-rc.3 수정).\n\n### 실행: Docker가 만든 config.json 엿보기(기본 vs --privileged)\n~~~sh\nB=/var/run/docker/containerd/daemon/io.containerd.runtime.v2.task/moby\nshow() {\n  id=$(docker run -d --name $TID-$1 \"${@:2}\" busybox sleep 60)\n  jq -c '[(.process.capabilities.bounding|length), (.linux.seccomp.defaultAction // \"none\"),\n          (.linux.maskedPaths // [] | length), ([.linux.namespaces[].type] | sort | join(\",\"))]' $B/$id/config.json\n  docker rm -f $TID-$1 >/dev/null\n}\nshow def                    # → [14,\"SCMP_ACT_ERRNO\",12,\"ipc,mount,network,pid,time,uts\"]\nshow priv --privileged      # → [40,\"none\",0,\"ipc,mount,network,pid,time,uts\"]\nshow drop --cap-drop ALL    # → [0,\"SCMP_ACT_ERRNO\",12,\"ipc,mount,network,pid,time,uts\"]\n~~~\n- 기본 14개 capability, seccomp 기본 동작 ERRNO(허용 목록 방식), /proc 12곳 마스킹. --privileged는 dockerd가 가진 경계 집합 전부(일반 호스트 41개, 이 샌드박스 호스트는 경계 집합에 CAP_SYS_RESOURCE가 없어 40개)·seccomp 없음·마스킹 없음. 이 호스트는 cgroup v1이라 기본 cgroupns가 host여서 cgroup 네임스페이스가 없고, Docker 29.5부터 지원 커널에서 private time 네임스페이스가 기본이다.\n\n## 5. 실무 연결·최신 동향\n- 쿠버네티스: Pod의 securityContext·resources가 CRI를 거쳐 결국 이 config.json 필드가 된다. 장애 분석 시 번들의 config.json이 \"최종 진실\"이다.\n- runtime-spec 1.3의 netDevices는 SR-IOV·DPU 장치를 선언적으로 넘기는 길을 열었고, vm.hwConfig는 Kata 같은 VM형 런타임을 명세 안으로 끌어들였다.\n- 운영: runc는 호스트 커널과 맞닿은 신뢰 경계이므로 Docker·containerd 정적 바이너리 갱신 주기에 맞춰 runc 버전을 추적한다.\n\n> 기술사 포인트: 번들(config.json+rootfs) → 상태 전이도(creating·created·running·stopped) → 훅 표 → runc 내부(runc init·nsexec·exec.fifo) 순으로 쓰고, CVE 사례로 \"런타임이 곧 격리 경계\"라는 견해를 붙인다.",
 "sum": "OCI 런타임 명세는 config.json+rootfs로 된 번들, 상태(creating·created·running·stopped)와 연산(create·start·kill·delete), 훅을 정의한다. runc는 runc init 재실행과 nsexec(C)로 네임스페이스를 만들고 exec.fifo로 create와 start를 분리하며, 실행 후 종료해 shim에게 부모 역할을 넘긴다.",
 "essay": {
  "q": "OCI 런타임 명세와 runc에 대하여 가. 파일시스템 번들과 config.json 주요 필드 나. 컨테이너 상태 전이와 생명주기 훅 다. runc의 내부 동작과 보안 취약 사례 및 대응을 설명하시오.",
  "intro": "이미지가 \"무엇을\" 실행할지라면 런타임 명세는 \"어떻게 격리해\" 실행할지를 커널 기능 단위로 표준화한 것이다.",
  "body": [
   "번들 = config.json + rootfs, process·root·mounts·linux(namespaces·resources·seccomp·maskedPaths) 필드와 커널 기능 대응표",
   "상태 전이도(creating→created→running→stopped)와 create/start 분리 이유, 훅 6종과 실행 네임스페이스(prestart 폐기)",
   "runc 구조: libcontainer, runc init 재실행, nsexec(Go 런타임 이전 setns), pivot_root·capability·seccomp 적용, exec.fifo, shim으로 부모 이양",
   "취약 사례: CVE-2019-5736, CVE-2024-21626, 2025-11 maskedPaths 우회 3건 → 패치·user 네임스페이스·seccomp·LSM 다층 방어"
  ],
  "concl": "config.json을 보안 정책의 최종 산출물로 보고 정책-as-code로 검증하며, 런타임 패치를 커널 패치와 같은 등급으로 관리해야 한다.",
  "kw": [
   "filesystem bundle",
   "config.json",
   "created",
   "createRuntime",
   "poststop",
   "runc init",
   "nsexec",
   "exec.fifo",
   "CVE-2024-21626"
  ]
 },
 "rel": [
  "ct-oci-image-spec",
  "ct-runtimes",
  "op-kernel-security"
 ]
},
{
 "id": "ct-runtimes",
 "s": "ct",
 "area": "OCI 표준·런타임",
 "title": "저수준 런타임 비교: runc·crun·youki와 샌드박스 런타임",
 "kw": [
  "고수준 런타임",
  "저수준 런타임",
  "crun",
  "youki",
  "gVisor(runsc)",
  "Kata Containers",
  "containerd shim v2",
  "--runtime"
 ],
 "cues": [
  [
   "고수준 런타임과 저수준 런타임을 구분하라.",
   "고수준(containerd·CRI-O·dockerd): 이미지 풀·저장(스냅숏), 네트워크·볼륨 준비, 번들(config.json) 생성, 컨테이너 수명 관리와 API(CRI) 제공. 저수준(runc·crun·youki·runsc·kata 런타임): 번들 하나를 받아 커널 기능으로 실제 격리 프로세스를 만드는 OCI runtime-spec 구현. 둘 사이를 containerd shim v2가 잇는다."
  ],
  [
   "runc·crun·youki의 공통점과 차이는?",
   "셋 다 OCI runtime-spec을 구현한 네이티브(커널 공유) 런타임으로 격리 강도는 같다. runc는 Go(OCI 기증 참조 구현, Docker·containerd 기본), crun은 C로 작성되어 바이너리가 작고 시작이 빠르며 containers 조직(Podman 생태계)이 개발, youki는 Rust로 메모리 안전성을 내세우며 2024년 10월 CNCF Sandbox가 되었다. 차이는 언어·자원 사용·부가 기능(Wasm 핸들러 등)이다."
  ],
  [
   "gVisor의 격리 원리와 트레이드오프는?",
   "애플리케이션의 시스템 콜을 호스트 커널이 아닌 사용자 공간 커널 Sentry가 처리한다. 가로채는 방식(platform)은 systrap(seccomp SECCOMP_RET_TRAP, 2023년 중반부터 기본)·KVM 등이 있다. 호스트 커널 공격 면이 크게 줄지만 시스템 콜·I/O가 많은 워크로드는 오버헤드가 있고, 일부 시스템 콜·커널 기능은 호환되지 않는다. OCI 런타임 이름은 runsc, containerd shim은 io.containerd.runsc.v1이다."
  ],
  [
   "Kata Containers의 격리 원리와 트레이드오프는?",
   "컨테이너(또는 파드)마다 경량 VM을 띄우고 그 안의 게스트 커널에서 컨테이너를 실행한다. 하이퍼바이저로 QEMU·Cloud Hypervisor·Firecracker·Dragonball·StratoVirt를 지원한다. 하드웨어 가상화 경계로 격리가 가장 강하지만 VM 부팅·메모리 오버헤드가 있고, 중첩 가상화가 필요한 클라우드 VM에서는 제약이 생긴다. shim 이름은 io.containerd.kata.v2."
  ],
  [
   "Docker에서 다른 런타임을 쓰는 두 가지 방법은?",
   "① containerd shim 방식: containerd-shim-<이름>-<버전> 바이너리를 PATH에 두고 docker run --runtime io.containerd.kata.v2처럼 정규화된 이름을 지정 ② runc 대체형(youki 등): daemon.json의 runtimes에 {\"youki\": {\"path\": \"/usr/local/bin/youki\"}}처럼 등록하고 --runtime youki. 옵션이 필요하면 runtimeType과 options를 쓴다. 기본값은 docker info의 Default Runtime(runc)."
  ],
  [
   "쿠버네티스에서 런타임을 워크로드별로 고르는 방법은?",
   "RuntimeClass 객체가 handler 이름(containerd 설정의 런타임 항목, 예: runsc·kata)을 가리키고, Pod spec의 runtimeClassName으로 선택한다. overhead 필드로 VM형 런타임의 추가 자원을 스케줄링에 반영하고, scheduling으로 해당 런타임이 설치된 노드에만 배치한다. 멀티테넌트·비신뢰 코드만 샌드박스 런타임으로 보내는 것이 일반적이다."
  ]
 ],
 "notes": "## 1. 개념: 런타임의 두 계층\n~~~text\ndocker CLI ─▶ dockerd ─▶ containerd ─▶ containerd-shim-runc-v2 ─▶ runc ─▶ 컨테이너 프로세스\n (고수준: 이미지·네트워크·번들 생성)      (shim v2: 컨테이너당 상주)   (저수준: 실행 후 종료)\n~~~\n- 고수준 런타임은 이미지를 받아 OCI 번들을 만들고, 저수준 런타임은 번들을 커널 기능으로 실행한다(ct-oci-runtime-spec).\n- containerd shim v2(ttrpc API)가 둘을 분리해 runc 자리에 runsc·kata를 끼울 수 있다. shim은 컨테이너의 부모(서브리퍼)로 남아 종료 코드를 수거하고, dockerd·containerd를 재시작해도 컨테이너가 살아 있게 한다.\n\n| 구분 | 고수준 런타임 | 저수준 런타임 |\n|---|---|---|\n| 예 | containerd, CRI-O, dockerd | runc, crun, youki, runsc, Kata |\n| 입력 | 이미지 참조·API 요청(CRI) | 번들(config.json + rootfs) |\n| 책임 | 풀·스냅숏·네트워크·볼륨·수명 관리 | 네임스페이스·cgroup·seccomp 적용 후 exec |\n| 상주 | 데몬 | runc 계열은 실행 후 종료(shim이 상주) |\n\n## 2. 구성과 원리: 저수준 런타임 비교\n| 런타임 | 언어·방식 | 격리 경계 | 장점 | 한계 |\n|---|---|---|---|---|\n| runc | Go, 네이티브 | 호스트 커널 공유 | 참조 구현, 호환성 최고 | 커널 취약점에 노출 |\n| crun | C, 네이티브 | 호스트 커널 공유 | 작고 빠른 시작, 적은 메모리 | 생태계는 Podman 쪽 중심 |\n| youki | Rust, 네이티브 | 호스트 커널 공유 | 메모리 안전, CNCF Sandbox(2024-10) | 성숙도 |\n| gVisor(runsc) | Go, 사용자 공간 커널 Sentry | 시스템 콜 재구현 계층 | 커널 공격 면 축소, VM 불필요 | 시스템 콜·I/O 오버헤드, 호환성 |\n| Kata Containers | 경량 VM + 게스트 커널 | 하드웨어 가상화 | 가장 강한 격리, 커널 분리 | 부팅·메모리 오버헤드, 중첩 가상화 |\n| Firecracker | 마이크로VM(VMM) | 하드웨어 가상화 | 서버리스 밀도 | Kata 등을 통해 사용(신기술 노트) |\n\n- gVisor 가로채기 방식: systrap(seccomp SECCOMP_RET_TRAP, 2023년 중반부터 기본), KVM(베어메탈에 유리), ptrace(지원 중단).\n- Kata 하이퍼바이저: QEMU, Cloud Hypervisor, Firecracker, Dragonball, StratoVirt.\n- 성능 차이는 워크로드 의존이 크므로 수치는 자기 환경에서 측정해야 한다(시스템 콜 빈도·I/O 패턴이 결정 요인).\n\n## 3. 실행: 이 엔진의 런타임 구성과 기능 보고\n~~~sh\ndocker info --format '{{.DefaultRuntime}}{{range $k, $v := .Runtimes}} {{$k}}{{end}}'\n# → runc io.containerd.runc.v2 runc\nrunc features | jq -c '[.ociVersionMin, .ociVersionMax, .linux.namespaces, .linux.cgroup.v2, .linux.seccomp.enabled]'\n# → [\"1.0.0\",\"1.3.0\",[\"cgroup\",\"ipc\",\"mount\",\"network\",\"pid\",\"time\",\"user\",\"uts\"],true,true]\nrunc features | jq -r '.hooks | join(\",\")'     # → prestart,createRuntime,createContainer,startContainer,poststart,poststop\ndocker pull -q busybox >/dev/null\ndocker run --rm --runtime io.containerd.runc.v2 busybox echo \"shim 이름으로 지정해도 실행\"   # → shim 이름으로 지정해도 실행\nif ! docker run --rm --runtime nope busybox true 2>err.txt; then\n  grep -o 'unknown or invalid runtime name: nope' err.txt     # → unknown or invalid runtime name: nope\nfi\n~~~\n- runc features는 runtime-spec의 Features 구조(지원 OCI 버전·네임스페이스·훅·seccomp 동작)를 JSON으로 보고하고, dockerd는 이를 docker info의 Runtimes 상태로 노출한다.\n\n## 4. 실행: shim이 부모이고 runc는 상주하지 않음, 커널은 공유\n~~~sh\ndocker run -d --name $TID-a busybox sleep 60 >/dev/null\ndocker run -d --name $TID-b busybox sleep 60 >/dev/null\npa=$(docker inspect -f '{{.State.Pid}}' $TID-a); pb=$(docker inspect -f '{{.State.Pid}}' $TID-b)\nppa=$(awk '{print $4}' /proc/$pa/stat); ppb=$(awk '{print $4}' /proc/$pb/stat)\nbasename \"$(readlink /proc/$ppa/exe)\"          # → containerd-shim-runc-v2\ntr '\\0' ' ' < /proc/$ppa/cmdline | grep -o -- '-namespace moby'   # → -namespace moby\n[ \"$ppa\" != \"$ppb\" ] && echo \"컨테이너마다 shim 프로세스가 따로 있음\"\n[ \"$(uname -r)\" = \"$(docker exec $TID-a uname -r)\" ] && echo \"컨테이너 안 커널 = 호스트 커널(runc 계열)\"\ndocker rm -f $TID-a $TID-b >/dev/null\n~~~\n- gVisor나 Kata에서는 같은 uname -r이 Sentry가 흉내 내는 커널 또는 게스트 VM 커널을 보고해 호스트와 달라진다. 격리 경계가 커널 밖으로 옮겨졌다는 관찰 지표다.\n\n## 5. Docker·쿠버네티스에서 런타임 바꾸기\n(이 환경에서는 실행하지 않음: 데몬 설정 변경·런타임 설치가 금지되고 runsc·youki 바이너리가 없음)\n~~~json\n{\n  \"runtimes\": {\n    \"youki\":  { \"path\": \"/usr/local/bin/youki\" },\n    \"gvisor\": { \"runtimeType\": \"io.containerd.runsc.v1\",\n                \"options\": { \"TypeUrl\": \"io.containerd.runsc.v1.options\",\n                             \"ConfigPath\": \"/etc/containerd/runsc.toml\" } }\n  }\n}\n~~~\n\n(이 환경에서는 실행하지 않음: 위 런타임이 설치된 호스트용 명령)\n~~~sh-norun\ndocker run --rm --runtime youki busybox true            # runc 대체형: daemon.json에 path 등록\ndocker run --rm --runtime gvisor busybox dmesg          # Sentry가 만든 가짜 커널 로그가 보임\ndocker run --rm --runtime io.containerd.kata.v2 busybox uname -r   # 게스트 VM 커널 버전\n~~~\n- 쿠버네티스(다음 계층): RuntimeClass(handler: runsc 또는 kata) + Pod의 runtimeClassName, overhead로 VM 비용 반영.\n\n## 6. 실무 연결·최신 동향\n- 선택 기준: 신뢰 코드 = runc/crun, 멀티테넌트·비신뢰 코드(CI 러너, 사용자 업로드 코드, AI 에이전트 샌드박스) = gVisor·Kata. 혼합 노드 풀에서 RuntimeClass로 분리한다.\n- runtime-spec 1.3의 vm.hwConfig는 VM형 런타임에 vCPU·메모리를 명세로 전달하는 첫 표준 필드다.\n- 런타임 교체가 지원 여부를 바꾼다: GPU(CDI)·특권 기능·호스트 네트워크·eBPF 관측은 샌드박스 런타임에서 제약될 수 있으므로 기능 매트릭스를 먼저 검증한다.\n- 장애 사례: 런타임 바이너리 버전 불일치(노드마다 다른 runc), 클라우드 VM에서 Kata 중첩 가상화 미지원으로 파드 생성 실패.\n\n> 기술사 포인트: \"고수준-shim-저수준\" 3단 구조도를 먼저 그리고, 격리 경계(커널 공유 → 사용자 공간 커널 → 하드웨어 VM)를 축으로 runc·crun·youki·gVisor·Kata를 비교표로 정리한 뒤, 워크로드 신뢰 수준별 RuntimeClass 혼용을 견해로 제시한다.",
 "sum": "런타임은 이미지·네트워크·번들을 다루는 고수준(containerd·CRI-O)과 번들을 커널 기능으로 실행하는 저수준(runc·crun·youki)으로 나뉘고 shim v2가 둘을 잇는다. 격리 경계를 커널 밖으로 옮기는 샌드박스 런타임으로 사용자 공간 커널 gVisor와 경량 VM Kata가 있으며, Docker는 --runtime·daemon.json, 쿠버네티스는 RuntimeClass로 고른다.",
 "essay": {
  "q": "컨테이너 런타임에 대하여 가. 고수준 런타임과 저수준 런타임의 구분 및 shim의 역할 나. runc·crun·youki와 gVisor·Kata Containers의 격리 방식 비교 다. 워크로드 특성에 따른 런타임 선택 전략을 설명하시오.",
  "intro": "컨테이너 보안과 성능의 상당 부분은 \"어떤 저수준 런타임이 격리 경계를 어디에 두는가\"로 결정된다.",
  "body": [
   "계층 구조도: dockerd/kubelet → containerd(CRI) → shim v2 → 저수준 런타임 → 프로세스, shim의 서브리퍼·데몬 재시작 독립성",
   "네이티브 런타임 비교: runc(Go 참조 구현)·crun(C, 경량)·youki(Rust, CNCF Sandbox) — 같은 커널 공유 격리",
   "샌드박스 런타임: gVisor(Sentry, systrap)·Kata(경량 VM, QEMU·Cloud Hypervisor·Firecracker) 격리 강도·오버헤드·호환성 비교표",
   "적용: Docker --runtime·daemon.json runtimes, 쿠버네티스 RuntimeClass(handler·overhead·scheduling), 기능 제약(GPU·eBPF) 검증"
  ],
  "concl": "모든 워크로드에 한 런타임을 강제하기보다 신뢰 수준별로 RuntimeClass를 나눠 비신뢰 코드만 샌드박스로 보내는 계층형 격리가 비용 대비 효과적이라고 본다.",
  "kw": [
   "고수준 런타임",
   "저수준 런타임",
   "shim v2",
   "runc",
   "crun",
   "youki",
   "gVisor",
   "Kata Containers",
   "RuntimeClass"
  ]
 },
 "rel": [
  "ct-oci-runtime-spec",
  "ct-containerd",
  "ct-wasm"
 ]
}
);
