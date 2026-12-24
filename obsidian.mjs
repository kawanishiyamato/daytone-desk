import {native} from "./native.mjs";
const $=id=>document.getElementById(id);
const vault="Obsidian";
const open=(action,params={})=>{
  const query=Object.entries({vault,...params}).map(([k,v])=>k+"="+encodeURIComponent(v)).join("&");
  location.href="obsidian://"+action+"?"+query;
};
let latest="";
$("noteLatest").onclick=()=>latest?open("open",{file:latest}):open("open");
$("noteMark").onclick=$("noteOpen").onclick=()=>open("open");
$("noteDaily").onclick=()=>open("daily");
$("noteNew").onclick=()=>open("new",{name:"メモ "+new Date().toLocaleString("sv-SE",{timeZone:"Asia/Tokyo"}).slice(0,16).replace(":","")});
async function refresh(){
  try{
    const response=await fetch("./api/notes",{cache:"no-store"});
    if(!response.ok)throw Error();
    const {items}=await response.json();
    latest=items[0]?.path||"";
    $("noteLatest").textContent=items.length?"最近のノート　"+items.map(n=>n.title).join(" ／ "):"保管庫を読み込めません。アクセスを許可してください。";
    $("noteLatest").title=latest?"「"+items[0].title+"」を開く":"";
  }catch{$("noteLatest").textContent="ノートを取得できませんでした"}
}
if(native){refresh();setInterval(()=>{if(!document.hidden)refresh()},60000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()})}
