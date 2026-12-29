import {S,sessao,proxima,mostra,pausa,fim} from './dap2.mjs'; import fs from 'node:fs';
const modo=process.argv[3],O='/tmp/cto-lsp-aval/fw/proj-nest',R='/private/tmp/cto-lsp-aval/fw/nest-'+modo,PORTA=modo==='watch'?'48731':'48732';
fs.rmSync(R,{recursive:true,force:true});fs.mkdirSync(R);for(const f of ['src','tsconfig.json','nest-cli.json','package.json'])fs.cpSync(O+'/'+f,R+'/'+f,{recursive:true});fs.symlinkSync(O+'/node_modules',R+'/node_modules');
const sv=R+'/src/app.service.ts',mn=R+'/src/main.ts';S.bps={[mn]:[10]};
const args=[R+'/node_modules/@nestjs/cli/bin/nest.js','start'];if(modo==='watch')args.push('--watch');
const raiz=sessao({type:'pwa-node',request:'launch',name:'nest',cwd:R,runtimeExecutable:process.execPath,runtimeArgs:args,env:{PORTA},console:'internalConsole',outputCapture:'std',autoAttachChildProcesses:true,sourceMaps:true,outFiles:[R+'/dist/**/*.js']},'launch');
const noar=async n=>{while((S.saida.match(/NO AR/g)??[]).length<n)await pausa(200)};
await noar(1);console.log(modo,'no ar');let r=fetch('http://127.0.0.1:'+PORTA).then(x=>x.text());
let x=await proxima();mostra('ponto',x);x.o.pede('stepIn',{threadId:x.t});x=await proxima();mostra('entrar',x);x.o.pede('next',{threadId:x.t});x=await proxima();mostra('passar',x);x.o.pede('stepOut',{threadId:x.t});x=await proxima();mostra('sair',x);x.o.pede('continue',{threadId:x.t});console.log('resposta',await r);
if(modo==='watch'){fs.writeFileSync(sv,fs.readFileSync(sv,'utf8').replace("'ola '","'oi '"));await noar(2);console.log('recarregou');r=fetch('http://127.0.0.1:'+PORTA).then(x=>x.text());x=await proxima();mostra('ponto apos recarregar',x);x.o.pede('continue',{threadId:x.t});console.log('resposta',await r)}
const th=(await x.o.pede('threads',{})).threads[0];x.o.pede('pause',{threadId:th.id});await pausa(300);fetch('http://127.0.0.1:'+PORTA).catch(()=>{});x=await proxima();mostra('pausar',x);
raiz.pede('disconnect',{terminateDebuggee:true});await fim('nest-'+modo);
