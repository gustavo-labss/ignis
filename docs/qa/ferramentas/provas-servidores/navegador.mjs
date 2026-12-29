import {S,sessao,proxima,mostra,pausa,fim} from './dap2.mjs'; import fs from 'node:fs'; import {execSync,spawn} from 'node:child_process';
const R='/tmp/cto-lsp-aval/fw/proj-vue',P='/tmp/cto-lsp-aval/perfil-nav';fs.rmSync(P,{recursive:true,force:true});
fs.writeFileSync(R+'/index.html','<div id="app"></div><script type="module" src="/src/main.ts"></script>');fs.writeFileSync(R+'/src/main.ts',"import { createApp } from 'vue'\nimport App from './App.vue'\ncreateApp(App).mount('#app')\n");
fs.writeFileSync(R+'/src/App.vue','<script setup lang="ts">\nimport { ref } from \'vue\'\nconst pessoa = ref({ nome: \'Ana\' })\nfunction conta(n: number) {\n  const dobro = n * 2\n  return dobro\n}\nsetInterval(() => conta(21), 500)\n</script>\n<template><p>{{ pessoa.nome }}</p></template>\n');
fs.writeFileSync(R+'/vite.config.mjs',"import vue from '@vitejs/plugin-vue'\nexport default { plugins: [vue()], server: { port: 48733, strictPort: true, host: '127.0.0.1' } }\n");
const v=spawn(process.execPath,[R+'/node_modules/vite/bin/vite.js'],{cwd:R});await pausa(2000);
const bin=execSync('find ~/Library/Caches/ms-playwright/chromium-* -type f -path "*MacOS/*" | grep -v Helper | grep -v Frameworks | head -1').toString().trim();console.log('navegador',bin.split('/').pop());
S.bps={[R+'/src/App.vue']:[5]};const raiz=sessao({type:'pwa-chrome',request:'launch',name:'nav',url:'http://127.0.0.1:48733/',webRoot:R,runtimeExecutable:bin,runtimeArgs:['--headless=new','--use-mock-keychain'],userDataDir:P},'launch');
let x=await proxima();mostra('ponto .vue',x);x.o.pede('next',{threadId:x.t});x=await proxima();mostra('passar',x);raiz.pede('disconnect',{terminateDebuggee:true});await pausa(1500);v.kill();await fim('perfil-nav');
