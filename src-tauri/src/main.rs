#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};
use tauri_plugin_shell::ShellExt;
use std::sync::Arc;
use tokio::sync::Mutex;

struct AppState {
    server_running: bool,
}

#[tauri::command]
async fn scale_deployment(
    namespace: String,
    name: String,
    replicas: i32,
) -> Result<String, String> {
    // Send command to the Go server via HTTP or implement kubectl directly
    let client = reqwest::Client::new();
    let resp = client
        .post("http://localhost:8080/api/scale")
        .json(&serde_json::json!({
            "namespace": namespace,
            "name": name,
            "replicas": replicas
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if resp.status().is_success() {
        Ok(format!("Scaled {} to {} replicas", name, replicas))
    } else {
        Err("Failed to scale deployment".into())
    }
}

#[tauri::command]
async fn restart_deployment(namespace: String, name: String) -> Result<String, String> {
    let client = reqwest::Client::new();
    let resp = client
        .post("http://localhost:8080/api/restart")
        .json(&serde_json::json!({
            "namespace": namespace,
            "name": name
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if resp.status().is_success() {
        Ok(format!("Restarting {}", name))
    } else {
        Err("Failed to restart deployment".into())
    }
}

#[tauri::command]
fn get_cluster_contexts() -> Vec<String> {
    // Parse kubeconfig for available contexts
    // For now, return placeholder
    vec!["default".to_string()]
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let handle = app.handle().clone();

            // Start the Go sidecar server
            tauri::async_runtime::spawn(async move {
                let shell = handle.shell();
                let (mut rx, _child) = shell
                    .sidecar("kubestar-server")
                    .expect("failed to create sidecar command")
                    .spawn()
                    .expect("failed to spawn sidecar");

                // Log sidecar output
                while let Some(event) = rx.recv().await {
                    if let tauri_plugin_shell::process::CommandEvent::Stdout(line) = event {
                        println!("[server] {}", String::from_utf8_lossy(&line));
                    }
                }
            });

            // Set up system tray
            let quit = MenuItem::with_id(app, "quit", "Quit Kubestar", true, None::<&str>)?;
            let show = MenuItem::with_id(app, "show", "Show Window", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Kubestar")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        app.exit(0);
                    }
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            scale_deployment,
            restart_deployment,
            get_cluster_contexts
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
