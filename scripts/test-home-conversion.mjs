import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const home=read('index.html'),websites=read('nettsider/index.html'),lab=read('lab/index.html'),demosites=read('demosites/index.html');

import article from '../api/article.js';
import articles from '../api/articles.js';
const routes=JSON.parse(read('vercel.json')).routes;
const reviewedSlugs=new Set([
 'ny-nettside-sjekkliste-for-kjop',
 'fra-nettside-til-kundehenvendelse',
 'seo-aeo-geo-sjekkliste-bedrifter',
 'fra-regneark-til-arbeidsflyt'
]);
const articleSlug=url=>/^\/artikler\/([a-z0-9][a-z0-9-]{0,99})$/.exec(url.split(/[?#]/)[0])?.[1];
const routedArticle=url=>{
 const slug=articleSlug(url);
 return Boolean(slug&&reviewedSlugs.has(slug)&&routes.some(r=>r.dest==='/api/article?slug=$1'&&new RegExp('^'+r.src+'$').test(url.split(/[?#]/)[0]))&&fs.existsSync(path.join(root,'api/article.js')));
};
async function renderWithFixture(handler,req,payload,checkRequest){
 const prior=globalThis.fetch;
 globalThis.fetch=async url=>{
   if(checkRequest)checkRequest(new URL(url));
   return {ok:true,json:async()=>payload};
 };
 let status,content;
 const response={setHeader(){},status(code){status=code;return this;},send(body){content=body;return this;}};
 try{await handler(req,response);}finally{globalThis.fetch=prior;}
 return {status,content};
}

const isFile=url=>{
 const pathname=url.split(/[?#]/)[0];
 if(pathname==='/')return fs.existsSync(path.join(root,'index.html'));
 const relative=pathname.replace(/^\//,'').replace(/\/$/,'/index.html');
 if(!relative)return false;
 return fs.existsSync(path.join(root,relative))&&fs.statSync(path.join(root,relative)).isFile();
};
test('studio, websites and lab each have one H1 and their own canonical',()=>{
 for(const [file,html,canonical] of [['home',home,'/'],['nettsider',websites,'/nettsider/'],['lab',lab,'/lab/']]){
   assert.match(html,/<html lang="no">/,file);
   assert.equal((html.match(/<h1(?:\s|>)/g)||[]).length,1,file);
   assert.match(html,/<meta name="description"/,file);
   assert.ok(html.includes('rel="canonical" href="https://www.chatgenius.pro'+canonical+'"'),file);
 }
});
test('public homepage is a brand overview, with four distinct product destinations',()=>{
 assert.match(home,/Vi gjør ideer til/);
 assert.match(home,/chatboter/i);
 for(const target of ['/nettsider/','/spill/','/apper/','/skreddersydde-ai-systemer/']){
   assert.ok(home.includes('href="'+target+'"'),target);
 }
 assert.match(home,/https:\/\/altovena\.com\//);
 assert.doesNotMatch(home,/name="company"/);
 assert.doesNotMatch(home,/4 900 kr/);
});
test('all on-site links resolve to existing pages',()=>{
 for(const [name,html] of [['home',home],['nettsider',websites],['lab',lab]]){
  const urls=[...html.matchAll(/href="(\/[^"]*)"/g)].map(m=>m[1]);
  for(const url of urls){
   if(url==='/privacy-policy')continue; // explicit Vercel rewrite
   assert.ok(isFile(url)||routedArticle(url),name+' broken link: '+url);
  }
 }
});
test('all local static assets resolve',()=>{
 for(const [name,html] of [['home',home],['nettsider',websites],['lab',lab]]){
  const urls=[...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:svg|jpg|jpeg|png|webp|js|css))"/g)].map(m=>m[1]);
  for(const url of urls)assert.ok(isFile(url),name+' missing: '+url);
 }
});
test('websites landing passes company name to existing DemoSites form',()=>{
 assert.match(websites,/name="company"/);
 assert.match(websites,/action="\/demosites\/"/);
 assert.match(demosites,/URLSearchParams\(window.location.search\)\.get\('company'\)/);
 assert.match(demosites,/#order-form \[name="site_or_name"\]/);
});
test('website prices are consistent with DemoSites',()=>{
 for(const [name,start,monthly] of [['Basis','4 900','490'],['Standard','7 900','990'],['Premium','14 900','1 990']]){
   const rx=new RegExp(name+'[\\s\\S]{0,190}'+start+' kr[\\s\\S]{0,150}'+monthly+' kr\\/mnd');
   assert.match(websites,rx,name);
   assert.ok(demosites.includes(start+' kr + '+monthly+' kr/mnd'),name);
 }
});
test('lab still links to games, chess and apps',()=>{
 for(const url of ['/spill/','/spill/sjakk/','/apper/'])assert.ok(lab.includes('href="'+url+'"'),url);
});
test('studio homepage loads conversion tracking and real project visual, no VM2026 hero',()=>{
 assert.match(home,/assets\/search-discovery\.js/);
 assert.match(home,/assets\/apps\/realtyflow\.jpg/);
 assert.doesNotMatch(home,/vm2026\.jpg/);
});

test('curated article links resolve via the real CMS handlers and Vercel route',async()=>{
 const urls=[...new Set([...home.matchAll(/href="(\/artikler\/[^"]+)"/g)].map(m=>m[1]))];
 assert.deepEqual(new Set(urls.map(articleSlug)),reviewedSlugs);
 assert.ok(routes.some(r=>r.dest==='/api/articles'&&new RegExp('^'+r.src+'$').test('/artikler/')));
 const fixtures=urls.map(url=>({slug:articleSlug(url),title:articleSlug(url),summary:'Praktisk råd',markdown:'## Svar\nNyttig informasjon.'}));
 const listing=await renderWithFixture(articles,{}, {items:fixtures});
 assert.equal(listing.status,200);
 for(const url of urls){
   assert.ok(routedArticle(url),url);
   assert.ok(listing.content.includes('href="'+url+'"'),url);
   const slug=articleSlug(url), item=fixtures.find(x=>x.slug===slug);
   const result=await renderWithFixture(article,{query:{slug}},{item},request=>{
     assert.equal(request.hostname,'realtyflow.chatgenius.pro');
     assert.equal(request.searchParams.get('brand'),'chatgenius');
     assert.equal(request.searchParams.get('destination'),'artikler');
     assert.equal(request.searchParams.get('slug'),slug);
   });
   assert.equal(result.status,200);
   assert.ok(result.content.includes('rel="canonical" href="https://www.chatgenius.pro'+url+'"'),url);
 }
 const missing=await renderWithFixture(article,{query:{slug:'ikke-publisert'}},{item:null});
 assert.equal(missing.status,404);
 assert.equal(routedArticle('/artikler/ikke-publisert'),false);
});
