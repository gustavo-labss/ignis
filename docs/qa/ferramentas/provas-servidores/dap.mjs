import {spawn} from 'node:child_process'; import net from 'node:net';
const [,,tipo,prog,linha,porta,bin,...args]=process.argv; const cwd=prog.replace(/\/[^/]*$/,'');
const srv=spawn(bin,args,{cwd}); srv.stderr.on('data',d=>process.stderr.write(d)); 
setTimeout(()=>{console.log('TEMPO ESGOTADO');srv.kill();process.exit(1)},25000);
await new Promise(r=>setTimeout(r,1500)); const t0=performance.now(); let fim;const acabou=new Promise(r=>fim=r); let saida='';
function sessao(pai,cfg,req){ const s=net.connect(+porta,'127.0.0.1');let b=Buffer.alloc(0),seq=0;const esp=new Map();
 const env=m=>{const j=JSON.stringify({seq:++seq,...m});s.write(`Content-Length: ${Buffer.byteLength(j)}\r\n\r\n${j}`);return seq};
 const pede=(command,a)=>new Promise(r=>{esp.set(env({type:'request',command,arguments:a}),r)});
 s.on('data',async d=>{b=Buffer.concat([b,d]);for(;;){const i=b.indexOf('\r\n\r\n');if(i<0)return;const n=+/Content-Length: (\d+)/i.exec(b.slice(0,i))[1];if(b.length<i+4+n)return;const m=JSON.parse(b.slice(i+4,i+4+n));b=b.slice(i+4+n);trata(m)}});
 const passos=['next','stepOut','continue'];
 async function trata(m){ if(m.type==='response'){if(!m.success)console.log('ERRO',m.command,m.message);esp.get(m.request_seq)?.(m.body);return}
  if(m.type==='request'){env({type:'response',request_seq:m.seq,command:m.command,success:true,body:{}});if(m.command==='startDebugging'){console.log('sessao filha pedida');sessao(true,m.arguments.configuration,m.arguments.request)}return}
  if(m.event==='initialized'){await pede('setBreakpoints',{source:{path:prog},breakpoints:[{line:+linha}]});await pede('configurationDone',{})}
  if(m.event==='output'&&m.body.category==='stdout')saida+=m.body.output;
  if(m.event==='stopped'){const th=m.body.threadId;const st=(await pede('stackTrace',{threadId:th})).stackFrames;const sc=(await pede('scopes',{frameId:st[0].id})).scopes;const v=(await pede('variables',{variablesReference:sc[0].variablesReference})).variables;
   console.log('parou',m.body.reason,'linha',st[0].line,'pilha',st.slice(0,3).map(f=>f.name).join(' < '),'| vars',v.slice(0,5).map(x=>x.name+'='+x.value).join(', '),Math.round(performance.now()-t0)+'ms');await pede(passos.shift()??'continue',{threadId:th})}
  if(m.event==='terminated'&&(pai||tipo==='debugpy'))setTimeout(fim,300)}
 s.on('connect',async()=>{const c=pede('initialize',{adapterID:tipo,clientID:'ignis',linesStartAt1:true,columnsStartAt1:true,pathFormat:'path',supportsStartDebuggingRequest:true});await c;pede(req,cfg)});}
const base={request:'launch',program:prog,cwd,console:'internalConsole',__pendingTargetId:undefined};
sessao(false,tipo==='pwa-node'?{...base,type:'pwa-node',name:'t',outputCapture:'std'}:{...base,type:'python',python:cwd+'/.venv/bin/python',redirectOutput:true},'launch');
await acabou; console.log('saida:',saida.trim()); srv.kill(); setTimeout(()=>process.exit(0),300);
