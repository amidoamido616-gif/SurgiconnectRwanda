import {build} from 'vite'
process.env.VITE_HOME_DIRECTORY='sample'
const base='/'
await build({base,build:{outDir:'dist/render-web'},plugins:[{
 name:'pages-preview',enforce:'pre',
 transform(code,id){
 if(!id.includes('/src/')||!id.endsWith('.tsx'))return
 code=code.replace(/"\/(mark\.svg|surgical-team\.png|anatomy\.png|adm")/g,'"'+base+'$1')
 if(id.endsWith('/src/main.tsx')){
 code=code.replace(/const Portal = lazy[\s\S]*?(?=const MapView)/,'')
 code=code.slice(0,code.indexOf('function App()'))+`
const docs="/docs";
document.addEventListener("click",e=>{
 const a=(e.target as Element).closest("a");
 const href=a?.getAttribute("href") || "";
 if(href==="/docs")return;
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


import {cpSync,rmSync} from 'node:fs'
rmSync('dist/render-web/anatomy.png',{force:true})
for(const target of ['deployment/backend/web','assessment-api/web']){
 cpSync('dist/render-web',target,{recursive:true})
}
