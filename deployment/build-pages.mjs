import {build} from 'vite'
process.env.VITE_HOME_DIRECTORY='sample'
const base='/surgiconnect-web/'
await build({base,build:{outDir:'dist/pages-release'},plugins:[{
 name:'pages-preview',enforce:'pre',
 transform(code,id){
 if(!id.includes('/src/')||!id.endsWith('.tsx'))return
 code=code.replace(/"\/(mark\.svg|surgical-team\.png|anatomy\.png|adm")/g,'"'+base+'$1')
 if(id.endsWith('/src/main.tsx')){
 code=code.replace(/const Portal = lazy[\s\S]*?(?=const MapView)/,'')
 code=code.slice(0,code.indexOf('function App()'))+`
const docs="https://surgiconnectrwanda.onrender.com/docs";
document.addEventListener("click",e=>{
 const a=(e.target as Element).closest("a");
 const href=a?.getAttribute("href") || "";
 if(!href.startsWith("/")&&!/^#(login|register|patient|appointments|referrals)/.test(href))return;
 e.preventDefault();
 if(href==="/"||href==="/#home"){location.hash="home";window.scrollTo(0,0)}
 else if(href.startsWith("/hospitals"))location.hash="search";
 else location.assign(docs)
},true)
export const root=createRoot(document.getElementById("root")!);
root.render(<BrowserRouter><Boundary><div style={{background:"#082f49",color:"white",textAlign:"center",padding:"8px",fontSize:14}}>Demo directory · Fictional facilities only · <a style={{color:"white",textDecoration:"underline"}} href={docs}>Sign in and test referrals in Swagger</a></div><Landing/><Utilities/></Boundary></BrowserRouter>)
`
 }
 return code
 }
}]})

import {readFileSync,writeFileSync} from 'node:fs'
const manifest='dist/pages-release/site.webmanifest'
writeFileSync(manifest,readFileSync(manifest,'utf8').replaceAll('"/','"'+base))
writeFileSync('dist/pages-release/.nojekyll','')
