/* Docker 코넬 노트 데이터 (ct6) — 생성 파일 */
window.TOPICS = window.TOPICS || [];
window.TOPICS.push(
{
 "id": "ct-gpu",
 "s": "ct",
 "area": "가상화·컨테이너 개념",
 "title": "GPU 컨테이너와 CDI",
 "kw": [
  "CDI",
  "NVIDIA Container Toolkit",
  "nvidia-ctk cdi generate",
  "--gpus",
  "DeviceRequests",
  "devices cgroup",
  "CUDA 마이너 버전 호환",
  "libcuda"
 ],
 "cues": [
  [
   "컨테이너가 호스트 GPU를 쓰려면 무엇을 넣어 줘야 하나?",
   "① 장치 노드(/dev/nvidia0, /dev/nvidiactl, /dev/nvidia-uvm 등) ② devices cgroup 허용 규칙(v1 devices.list, v2 eBPF 프로그램) ③ 호스트 커널 모듈과 버전이 맞는 사용자 공간 드라이버 라이브러리(libcuda.so, libnvidia-ml.so)와 nvidia-smi. 커널 모듈은 호스트 것을 공유하므로 드라이버 라이브러리는 이미지가 아니라 호스트에서 주입한다."
  ],
  [
   "CDI(Container Device Interface)란 무엇이고 명세의 핵심 필드는?",
   "장치를 컨테이너에 넣는 방법을 벤더가 JSON/YAML 명세로 선언하고 런타임이 그대로 적용하게 한 표준(cncf-tags/container-device-interface). 필드는 cdiVersion, kind(vendor.com/class), devices[].name, containerEdits(env, deviceNodes, mounts, hooks, additionalGids). 장치 이름은 vendor.com/class=name이고, 명세는 /etc/cdi(정적)와 /var/run/cdi(동적)에 둔다."
  ],
  [
   "Docker는 CDI를 언제부터 어떻게 지원하나?",
   "Docker Engine 25.0.0에서 Linux CDI 장치 지원이 들어왔고 28.1.1까지는 daemon.json의 features.cdi를 켜야 했다. 28.2.0부터 기본 활성이며 docker info에 CDI 장치를 보여 준다. 사용은 docker run --device nvidia.com/gpu=all처럼 --device에 CDI 이름을 주면 API상 DeviceRequests(Driver \"cdi\")로 전달된다."
  ],
  [
   "docker run --gpus all은 내부적으로 어떻게 처리되나?",
   "CLI가 HostConfig.DeviceRequests(capabilities gpu, Count -1)를 보내면 dockerd의 NVIDIA 장치 드라이버가 처리한다. 최신 moby 소스는 nvidia-cdi-hook이 있으면 요청을 nvidia.com/gpu=all 같은 CDI 이름으로 바꿔 먼저 주입하고, 실패하면 nvidia-container-runtime-hook을 prestart 훅으로 넣고 NVIDIA_VISIBLE_DEVICES를 설정하는 방식으로 넘어간다."
  ],
  [
   "호스트 드라이버와 이미지 CUDA 버전의 호환 규칙은?",
   "드라이버는 하위 호환이라 새 드라이버가 옛 CUDA 이미지를 돌린다. 반대로 이미지 CUDA가 더 새로우면 같은 메이저 안에서 메이저별 최소 드라이버(13.x ≥ 580, 12.x ≥ 525, 11.x ≥ 450) 이상이면 마이너 버전 호환으로 동작하지만 PTX JIT 등 일부 제약이 있다. 메이저가 더 높으면 드라이버를 올리거나 데이터센터 GPU의 forward compatibility 패키지를 써야 한다."
  ],
  [
   "CDI가 레거시 훅 방식보다 보안·운영상 나은 점은?",
   "① 무엇이 주입되는지 명세 파일로 미리 보이고 감사 가능 ② 런타임 독립(Docker·Podman·containerd·CRI-O 공통) ③ prestart 훅에서 이미지 내용을 해석하는 공격면 축소: CVE-2024-0132(TOCTOU, CVSS 8.3)는 CDI 사용 시 영향 없음으로 안내됨. 단 CDI 명세의 hooks(nvidia-cdi-hook)도 실행되므로 툴킷 패치(CVE-2025-23266은 1.17.8에서 수정)는 여전히 필요하다."
  ]
 ],
 "notes": "## 1. 개념\n- **GPU 컨테이너**는 격리된 프로세스가 호스트 GPU를 쓰게 하는 것이다. 컨테이너는 커널을 공유하므로 GPU 커널 모듈(nvidia.ko)은 호스트에 하나만 있고, 컨테이너에는 그것과 짝이 맞는 사용자 공간 조각만 넣으면 된다.\n- 넣어야 할 것 세 가지: ① 장치 노드(/dev/nvidia0, /dev/nvidiactl, /dev/nvidia-uvm, /dev/nvidia-modeset) ② devices cgroup 허용(v1 devices.list, v2 eBPF 장치 프로그램) ③ 드라이버 라이브러리(libcuda.so, libnvidia-ml.so)와 nvidia-smi 바인드 마운트.\n- **이미지에는 CUDA 툴킷 라이브러리(libcudart, cuDNN)만 넣고, libcuda(드라이버)는 넣지 않는다.** 드라이버 라이브러리는 커널 모듈과 버전이 정확히 맞아야 하므로 호스트에서 주입하는 것이 원칙이다.\n\n## 2. 구성과 원리\n~~~text\ndocker run --gpus all            docker run --device nvidia.com/gpu=0\n      └──────── API: HostConfig.DeviceRequests ────────┘\ndockerd 장치 드라이버: nvidia(→CDI 우선, 실패 시 runtime-hook) / cdi\n      │ OCI config.json 편집: linux.devices, linux.resources.devices,\n      │                       mounts(드라이버 .so), env, hooks\ncontainerd → shim → runc (또는 nvidia-container-runtime 래퍼) → 컨테이너\n~~~\n| 방식 | 지정 방법 | OCI 명세를 고치는 주체 | 특징 |\n|---|---|---|---|\n| 일반 장치 | --device /dev/x:/dev/y:rwm | dockerd | 노드 + cgroup 규칙만, 라이브러리 없음 |\n| --gpus | --gpus all, --gpus device=0 | dockerd NVIDIA 드라이버 | CDI 우선, 없으면 prestart 훅(사용 중단 예정 훅) |\n| NVIDIA 런타임 | --runtime=nvidia + NVIDIA_VISIBLE_DEVICES | nvidia-container-runtime | runc 래퍼, 모드 legacy·cdi·jit-cdi(auto가 선택) |\n| CDI | --device vendor.com/class=name | CDI 라이브러리(데몬 내장) | 명세 파일로 선언, 런타임 공통 |\n\n### NVIDIA Container Toolkit 구성\n- **nvidia-container-runtime**: runc를 감싸 OCI 명세를 고친 뒤 runc를 부르는 래퍼. 모드 auto면 NVML·WSL2 시스템에서 JIT-CDI(영구 명세 파일 없이 즉석 생성)를 고른다.\n- **nvidia-container-runtime-hook → libnvidia-container(nvidia-container-cli)**: 레거시 prestart 훅 경로. 컨테이너 루트파일시스템에 직접 마운트·ldconfig를 수행한다.\n- **nvidia-ctk**: 설정과 CDI 명세 생성(nvidia-ctk cdi generate --output=/var/run/cdi/nvidia.yaml). 1.18.0부터 nvidia-cdi-refresh systemd 유닛이 드라이버·툴킷 설치·업그레이드와 재부팅 때 명세를 다시 만든다(드라이버 제거·MIG 재구성은 자동 아님).\n- **nvidia-cdi-hook**: CDI 명세의 hooks에 들어가 ldcache 갱신·심볼릭 링크를 만든다.\n\n### CDI 명세\n- 장치 이름은 vendor.com/class=name(예: nvidia.com/gpu=0, nvidia.com/gpu=1:0은 GPU 1의 첫 MIG). **all은 예약어가 아니라 명세에 정의된 장치 이름**이다(nvidia-ctk가 all 장치를 만들어 준다).\n- Docker 지원: 25.0.0 추가(28.1.1까지 features.cdi 필요) → 28.2.0 기본 활성, docker info에 CDI 장치 표시 → 29.5.0 additionalGids 명세 처리 수정. Dockerfile에서는 RUN --device(Buildx 0.22+).\n- 쿠버네티스는 Device Plugin·DRA가 런타임에 CDI 이름을 넘기는 \"다음 계층\"이다(MIG·시분할·DRA 상세는 신기술 노트).\n\n## 3. 실행 — 일반 장치 주입 원리(노드 + cgroup)\nGPU가 없으므로 /dev/fuse(10:229, 기본 허용 목록에 없음)를 가짜 GPU로 쓴다.\n~~~sh\n# ① --device 없이: CAP_MKNOD로 노드는 만들 수 있어도 devices cgroup이 열기를 막는다\ndocker run --rm busybox sh -c 'mknod /tmp/g c 10 229 && echo \"mknod 성공\"; (exec 3<>/tmp/g) 2>/dev/null && echo 열림 || echo \"열기 차단(EPERM)\"'\n# → mknod 성공\n# → 열기 차단(EPERM)\n# ② --device 호스트경로:컨테이너경로:권한 → 노드 생성 + cgroup 허용 규칙\ndocker run -d --name ct-gpu-dev --device /dev/fuse:/dev/fakegpu0:rwm busybox sleep 60 >/dev/null\ndocker exec ct-gpu-dev sh -c '(exec 3<>/dev/fakegpu0) && echo \"fakegpu0 열림\"'   # → fakegpu0 열림\ndocker exec ct-gpu-dev stat -c '%n %t:%T' /dev/fakegpu0                           # → /dev/fakegpu0 a:e5\ndocker inspect -f '{{range .HostConfig.Devices}}{{.PathOnHost}} -> {{.PathInContainer}} ({{.CgroupPermissions}}){{end}}' ct-gpu-dev\n# → /dev/fuse -> /dev/fakegpu0 (rwm)\nid=$(docker inspect -f '{{.Id}}' ct-gpu-dev)\nf=/sys/fs/cgroup/devices/docker/$id/devices.list\nif [ -f \"$f\" ]; then grep -q '^c 10:229 rwm$' \"$f\" && echo \"cgroup v1 devices.list에 c 10:229 rwm 추가\"\nelse echo \"cgroup v2: 파일 없이 eBPF 장치 프로그램으로 허용\"; fi\n# → cgroup v1 devices.list에 c 10:229 rwm 추가\ndocker rm -f ct-gpu-dev >/dev/null\n~~~\n- stat의 a:e5는 16진수 주번호·부번호(10:229)다. 컨테이너 경로 이름은 바뀌어도 주·부번호가 같으면 같은 장치다.\n\n## 4. 실행 — CDI 명세로 가짜 GPU 주입\n데몬이 이미 감시하는 /var/run/cdi에 명세를 두면 데몬 재시작 없이 --device로 바로 쓸 수 있다(블록 끝에 명세 삭제).\n~~~sh\ndocker info --format '{{json .CDISpecDirs}}'        # → [\"/etc/cdi\",\"/var/run/cdi\"]\nmade=0; [ -d /var/run/cdi ] || { mkdir -p /var/run/cdi; made=1; }\nspec=/var/run/cdi/ct-gpu-demo.json\ntrap 'rm -f \"$spec\"; if [ \"$made\" = 1 ]; then rmdir /var/run/cdi 2>/dev/null || true; fi' EXIT\necho \"fake-driver 580.65.06\" > \"$PWD/libfakecuda.so.1\"\ncat > \"$spec\" <<EOF\n{\"cdiVersion\": \"0.6.0\", \"kind\": \"example.com/ctgpu\",\n \"devices\": [{\"name\": \"0\", \"containerEdits\": {\n     \"deviceNodes\": [{\"path\": \"/dev/ctgpu0\", \"hostPath\": \"/dev/fuse\"}],\n     \"env\": [\"CTGPU_VISIBLE_DEVICES=0\"]}}],\n \"containerEdits\": {\n     \"env\": [\"CTGPU_DRIVER=580.65.06\"],\n     \"mounts\": [{\"hostPath\": \"$PWD/libfakecuda.so.1\", \"containerPath\": \"/usr/lib/ctgpu/libfakecuda.so.1\", \"options\": [\"ro\", \"bind\"]}]}}\nEOF\ndocker run --rm --device example.com/ctgpu=0 busybox sh -c 'env | grep ^CTGPU_ | sort; (exec 3<>/dev/ctgpu0) && echo \"/dev/ctgpu0 열림\"; cat /usr/lib/ctgpu/libfakecuda.so.1'\n# → CTGPU_DRIVER=580.65.06\n# → CTGPU_VISIBLE_DEVICES=0\n# → /dev/ctgpu0 열림\n# → fake-driver 580.65.06\ndocker run -d --name ct-gpu-cdi --device example.com/ctgpu=0 busybox sleep 30 >/dev/null\ndocker inspect -f '{{range .HostConfig.DeviceRequests}}Driver={{.Driver}} IDs={{.DeviceIDs}}{{end}}' ct-gpu-cdi\n# → Driver=cdi IDs=[example.com/ctgpu=0]\ndocker rm -f ct-gpu-cdi >/dev/null\ndocker run --rm --device example.com/ctgpu=all busybox true 2>&1 | grep -o 'unresolvable CDI devices example.com/ctgpu=all' || true\n# → unresolvable CDI devices example.com/ctgpu=all\n~~~\n- 장치별 containerEdits(노드·env)와 명세 전역 containerEdits(드라이버 라이브러리 마운트·공통 env)가 합쳐져 OCI 명세에 반영된다. 실제 NVIDIA 명세도 같은 구조에 hooks(nvidia-cdi-hook update-ldcache 등)가 더해진 것이다.\n- all을 명세에 정의하지 않았으므로 \"unresolvable\"이 난다. 운영에서 이 오류는 대개 명세가 오래됐거나(드라이버 교체 후 미재생성) 이름 오타다.\n\n## 5. 드라이버와 이미지 CUDA 버전 호환\n| 이미지 CUDA | 마이너 호환 최소 드라이버 | GA 대응 드라이버(Linux x86_64) |\n|---|---|---|\n| 13.x | ≥ 580 | 13.0 GA ≥ 580.65.06 |\n| 12.x | ≥ 525 | 12.0 GA ≥ 525.60.13, 12.8 GA ≥ 570.26, 12.9 GA ≥ 575.51.03 |\n| 11.x | ≥ 450 | — |\n~~~python\n# 호스트 드라이버 × 이미지 CUDA 판정 (값: CUDA 13.0 릴리스 노트 Table 2·3)\nMAJOR_MIN = {13: (580,), 12: (525,), 11: (450,)}\nGA = {'13.0': (580, 65, 6), '12.9': (575, 51, 3), '12.8': (570, 26), '12.0': (525, 60, 13)}\ndef v(s): return tuple(int(x) for x in s.split('.'))\ndef judge(driver, cuda):\n    d, major = v(driver), int(cuda.split('.')[0])\n    if d >= GA[cuda]: return '완전 호환'\n    if d >= MAJOR_MIN[major]: return '마이너 버전 호환(일부 제약)'\n    return '불가: 드라이버 업그레이드 필요'\nfor drv, cu in [('580.65.06', '12.0'), ('535.104.05', '12.8'), ('570.26', '12.8'), ('550.54.15', '13.0')]:\n    print(f'driver {drv} + CUDA {cu} → {judge(drv, cu)}')\n# driver 580.65.06 + CUDA 12.0 → 완전 호환\n# driver 535.104.05 + CUDA 12.8 → 마이너 버전 호환(일부 제약)\n# driver 570.26 + CUDA 12.8 → 완전 호환\n# driver 550.54.15 + CUDA 13.0 → 불가: 드라이버 업그레이드 필요\n~~~\n- 플랫폼 팀 규칙: \"노드 드라이버 버전이 허용하는 최대 CUDA\"를 노드 라벨로 공개하고, 이미지 빌드 파이프라인이 그 이하만 고르게 한다.\n\n## 6. AI/ML 이미지 최적화\n- devel(컴파일러 포함) → runtime 다단계 빌드로 실행 이미지에서 nvcc·헤더 제거.\n- 모델 가중치는 이미지 레이어가 아니라 볼륨·OCI 아티팩트로 분리(Docker Model Runner도 GGUF·Safetensors를 OCI 아티팩트로 배포). 가중치를 COPY하면 코드 한 줄 수정에도 수 GB 레이어를 다시 밀어야 한다.\n- 레이어 순서: 거대한 프레임워크 휠 → 의존성 → 코드. 노드 사전 풀·지연 풀(lazy pulling 스냅샷터)로 콜드 스타트를 줄인다.\n\n## 7. 실무 연결·한계\n- 보안: CVE-2024-0132(툴킷 TOCTOU, CVSS 8.3)는 CDI 사용 시 영향 없음, CVE-2025-23266(초기화 훅, CVSS 9.0)은 1.17.8에서 수정. GPU 노드의 툴킷 버전도 SBOM·패치 대상이다.\n- 환경 변수만으로 GPU를 요청하는 방식은 이미지가 스스로 GPU를 요구할 수 있어 통제가 약하다. 명시적 --device(CDI)를 표준으로.\n- 장애 단골: 이미지에 libcuda를 넣어 드라이버 불일치, 드라이버 업그레이드 후 CDI 명세 미재생성, MIG 재구성 후 이름 불일치.\n\n> 기술사 포인트: \"장치 노드 + cgroup 허용 + 드라이버 라이브러리 주입\"의 3요소로 원리를 쓰고, 레거시 훅 → CDI(선언적 명세, 런타임 공통)의 진화를 비교표로 제시한 뒤 드라이버·CUDA 호환 규칙과 툴킷 CVE로 운영 견해를 맺는다.",
 "sum": "GPU 컨테이너는 호스트 커널 모듈을 공유하면서 장치 노드·devices cgroup 허용·버전이 맞는 드라이버 라이브러리를 주입하는 구조다. CDI는 그 주입 내용을 벤더 명세(/etc/cdi, /var/run/cdi)로 선언해 런타임 공통으로 적용하며, Docker는 25.0.0에서 지원을 추가하고 28.2.0부터 기본 활성화했다. 운영에서는 드라이버 ≥ 이미지 CUDA 요구 버전 규칙, 명세 재생성, 툴킷 패치가 핵심이다.",
 "essay": {
  "q": "컨테이너 환경의 GPU 활용에 대하여 가. GPU 장치 주입 원리(장치 노드·cgroup·드라이버 라이브러리) 나. NVIDIA Container Toolkit의 레거시 훅 방식과 CDI 방식 비교 다. 드라이버·CUDA 버전 호환과 AI/ML 이미지 운영 방안을 설명하시오.",
  "intro": "AI 워크로드 확산으로 컨테이너가 GPU를 안전·일관되게 쓰는 표준(CDI)과 버전 호환 관리가 플랫폼 핵심 과제가 되었다.",
  "body": [
   "가. 주입 원리: 커널 모듈 공유, /dev/nvidia* 노드, devices cgroup(v1 devices.list·v2 eBPF), libcuda·nvidia-smi 바인드 마운트, OCI config.json 편집 지점",
   "나. 비교: --gpus·nvidia-container-runtime-hook(prestart, 이미지 해석) vs CDI(vendor.com/class=name, containerEdits 명세, Docker 25.0 추가·28.2 기본), 보안(CVE-2024-0132는 CDI 영향 없음)",
   "다. 호환: 드라이버 하위 호환, 메이저별 최소 드라이버(13.x≥580, 12.x≥525), 마이너 버전 호환 제약, forward compat",
   "라. 운영: devel→runtime 다단계, 가중치 분리(OCI 아티팩트), 명세 재생성(nvidia-cdi-refresh), 툴킷 패치·노드 라벨 기반 스케줄링"
  ],
  "concl": "GPU 접근은 환경 변수가 아닌 선언적 CDI 명세로 표준화하고, 드라이버·툴킷 버전을 노드 자산으로 관리해야 AI 플랫폼의 이식성과 보안을 함께 얻을 수 있다.",
  "kw": [
   "장치 노드",
   "devices cgroup",
   "libcuda",
   "CDI",
   "containerEdits",
   "prestart 훅",
   "DeviceRequests",
   "마이너 버전 호환",
   "nvidia-ctk"
  ]
 },
 "rel": [
  "ct-oci-runtime-spec",
  "ct-runtimes",
  "im-image-size"
 ]
},
{
 "id": "ct-wasm",
 "s": "ct",
 "area": "가상화·컨테이너 개념",
 "title": "Wasm 컨테이너와 차세대 격리",
 "kw": [
  "WebAssembly",
  "WASI 0.2·0.3",
  "runwasi",
  "containerd shim",
  "--runtime io.containerd.wasmtime.v1",
  "application/vnd.wasm.config.v0+json",
  "마이크로VM",
  "유니커널"
 ],
 "cues": [
  [
   "Wasm이 컨테이너의 대안·보완으로 거론되는 이유는?",
   "① 바이트코드 하나가 CPU 아키텍처와 무관하게 실행(이식성) ② 기본이 아무 권한 없는 샌드박스이고 WASI capability로 파일·소켓을 명시적으로만 허용 ③ 모듈이 작고 커널 네임스페이스 생성이 필요 없어 시작이 빠름. 반면 리눅스 시스템 콜 전체를 쓰는 기존 앱은 그대로 못 돌려 대체보다 보완(엣지·플러그인·서버리스 함수)에 가깝다."
  ],
  [
   "containerd runwasi는 무엇이고 Docker는 어떻게 그 shim을 찾나?",
   "runwasi는 containerd shim v2 API를 구현해 runc 대신 Wasm 런타임(wasmtime, WasmEdge, Wasmer, WAMR)으로 모듈을 실행하는 containerd 하위 프로젝트다. docker run --runtime io.containerd.wasmtime.v1처럼 이름을 주면 containerd가 PATH에서 containerd-shim-wasmtime-v1 바이너리를 찾는다. 이 환경처럼 없으면 \"binary not installed\" 오류가 난다."
  ],
  [
   "2026년 현재 Docker의 Wasm 지원 상태는?",
   "Docker Desktop의 Wasm workloads는 Beta이면서 deprecated로, 공식 문서에 향후 릴리스에서 제거되고 더 이상 유지보수하지 않는다고 명시돼 있다. Docker Engine은 containerd 이미지 저장소를 쓰는 경우 PATH의 shim을 --runtime으로 고르는 일반 메커니즘만 제공하며, 공식 문서의 Wasmtime 예시는 experimental로 표시된다."
  ],
  [
   "Wasm 모듈을 OCI 레지스트리로 배포할 때 매니페스트는 어떻게 생겼나?",
   "CNCF TAG Runtime Wasm WG의 Wasm OCI Artifact layout: 매니페스트는 일반 OCI image manifest(schemaVersion 2)이고 config.mediaType이 application/vnd.wasm.config.v0+json, 레이어 mediaType이 application/wasm이다. config에는 architecture wasm, os wasip1 또는 wasip2, layerDigests, 컴포넌트면 imports/exports를 적는다."
  ],
  [
   "WASI 0.2와 0.3의 차이는?",
   "WASI 0.2(Preview 2, 2024년 1월)는 Component Model 위에 wasi:cli·wasi:http 등 인터페이스(WIT)를 정의했다. WASI 0.3(2026년 6월 11일 비준)은 stream·future·async 함수를 Component Model 정규 ABI의 1급 기능으로 넣어 네이티브 비동기와 호스트 공유 이벤트 루프를 제공하고 wasi:http를 service·middleware 월드로 재편했다."
  ],
  [
   "컨테이너, Wasm, 마이크로VM, 유니커널의 격리 경계를 비교하면?",
   "컨테이너는 공유 커널 + 네임스페이스·cgroups·seccomp(경계가 커널 시스템 콜 표면), Wasm은 런타임의 소프트웨어 샌드박스(선형 메모리·capability), 마이크로VM(Firecracker 등)은 하드웨어 가상화 경계 + 최소 장치 모델, 유니커널은 앱과 라이브러리 OS를 하나의 VM 이미지로 합친 단일 주소 공간이다. 강한 격리일수록 시작·밀도 비용이 커지는 트레이드오프가 있다."
  ]
 ],
 "notes": "## 1. 개념\n- **WebAssembly(Wasm)**: 스택 기반 이식형 바이트코드. 브라우저 밖에서는 wasmtime·WasmEdge 같은 런타임이 실행하고, **WASI**가 파일·시계·소켓 같은 시스템 인터페이스를 capability 방식으로 제공한다(아무것도 주지 않으면 아무것도 못 함). 일반론은 신기술 노트.\n- 컨테이너와의 관계: 컨테이너는 \"리눅스 프로세스를 격리\", Wasm은 \"프로세스 안에서 모듈을 샌드박스\". 리눅스 바이너리를 그대로 못 돌리므로 대체가 아니라 엣지 함수·플러그인·서버리스 같은 틈새에서 보완한다.\n- WASI 이정표: 0.1(Preview 1, 모듈 단위) → 0.2(2024년 1월, Component Model·WIT 인터페이스) → 0.3(2026년 6월 11일 비준, stream·future·async 1급화, 호스트 공유 이벤트 루프, 0.3.x 패치는 두 달 간격 예고).\n\n## 2. 구성과 원리 — 컨테이너 툴체인에 얹는 방법\n~~~text\ndocker run --runtime io.containerd.wasmtime.v1 --platform wasi/wasm32 이미지\ndockerd ─▶ containerd ─▶ containerd-shim-wasmtime-v1 (runwasi)\n                         └─ runc 대신 wasmtime이 .wasm 실행 (리눅스 namespaces는 선택적)\n쿠버네티스: RuntimeClass(handler) ─▶ 같은 shim  ← 다음 계층\n~~~\n- **런타임 이름 규칙**: io.containerd.NAME.vN → PATH의 containerd-shim-NAME-vN. shim v2 API를 구현한 런타임은 daemon.json 없이도 이름만으로 선택된다(아래 실행). runc 대체품(youki 등)은 runc shim을 쓰므로 daemon.json에 path로 등록해야 한다.\n- **runwasi**: containerd 하위 프로젝트로, shim 공통 로직을 라이브러리로 두고 wasmtime·WasmEdge·Wasmer·WAMR shim을 제공한다.\n- **Docker 지원 상태(공식 문서 기준)**: Docker Desktop의 Wasm workloads는 Beta이며 deprecated, 향후 릴리스에서 제거 예정이고 더 이상 유지보수하지 않는다고 명시(폐지 시작 버전은 확인 필요). Engine 문서의 Wasmtime 예시는 containerd 이미지 저장소 + shim 설치가 전제인 experimental이며 플랫폼 표기는 Desktop 문서 wasi/wasm, Engine 문서 wasi/wasm32로 다르다.\n\n| 구분 | 컨테이너(runc) | Wasm(runwasi) | 마이크로VM(Firecracker·Kata) | 유니커널 |\n|---|---|---|---|---|\n| 격리 경계 | 공유 커널 + ns·cgroups·seccomp | 런타임 샌드박스(선형 메모리, capability) | 하드웨어 가상화(KVM) | VM, 단일 주소 공간 |\n| 시작 | 프로세스 생성 + 마운트·ns 설정 | 모듈 인스턴스화(가장 가벼운 축) | Firecracker 공식: 125 ms 미만 | 커널 부팅 포함, 짧은 편 |\n| 크기 | 수 MB~수 GB(베이스 이미지) | 수 KB~수 MB 모듈 | 게스트 커널 + rootfs | 앱+라이브러리 OS 이미지 |\n| 이식성 | CPU 아키텍처별 이미지(멀티 플랫폼) | 아키텍처 무관 바이트코드 | 아키텍처·하이퍼바이저 의존 | 빌드 대상 의존 |\n| 호환성 | 리눅스 앱 거의 전부 | WASI로 다시 빌드 필요 | 리눅스 앱 전부 | 재빌드·제약 큼 |\n| 대표 | Docker, containerd | wasmtime, WasmEdge, Spin | Firecracker(오버헤드 5 MiB 미만), Kata, gVisor(사용자 공간 커널) | MirageOS, Unikraft |\n\n## 3. 실행 — 크기와 시작 단계를 정적 바이너리로 체감\nWasm 런타임이 없으므로 \"가장 작은 컨테이너\"인 정적 바이너리 + scratch로 크기 축을 본다.\n~~~go\n// file: main.go\npackage main\n\nimport \"fmt\"\n\nfunc main() { fmt.Println(\"hello, static\") }\n~~~\n~~~dockerfile\n# file: Dockerfile\nFROM golang:1.25-alpine AS build\nWORKDIR /src\nCOPY main.go .\nRUN CGO_ENABLED=0 GOTOOLCHAIN=local go build -trimpath -ldflags=\"-s -w\" -o /hello main.go\nFROM scratch AS s-scratch\nCOPY --from=build /hello /hello\nENTRYPOINT [\"/hello\"]\nFROM alpine:3.22 AS s-alpine\nCOPY --from=build /hello /hello\nENTRYPOINT [\"/hello\"]\nFROM debian:bookworm-slim AS s-debian\nCOPY --from=build /hello /hello\nENTRYPOINT [\"/hello\"]\n~~~\n~~~sh\nfor t in scratch alpine debian; do docker build -q --target s-$t -t ct-wasm-$t . >/dev/null; done\ndocker run --rm ct-wasm-scratch                                        # → hello, static\nsz() { docker image inspect -f '{{.Size}}' \"$1\"; }\ns=$(sz ct-wasm-scratch); a=$(sz ct-wasm-alpine); d=$(sz ct-wasm-debian)\n[ \"$s\" -lt \"$a\" ] && [ \"$a\" -lt \"$d\" ] && echo \"크기: scratch < alpine < debian-slim\"   # → 크기: scratch < alpine < debian-slim\n[ $((d / s)) -ge 10 ] && echo \"debian-slim은 scratch의 10배 이상\"                       # → debian-slim은 scratch의 10배 이상\ndocker image inspect -f '{{len .RootFS.Layers}}' ct-wasm-scratch                         # → 1\n# 시작 단계는 이미지 크기와 무관하게 같다: ns·cgroup 생성 → rootfs 마운트 → exec\ndocker run --rm ct-wasm-debian                                         # → hello, static\ndocker rmi -f ct-wasm-scratch ct-wasm-alpine ct-wasm-debian >/dev/null\n~~~\n- 풀이 끝난 뒤의 시작 비용은 커널 객체 준비가 지배하고, 크기는 풀·압축 해제·스토리지에 영향을 준다. Wasm이 \"빠르다\"는 말은 두 축(작은 아티팩트 + 커널 객체 없는 인스턴스화)을 함께 뜻한다.\n\n## 4. 실행 — shim 이름 해석 확인\n~~~sh\ndocker info --format '{{range $k,$v := .Runtimes}}{{$k}} {{end}}'          # → io.containerd.runc.v2 runc\ndocker run --rm --runtime io.containerd.runc.v2 busybox echo \"runc v2 shim 실행\"   # → runc v2 shim 실행\ndocker run --rm --runtime io.containerd.wasmtime.v1 busybox true 2>&1 | grep -o 'binary not installed \"containerd-shim-wasmtime-v1\"' || true\n# → binary not installed \"containerd-shim-wasmtime-v1\"\n~~~\n- 등록 목록에 없는 이름도 거부되지 않고 containerd가 shim 바이너리를 찾다가 실패한다. 즉 shim만 설치하면 Wasm·Kata·gVisor 같은 런타임이 데몬 설정 없이 붙는 구조다.\n\n## 5. 실행 — Wasm 모듈을 OCI 아티팩트로 레지스트리에 올리기\n~~~python\n# file: push.py\nimport hashlib, json, sys, urllib.request\nbase = f'http://127.0.0.1:{sys.argv[1]}'\nop = urllib.request.build_opener(urllib.request.ProxyHandler({}))\ndef dg(b): return 'sha256:' + hashlib.sha256(b).hexdigest()\ndef req(method, url, data=None, headers={}):\n    url = base + url if url.startswith('/') else url\n    return op.open(urllib.request.Request(url, data=data, method=method, headers=headers))\nwasm = b'\\x00asm\\x01\\x00\\x00\\x00'                    # 빈 모듈: 매직 \\0asm + 버전 1\ncfg = json.dumps({'architecture': 'wasm', 'os': 'wasip1', 'layerDigests': [dg(wasm)]}).encode()\nfor blob in (wasm, cfg):\n    loc = req('POST', '/v2/ct-wasm/hello/blobs/uploads/').headers['Location']\n    req('PUT', loc + ('&' if '?' in loc else '?') + 'digest=' + dg(blob), blob,\n        {'Content-Type': 'application/octet-stream'})\nman = json.dumps({'schemaVersion': 2, 'mediaType': 'application/vnd.oci.image.manifest.v1+json',\n    'config': {'mediaType': 'application/vnd.wasm.config.v0+json', 'size': len(cfg), 'digest': dg(cfg)},\n    'layers': [{'mediaType': 'application/wasm', 'size': len(wasm), 'digest': dg(wasm)}]}).encode()\nreq('PUT', '/v2/ct-wasm/hello/manifests/v1', man, {'Content-Type': 'application/vnd.oci.image.manifest.v1+json'})\nr = req('GET', '/v2/ct-wasm/hello/manifests/v1', headers={'Accept': 'application/vnd.oci.image.manifest.v1+json'})\ngot = r.read(); m = json.loads(got)\nprint('config.mediaType:', m['config']['mediaType'])\nprint('layer.mediaType:', m['layers'][0]['mediaType'])\nprint('Docker-Content-Digest == sha256(매니페스트):', r.headers['Docker-Content-Digest'] == dg(got) == dg(man))\nblob = req('GET', '/v2/ct-wasm/hello/blobs/' + m['layers'][0]['digest']).read()\nprint('레이어 매직 바이트 \\\\0asm:', blob[:4] == b'\\x00asm')\n~~~\n~~~sh\ndocker run -d --name ct-wasm-reg -p 127.0.0.1::5000 registry:2 >/dev/null\nport=$(docker port ct-wasm-reg 5000/tcp | head -n1); port=${port##*:}\nfor i in $(seq 1 50); do curl -sf --noproxy '*' \"http://127.0.0.1:$port/v2/\" >/dev/null && break; sleep 0.2; done\npython3 -I push.py \"$port\"\n# → config.mediaType: application/vnd.wasm.config.v0+json\n# → layer.mediaType: application/wasm\n# → Docker-Content-Digest == sha256(매니페스트): True\n# → 레이어 매직 바이트 \\0asm: True\n~~~\n- 레지스트리는 config의 mediaType을 해석하지 않고 내용 주소(다이제스트)로만 저장한다. 그래서 이미지용 레지스트리·서명·복제 체계를 Wasm에도 그대로 재사용할 수 있다(OCI 아티팩트 상세는 im-oci-artifacts).\n\n## 6. 실무 연결·최신 동향\n- 쿠버네티스에서는 RuntimeClass로 노드의 runwasi shim을 고르는 방식이 표준 경로다(Spin 계열 프로젝트 등).\n- 플랫폼 팀 판단: 리눅스 앱 전체 → 컨테이너, 멀티테넌트 신뢰 불가 코드 → 마이크로VM·gVisor, 짧고 많은 함수·플러그인 → Wasm. 서버리스·Firecracker 일반 동향은 신기술 노트.\n- 한계: WASI가 아직 1.0 전이라 인터페이스가 바뀌고(0.2 → 0.3 마이그레이션), 스레드·GPU·디버깅 생태계가 컨테이너보다 얕다. Docker Desktop 기능 폐지 예고는 \"Docker가 Wasm 실행기를 내장\"하는 방향이 아니라 \"containerd shim으로 꽂는\" 방향이 남았다는 뜻으로 읽는 것이 정확하다.\n\n> 기술사 포인트: Wasm을 \"컨테이너 대체\"로 쓰지 말고 격리 경계(공유 커널·소프트웨어 샌드박스·하드웨어 가상화·단일 주소 공간) 비교표로 위치를 잡은 뒤, runwasi shim·OCI 아티팩트라는 \"기존 툴체인 재사용\" 구조를 근거로 공존 전략을 견해로 제시한다.",
 "sum": "Wasm은 아키텍처 무관 바이트코드와 capability 기반 WASI 샌드박스로 작고 빠른 실행 단위를 제공하며, containerd runwasi shim과 OCI 아티팩트(application/vnd.wasm.config.v0+json, application/wasm)로 기존 컨테이너 툴체인에 얹힌다. Docker Desktop의 Wasm workloads는 deprecated이고 Engine은 shim을 --runtime으로 고르는 일반 메커니즘만 남는다. 컨테이너·Wasm·마이크로VM·유니커널은 격리 강도와 시작·밀도 비용의 트레이드오프로 공존한다.",
 "essay": {
  "q": "차세대 워크로드 격리 기술에 대하여 가. WebAssembly·WASI의 개념과 컨테이너 대비 특징 나. containerd runwasi와 OCI 아티팩트를 이용한 배포 구조 다. 컨테이너·Wasm·마이크로VM·유니커널 비교와 적용 전략을 설명하시오.",
  "intro": "엣지·서버리스·멀티테넌트 요구로 리눅스 컨테이너 외의 실행 단위(Wasm, 마이크로VM)가 같은 오케스트레이션 체계 안에서 공존하고 있다.",
  "body": [
   "가. Wasm·WASI: 이식형 바이트코드, 선형 메모리 샌드박스, capability 기반 WASI, 0.2 Component Model → 0.3 네이티브 async",
   "나. 실행 구조: docker/containerd --runtime io.containerd.wasmtime.v1 → containerd-shim-wasmtime-v1(runwasi), 쿠버네티스 RuntimeClass, Docker Desktop Wasm deprecated",
   "다. 배포: OCI image manifest + config application/vnd.wasm.config.v0+json + layer application/wasm, 레지스트리·서명 재사용",
   "라. 비교·전략: 격리 경계·시작·크기·이식성·호환성 비교표, 워크로드 유형별 선택(일반 앱/신뢰 불가 코드/함수·플러그인)"
  ],
  "concl": "Wasm은 컨테이너를 대체하기보다 shim과 OCI 표준을 통해 같은 플랫폼에 꽂히는 경량 실행 단위로 자리 잡을 것이며, 플랫폼 팀은 격리 요구별 런타임 포트폴리오를 설계해야 한다.",
  "kw": [
   "WebAssembly",
   "WASI",
   "Component Model",
   "runwasi",
   "containerd shim",
   "RuntimeClass",
   "application/wasm",
   "마이크로VM",
   "유니커널"
  ]
 },
 "rel": [
  "ct-runtimes",
  "im-oci-artifacts",
  "ct-container-concept"
 ]
},
{
 "id": "ct-exam-patterns",
 "s": "ct",
 "area": "가상화·컨테이너 개념",
 "title": "기술사 답안으로 정리하는 컨테이너 기술",
 "kw": [
  "답안 골격",
  "25점형 개요",
  "10점형 정의",
  "오개념 교정",
  "컨테이너 vs VM",
  "도입 전략",
  "키워드 셀프 체크"
 ],
 "cues": [
  [
   "컨테이너 기술이 기술사 시험에 나올 수 있는 형태 다섯 가지는?",
   "① 컨테이너 vs 가상머신 비교 ② 구성 기술(네임스페이스·cgroups·유니온 파일시스템) ③ 이미지 계층과 레지스트리·OCI 표준 ④ 컨테이너 보안 위협·대응과 SBOM·공급망 ⑤ 오케스트레이션·클라우드 네이티브·서버리스와 도입 전략. 단독 기출 회차는 확인되지 않았으므로 \"출제 가능 형태\"로 준비한다."
  ],
  [
   "25점형 답안의 표준 골격과 분량 배분은?",
   "정의(배경 포함, 약 10%) → 구성·원리(구조도 + 동작 메커니즘, 약 30%) → 비교표(약 20%) → 적용 사례·실행 흐름(약 15%) → 한계·최신 동향(약 15%) → 견해(약 10%). 구조도와 비교표를 반드시 1개 이상 넣고 결론은 요약이 아닌 실무자 견해로 쓴다."
  ],
  [
   "1교시 10점형 정의를 쓰는 공식은?",
   "첫 문장에 \"목적 + 수단 + 대상 + 기술 분류\"를 담는다. 예: 컨테이너는 애플리케이션과 의존성을 이미지로 묶어, 호스트 커널을 공유하면서 네임스페이스·cgroups로 격리된 프로세스로 실행하는 OS 수준 가상화 기술. 이어서 구성요소 3개, 특징 또는 비교 1개(작은 표), 활용·유의점 한 줄."
  ],
  [
   "\"컨테이너는 경량 VM이다\"가 왜 틀린가?",
   "VM은 하이퍼바이저 위에서 게스트 커널을 따로 부팅하지만 컨테이너는 호스트 커널을 공유하는 일반 프로세스이며 네임스페이스·cgroups로 보이는 범위와 자원만 제한된다. 그래서 커널 취약점이 곧 경계 붕괴가 되고(보안 경계가 약함), uname -r이 호스트와 같다. 정확한 표현은 OS 수준 가상화 또는 격리된 프로세스다."
  ],
  [
   "이미지와 컨테이너, 볼륨과 bind mount의 차이는?",
   "이미지는 읽기 전용 레이어 묶음(불변, 다이제스트로 식별)이고 컨테이너는 그 위에 쓰기 계층과 실행 상태를 더한 인스턴스라 쓰기 계층은 컨테이너 삭제 시 사라진다. 볼륨은 Docker가 관리하는 저장소(/var/lib/docker/volumes)로 빈 볼륨을 이미지 경로에 붙이면 내용이 복사되고, bind mount는 호스트 경로를 그대로 덮어 이미지 내용을 가린다."
  ],
  [
   "레거시 애플리케이션 컨테이너화 판단 기준은?",
   "적합: 리눅스에서 도는 무상태 서비스, 설정을 환경 변수·파일로 외부화 가능, 로그를 표준 출력으로 낼 수 있음, 수평 확장 필요. 신중: 대형 상태 DB, 특정 커널 모듈·하드웨어 동글·고정 IP·MAC 라이선스 의존, GUI·Windows 전용. 단계는 평가 → 리호스트(그대로 이미지화) → 리팩터(12-Factor) → 오케스트레이션 순으로 간다."
  ]
 ],
 "notes": "## 1. 출제 가능 형태\nDocker·컨테이너 단독 기출 회차는 확인하지 못했다. 아래는 같은 시리즈에서 확인된 경향(컴시응 140회 1교시 서버리스, 정보보안기사 2027 출제기준의 컨테이너 구성 오류·과도한 권한·Trivy)과 교과 범위를 바탕으로 한 **출제 가능 형태**다.\n\n| 유형 | 예상 문제 형태 | 반드시 들어갈 키워드 | 깊이 볼 노트 |\n|---|---|---|---|\n| 개념·비교 | 컨테이너와 가상머신 비교 | 커널 공유, 하이퍼바이저, 격리 수준, 밀도 | ct-container-concept |\n| 구성 기술 | 컨테이너 격리 기술 설명 | 네임스페이스 8종, cgroups v2, OverlayFS, seccomp | ct-namespaces, ct-cgroups |\n| 이미지·표준 | 이미지 계층과 OCI 표준 | 매니페스트, 레이어 다이제스트, image·runtime·distribution spec | ct-oci-image-spec |\n| 런타임 구조 | 컨테이너 런타임 계층 | dockerd, containerd, shim, runc, CRI | ct-docker-arch |\n| 보안 | 컨테이너 보안 위협과 대응 | 이스케이프, capability, rootless, 스캐닝, SBOM, 서명 | op-security-model |\n| 운영·전략 | 컨테이너 도입 전략, 오케스트레이션 | 불변 인프라, 12-Factor, 쿠버네티스, 서버리스 | im-to-k8s |\n\n## 2. 답안 골격\n~~~text\n[제목] 문제의 핵심어 그대로\n1. 정의/개요   : 한 문장 정의 + 등장 배경(왜 필요해졌나)\n2. 구성·원리   : 구조도(CLI → dockerd → containerd → shim → runc → 프로세스)\n                 + 구성요소 표 + 동작 순서 ①②③\n3. 비교        : 비교표(3~5행, 기준 열을 먼저: 격리·시작·크기·보안 경계)\n4. 적용·사례   : 명령·설정 한 단락 또는 장애 사례\n5. 한계·동향   : 기술적 한계 + 최신(cgroup v1 지원 중단 예고, CDI, Wasm 등)\n6. 견해        : \"플랫폼 엔지니어로서 ~해야 한다\" 형태의 실행 제언\n~~~\n- 25점형은 표 2개 + 구조도 1개가 기본이다. 표는 기준 열을 왼쪽에 두고, 칸은 명사형 짧은 구로 쓴다.\n- 10점형은 정의 2줄 + 구성요소 3개 + 작은 비교표 1개로 반 페이지를 넘기지 않는다.\n\n## 3. 25점형 모범 개요 3개\n- **컨테이너와 가상머신을 비교하고 적용 방안을 설명하시오**\n  - 정의: VM은 하드웨어 가상화(게스트 OS), 컨테이너는 OS 수준 가상화(격리된 프로세스)\n  - 구조도 두 개를 나란히: 하드웨어 → 하이퍼바이저 → 게스트 커널 → 앱 / 하드웨어 → 호스트 커널 → 런타임 → 앱\n  - 비교표: 격리 경계, 시작 시간, 밀도, 이미지 크기, 이식성, 보안\n  - 적용: 신뢰 경계가 다른 테넌트는 VM·마이크로VM, 같은 팀 마이크로서비스는 컨테이너, 둘을 겹친 구조(VM 위 노드)\n  - 견해: 대립이 아니라 계층 조합 설계\n- **컨테이너 격리 기술(네임스페이스·cgroups·유니온 파일시스템)을 설명하시오**\n  - 네임스페이스 8종 표(mnt·pid·net·ipc·uts·user·cgroup·time), cgroup 컨트롤러와 v1 → v2, OverlayFS lowerdir·upperdir·copy-up·whiteout\n  - 한계: 커널 공유 → seccomp·capability·LSM·user ns로 보강, Docker의 cgroup v1 지원 중단 예고(늦어도 2029년 5월)\n- **컨테이너 공급망 보안 위협과 대응을 설명하시오**\n  - 위협: 취약 베이스 이미지, 시크릿이 레이어에 남음, 태그 변조, 과도한 권한(privileged·docker.sock)\n  - 대응: 다이제스트 고정, SBOM(syft)·스캐닝(Trivy), 서명·증명(SLSA provenance), 최소 이미지, rootless·cap-drop\n  - 쿠버네티스 연계(PSS·admission)는 한 줄로(상세는 정보보안 노트)\n\n## 4. 1교시 10점형 정의 쓰는 법\n- 공식: **[목적]을 위해 [수단]을 이용하여 [대상]을 [동작]하는 [기술 분류]**.\n- 예: OverlayFS는 \"이미지 레이어 공유를 위해, 읽기 전용 하위 디렉터리 여러 개와 쓰기 가능한 상위 디렉터리를 합쳐 하나의 파일시스템으로 보여 주는 리눅스 유니온 파일시스템\"이다. 이어서 lowerdir·upperdir·workdir, copy-up, whiteout을 구성요소로.\n\n## 5. 자주 틀리는 개념 교정표\n| 오개념 | 바른 개념 |\n|---|---|\n| 컨테이너는 경량 VM이다 | 호스트 커널을 공유하는 격리된 프로세스(OS 수준 가상화) |\n| 이미지 = 컨테이너 | 이미지는 불변 레이어, 컨테이너는 이미지 + 쓰기 계층 + 실행 상태 |\n| 컨테이너 안 root는 안전하다 | user ns 없으면 호스트 UID 0, capability·seccomp로만 제한 |\n| Docker = 컨테이너 런타임 | 저수준 런타임은 runc(OCI), Docker는 dockerd·containerd를 포함한 플랫폼 |\n| 볼륨과 bind mount는 같다 | 볼륨은 Docker 관리·빈 볼륨에 이미지 내용 복사, bind는 호스트 경로가 덮음 |\n| latest는 최신 버전이다 | 단지 기본 태그 이름, 재현성은 다이제스트로 |\n| 컨테이너 종료 = 데이터 소멸 | 정지는 쓰기 계층 유지, 삭제(rm) 때 사라짐 |\n\n## 6. 실행 — 핵심 개념을 한 번에\n~~~sh\n# 같은 이미지로 컨테이너 두 개: 쓰기 계층은 각자, 이미지는 불변\ndocker run -d --name ct-exam-patterns-a busybox sleep 120 >/dev/null\ndocker run -d --name ct-exam-patterns-b busybox sleep 120 >/dev/null\ndocker exec ct-exam-patterns-a sh -c 'echo hi > /data.txt'\ndocker exec ct-exam-patterns-b test ! -e /data.txt && echo \"b에는 /data.txt 없음(쓰기 계층 분리)\"   # → b에는 /data.txt 없음(쓰기 계층 분리)\ndocker diff ct-exam-patterns-a | grep data                                                     # → A /data.txt\ndocker run --rm busybox test ! -e /data.txt && echo \"이미지는 그대로\"                             # → 이미지는 그대로\n# 커널 공유: 컨테이너의 uname -r = 호스트\n[ \"$(docker exec ct-exam-patterns-a uname -r)\" = \"$(uname -r)\" ] && echo \"커널 공유: 같은 커널 버전\"   # → 커널 공유: 같은 커널 버전\n# 격리된 프로세스: 호스트에선 보통 프로세스, PID 네임스페이스만 다름\npid=$(docker inspect -f '{{.State.Pid}}' ct-exam-patterns-a)\n[ -d /proc/$pid ] && [ \"$(readlink /proc/$pid/ns/pid)\" != \"$(readlink /proc/self/ns/pid)\" ] && echo \"호스트 프로세스, PID ns 다름\"   # → 호스트 프로세스, PID ns 다름\ndocker exec ct-exam-patterns-a cat /proc/1/comm                                                 # → sleep\n~~~\n~~~sh\n# 데이터 수명: 쓰기 계층 vs 볼륨 vs bind mount\nmkdir bind\ndocker volume create ct-exam-patterns-vol >/dev/null\ndocker run --name ct-exam-patterns-w -v ct-exam-patterns-vol:/v -v \"$PWD/bind\":/b busybox sh -c 'echo x > /v/f; echo x > /b/f; echo x > /c'\ndocker rm ct-exam-patterns-w >/dev/null\ndocker run --rm -v ct-exam-patterns-vol:/v busybox cat /v/f >/dev/null && echo \"볼륨: 컨테이너 삭제 후에도 남음\"   # → 볼륨: 컨테이너 삭제 후에도 남음\n[ -f bind/f ] && echo \"bind: 호스트 디렉터리에 남음\"                                                  # → bind: 호스트 디렉터리에 남음\ndocker volume inspect -f '{{.Mountpoint}}' ct-exam-patterns-vol    # → /var/lib/docker/volumes/ct-exam-patterns-vol/_data\n# 빈 볼륨은 이미지 경로 내용을 복사받고, 빈 bind는 이미지 내용을 가린다\nmkdir empty\n[ \"$(docker run --rm -v ct-exam-patterns-v2:/etc/apk alpine:3.22 ls /etc/apk | wc -l)\" -gt 0 ] && echo \"빈 볼륨: /etc/apk 내용 복사됨\"   # → 빈 볼륨: /etc/apk 내용 복사됨\n[ \"$(docker run --rm -v \"$PWD/empty\":/etc/apk alpine:3.22 ls /etc/apk | wc -l)\" -eq 0 ] && echo \"빈 bind: /etc/apk가 비어 보임\"       # → 빈 bind: /etc/apk가 비어 보임\n~~~\n\n## 7. 도입 전략 — 레거시 컨테이너화 판단\n| 기준 | 컨테이너화 적합 | 신중·부적합 |\n|---|---|---|\n| 상태 | 무상태, 세션 외부화 | 대형 상태 DB(운영 성숙도 필요) |\n| 의존성 | 리눅스 사용자 공간만 | 특정 커널 모듈, 하드웨어 동글, MAC·IP 고정 라이선스 |\n| 설정·로그 | 환경 변수·파일 외부화, 표준 출력 로그 | 하드코딩 경로, 로컬 파일 로그 회전 |\n| 확장 | 수평 확장, 짧은 시작 | 단일 인스턴스 전제, 긴 워밍업 |\n- 단계: 평가(의존성 목록) → 리호스트(그대로 이미지화, 비루트·헬스체크 추가) → 리팩터(12-Factor) → 오케스트레이션(쿠버네티스는 다음 계층).\n\n## 8. 실행 — 답안 키워드 셀프 체크\n~~~python\n# 내 답안 초안에서 채점 키워드가 몇 개 들어갔는지 확인\nanswer = \"\"\"컨테이너는 호스트 커널을 공유하는 격리된 프로세스이며 네임스페이스로 보이는 범위를,\ncgroups로 자원을 제한한다. 이미지는 OverlayFS 레이어로 공유된다. VM은 하이퍼바이저 위 게스트 OS를 쓴다.\"\"\"\nkeys = ['커널 공유', '네임스페이스', 'cgroups', 'OverlayFS', '하이퍼바이저', 'seccomp', '격리 수준', '밀도']\nnorm = answer.replace('\\n', ' ')\nalias = {'커널 공유': ['커널을 공유', '커널 공유']}\nhit = [k for k in keys if any(a in norm for a in alias.get(k, [k]))]\nmiss = [k for k in keys if k not in hit]\nprint(f'커버 {len(hit)}/{len(keys)} = {len(hit) / len(keys):.0%}')   # 커버 5/8 = 62%\nprint('빠진 키워드:', ', '.join(miss))                               # 빠진 키워드: seccomp, 격리 수준, 밀도\n~~~\n- 사이트의 서술형 화면도 같은 방식(키워드 포함 여부)으로 커버율을 센다. 빠진 키워드가 곧 다음에 복습할 단서 질문이다.\n\n> 기술사 포인트: 어떤 컨테이너 문제든 \"정의 → 구조도 → 비교표 → 실행·사례 → 한계·동향 → 견해\" 골격에 맞추고, 오개념 교정표의 바른 표현(격리된 프로세스, 불변 이미지, 다이제스트 고정)을 문장에 그대로 녹이면 채점 키워드를 놓치지 않는다.",
 "sum": "컨테이너 문제는 VM 비교, 격리 기술, 이미지·OCI, 런타임 구조, 보안·공급망, 도입 전략 형태로 나올 수 있으며 정의→구조도→비교표→실행·사례→한계·동향→견해 골격으로 답한다. 10점형은 목적·수단·대상·분류를 담은 한 문장 정의로 시작한다. 경량 VM, 이미지=컨테이너, 볼륨=bind 같은 오개념을 바른 표현으로 교정해 두는 것이 득점의 핵심이다.",
 "essay": {
  "q": "기업의 컨테이너 기술 도입에 대하여 가. 컨테이너와 가상머신의 구조 비교 나. 컨테이너 구성 기술(격리·자원 제어·이미지 계층) 다. 레거시 애플리케이션 컨테이너화 판단 기준과 단계별 도입 전략을 설명하시오.",
  "intro": "컨테이너는 불변 이미지 기반 배포 단위로 클라우드 네이티브 전환의 출발점이지만, VM과 격리 경계가 달라 도입 대상 선별과 보안 설계가 함께 필요하다.",
  "body": [
   "가. 구조 비교: 하이퍼바이저·게스트 커널 vs 커널 공유·격리된 프로세스, 격리 수준·시작·밀도·이미지 크기·보안 경계 비교표",
   "나. 구성 기술: 네임스페이스(pid·net·mnt·user 등), cgroups v2 자원 제어, OverlayFS 레이어·copy-up, OCI 이미지·런타임 표준과 dockerd→containerd→runc 구조",
   "다. 판단 기준: 무상태·설정 외부화·표준 출력 로그·수평 확장 적합, 커널 모듈·하드웨어 라이선스·대형 상태 DB 신중",
   "라. 단계 전략: 평가 → 리호스트(비루트·헬스체크) → 리팩터(12-Factor) → 오케스트레이션, 공급망 보안(SBOM·스캐닝·서명) 병행"
  ],
  "concl": "컨테이너 도입은 기술 교체가 아니라 배포 단위를 불변 이미지로 바꾸는 운영 모델 전환이므로, 워크로드 선별과 보안 기준선을 먼저 세우고 단계적으로 확장해야 한다.",
  "kw": [
   "커널 공유",
   "하이퍼바이저",
   "네임스페이스",
   "cgroups",
   "OverlayFS",
   "OCI",
   "불변 이미지",
   "12-Factor",
   "SBOM"
  ]
 },
 "rel": [
  "ct-container-concept",
  "ct-namespaces",
  "op-volumes"
 ]
}
);
