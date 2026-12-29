//! Janelas separadas: cada tela do menu principal pode abrir na dela. Terminais e bots vieram antes e têm
//! os próprios comandos em lib.rs. O que cada janela mostra fica em src/JanelaDeTela.tsx.

use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

/// Tela, nome no título da janela e tamanho em que ela nasce.
const TELAS: [(&str, &str, f64, f64); 5] = [
    ("editor", "Editor", 1000.0, 720.0),
    ("graph", "Grafo", 1100.0, 760.0),
    ("kanban", "Kanban", 1100.0, 700.0),
    ("notas", "Anotações", 960.0, 680.0),
    ("quadros", "Quadros", 1200.0, 780.0),
];
/// O rótulo de cada janela é isto mais o nome da tela (também em capabilities/default.json e janelas.ts).
const PREFIXO: &str = "tela-";
const ABRIU_OU_FECHOU: &str = "tela-solta";
const DADOS: &str = "dados-mudaram";

/// O que uma janela precisa receber fica guardado até ela buscar: uma recém-criada ainda não está ouvindo.
static RECADOS: Mutex<BTreeMap<String, Vec<Value>>> = Mutex::new(BTreeMap::new());

#[derive(Serialize, Clone)]
struct Solta<'a> {
    tela: &'a str,
    aberta: bool,
}

#[derive(Serialize, Clone)]
struct Mudou<'a> {
    /// Janela que gravou: ela já sabe.
    de: &'a str,
    assunto: &'a str,
}

/// Abre a tela na janela dela ou, se já estiver aberta, traz para a frente.
/// `async` porque, no Windows, criar janela na linha principal trava o app.
#[tauri::command]
pub async fn janela_abrir(tela: String, recado: Option<Value>, app: AppHandle) -> Result<(), String> {
    let (nome, titulo, largura, altura) = *TELAS.iter().find(|t| t.0 == tela).ok_or("Tela desconhecida")?;
    let rotulo = format!("{PREFIXO}{nome}");
    if let Some(r) = recado {
        RECADOS.lock().unwrap_or_else(|e| e.into_inner()).entry(rotulo.clone()).or_default().push(r);
    }
    if let Some(janela) = app.get_webview_window(&rotulo) {
        let _ = janela.unminimize();
        let _ = janela.set_focus();
        return app.emit_to(&rotulo, "recado", ()).map_err(|e| e.to_string());
    }
    tauri::WebviewWindowBuilder::new(&app, &rotulo, tauri::WebviewUrl::App("index.html".into()))
        .title(format!("IGNIS - {titulo}"))
        .inner_size(largura, altura)
        .min_inner_size(480.0, 360.0)
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
    app.emit(ABRIU_OU_FECHOU, Solta { tela: nome, aberta: true }).map_err(|e| e.to_string())
}

/// Entrega os recados desta janela, uma vez só.
#[tauri::command]
pub fn janela_recados(window: WebviewWindow) -> Vec<Value> {
    RECADOS.lock().unwrap_or_else(|e| e.into_inner()).remove(window.label()).unwrap_or_default()
}

/// Traz para a frente a janela que pediu, mesmo minimizada.
#[tauri::command]
pub fn janela_mostrar(window: WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Uma janela fechou: a tela volta para o menu da principal.
pub fn fechou(app: &AppHandle, rotulo: &str) {
    if let Some(tela) = rotulo.strip_prefix(PREFIXO) {
        let _ = app.emit(ABRIU_OU_FECHOU, Solta { tela, aberta: false });
    }
}

/// Conta às outras janelas que um dado do usuário mudou no disco, para nenhuma mostrar o que já não é.
pub fn contar(window: &WebviewWindow, assunto: &str) {
    let app = window.app_handle();
    if app.webview_windows().len() > 1 {
        let _ = app.emit(DADOS, Mudou { de: window.label(), assunto });
    }
}
