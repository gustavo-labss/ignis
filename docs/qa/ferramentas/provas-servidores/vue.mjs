import {servidor,ponto,abre,mem,encerra} from './fw.mjs'; import fs from 'node:fs';
const F='/tmp/cto-lsp-aval/fw',R=F+'/proj-vue',N=process.execPath,M=F+'/vue-srv/node_modules';
fs.mkdirSync(R+'/src',{recursive:true});fs.writeFileSync(R+'/tsconfig.json',JSON.stringify({compilerOptions:{target:'esnext',module:'esnext',moduleResolution:'bundler',strict:true,lib:['esnext','dom']},include:['src']}));fs.writeFileSync(R+'/src/App.vue','<template></template>');
const ts=servidor('ts6+plugin',R,N,[M+'/typescript-language-server/lib/cli.mjs','--stdio'],{disableAutomaticTypingAcquisition:true,plugins:[{name:'@vue/typescript-plugin',location:M+'/@vue/language-server',languages:['vue']}],tsserver:{path:M+'/typescript/lib/tsserver.js'}});
const vue=servidor('vue',R,N,[M+'/@vue/language-server/bin/vue-language-server.js','--stdio','--tsdk='+M+'/typescript/lib'],{typescript:{tsdk:M+'/typescript/lib'}});
vue.notif['tsserver/request']=async a=>{for(const [id,command,args] of (Array.isArray(a[0])?a:[a])){const r=await ts.pede('workspace/executeCommand',{command:'typescript.tsserverRequest',arguments:[command,args]});vue.avisa('tsserver/response',Array.isArray(a[0])?[[id,r?.body]]:[id,r?.body])}};
await Promise.all([ts.pronto,vue.pronto]);
const T=`<script setup lang="ts">
import { ref } from 'vue'
const pessoa = ref({ nome: 'Ana', idade: 3 })
const lista = [{ rua: 'A', numero: 1 }]
pessoa.value.
</script>
<template>
  <p>{{ pessoa. }}</p>
  <li v-for="casa in lista" :key="casa.">x</li>
</template>
`;
const u=abre(ts,R,'src/App.vue','vue',T);abre(vue,R,'src/App.vue','vue',T);
await ponto(ts,u,T,'pessoa.value.','script');for(const s of [vue,ts]){await ponto(s,u,T,'{{ pessoa.','template {{ }}');await ponto(s,u,T,':key="casa.','template v-for')}
console.log('memoria',mem(ts.p.pid),'+',mem(vue.p.pid),'MB');encerra(ts,vue);
