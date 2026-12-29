import {spawn,execSync} from 'node:child_process'; import net from 'node:net';
setTimeout(()=>{console.log('TEMPO ESGOTADO',S.saida.slice(-400));srv.kill();process.exit(1)},30000);
export const porta=+process.argv[2]; const srv=spawn(process.execPath,['/tmp/cto-lsp-aval/pk/jsd/js-debug/src/dapDebugServer.js',String(porta),'127.0.0.1'],{cwd:'/tmp/cto-lsp-aval'});srv.stderr.on('data',d=>process.stderr.write(d));
export const pausa=ms=>new Promise(r=>setTimeout(r,ms)); await pausa(1200);
export const S={bps:{},saida:'',sess:[],fila:[],aguarda:[]};
const parou=x=>{const w=S.aguarda.shift();w?w(x):S.fila.push(x)}; export const proxima=()=>S.fila.length?Promise.resolve(S.fila.shift()):new Promise(r=>S.aguarda.push(r));
export function sessao(cfg,req){const s=net.connect(porta,'127.0.0.1');let b=Buffer.alloc(0),seq=0;const esp=new Map(),o={cfg};S.sess.push(o);
 const env=m=>{const j=JSON.stringify({seq:++seq,...m});s.write(`Content-Length: ${Buffer.byteLength(j)}\r\n\r\n${j}`);return seq};
 o.pede=(command,a)=>new Promise(r=>{esp.set(env({type:'request',command,arguments:a}),r)});
 s.on('data',d=>{b=Buffer.concat([b,d]);for(;;){const i=b.indexOf('\r\n\r\n');if(i<0)return;const n=+/Content-Length: (\d+)/i.exec(b.slice(0,i))[1];if(b.length<i+4+n)return;const m=JSON.parse(b.slice(i+4,i+4+n));b=b.slice(i+4+n);trata(m)}});s.on('error',()=>{});
 async function trata(m){if(m.type==='response'){if(!m.success)console.log('ERRO',m.command,JSON.stringify(m.body??m.message).slice(0,300));esp.get(m.request_seq)?.(m.body);return}
  if(m.type==='request'){env({type:'response',request_seq:m.seq,command:m.command,success:true,body:{}});if(m.command==='startDebugging')sessao(m.arguments.configuration,m.arguments.request);return}
  if(m.event==='initialized'){for(const [path,l] of Object.entries(S.bps))await o.pede('setBreakpoints',{source:{path},breakpoints:l.map(line=>({line}))});await o.pede('configurationDone',{})}
  if(m.event==='output'&&m.body.category!=='telemetry')S.saida+=m.body.output;
  if(m.event==='stopped'){const t=m.body.threadId,f=(await o.pede('stackTrace',{threadId:t})).stackFrames;const sc=(await o.pede('scopes',{frameId:f[0].id})).scopes;const v=(await o.pede('variables',{variablesReference:sc[0].variablesReference})).variables;
   parou({o,t,motivo:m.body.reason,onde:(f[0].source?.path??'').split('/').pop()+':'+f[0].line,pilha:f.slice(0,3).map(x=>x.name),vars:v.slice(0,4).map(x=>x.name+'='+x.value)})}}
 s.on('connect',async()=>{await o.pede('initialize',{adapterID:cfg.type,clientID:'ignis',linesStartAt1:true,columnsStartAt1:true,pathFormat:'path',supportsStartDebuggingRequest:true});o.pede(req,cfg)});return o}
export const mostra=(r,x)=>console.log(r,x.motivo,x.onde,'|',x.pilha.join(' < '),'|',x.vars.join(', '));
export const vivos=t=>execSync('ps -A -o pid=,command=').toString().split('\n').filter(l=>l.includes(t)&&!l.includes('teste/')&&!l.includes('dapDebug')).map(l=>l.trim().slice(0,130));
export const fim=async t=>{await pausa(1500);console.log('sobraram apos parar:',vivos(t));srv.kill();await pausa(700);console.log('sobraram apos fechar o depurador:',vivos(t));process.exit(0)};
