#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde_json::{json, Value};
use tao::{event::{Event, WindowEvent}, event_loop::{ControlFlow, EventLoopBuilder}, window::WindowBuilder};
use wry::WebViewBuilder;

const KEYS: [&str; 3] = ["CLAUDE_CODE_PROXY_RESOLVES_HOSTS", "DISABLE_TELEMETRY", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"];
fn summarize(config: &Value) -> Value {
    let mut settings = serde_json::Map::new();
    for key in KEYS { settings.insert(key.into(), match config.get("env").and_then(|v| v.get(key)) {
        None => json!("未设置"), Some(Value::String(v)) if v == "1" => json!("1"),
        Some(Value::String(v)) if v.is_empty() => json!("空字符串"), Some(_) => json!("已设置其他值（隐藏）")
    }); }
    let mut proxies = serde_json::Map::new();
    for key in ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy"] {
        proxies.insert(key.into(), json!(config.get("env").and_then(|v|v.get(key)).and_then(Value::as_str).is_some_and(|v|!v.is_empty()) || std::env::var(key).is_ok_and(|v|!v.is_empty())));
    }
    json!({"settings":settings,"proxyConfigured":proxies,"scope":"用户配置与本工具环境；不代表运行中 Claude、项目覆盖或系统代理最终状态"})
}
fn config() -> Value {
    let dir = std::env::var_os("CLAUDE_CONFIG_DIR").map(std::path::PathBuf::from).or_else(||std::env::var_os("USERPROFILE").map(|p|std::path::PathBuf::from(p).join(".claude")));
    let Some(dir) = dir else {return json!({"error":"无法确定用户配置目录"})};
    match std::fs::read_to_string(dir.join("settings.json")) {
        Ok(raw) => match serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) {Ok(v) if v.is_object()=>summarize(&v), _=>json!({"error":"配置 JSON 无效"})},
        Err(_) => json!({"error":"配置不存在或无法读取"})
    }
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let event_loop = EventLoopBuilder::<String>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let window = WindowBuilder::new().with_title("本地网络检查").with_inner_size(tao::dpi::LogicalSize::new(1100.,820.)).build(&event_loop)?;
    let html = include_str!("../index.html").replace("__TOKEN__", "desktop");
    let webview = WebViewBuilder::new()
        .with_custom_protocol("network".into(), move |_, _| wry::http::Response::builder().header("Content-Type", "text/html; charset=utf-8").body(std::borrow::Cow::Owned(html.clone().into_bytes())).unwrap())
        .with_url("network://localhost/")
        .with_navigation_handler(|url| url == "http://network.localhost/" || url == "network://localhost/")
        .with_ipc_handler(move |req| {
            if req.body() == "config" { let _ = proxy.send_event(format!("window.resolveConfig({});",config())); }
            else if let Some(data) = req.body().strip_prefix("export:") {
                if data.len() > 1_000_000 { return; }
                let data=data.to_owned(); let proxy=proxy.clone();
                std::thread::spawn(move || {
                    let message = match rfd::FileDialog::new().set_file_name("network-report.json").add_filter("JSON", &["json"]).save_file() {
                        Some(path)=>if std::fs::write(path,data).is_ok(){"报告已保存"}else{"保存失败"},None=>"已取消保存"
                    }; let _=proxy.send_event(format!("document.querySelector('#status').textContent={};",json!(message)));
                });
            }
        }).build(&window)?;
    event_loop.run(move |event,_,flow| { *flow=ControlFlow::Wait; match event {
        Event::WindowEvent{event:WindowEvent::CloseRequested,..}=>*flow=ControlFlow::Exit,
        Event::UserEvent(script)=>{let _=webview.evaluate_script(&script);}, _=>{}
    }});
}
#[cfg(test)] mod tests {use super::*;
    #[test] fn secrets_are_not_returned(){let result=summarize(&json!({"env":{"ANTHROPIC_AUTH_TOKEN":"SECRET","HTTPS_PROXY":"http://user:secret@localhost","DISABLE_TELEMETRY":"unexpected-secret"}})).to_string();assert!(!result.contains("SECRET"));assert!(!result.contains("user:secret"));assert!(!result.contains("unexpected-secret"));}
    #[test] fn missing_and_enabled_are_distinct(){let result=summarize(&json!({"env":{"DISABLE_TELEMETRY":"1"}}));assert_eq!(result["settings"]["DISABLE_TELEMETRY"],"1");assert_eq!(result["settings"]["CLAUDE_CODE_PROXY_RESOLVES_HOSTS"],"未设置");}
}
