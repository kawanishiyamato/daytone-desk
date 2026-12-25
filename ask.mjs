// Claudeへの相談（Macの壁紙版だけ）。予定・タスク・天気を渡し、ノートはClaudeが読み取り専用で探す。
import {native} from "./native.mjs";
import {deskContext,addSuggestedTask} from "./app.mjs";
const $=id=>document.getElementById(id);
const presets={
  today:["今日の段取り","今この時刻から今日の終わりまでの段取りを組んでください。予定、タスク、天気、最近のノートを踏まえ、最初に手をつける1つを決めてください。残り時間が少なければ、無理に詰めず明日に回すものも示してください。"],
  tomorrow:["明日の準備","明日の予定を1つずつ見て、今日のうちに準備しておくことを洗い出してください。関係するノートがあれば読んで、具体的に書いてください。"],
  week:["今週のふり返り","直近7日間の日記とノートを読み、進んだこと、止まっていること、くり返し出てくる悩みを整理し、次の1週間で試すことを1つ提案してください。"]
};
let running=false,history=[],last=null;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const status=text=>{$("askStatus").textContent=text};
const obsidian=(action,params)=>{location.href="obsidian://"+action+"?"+Object.entries({vault:"Obsidian",...params}).map(([k,v])=>k+"="+encodeURIComponent(v)).join("&")};
const asText=r=>[r.answer,r.plan.length?"## 段取り\n"+r.plan.map(p=>"- "+[p.time,p.title].filter(Boolean).join(" ")+(p.note?"（"+p.note+"）":"")).join("\n"):"",r.tasks.length?"## タスク\n"+r.tasks.map(t=>"- [ ] "+t.title+"（"+t.minutes+"分）").join("\n"):"",r.notes.length?"## 参考にしたノート\n"+r.notes.map(n=>"- [["+n.path.replace(/\.md$/,"")+"]]").join("\n"):""].filter(Boolean).join("\n\n");
function draw(r){
  const box=$("askResult");box.replaceChildren(el("h3",r.headline),el("p",r.answer,"ask-answer"));
  if(r.plan.length){
    const list=el("ol","","ask-plan");
    r.plan.forEach(p=>{const li=el("li");li.append(el("time",p.time),el("b",p.title));if(p.note)li.append(el("small",p.note));list.append(li)});
    box.append(el("h4","段取り"),list);
  }
  if(r.tasks.length){
    box.append(el("h4","タスクの提案"));
    r.tasks.forEach(t=>{
      const row=el("div","","ask-task"),add=el("button",t.added?"追加ずみ":"追加","smallbtn");
      add.type="button";add.disabled=Boolean(t.added);
      add.onclick=()=>{try{addSuggestedTask(t);t.added=true;add.disabled=true;add.textContent="追加ずみ";save()}catch{status("タスクを保存できませんでした。")}};
      row.append(el("span",t.title),el("small",[t.due.slice(5).replace("-","/"),t.minutes+"分"].filter(Boolean).join(" · ")),add);box.append(row);
    });
  }
  if(r.notes.length){
    box.append(el("h4","参考にしたノート"));
    r.notes.forEach(n=>{const b=el("button",n.path.split("/").pop().replace(/\.md$/,""),"smallbtn ask-note");b.type="button";b.title=n.why;b.onclick=()=>obsidian("open",{file:n.path});box.append(b)});
  }
  const keep=el("button","この内容をObsidianに保存","secondary");keep.type="button";
  keep.onclick=()=>obsidian("new",{name:"Claudeの提案 "+new Date().toLocaleString("sv-SE",{timeZone:"Asia/Tokyo"}).slice(0,16).replace(":",""),content:asText(r)});
  box.append(keep);
}
function save(){try{localStorage.setItem("desk-ask-last",JSON.stringify(last))}catch{}}
function busy(on){
  running=on;$("askSend").textContent=on?"中止":"相談する";$("askText").disabled=on;
  document.querySelectorAll("[data-ask]").forEach(b=>{b.disabled=on});
  $("askOpen").textContent=on?"考え中…":"相談する";
}
async function ask(label,question){
  if(running||!question)return;
  busy(true);status("予定とタスクを確認しています…");
  try{
    const reply=JSON.parse(await window.webkit.messageHandlers.ask.postMessage({question,context:JSON.stringify(deskContext()),history:JSON.stringify(history.slice(-3))}));
    if(reply.error){status(reply.error);return}
    last={label,at:Date.now(),result:reply.result};history.push({question,answer:asText(reply.result)});
    draw(reply.result);save();$("askText").value="";
    status(label+" · "+new Date().toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tokyo"})+" · 続けて質問できます");
    $("askDialog").scrollTop=0;
  }catch{status("Claudeを呼び出せませんでした。もう一度お試しください。")}
  finally{busy(false)}
}
if(native){
  $("askOpen").hidden=false;
  $("askOpen").onclick=()=>{
    if(!last)try{last=JSON.parse(localStorage.getItem("desk-ask-last"));if(last){draw(last.result);status("前回: "+last.label+" · "+new Date(last.at).toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tokyo"}))}}catch{last=null}
    $("askDialog").showModal();
  };
  $("askClose").onclick=()=>$("askDialog").close();
  document.querySelectorAll("[data-ask]").forEach(b=>{b.onclick=()=>ask(...presets[b.dataset.ask])});
  $("askForm").onsubmit=e=>{e.preventDefault();if(running){window.webkit.messageHandlers.ask.postMessage({cancel:true});return}ask("相談",$("askText").value.trim())};
  document.addEventListener("askprogress",e=>{if(running)status(e.detail)});
}
