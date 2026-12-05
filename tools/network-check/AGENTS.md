# Local Network Check

Independent Rust desktop tool; no OneAI runtime dependency. `src/main.rs` owns the native window and allowlisted local configuration inspection; `index.html` owns WebView probes and report export. Legacy Node launcher remains for reference. Never expose credentials or change user configuration. Network failures are unknown, not safe. Do not infer account safety from language, fonts or IP differences. Run `cargo test` and `cargo build --release` after edits. The standalone UI uses Chinese text directly; OneAI translation modules are not dependencies.
