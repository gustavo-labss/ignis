//! Git da tela nova. Nesta etapa, só leitura. As regras ficam em arquivos sem Tauri, para os
//! testes; o que a interface chama fica em `comandos.rs`.

mod base;
pub mod comandos;
mod historico;
mod refs;
mod resumo;

#[cfg(test)]
mod testes;
