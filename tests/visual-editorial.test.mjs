import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import article, { markdownToHtml, renderInlineMarkdown } from "../api/article.js";
import articles from "../api/articles.js";
import sitemap from "../api/sitemap.js";
const example={slug:"demo-artikkel",title:"Et nyttig eksempel",summary:"Et konkret svar",markdown:"## Første spørsmål\nEt svar.",image_url:"https://www.chatgenius.pro/assets/apps/realtyflow.jpg",tags:["image-alt:RealtyFlow visning","editorial:visual-sales-2027"],published_at:"2026-12-29T12:00:00Z"};
async function render(handler,payload,req={}) {
  const prior=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,json:async()=>payload});
  let code,body;const headers={};const res={setHeader:(k,v)=>headers[k]=v,status(n){code=n;return this;},send(v){body=v;return this;}};
  try { await handler(req,res); } finally { globalThis.fetch=prior; }
  return {code,headers,body};
}
test("article listing includes usable images, text links, and valid schema; filters placeholders",async()=>{
  const {code,body}=await render(articles,{items:[example,{...example,slug:"unsafe",image_url:"https://evil.example/track.jpg"},{slug:"placeholder",title:"ChatGenius.pro – article (Instagram)"}]});
  assert.equal(code,200);assert.match(body,/src="https:\/\/www.chatgenius.pro\/assets\/apps\/realtyflow.jpg"/);assert.match(body,/alt="RealtyFlow visning"/);assert.match(body,/href="\/artikler\/demo-artikkel"/);assert.match(body,/"@type":"ItemList"/);assert.doesNotMatch(body,/evil\.example|placeholder/);
});
test("article keeps meaningful first heading and only skips duplicate H1; escapes unsafe markup",()=>{
  assert.match(markdownToHtml("## Første spørsmål\nSvar","Annen tittel"),/<h2>Første spørsmål<\/h2>/);assert.equal(markdownToHtml("# Tittel\n## Spørsmål","Tittel"),"<h2>Spørsmål</h2>");assert.match(markdownToHtml("<script>bad</script>"),/&lt;script&gt;/);
  assert.doesNotMatch(renderInlineMarkdown("[bad](/\\evil.example/path)"),/<a /);
  assert.match(renderInlineMarkdown("[Les mer](/nettsider/)"),/href="\/nettsider\/"/);
});
test("detail article cover, editorial author and retrieval",async()=>{
  const {code,body}=await render(article,{item:example},{query:{slug:example.slug}});
  assert.equal(code,200);assert.match(body,/<h2>Første spørsmål<\/h2>/);assert.match(body,/alt="RealtyFlow visning"/);assert.match(body,/ChatGenius.pro – redaksjonelt innhold/);assert.match(body,/"author":\{"@type":"Organization"/);
  const x=await render(article,{item:{...example,image_url:"https://evil.example/x.jpg"}},{query:{slug:example.slug}});assert.doesNotMatch(x.body,/evil\.example/);
});
test("sitemap includes service pages and actual article, excludes invalid slugs",async()=>{
  const {code,body}=await render(sitemap,{items:[example,{slug:"../../untrusted",title:"Invalid"}]});
  assert.equal(code,200);for(const path of ["/nettsider/","/spill/","/seo-aeo-geo/","/artikler/demo-artikkel"])assert.ok(body.includes("https://www.chatgenius.pro"+path));assert.doesNotMatch(body,/untrusted/);
});
test("homepage has six-plus relevant images and curated article links",async()=>{
  const home=await readFile(new URL("../index.html",import.meta.url),"utf8");assert.match(home,/href="\/nettsider\/">Prøv en nettside/);assert.equal((home.match(/class="studio-card-media"/g)||[]).length,8);assert.ok(home.includes("/artikler/seo-aeo-geo-sjekkliste-bedrifter"));assert.doesNotMatch(home,/studio-card-index/);
});

test("owned SVG covers map to raster photos for sharing", async()=>{const {body}=await render(article,{item:{...example,image_url:"https://www.chatgenius.pro/assets/demosites/cinematic-design-preview.svg"}},{query:{slug:example.slug}});assert.match(body,/og:image" content="https:\/\/www.chatgenius.pro\/assets\/editorial\/cinematic-nettside.jpg"/);});
