// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `icarus term ...` é o comando usado pelos agentes: responde e sai, sem abrir janela.
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().is_some_and(|a| a == "term") {
        std::process::exit(icarus_lib::comando_term(&args[1..]));
    }
    icarus_lib::run()
}
