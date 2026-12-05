# 本地网络检查

桌面版采用 Rust + Wry + 系统 WebView2。双击 `target/release/local-network-check.exe` 或 `start.cmd`，在应用窗口内点击「开始检测」。关闭窗口退出。运行不需要 Node.js、Rust 或 OneAI，但需要 Windows WebView2 Runtime。界面已嵌入 EXE，EXE 可单独复制。

构建：`cargo build --release`；测试：`cargo test`。依赖锁定在 Cargo.lock。Rust 负责只读配置检查和原生保存对话框，网页探针在应用内 WebView 执行，不代表 Chrome 或运行中 Claude 的路径。

结果以状态卡片、字段与解释展示；JSON 仅用于导出。实际验收结果见 [VALIDATION.md](VALIDATION.md) 。

桌面版不启动 HTTP 服务，通过限定 IPC 读取当前用户或 `CLAUDE_CONFIG_DIR` 指定的 settings.json；只返回三个开关的分类值和代理是否配置，不返回代理地址或凭据。不代表运行中 Claude、项目覆盖或系统代理最终状态。旧的 `server.mjs` 仅保留作参考，不是桌面启动依赖。

公网探针需要联网，第三方服务会看到请求出口。浏览器跨域限制、代理或超时可能导致部分检测未完成。结果展示实测证据，不提供封号概率、IP 信誉保证或地区合规判定。导出会隐藏 IP；语言与时区仍包含在报告内。没有实现付费 IP 情报查询和真实模型调用。
