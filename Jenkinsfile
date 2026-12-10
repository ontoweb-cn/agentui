// AgentUI 宿主 CI/发版流水线(华为集群 Jenkins,http://<jenkins-host>:32080/)
//
// 前置(管理员一次性):
//   1. agent 需 Node 20+(node 在 PATH)与 Docker;
//   2. 凭据管理器(Manage Jenkins → Credentials)添加 usernamePassword 凭据,
//      ID 固定为 harbor-agentui-release——用户/密码取发版机
//      ~/.config/agentui/harbor-robots/agentui-release.env 的
//      HARBOR_USER / HARBOR_SECRET(robot$intellect+agentui-release,push+pull);
//   3. 新建任务:Pipeline → Pipeline script from SCM → 本仓库 gitee URL(dev 分支)。
//
// 日常:仅验证(类型检查 + 双侧测试);勾选 RELEASE 或推送 tag 进入发版:
//   镜像 = hub.wust.edu.cn/intellect/agentui:$IMAGE_TAG,
//   PLUGIN_BUNDLE_IMAGE 非空时拉取 wargame 插件 bundle 镜像解包烤入。
// Tag 发版:Jenkins 任务需为 Multibranch Pipeline 并开启 tag discovery,
//   推送 vX.Y.Z tag 时自动 RELEASE=true,IMAGE_TAG 取去掉 v 前缀的 tag。
// 职责边界(2026-10-15):agentui 是前端宿主,wargame 的 CI/CD 归
//   cognitive-wargame 仓(其 Jenkinsfile 参数化发布 wargamesrv 镜像与
//   插件 bundle 镜像);本仓只消费成品 bundle 镜像,不再拉取其源码打包。
// 安全:全部参数在进 shell 前经白名单校验(评审 S1——params 经 env 进入 sh 的
// 双引号串不防 $( ) 命令替换与前导 - 的参数注入,故先在 Groovy 侧拒绝)。
pipeline {
  agent any

  options {
    timestamps()
    disableConcurrentBuilds()
    timeout(time: 40, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '50'))
  }

  parameters {
    booleanParam(name: 'RELEASE', defaultValue: false,
      description: '勾选则构建并推送正式镜像到 Harbor(否则仅验证)')
    string(name: 'IMAGE_TAG', defaultValue: '',
      description: '镜像 tag(手动构建时使用;留空=取 package.json 版本;tag 触发时自动取 TAG_NAME 去 v 前缀)')
    string(name: 'PLUGIN_BUNDLE_IMAGE', defaultValue: '',
      description: '插件 bundle 镜像(cognitive-wargame CI 发布,如 hub.wust.edu.cn/intellect/wargame-plugin-bundle:0d8b07d);留空=纯宿主镜像')
    string(name: 'PLUGIN_BUNDLE_ARTIFACT_URL', defaultValue: '',
      description: '插件 bundle tarball URL(hTTPS,如 Harbor OCI artifact 导出地址);与 PLUGIN_BUNDLE_IMAGE 二选一;留空=纯宿主镜像')
    string(name: 'PLUGIN_BUNDLE_SHA256', defaultValue: '',
      description: 'PLUGIN_BUNDLE_ARTIFACT_URL 对应的 tarball sha256(64 位 hex,必填)')
    string(name: 'SMOKE_URL', defaultValue: '',
      description: '发版后冒烟基址(如 https://agentui.wust.edu.cn);留空跳过冒烟')
    booleanParam(name: 'BOOTSTRAP_BASE_IMAGE', defaultValue: false,
      description: '首次使用 Harbor 基础镜像时勾选:从 1ms.run 拉取 node:20-alpine 并推送到 Harbor')
    string(name: 'SUBPATH', defaultValue: '',
      description: '子路径部署名(如 tgc)。留空=根路径形态,用根 Dockerfile;填了=用 deploy/subpath/Dockerfile 构建到该子路径')
    string(name: 'VITE_BFF_BASE', defaultValue: '',
      description: 'BFF 基址(子路径形态必填,如 /tgc/api/bff)。留空=构建缺省 /api/bff;同域已有根路径门户时必须改')
    string(name: 'VITE_BRAND', defaultValue: '',
      description: '品牌:留空=Intellect(缺省,现有部署不变);tgc=品牌化实例(标识由 BRAND_PACK_DIR 品牌包注入,标识资产不在本仓)')
    string(name: 'BRAND_PACK_DIR', defaultValue: '',
      description: '品牌包目录(workspace 相对路径,含 brand/<品牌>/{assets,brand.env});VITE_BRAND=tgc 时必填,标识资产与文案由构建期注入')
  }

  environment {
    IMAGE_REPO = 'hub.wust.edu.cn/intellect/agentui'
  }

  stages {
    stage('参数校验') {
      steps {
        script {
          // IMAGE_TAG 在「解析版本」统一校验（tag 触发时以 TAG_NAME 为准）
          if (params.PLUGIN_BUNDLE_IMAGE?.trim() &&
              !(params.PLUGIN_BUNDLE_IMAGE.trim() =~ '^hub\\.wust\\.edu\\.cn/[A-Za-z0-9._/-]+:[A-Za-z0-9._-]+$')) {
            error("PLUGIN_BUNDLE_IMAGE 非法(仅允许 hub.wust.edu.cn/<repo>:<tag> 形态): '${params.PLUGIN_BUNDLE_IMAGE}'")
          }
          // 子路径形态：SUBPATH 与 VITE_BFF_BASE 必须成对出现，且前缀一致
          def sub = params.SUBPATH?.trim() ?: ''
          def bff = params.VITE_BFF_BASE?.trim() ?: ''
          if (sub && !(sub ==~ /^[a-z0-9][a-z0-9-]{0,30}$/)) {
            error("SUBPATH 非法(仅小写字母数字与连字符): '${sub}'")
          }
          if (bff && !(bff ==~ /^\/[A-Za-z0-9._\/-]+$/)) {
            error("VITE_BFF_BASE 非法(必须以 / 开头): '${bff}'")
          }
          if (sub && !bff) {
            error('子路径形态必须同时填 VITE_BFF_BASE(如 /tgc/api/bff);否则前端会打到根路径实例的 BFF')
          }
          // 品牌与形态必须成对：根路径=缺省品牌，子路径=tgc 品牌。
          // 2026-12-04 事故：根路径镜像误传 VITE_BRAND=tgc，使 ai.wust.edu.cn 与
          // ai.wust.edu.cn/tgc 渲染出同一套 UI（浏览器标题/校徽/登录页大标题全同）。
          // 品牌是构建期注入（vite.config.ts htmlInjectData + src/utils/brand.ts），
          // 运行时无法纠正，只能重出镜像——所以必须在此拦截。
          def brand = params.VITE_BRAND?.trim() ?: ''
          if (brand && !(brand in ['default', 'tgc'])) {
            error("VITE_BRAND 非法(只能是 default 或 tgc): '${brand}'")
          }
          if (!sub && brand == 'tgc') {
            error('根路径形态禁止 VITE_BRAND=tgc:根门户应保持缺省 Intellect 品牌,'
                + 'tgc 品牌只用于 SUBPATH=tgc 的子路径实例')
          }
          if (sub && brand != 'tgc') {
            error("子路径形态必须传 VITE_BRAND=tgc:否则 /${sub} 会渲染成根门户的缺省品牌,两实例 UI 无法区分")
          }
          // 第四道防呆(品牌包,见 tgc-aihub-web 仓 docs/brand-pack-design.md):
          // 标识资产/文案不在本仓(开源边界),tgc 构建缺品牌包会产出无校徽的
          // 半品牌镜像——参数校验阶段直接拦截。
          def brandPack = params.BRAND_PACK_DIR?.trim() ?: ''
          if (brand == 'tgc' && !brandPack) {
            error('VITE_BRAND=tgc 必须提供 BRAND_PACK_DIR(品牌包目录,含 brand/tgc/{assets,brand.env});'
                + '标识资产与文案不在本仓,由部署方品牌包构建期注入')
          }
          // 评审 P1 硬化:BRAND_PACK_DIR 会进入 sh 单引号插值与 readFile 路径,
          // 必须白名单校验(单引号逃逸 = shell 注入;'..' = readFile 路径穿越),
          // 与 SUBPATH/VITE_BFF_BASE 的校验纪律对齐。
          if (brandPack && !(brandPack ==~ /^[A-Za-z0-9._\/-]+$/)) {
            error("BRAND_PACK_DIR 非法(仅允许字母数字与 . _ / -): '${brandPack}'")
          }
          if (brandPack?.contains('..')) {
            error("BRAND_PACK_DIR 禁止路径穿越片段 '..': '${brandPack}'")
          }
          // D2 载体切换(2026-10-21):tarball artifact 模式
          if (params.PLUGIN_BUNDLE_ARTIFACT_URL?.trim()) {
            if (!(params.PLUGIN_BUNDLE_ARTIFACT_URL.trim() ==~ /^https:\/\/[^\s'"]+$/)) {
              error("PLUGIN_BUNDLE_ARTIFACT_URL 非法(仅允许 https URL): '${params.PLUGIN_BUNDLE_ARTIFACT_URL}'")
            }
            if (!(params.PLUGIN_BUNDLE_SHA256?.trim() ==~ /^[a-fA-F0-9]{64}$/)) {
              error('PLUGIN_BUNDLE_ARTIFACT_URL 模式必须提供 64 位 hex 的 PLUGIN_BUNDLE_SHA256')
            }
          }
          if (params.PLUGIN_BUNDLE_IMAGE?.trim() && params.PLUGIN_BUNDLE_ARTIFACT_URL?.trim()) {
            error('PLUGIN_BUNDLE_IMAGE 与 PLUGIN_BUNDLE_ARTIFACT_URL 只能二选一')
          }
        }
      }
    }

    stage('解析版本') {
      steps {
        script {
          // tag 触发优先: v0.4.2 -> 0.4.2；tag 构建自动进入发版
          // 手动构建未填 IMAGE_TAG 时跟随 package.json，避免默认值滞后导致误发旧版本
          def rawTag = env.TAG_NAME?.trim()
          def manual = params.IMAGE_TAG?.trim()
          def pkgVersion = readJSON(file: 'package.json').version?.trim()
          def effective = rawTag ? rawTag.replaceFirst('^v', '') : (manual ?: pkgVersion)
          if (!effective) {
            error('无法确定镜像 tag：请填写 IMAGE_TAG，或确保 package.json 含 version')
          }
          if (!(effective ==~ /^[A-Za-z0-9._-]+$/)) {
            error("镜像 tag 非法(仅允许字母数字与 . _ -,不得为空): '${effective}'")
          }
          env.EFFECTIVE_TAG = effective
          env.IS_RELEASE = (params.RELEASE || rawTag) ? 'true' : 'false'
          echo "构建来源=${rawTag ? 'tag:' + rawTag : '手动'}，镜像 tag=${effective}，发版=${env.IS_RELEASE}"
        }
      }
    }

    stage('准备基础镜像') {
      when { expression { env.IS_RELEASE == 'true' && params.BOOTSTRAP_BASE_IMAGE } }
      steps {
        withCredentials([usernamePassword(
            credentialsId: 'harbor-agentui-release',
            usernameVariable: 'HARBOR_USER',
            passwordVariable: 'HARBOR_SECRET')]) {
          sh 'echo "$HARBOR_SECRET" | docker login hub.wust.edu.cn -u "$HARBOR_USER" --password-stdin'
          sh '''
            IMG=hub.wust.edu.cn/intellect/node:20-alpine
            if docker manifest inspect "$IMG" >/dev/null 2>&1; then
              echo "基础镜像已存在: $IMG"
              exit 0
            fi
            for SRC in \
              hub.wust.edu.cn/dockerhub/library/node:20-alpine \
              hub.wust.edu.cn/proxy/library/node:20-alpine \
              docker.m.daocloud.io/library/node:20-alpine \
              docker.nju.edu.cn/library/node:20-alpine \
              docker.1ms.run/library/node:20-alpine
            do
              echo "尝试基础镜像源: $SRC"
              if docker pull "$SRC"; then
                docker tag "$SRC" "$IMG"
                docker push "$IMG"
                echo "已转存: $SRC -> $IMG"
                exit 0
              fi
            done
            echo "所有基础镜像源均不可达，请手动推送 node:20-alpine 到 $IMG" >&2
            exit 1
          '''
        }
      }
    }

    stage('依赖安装') {
      steps {
        sh 'node --version'
        // bff 为根 workspaces 成员,根 lock 统一钉版,无需单独 install(评审 Q1)
        // Jenkins agent 目前为 Node 20，而 devDependencies 中 chromatic>=17 要求 Node >=22；
        // chromatic 不参与构建/测试，使用 --engine-strict=false 解除安装阻断。
        // 后续应把 Jenkins agent 镜像升级到 Node 22，并移除该参数。
        sh 'npm ci --no-audit --no-fund --engine-strict=false'
      }
    }

    stage('验证') {
      parallel {
        stage('宿主:tsc + jest(含 coverage 阈值)') {
          steps {
            sh 'npm run type-check'
            // maxWorkers 显式对齐 cgroup 限额:容器内 os.cpus() 可见宿主全部核
            // (无 lxcfs),jest 默认开核数-1 个 worker 会严重超配(华为集群实测)
            sh 'npm test -- --maxWorkers=4'
          }
        }
        stage('BFF:tsc + vitest') {
          steps {
            dir('bff') {
              sh 'npm run type-check'
              sh 'npm test -- --maxWorkers=3'
            }
          }
        }
      }
    }

    stage('拉取插件 bundle') {
      when { expression { env.IS_RELEASE == 'true' &&
        (params.PLUGIN_BUNDLE_IMAGE?.trim() || params.PLUGIN_BUNDLE_ARTIFACT_URL?.trim()) } }
      steps {
        script {
          if (params.PLUGIN_BUNDLE_ARTIFACT_URL?.trim()) {
            // D2 tarball 模式(2026-10-21):curl + sha256 + tar,无需 docker daemon
            sh """
              bash scripts/consume-plugin-bundle.sh \\
                --url '${params.PLUGIN_BUNDLE_ARTIFACT_URL.trim()}' \\
                --sha256 '${params.PLUGIN_BUNDLE_SHA256.trim()}'
            """
          } else {
            // 旧镜像模式(过渡期保留):bundle 镜像由 cognitive-wargame CI 发布;
            // 此处解包进构建上下文 —— Dockerfile 的
            // COPY deploy/plugin-bundles/ /opt/bundled-plugins/ 机制不变。
            sh '''
              docker pull "$PLUGIN_BUNDLE_IMAGE"
              cid=$(docker create "$PLUGIN_BUNDLE_IMAGE")
              mkdir -p deploy/plugin-bundles
              docker cp "$cid":/opt/bundled-plugins/. deploy/plugin-bundles/
              docker rm "$cid" >/dev/null
            '''
          }
        }
        script {
          // D6:登记「宿主镜像 ↔ 插件版本 ↔ 产物摘要」三元
          def src = params.PLUGIN_BUNDLE_ARTIFACT_URL?.trim()
          def sha = params.PLUGIN_BUNDLE_SHA256?.trim()
          if (!src) {
            src = params.PLUGIN_BUNDLE_IMAGE.trim()
            sha = sh(returnStdout: true,
              script: 'docker inspect --format "{{index .RepoDigests 0}}" "$PLUGIN_BUNDLE_IMAGE" | cut -d@ -f2').trim()
          }
          sh "bash scripts/write-release-metadata.sh --source '${src}' --sha256 '${sha}' --image-tag '${env.EFFECTIVE_TAG}'"
        }
      }
    }

    stage('镜像构建') {
      when { expression { env.IS_RELEASE == 'true' } }
      steps {
        script {
          if (params.PLUGIN_BUNDLE_IMAGE?.trim() || params.PLUGIN_BUNDLE_ARTIFACT_URL?.trim()) {
            echo "发版镜像含插件 bundle:${params.PLUGIN_BUNDLE_ARTIFACT_URL?.trim() ?: params.PLUGIN_BUNDLE_IMAGE.trim()}"
          } else {
            echo '发版纯宿主镜像(无插件,应用页为空)——确认这是预期(评审 Q4)'
          }
        }
        withCredentials([usernamePassword(
            credentialsId: 'harbor-agentui-release',
            usernameVariable: 'HARBOR_USER',
            passwordVariable: 'HARBOR_SECRET')]) {
          // 基础镜像来自私有 Harbor，构建前必须先登录
          sh 'echo "$HARBOR_SECRET" | docker login hub.wust.edu.cn -u "$HARBOR_USER" --password-stdin'
          // 声明式 pipeline 的 steps 里不能直接写 Groovy 语句（def/if），
          // 必须包在 script { } 里 —— 否则整个 Jenkinsfile 编译失败：
          //   WorkflowScript: 240: Expected a step @ line 240, column 11.
          // 这曾导致 tag 触发的构建**从未成功过**（v0.2.x 镜像全靠手工构建）。
          script {
            def sub = params.SUBPATH?.trim() ?: ''
            if (sub) {
              // 子路径形态：镜像仓库也带后缀，避免覆盖根路径镜像
              def bffBase = params.VITE_BFF_BASE.trim()
              echo "子路径构建：SUBPATH=${sub} VITE_BFF_BASE=${bffBase}"
              def brand = params.VITE_BRAND?.trim() ?: ''
              // 品牌包注入(标识资产/文案不在本仓):assets 拷进构建上下文
              // (Dockerfile COPY . . 带入),brand.env 解析为 --build-arg。
              def brandArgs = ''
              def brandPack = params.BRAND_PACK_DIR?.trim() ?: ''
              if (brand == 'tgc') {
                sh "test -f '${brandPack}/brand.env' && test -f '${brandPack}/assets/logo.png'"
                sh "mkdir -p public/brand/tgc && cp '${brandPack}/assets/'* public/brand/tgc/"
                def envFile = readFile("${brandPack}/brand.env")
                envFile.eachLine { line ->
                  def kv = (line =~ /^\s*(VITE_BRAND_[A-Z_]+)='(.*)'\s*$/)
                  if (kv.matches()) {
                    // 评审 P2 加固:值含单引号会使正则捕获越界并破坏下方 shell
                    // 单引号配对(供应链纵深,品牌包为受信仓库仍 fail-fast)
                    if (kv[0][2].contains("'")) {
                      error("品牌包 ${brandPack}/brand.env 的 ${kv[0][1]} 值含单引号(解析歧义,拒绝注入)")
                    }
                    brandArgs += " --build-arg ${kv[0][1]}='${kv[0][2]}'"
                  }
                }
                if (!(brandArgs =~ /VITE_BRAND_APP_NAME/)) {
                  error("品牌包 ${brandPack}/brand.env 未解析到 VITE_BRAND_APP_NAME(检查 KEY='VALUE' 格式)")
                }
                echo "品牌包已注入:${brandPack}(标识字符串经 --build-arg 进构建)"
              }
              sh """docker build -f deploy/subpath/Dockerfile \\
                --build-arg SUBPATH=${sub} \\
                --build-arg VITE_BFF_BASE=${bffBase} \\
                --build-arg VITE_BRAND=${brand} \\
                ${brandArgs} \\
                -t "${env.IMAGE_REPO}-${sub}:${env.EFFECTIVE_TAG}" ."""
            } else {
              sh 'docker build -t "$IMAGE_REPO:$EFFECTIVE_TAG" .'
            }
          }
        }
      }
    }

    stage('品牌形态校验') {
      // 构建后、推送前拦截「根路径镜像带 tgc 品牌」这类只能靠重出镜像修复的错误。
      // 判定依据是镜像内 index.html（title + brand/tgc/ 资源），见脚本头注释。
      when { expression { env.IS_RELEASE == 'true' } }
      steps {
        script {
          def sub = params.SUBPATH?.trim() ?: ''
          def expect = sub ? 'tgc' : 'default'
          def repoName = sub ? "${env.IMAGE_REPO}-${sub}" : env.IMAGE_REPO
          sh "bash scripts/verify-image-brand.sh '${repoName}:${env.EFFECTIVE_TAG}' ${expect}"
        }
      }
    }

    stage('镜像推送') {
      when { expression { env.IS_RELEASE == 'true' } }
      steps {
        withCredentials([usernamePassword(
            credentialsId: 'harbor-agentui-release',
            usernameVariable: 'HARBOR_USER',
            passwordVariable: 'HARBOR_SECRET')]) {
          sh 'echo "$HARBOR_SECRET" | docker login hub.wust.edu.cn -u "$HARBOR_USER" --password-stdin'
          script {
            // 子路径形态推送带后缀的仓库（与构建阶段一致）
            def sub = params.SUBPATH?.trim() ?: ''
            def repoName = sub ? "${env.IMAGE_REPO}-${sub}" : env.IMAGE_REPO
            def pushRef = "${repoName}:${env.EFFECTIVE_TAG}"
            // Harbor 偶发 EOF(2026-10-13 本机实测),自动重试一次(评审 Q3)
            retry(2) {
              sh "docker push ${pushRef}"
              sh "docker manifest inspect ${pushRef} >/dev/null"
            }
          }
        }
      }
    }

    stage('冒烟验证') {
      when { expression { env.IS_RELEASE == 'true' && params.SMOKE_URL?.trim() } }
      steps {
        sh "bash scripts/smoke-deploy.sh '${params.SMOKE_URL.trim()}'"
      }
    }
  }

  post {
    always {
      // 失败路径也要归档发版元数据（存在才归档），再清 workspace
      archiveArtifacts artifacts: 'deploy/release-metadata.json', allowEmptyArchive: true
      // 失败路径也要清凭据:push 失败时 robot token 不得残留 agent(评审 S2)
      script {
        if (env.IS_RELEASE == 'true') {
          sh 'docker logout hub.wust.edu.cn || true'
        }
      }
      deleteDir()
    }
  }
}
