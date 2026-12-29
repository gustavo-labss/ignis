import {servidor,abre,encerra} from './fw.mjs'; import fs from 'node:fs'; import {execSync} from 'node:child_process';
const q=process.argv[2],F='/tmp/cto-lsp-aval/fw',D='/tmp/cto-lsp-aval/ata-'+q,N=process.execPath;fs.rmSync(D,{recursive:true,force:true});fs.mkdirSync(D+'/home',{recursive:true});fs.mkdirSync(D+'/p');process.env.HOME=D+'/home';process.env.npm_config_cache=D+'/home/npm';
fs.writeFileSync(D+'/p/package.json','{"name":"p","dependencies":{"lodash":"4"}}');const T="const _ = require('lodash');\n_.\n";fs.writeFileSync(D+'/p/a.js',T);
const V=F+'/vue-srv/node_modules',G=F+'/ng-srv/node_modules';
const s=q==='ts6'?servidor(q,D+'/p',N,[V+'/typescript-language-server/lib/cli.mjs','--stdio'],{disableAutomaticTypingAcquisition:true,tsserver:{path:V+'/typescript/lib/tsserver.js'}}):servidor(q,D+'/p',N,[G+'/@angular/language-server/index.js','--stdio','--tsProbeLocations',G,'--ngProbeLocations',G],{});
await s.pronto;const u=abre(s,D+'/p','a.js','javascript',T);s.pede('textDocument/completion',{textDocument:{uri:u},position:{line:1,character:2}});const v=new Set();
for(let i=0;i<30;i++){execSync('ps -A -o pid=,ppid=,command=').toString().split('\n').filter(l=>/npm|typingsInstaller/.test(l)&&l.includes(D)||/npm install/.test(l)).forEach(l=>v.add(l.trim().slice(0,160)));await new Promise(r=>setTimeout(r,250))}
console.log(q,'npm/instalador:',[...v],'arquivos em HOME',execSync(`find ${D}/home -type f | wc -l`).toString().trim());encerra(s);
