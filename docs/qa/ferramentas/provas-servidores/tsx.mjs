import {servidor,ponto,abre,mem,encerra} from './fw.mjs'; import fs from 'node:fs';
const F='/tmp/cto-lsp-aval/fw',R=F+'/proj-nest',B='/tmp/cto-lsp-aval/pk/_typescript_typescript-darwin-arm64_7.1.2/package/lib/tsc';
fs.mkdirSync(R+'/src',{recursive:true});fs.writeFileSync(R+'/tsconfig.json',JSON.stringify({compilerOptions:{target:'es2022',module:'commonjs',moduleResolution:'node10',ignoreDeprecations:'6.0',rootDir:'src',outDir:'dist',sourceMap:true,strict:true,experimentalDecorators:true,emitDecoratorMetadata:true,types:['node']},include:['src']}));
fs.writeFileSync(R+'/nest-cli.json','{"sourceRoot":"src"}');
fs.writeFileSync(R+'/src/app.service.ts',`import { Injectable } from '@nestjs/common';
@Injectable()
export class AppService {
  saudacao(nome: string) {
    const texto = 'ola ' + nome;
    return texto;
  }
}
`);
const base=`import 'reflect-metadata';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppService } from './app.service';
@Controller()
export class AppController {
  constructor(private readonly servico: AppService) {}
  @Get()
  oi() {
    const r = this.servico.saudacao('ignis');
    return r;
  }
}
@Module({ controllers: [AppController], providers: [AppService] })
class AppModule {}
NestFactory.create(AppModule).then((a) => a.listen(process.env.PORTA!)).then(() => console.log('NO AR'));
`;fs.writeFileSync(R+'/src/main.ts',base);
const s=servidor('ts7 nest',R,B,['--lsp','--stdio'],{disableAutomaticTypeAcquisition:true});await s.pronto;
const T=base.replace("this.servico.saudacao('ignis')","this.servico.");const u=abre(s,R,'src/main.ts','typescript',T);
await ponto(s,u,T,'= this.servico.','servico injetado');const g=await s.pede('textDocument/diagnostic',{textDocument:{uri:u}});console.log('avisos',(g.items||[]).map(d=>d.message.slice(0,80)));console.log('memoria',mem(s.p.pid),'MB');encerra(s);
