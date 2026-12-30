// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `ignis term ...` é o comando usado pelos agentes: responde e sai, sem abrir janela.
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().is_some_and(|a| a == "term") {
        std::process::exit(ignis_lib::comando_term(&args[1..]));
    }
    // `ignis guarda ...` é chamado antes de cada comando de um bot: diz se pode e sai.
    if args.first().is_some_and(|a| a == "guarda") {
        std::process::exit(ignis_lib::comando_guarda(&args[1..]));
    }
    ignis_lib::run()
}
