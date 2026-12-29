import {servidor,ponto,abre,mem,encerra} from './fw.mjs'; import fs from 'node:fs';
const F='/tmp/cto-lsp-aval/fw',R=F+'/proj-ng',N=process.execPath,M=F+'/ng-srv/node_modules';
fs.mkdirSync(R+'/src',{recursive:true});fs.writeFileSync(R+'/tsconfig.json',JSON.stringify({compilerOptions:{target:'es2022',module:'es2022',moduleResolution:'bundler',strict:true,experimentalDecorators:true,lib:['es2022','dom']},angularCompilerOptions:{strictTemplates:true},include:['src']}));
const C=`import { Component } from '@angular/core';
@Component({ selector: 'app-root', templateUrl: './app.html' })
export class App { pessoa = { nome: 'Ana', idade: 3 }; lista = [{ rua: 'A', numero: 1 }]; }
@Component({ selector: 'app-dois', template: '<p>{{ outra. }}</p>' })
export class Dois { outra = { cidade: 'X', uf: 'Y' }; }
`;
const H=`<p>{{ pessoa. }}</p>
@for (casa of lista; track casa.rua) { <li>{{ casa. }}</li> }
`;
fs.writeFileSync(R+'/src/app.ts',C);fs.writeFileSync(R+'/src/app.html','<p></p>');
const s=servidor('angular',R,N,[M+'/@angular/language-server/index.js','--stdio','--tsProbeLocations',M,'--ngProbeLocations',M],{});await s.pronto;
abre(s,R,'src/app.ts','typescript',C);const u=abre(s,R,'src/app.html','html',H);
await ponto(s,u,H,'{{ pessoa.','template HTML');await ponto(s,u,H,'{{ casa.','template @for');
await ponto(s,u.replace('app.html','app.ts'),C,'{{ outra.','template dentro do .ts');console.log('memoria',mem(s.p.pid),'MB');encerra(s);
