const $ = id => document.getElementById(id);
const API_BASE = "/api";
const esc = value => String(value ?? "—").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const formatUpdatedAt = value => {
  if(!value) return "Время пока неизвестно";
  const date=new Date(value);
  if(Number.isNaN(date.getTime())) return String(value);
  const now=new Date();
  const sameDay=date.toDateString()===now.toDateString();
  const datePart=sameDay?"Сегодня":date.toLocaleDateString("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric"});
  const timePart=date.toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
  return `${datePart} в ${timePart}`;
};
const updatedAtMarkup = (value,label="Последнее обновление") =>
  `<span class="updated-clock" aria-hidden="true">◷</span><span><b>${label}</b><strong>${esc(formatUpdatedAt(value))}</strong></span>`;
const num = value => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:8}) : "—";
};
const fixedDigits = (value,digits) => { const n=Number(value); return value===null||value===undefined||value===""||!Number.isFinite(n)?"—":n.toLocaleString("ru-RU",{minimumFractionDigits:digits,maximumFractionDigits:digits,useGrouping:true}); };
const navigation=document.querySelector("#primaryNavigation");
const mobileMenuToggle=document.querySelector("#mobileMenuToggle");
const mobileMenuCurrent=document.querySelector("#mobileMenuCurrent");
const pageButtons=[...document.querySelectorAll("#primaryNavigation button[data-page]")];
const pages=[...document.querySelectorAll(".page")];
const validPages=new Set(pages.map(page=>page.id));
function pageFromHash(){
  const match=String(location.hash||"").match(/^#page=([a-z0-9_-]+)$/i);
  return match&&validPages.has(match[1])?match[1]:null;
}
function activatePage(pageId,persist=false){
  if(!validPages.has(pageId)) pageId="dashboard";
  pageButtons.forEach(button=>button.classList.toggle("active",button.dataset.page===pageId));
  pages.forEach(page=>page.classList.toggle("active",page.id===pageId));
  const activeButton=pageButtons.find(button=>button.dataset.page===pageId);
  if(mobileMenuCurrent&&activeButton){
    mobileMenuCurrent.textContent=activeButton.dataset.title||activeButton.querySelector(".nav-item-copy strong")?.textContent||"Обзор";
  }
  if(persist){
    try{localStorage.setItem("cashflow-monitor-active-page",pageId);}catch(_){}
    // Keep the selected tab in the URL as a reliable refresh-safe fallback.
    if(location.hash!==`#page=${pageId}`) history.replaceState(null,"",`#page=${pageId}`);
  }
}
let savedPage=pageFromHash()||"dashboard";
try{
  const storedPage=localStorage.getItem("cashflow-monitor-active-page");
  if(!pageFromHash()&&storedPage&&validPages.has(storedPage)) savedPage=storedPage;
}catch(_){}
activatePage(savedPage);
if(navigation){
  try{
    const savedNavScroll=Number(localStorage.getItem("cashflow-monitor-nav-scroll"));
    requestAnimationFrame(()=>{
      if(!pageFromHash()&&savedNavScroll>0) navigation.scrollLeft=savedNavScroll;
      const active=pageButtons.find(button=>button.classList.contains("active"));
      if(active){
        const navRect=navigation.getBoundingClientRect(), buttonRect=active.getBoundingClientRect();
        if(buttonRect.left<navRect.left||buttonRect.right>navRect.right){
          const target=navigation.scrollLeft+(buttonRect.left-navRect.left)-(navigation.clientWidth-buttonRect.width)/2;
          navigation.scrollLeft=Math.max(0,Math.min(target,navigation.scrollWidth-navigation.clientWidth));
        }
      }
    });
  }catch(_){}
  navigation.addEventListener("scroll",()=>{
    try{localStorage.setItem("cashflow-monitor-nav-scroll",String(navigation.scrollLeft));}catch(_){}
  },{passive:true});
}
let mobileMenuScrollY=0;
function updateMobileMenuHeaderOffset(){
  const topbar=document.querySelector(".topbar");
  if(!topbar) return;
  const height=Math.ceil(topbar.getBoundingClientRect().height);
  document.documentElement.style.setProperty("--cf-topbar-height",`${height}px`);
}
updateMobileMenuHeaderOffset();
window.addEventListener("resize",updateMobileMenuHeaderOffset,{passive:true});
function setMobileMenuOpen(open){
  if(!mobileMenuToggle||!navigation) return;
  const isMobile=window.matchMedia("(max-width: 1100px)").matches;
  if(isMobile) updateMobileMenuHeaderOffset();
  const wasOpen=mobileMenuToggle.getAttribute("aria-expanded")==="true";
  if(open&&isMobile&&!wasOpen){
    mobileMenuScrollY=window.scrollY||document.documentElement.scrollTop||0;
    document.body.style.position="fixed";
    document.body.style.top=`-${mobileMenuScrollY}px`;
    document.body.style.left="0";
    document.body.style.right="0";
    document.body.style.width="100%";
    document.body.style.overflow="hidden";
    document.body.classList.add("mobile-menu-open");
  }else if(!open&&isMobile&&wasOpen){
    document.body.style.position="";
    document.body.style.top="";
    document.body.style.left="";
    document.body.style.right="";
    document.body.style.width="";
    document.body.style.overflow="";
    document.body.classList.remove("mobile-menu-open");
    window.scrollTo(0,mobileMenuScrollY);
  }
  mobileMenuToggle.setAttribute("aria-expanded",String(open));
  mobileMenuToggle.classList.toggle("is-open",open);
  navigation.classList.toggle("is-open",open);
}
mobileMenuToggle?.addEventListener("click",()=>{
  setMobileMenuOpen(mobileMenuToggle.getAttribute("aria-expanded")!=="true");
});
window.addEventListener("resize",()=>{
  if(window.matchMedia("(min-width: 1101px)").matches&&mobileMenuToggle?.getAttribute("aria-expanded")==="true"){
    document.body.style.position="";
    document.body.style.top="";
    document.body.style.left="";
    document.body.style.right="";
    document.body.style.width="";
    document.body.style.overflow="";
    document.body.classList.remove("mobile-menu-open");
    mobileMenuToggle.setAttribute("aria-expanded","false");
    mobileMenuToggle.classList.remove("is-open");
    navigation?.classList.remove("is-open");
    window.scrollTo(0,mobileMenuScrollY);
  }
});

pageButtons.forEach(button=>button.addEventListener("click",()=>{
  activatePage(button.dataset.page,true);
  setMobileMenuOpen(false);
  // Start the newly selected section at its beginning, not at the previous page's scroll offset.
  window.scrollTo(0,0);
}));
document.addEventListener("keydown",event=>{
  if(event.key==="Escape") setMobileMenuOpen(false);
});
document.addEventListener("click",event=>{
  if(!event.target.closest("aside")) setMobileMenuOpen(false);
});
window.addEventListener("hashchange",()=>{
  const page=pageFromHash();
  if(page) activatePage(page,false);
});
async function api(path) {
  const response = await fetch(`${API_BASE}${path}`,{headers:{accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(45000)});
  const payload = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(payload.message||payload.error||`HTTP ${response.status}`);
  return payload;
}
function sourceCard(name,v) {
  const labels={blackbit:"BlackBit",winance:"Winance",erub:"еРубль"};
  const status=v?.status||"нет статуса";
  return `<article class="card"><div class="source-name">${esc(labels[name]||name)}</div><div class="source-state ${v?.ok?"live":status==="error"?"error":""}">${esc(status)}</div><div class="muted">${esc(v?.message||(v?.ok?"Источник отвечает":"Нет данных"))}</div><div class="market-updated">${updatedAtMarkup(v?.data?.receivedAt||v?.checkedAt,"Последнее обновление")}</div></article>`;
}
function renderRatesSources(snapshot){
  const root=$("ratesSources");
  if(!root) return;
  const sources=snapshot?.sources||{};
  const format=(value,unit="")=>{
    const n=Number(value);
    return Number.isFinite(n)&&n>0
      ? `${n.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:8})}${unit?` ${unit}`:""}`
      : "Курс пока недоступен";
  };
  const time=(value)=>formatUpdatedAt(value);
  const card=(title,source,rows)=>{
    const checked=source?.data?.receivedAt||source?.checkedAt;
    if(!source?.ok){
      return `<article class="card rate-source-card is-error">
        <header class="rate-source-head"><div class="source-name">${esc(title)}</div><span class="rate-status error">Нет данных</span></header>
        <p class="rate-error-message">${esc(source?.message||"Источник пока не вернул котировки")}</p>
        <footer class="rate-updated market-updated">${updatedAtMarkup(checked,"Последняя проверка")}</footer>
      </article>`;
    }
    return `<article class="card rate-source-card">
      <header class="rate-source-head"><div class="source-name">${esc(title)}</div><span class="rate-status live"><i></i> LIVE</span></header>
      <div class="rate-rows">${rows.length?(()=>{let current="";return rows.map(row=>{const heading=row.group&&row.group!==current?(current=row.group,`<div class="rate-group-title">${esc(row.group)}</div>`):"";return `${heading}<div class="rate-row"><span>${esc(row.label)}</span><strong>${esc(format(row.value,row.unit))}</strong></div>`}).join("")})():'<p class="muted">Котировки не найдены в ответе источника</p>'}</div>
      <footer class="rate-updated market-updated">${updatedAtMarkup(checked)}</footer>
    </article>`;
  };
  const bb=sources.blackbit, win=sources.winance, erub=sources.erub;
  const bbRows=bb?.data?[
    {group:"ECR / USDT",label:"Последняя цена",value:bb.data.pairs?.ecrUsdt?.data?.lastRate??bb.data.lastRate??bb.data.pair?.rate,unit:"USDT"},
    {group:"ECR / USDT",label:"Лучшая покупка · BID",value:bb.data.pairs?.ecrUsdt?.data?.bestBid??bb.data.bestBid,unit:"USDT"},
    {group:"ECR / USDT",label:"Лучшая продажа · ASK",value:bb.data.pairs?.ecrUsdt?.data?.bestAsk??bb.data.bestAsk,unit:"USDT"},
    {group:"ECT / USDT",label:"Последняя цена",value:bb.data.pairs?.ectUsdt?.data?.lastRate,unit:"USDT"},
    {group:"ECT / USDT",label:"Лучшая покупка · BID",value:bb.data.pairs?.ectUsdt?.data?.bestBid,unit:"USDT"},
    {group:"ECT / USDT",label:"Лучшая продажа · ASK",value:bb.data.pairs?.ectUsdt?.data?.bestAsk,unit:"USDT"}
  ]:[];
  const pairs=win?.data?.pairs||{};
  const books=win?.data?.orderBooks||{};
  const winRows=[
    {group:"ERUB / USDT",label:"Последняя цена",value:pairs.erubUsdt?.rate,unit:"USDT за ERUB"},
    {group:"ERUB / USDT",label:"Лучшая покупка · BID",value:books.erubUsdt?.bestBid,unit:"USDT"},
    {group:"ERUB / USDT",label:"Лучшая продажа · ASK",value:books.erubUsdt?.bestAsk,unit:"USDT"},
    {group:"ERUB / RUB",label:"Последняя цена",value:pairs.erubRub?.rate,unit:"RUB за ERUB"},
    {group:"ERUB / RUB",label:"Лучшая покупка · BID",value:books.erubRub?.bestBid,unit:"RUB"},
    {group:"ERUB / RUB",label:"Лучшая продажа · ASK",value:books.erubRub?.bestAsk,unit:"RUB"}
  ];
  const erubRows=(erub?.data?.rates||[]).map(item=>({
    label:`${item.from} → ${item.to}`,
    value:item.rate,
    unit:`${item.to} за 1 ${item.from}`
  }));
  root.innerHTML=[
    card("BlackBit",bb,bbRows),
    card("Winance",win,winRows),
    card("еРубль",erub,erubRows)
  ].join("");
}
function unifiedBook(bids,asks,unit,baseLabel,format=(v)=>num(v),orders=false,midText="—",extraClass=""){
  // Keep the 10 best market levels, then apply the requested visual order.
  // SELL/ASK: choose the 10 lowest asks (closest to market), display descending.
  // BUY/BID: choose the 10 highest bids (closest to market), display descending.
  const fixed=(value,digits)=>{
    const n=Number(value);
    return Number.isFinite(n)?n.toLocaleString("ru-RU",{minimumFractionDigits:digits,maximumFractionDigits:digits,useGrouping:true}):"—";
  };
  const normalize=(rows)=> (Array.isArray(rows)?rows:[]).map(r=>({
    price:r.rate??r.price??r[0],
    quantity:r.amountBase??r.quantity??r.qty??r[1],
    total:r.amountQuoted??r.total??(Number(r.rate??r.price??r[0])*Number(r.amountBase??r.quantity??r.qty??r[1])),
    orders:r.orders??r.orderCount??r.count??null
  })).filter(r=>Number.isFinite(Number(r.price))&&Number(r.price)>0);
  const allSell=normalize(asks), allBuy=normalize(bids);
  // The balance uses every level returned by the exchange API, not only the 10 displayed rows.
  const sumQuote=(levels)=>levels.reduce((sum,r)=>{
    const total=Number(r.total);
    return sum+(Number.isFinite(total)&&total>0?total:0);
  },0);
  const buyQuote=sumQuote(allBuy), sellQuote=sumQuote(allSell);
  const combinedQuote=buyQuote+sellQuote;
  const hasBalance=Number.isFinite(combinedQuote)&&combinedQuote>0;
  const buyPercent=hasBalance?buyQuote/combinedQuote*100:0;
  const sellPercent=hasBalance?100-buyPercent:0;
  const buyLabel=hasBalance?`${Math.round(buyPercent)}%`:'—';
  const sellLabel=hasBalance?`${Math.round(sellPercent)}%`:'—';
  const balanceMarkup=hasBalance?`
    <div class="ub-balance" role="img" aria-label="Покупка ${buyLabel}, продажа ${sellLabel}">
      <div class="ub-balance-labels"><span class="ub-buy-label"><b>B</b>${buyLabel}</span><span class="ub-sell-label">${sellLabel}<b>S</b></span></div>
      <div class="ub-balance-track" aria-hidden="true"><span class="ub-balance-buy" style="width:${buyPercent}%"></span><span class="ub-balance-sell" style="width:${sellPercent}%"></span></div>
    </div>`:`<div class="ub-balance ub-balance-empty"><span>BUY —</span><span>Нет данных для баланса BUY / SELL</span><span>— SELL</span></div>`;
  const sell=allSell.slice().sort((a,b)=>Number(a.price)-Number(b.price)).slice(0,10).sort((a,b)=>Number(b.price)-Number(a.price));
  const buy=allBuy.slice().sort((a,b)=>Number(b.price)-Number(a.price)).slice(0,10);
  const max=Math.max(1,...sell.map(r=>Number(r.total)||0),...buy.map(r=>Number(r.total)||0));
  const rows=(items,side)=>items.map(r=>{
    const depth=Math.max(3,Math.min(100,(Number(r.total)||0)/max*100));
    const orderCount=r.orders==null?"—":(Number.isFinite(Number(r.orders))?Math.trunc(Number(r.orders)).toLocaleString("ru-RU"):"—");
    return `<div class="ub-row ${side}" style="--depth:${depth}%"><strong class="ub-price" data-label="Цена">${fixed(r.price,6)} ${unit}</strong><span class="ub-quantity" data-label="Количество">${fixed(r.quantity,8)} ${baseLabel}</span><span class="ub-total" data-label="Всего">${fixed(r.total,6)} ${unit}</span>${orders?`<small class="ub-orders" data-label="Ордеры">${orderCount} орд.</small>`:""}</div>`;
  }).join("");
  return `<section class="unified-book ${orders?"has-orders":"no-orders"} ${extraClass}">
    ${balanceMarkup}
    <div class="ub-toolbar"><strong>Стакан заявок</strong><span class="ub-count">10 лучших уровней · BUY / SELL</span></div>
    <div class="ub-head"><span>Цена (${unit})</span><span>Количество ${baseLabel}</span><span>Всего ${unit}</span>${orders?`<span>Ордеры</span>`:""}</div>
    <div class="ub-side ub-asks">${sell.length?rows(sell,"ask"):'<p class="muted">Нет заявок на продажу</p>'}</div>
    <div class="ub-mid"><span>ТЕКУЩАЯ ЦЕНА · ${fixed(midText,6)}</span></div>
    <div class="ub-side ub-bids">${buy.length?rows(buy,"bid"):'<p class="muted">Нет заявок на покупку</p>'}</div>
  </section>`;
}



const CANDLE_INTERVALS = [[60,"1м"],[300,"5м"],[900,"15м"],[3600,"1ч"],[14400,"4ч"],[86400,"1д"]];
const candleSelections = new Map();
const candleRequests = new WeakMap();
const candleDataCache = new Map();
const candleKey = (source,pair) => `${source}:${pair}`;
const expandedCandlePanels = new Set();
let activeBlackBitPair = "ecrUsdt";
function candlePanel(source,pair,pairName,defaultInterval,candles,emptyMessage){
  const key=candleKey(source,pair);
  const expanded=expandedCandlePanels.has(key);
  const selected=Number(candleSelections.get(key)??defaultInterval);
  const rows=Array.isArray(candles)?candles:[];
  return `<section class="candle-panel" data-candle-panel data-candle-key="${key}" data-candle-pair-name="${pairName}">
    <button type="button" class="candle-toggle" data-candle-toggle="${key}" aria-expanded="${expanded}">
      <span class="candle-toggle-copy"><strong>История ${pairName}</strong><small>Свечи · ${candleLabel(selected)}</small></span>
      <span class="candle-toggle-action"><span>${expanded?"Скрыть историю":"Показать историю"}</span><b class="candle-toggle-chevron" aria-hidden="true">${expanded?"−":"+"}</b></span>
    </button>
    <div class="candle-panel-content" ${expanded?"":"hidden"}>
      <h3 data-candle-title>История ${pairName} · ${candleLabel(selected)}</h3>
      ${candleControls(source,pair,defaultInterval)}
      <div class="candle-results">${rows.length?candleRows(rows,source,selected):`<p class="muted">${emptyMessage}</p>`}</div>
    </div>
  </section>`;
}
function candleLabel(interval){return CANDLE_INTERVALS.find(([value])=>Number(value)===Number(interval))?.[1]||"интервал";}
function candleControls(source,pair,defaultInterval){
  const selected=Number(candleSelections.get(candleKey(source,pair))??defaultInterval);
  return `<div class="candle-controls" style="display:flex;flex-wrap:nowrap;gap:6px;margin:10px 0 14px;max-width:100%;overflow-x:auto;overflow-y:hidden;padding:2px 0 8px;-webkit-overflow-scrolling:touch;scrollbar-width:thin">${CANDLE_INTERVALS.map(([value,label])=>`<button type="button" class="candle-interval ${selected===value?"active":""}" data-candle-source="${source}" data-candle-pair="${pair}" data-candle-interval="${value}" aria-pressed="${selected===value}" style="flex:0 0 auto;min-width:54px;padding:9px 12px;border:1px solid var(--border,rgba(148,163,184,.2));border-radius:8px;background:${selected===value?"rgba(99,102,241,.22)":"transparent"};color:inherit">${label}</button>`).join("")}</div>`;
}
function candleRows(items,source,interval=86400){
  const date = c => {
    const raw=Number(c.timestamp);
    const stamp=raw>1e12?raw:raw*1000;
    const d=new Date(stamp);
    if(!Number.isFinite(d.getTime())) return "—";
    // Always show the exact candle timestamp, including daily candles.
    return `${d.toLocaleDateString("ru-RU")} ${d.toLocaleTimeString("ru-RU",{hour:"2-digit",minute:"2-digit",hour12:false})}`;
  };
  const sorted=(Array.isArray(items)?items:[]).filter(c=>Number.isFinite(Number(c.timestamp))).sort((a,b)=>Number(b.timestamp)-Number(a.timestamp)).slice(0,30);
  return `<div class="candle-history-caption">Последние ${sorted.length} свечей · новые сверху</div><div class="table-wrap history-table candle-history"><table><thead><tr><th>Дата и время</th><th>Открытие</th><th>Макс.</th><th>Мин.</th><th>Закрытие</th><th>Объём</th></tr></thead><tbody>${sorted.map(c=>`<tr><td data-label="Дата и время">${date(c)}</td><td data-label="Открытие">${fixedDigits(c.open,6)}</td><td data-label="Макс.">${fixedDigits(c.high,6)}</td><td data-label="Мин.">${fixedDigits(c.low,6)}</td><td data-label="Закрытие">${fixedDigits(c.close,6)}</td><td data-label="Объём">${fixedDigits(c.volume,8)}</td></tr>`).join("")}</tbody></table></div>`;
}
document.addEventListener("click",async event=>{
  const toggle=event.target.closest("[data-candle-toggle]");
  if(toggle){
    const key=toggle.dataset.candleToggle;
    const panel=toggle.closest("[data-candle-panel]");
    const content=panel?.querySelector(".candle-panel-content");
    if(!panel||!content) return;
    const opening=content.hidden;
    content.hidden=!opening;
    toggle.setAttribute("aria-expanded",String(opening));
    const action=toggle.querySelector(".candle-toggle-action span");
    const chevron=toggle.querySelector(".candle-toggle-chevron");
    if(action) action.textContent=opening?"Скрыть историю":"Показать историю";
    if(chevron) chevron.textContent=opening?"−":"+";
    if(opening){
      expandedCandlePanels.add(key);
      const active=panel.querySelector("[data-candle-interval].active")||panel.querySelector("[data-candle-interval]");
      const source=active?.dataset.candleSource, pair=active?.dataset.candlePair, interval=Number(active?.dataset.candleInterval);
      const cacheKey=`${key}:${interval}`;
      if(active&&!candleDataCache.has(cacheKey)&&!panel.querySelector(".candle-results [data-candle-loaded]")) active.click();
    } else expandedCandlePanels.delete(key);
    return;
  }
  const pairButton=event.target.closest("[data-blackbit-pair]");
  if(pairButton){
    activeBlackBitPair=pairButton.dataset.blackbitPair;
    const source=window.__lastMonitorSnapshot?.sources?.blackbit;
    const marketRoot=$("blackbitData");
    if(source&&marketRoot) marketRoot.innerHTML=blackbitView(source);
    return;
  }
  const button=event.target.closest("[data-candle-interval]"); if(!button) return;
  const {candleSource:source,candlePair:pair,candleInterval:interval}=button.dataset;
  const panel=button.closest("[data-candle-panel]"); if(!panel) return;
  const selected=Number(interval);
  candleSelections.set(candleKey(source,pair),selected);
  panel.querySelectorAll("[data-candle-interval]").forEach(b=>{
    const active=Number(b.dataset.candleInterval)===selected;
    b.classList.toggle("active",active); b.setAttribute("aria-pressed",String(active));
    b.style.background=active?"rgba(99,102,241,.22)":"transparent";
  });
  const title=panel.querySelector("[data-candle-title]");
  if(title) title.textContent=`История ${panel.dataset.candlePairName||""} · ${candleLabel(selected)}`;
  const table=panel.querySelector(".candle-results"); if(table) table.innerHTML='<p class="muted">Загрузка истории…</p>';
  const requestToken=(candleRequests.get(panel)||0)+1; candleRequests.set(panel,requestToken);
  try{
    const result=await api(`/candles?source=${encodeURIComponent(source)}&pair=${encodeURIComponent(pair)}&interval=${encodeURIComponent(selected)}`);
    if(candleRequests.get(panel)!==requestToken) return;
    candleDataCache.set(`${candleKey(source,pair)}:${selected}`,Array.isArray(result.candles)?result.candles:[]);
    if(table) table.innerHTML=result.candles?.length?candleRows(result.candles,source,selected):'<p class="muted">Для этого интервала история отсутствует</p>';
  } catch(error){
    if(candleRequests.get(panel)===requestToken&&table) table.innerHTML=`<p class="muted">Не удалось загрузить историю: ${esc(error.message)}</p>`;
  }
});

function blackbitView(source){
  if(!source?.ok) return `<div class="source-detail"><div class="source-state error">${esc(source?.status||"нет данных")}</div><p>${esc(source?.message||"BlackBit пока не вернул данные")}</p><small class="market-updated">${updatedAtMarkup(source?.checkedAt,"Последняя проверка")}</small><p class="market-updated"><a class="market-trade-link" href="https://blackbit.exchange/" target="_blank" rel="noopener noreferrer">Открыть торги <span aria-hidden="true">↗</span></a></p></div>`;
  const rootData=source.data||{};
  const pairEntries=[
    ["ecrUsdt","ECR/USDT","ECR",rootData.pairs?.ecrUsdt?.data||rootData],
    ["ectUsdt","ECT/USDT","ECT",rootData.pairs?.ectUsdt?.data||null]
  ];
  const renderPair=([key,name,asset,d])=>{
    const status=rootData.pairs?.[key];
    if(!d || status?.ok===false) return `<section class="winance-market-card" data-blackbit-panel="${key}"><div class="market-head"><div><div class="eyebrow">ПУБЛИЧНЫЕ ДАННЫЕ BLACKBIT</div><h2>${name}</h2></div><span class="source-state error">НЕДОСТУПНО</span></div><p class="muted">${esc(status?.message||`Данные ${name} не получены от BlackBit`)}</p></section>`;
    const bids=Array.isArray(d.bids)?d.bids:[], asks=Array.isArray(d.asks)?d.asks:[];
    const spread=Number(d.bestAsk)-Number(d.bestBid);
    const spreadPct=Number(d.bestBid)>0?spread/Number(d.bestBid)*100:null;
    const selected=Number(candleSelections.get(candleKey("blackbit",key))??900);
    const cached=candleDataCache.get(`${candleKey("blackbit",key)}:${selected}`);
    const candles=Array.isArray(cached)?cached:(selected===900&&Array.isArray(d.candles)?d.candles:[]);
    const candleTable=candlePanel("blackbit",key,name,900,candles,"История загрузится после открытия раздела");
    return `<section class="winance-market-card" data-blackbit-panel="${key}"><div class="market-head"><div><div class="eyebrow">ПУБЛИЧНЫЕ ДАННЫЕ BLACKBIT</div><h2>${name}</h2></div><span class="live-pill">● LIVE</span></div>
      <div class="bb-summary"><div><span>Последняя цена</span><strong>${num(d.lastRate)} USDT</strong></div><div><span>Лучшая покупка</span><strong class="bid-label">${num(d.bestBid)} USDT</strong></div><div><span>Лучшая продажа</span><strong class="ask-label">${num(d.bestAsk)} USDT</strong></div><div><span>Спред</span><strong>${num(spread)} USDT</strong><small>${spreadPct===null?"—":spreadPct.toFixed(5)+"%"}</small></div><div><span>Изменение за 24 часа</span><strong class="${Number(d.change24h)>0?"bid-label":Number(d.change24h)<0?"ask-label":""}">${d.change24h===null||d.change24h===undefined?"—":`${Number(d.change24h)>0?"+":""}${Number(d.change24h).toFixed(2)}%`}</strong><small>${d.change24hReferenceRate?`База: ${num(d.change24hReferenceRate)} USDT`:"Недостаточно истории"}</small></div><div><span>Объём за 24 часа</span><strong>${d.volumeBase24h===null||d.volumeBase24h===undefined?"—":num(d.volumeBase24h)} ${asset}</strong><small>${d.volumeQuote24h===null||d.volumeQuote24h===undefined?"—":num(d.volumeQuote24h)} USDT</small></div><div><span>Максимум / минимум 24ч</span><strong>${d.high24h===null||d.high24h===undefined?"—":num(d.high24h)} / ${d.low24h===null||d.low24h===undefined?"—":num(d.low24h)} USDT</strong></div><div><span>Минимум сделки</span><strong>${num(d.pair?.minimumAmount)} ${asset}</strong></div></div>
      <p class="market-meta">Глубина стакана: до 100 уровней · 24ч статистика рассчитана по 15-минутным свечам${d.volumeQuote24h!==null&&d.volumeQuote24h!==undefined?"; объём в USDT оценочный":""} · Цена: ${esc(d.priceSource||"API")} · ${d.priceInsideSpread===false?"Цена вне текущего спреда — требуется проверка":"Цена согласуется со спредом"}</p>
      ${unifiedBook(bids,asks,"USDT",asset,num,true,num(d.lastRate))}${candleTable}
      <p class="market-updated"><span class="updated-clock" aria-hidden="true">◷</span><span><b>Последнее обновление</b><strong>${esc(formatUpdatedAt(d.receivedAt||source.checkedAt))}</strong></span><a class="market-trade-link" href="https://blackbit.exchange/" target="_blank" rel="noopener noreferrer">Открыть торги <span aria-hidden="true">↗</span></a></p></section>`;
  };
  return `<div class="blackbit-pair-list">${pairEntries.map(renderPair).join("")}</div>`;
}

function winanceView(source){
  if(!source?.ok) return `<div class="source-detail"><div class="source-state error">${esc(source?.status||"нет данных")}</div><p>${esc(source?.message||"Winance пока не вернул данные")}</p><small class="market-updated">${updatedAtMarkup(source?.checkedAt,"Последняя проверка")}</small><p class="market-updated"><a class="market-trade-link" href="https://winance.exchange/" target="_blank" rel="noopener noreferrer">Открыть торги <span aria-hidden="true">↗</span></a></p></div>`;
  const d=source.data||{}, pairs=d.pairs||{}, books=d.orderBooks||{};
  const fmt=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?"—":Number(v).toLocaleString("ru-RU",{maximumFractionDigits:8});
  const candles=(rows,unit,pairKey,pairName)=> {
    const selected=Number(candleSelections.get(candleKey("winance",pairKey))??900);
    const cached=candleDataCache.get(`${candleKey("winance",pairKey)}:${selected}`);
    const items=Array.isArray(cached)?cached:[];
    return candlePanel("winance",pairKey,pairName,900,items,"История загрузится после открытия раздела");
  };
  const market=(key,pairName,unit)=>{
    const pair=key==="erubUsdt"?pairs.erubUsdt:pairs.erubRub;
    // Winance's public currency-pairs endpoint provides the pair ID used by its market UI.
    const tradeUrl=pair?.id?`https://winance.exchange/?currency_pair=${encodeURIComponent(pair.id)}`:"https://winance.exchange/";
    const book=books[key]||{};
    const spread=book.ok?Number(book.bestAsk)-Number(book.bestBid):null;
    const spreadPct=spread!==null&&Number(book.bestBid)>0?spread/Number(book.bestBid)*100:null;
    const bookMeta=(book.ok?"Глубина стакана: до 100 уровней":"Стакан не получен; котировки пары отображаются отдельно")+` · 24ч статистика: ${esc(pair?.statsSource||"недоступна")} · объём в ${unit} оценочный`;
    return `<section class="winance-market-card">
      <div class="market-head"><div><div class="eyebrow">ПУБЛИЧНЫЕ ДАННЫЕ WINANCE</div><h2>${pairName}</h2></div><span class="live-pill">● LIVE</span></div>
      <div class="bb-summary">
        <div><span>Последняя цена</span><strong>${fmt(pair?.rate)} ${unit}</strong></div>
        <div><span>Лучшая покупка</span><strong class="bid-label">${book.ok?fmt(book.bestBid):"—"} ${unit}</strong></div>
        <div><span>Лучшая продажа</span><strong class="ask-label">${book.ok?fmt(book.bestAsk):"—"} ${unit}</strong></div>
        <div><span>Спред</span><strong>${spread===null?"—":fmt(spread)} ${unit}</strong><small>${spreadPct===null?"—":fmt(spreadPct)}%</small></div>
        <div><span>Изменение за 24 часа</span><strong class="${Number(pair?.change24h)>0?"bid-label":Number(pair?.change24h)<0?"ask-label":""}">${pair?.change24h===null||pair?.change24h===undefined?"—":`${Number(pair.change24h)>0?"+":""}${fmt(pair.change24h)}%`}</strong><small>${pair?.change24hReferenceRate?`База: ${fmt(pair.change24hReferenceRate)} ${unit}`:"Недостаточно истории"}</small></div>
        <div><span>Объём за 24 часа</span><strong>${pair?.volumeBase24h===null||pair?.volumeBase24h===undefined?"—":fmt(pair.volumeBase24h)} ERUB</strong><small>${pair?.volumeQuote24h===null||pair?.volumeQuote24h===undefined?"—":fmt(pair.volumeQuote24h)} ${unit} · оценка</small></div>
        <div><span>Максимум / минимум 24ч</span><strong>${pair?.high24h===null||pair?.high24h===undefined?"—":fmt(pair.high24h)} / ${pair?.low24h===null||pair?.low24h===undefined?"—":fmt(pair.low24h)} ${unit}</strong></div>
        <div><span>Минимум сделки</span><strong>${fmt(pair?.minimumAmount)} ERUB</strong></div>
      </div>
      <p class="market-meta">${bookMeta}</p>
      ${book?.ok?unifiedBook(book.bids,book.asks,unit,"ERUB",fmt,true,pair?.rate):`<section class="unified-book"><div class="ub-toolbar"><strong>Стакан заявок</strong><span class="ub-count">Нет данных</span></div><p class="muted">Стакан недоступен: ${esc(book?.message||"Публичный стакан пока не получен")}</p></section>`}
      ${candles(d.dailyHistory?.[key],unit,key,pairName)}
      <p class="market-updated"><span class="updated-clock" aria-hidden="true">◷</span><span><b>Последнее обновление</b><strong>${esc(formatUpdatedAt(d.receivedAt||source.checkedAt))}</strong></span><a class="market-trade-link" href="${tradeUrl}" target="_blank" rel="noopener noreferrer" aria-label="Открыть торги ${esc(pairName)}">Открыть торги <span aria-hidden="true">↗</span></a></p>
    </section>`;
  };
  return `<div class="winance-pair-list">${market("erubUsdt","ERUB / USDT","USDT")}${market("erubRub","ERUB / RUB","RUB")}</div>
    <p class="muted winance-section-note">Котировки, объёмы и дневные свечи получаются из публичных данных Winance. Торговля и доступ к аккаунту не подключены.</p>`;
}

function captureErubInputsFromDom(){
  const values=window.__erubInputValues||(window.__erubInputValues={convert:"",buyUsdt:"",buyRub:"",comparePurchase:"1000",platformBuyUsdt:"",platformBuyRub:""});
  const fields=[
    ["erubConvertAmount","convert"],
    ["erubBuyUsdt","buyUsdt"],
    ["erubBuyRub","buyRub"],
    ["erubComparePurchaseAmount","comparePurchase"],
    ["erubPlatformBuyUsdt","platformBuyUsdt"],
    ["erubPlatformBuyRub","platformBuyRub"]
  ];
  for(const [id,key] of fields){
    const field=$(id);
    if(field) values[key]=field.value;
  }
}

function erubView(source, winanceSource){
  const erubStatusSource=source;
  const erubIsStale=!source?.ok;
  const winanceIsStale=!winanceSource?.ok;
  if(source?.ok){
    window.__erubLastGoodSource=source;
    window.__erubLatest=source;
  } else {
    source=window.__erubLastGoodSource||source;
    if(!source?.ok) return `<div class="source-detail"><div class="source-state error">${esc(source?.status||"нет данных")}</div><p>${esc(source?.message||"eRub пока не вернул данные")}</p><small class="market-updated">${updatedAtMarkup(source?.checkedAt,"Последняя проверка")}</small></div>`;
  }
  const d=source.data||{};
  window.__erubLatest=source;
  const erubInputs=window.__erubInputValues||(window.__erubInputValues={convert:"",buyUsdt:"",buyRub:"",comparePurchase:"1000",platformBuyUsdt:"",platformBuyRub:""});
  const fmt=(v,n=8)=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?"—":Number(v).toLocaleString("ru-RU",{maximumFractionDigits:n});
  const fmtRate=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?"—":Number(v).toLocaleString("ru-RU",{minimumFractionDigits:8,maximumFractionDigits:8});
  const rate=(from,to)=> (d.rates||[]).find(x=>x.from===from&&x.to===to&&Number(x.rate)>0);
  const rubErub=rate("RUB","ERUB");
  const usdtErub=rate("USDT","ERUB");
  const bounty=0.10;
  const effective=v=>v?Number(v.rate)*(1+bounty):null;

  if(winanceSource?.ok) window.__winanceLastGoodSource=winanceSource;
  const usableWinanceSource=winanceSource?.ok?winanceSource:(window.__winanceLastGoodSource||null);
  const winBooks=usableWinanceSource?.data?.orderBooks||{};
  const winUsdtAsk=Number(winBooks.erubUsdt?.bestAsk)>0?Number(winBooks.erubUsdt.bestAsk):null;
  const winRubAsk=Number(winBooks.erubRub?.bestAsk)>0?Number(winBooks.erubRub.bestAsk):null;

  const rateCard=(baseRate,unit,winanceBase)=>{
    const eEff=effective(baseRate);
    const siteBetter=Number(eEff)>0&&Number(winanceBase)>0&&Number(eEff)>Number(winanceBase);
    const winBetter=Number(eEff)>0&&Number(winanceBase)>0&&Number(winanceBase)>Number(eEff);
    const validRates=Number(eEff)>0&&Number(winanceBase)>0;
    const difference=validRates?(Math.abs(Number(eEff)-Number(winanceBase))/Math.min(Number(eEff),Number(winanceBase))*100):null;
    const winner=validRates?(siteBetter?'eRub.site':winBetter?'Winance':'Одинаково'):'Недостаточно данных';
    const absoluteDifference=validRates?Math.abs(Number(eEff)-Number(winanceBase)):null;
    const differenceMarkup=validRates?`<div class="erub-rate-difference ${siteBetter||winBetter?'is-better':'is-equal'}"><span>${siteBetter?'eRub.site даёт больше ERUB':winBetter?'Winance даёт больше ERUB':'Эффективные курсы одинаковы'}</span><strong>${difference.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}% больше ERUB · разница ${absoluteDifference.toLocaleString("ru-RU",{minimumFractionDigits:8,maximumFractionDigits:8})} ERUB на 1 ${unit}</strong></div>`:`<div class="erub-rate-difference is-equal"><span>Сравнение площадок</span><strong>Нет данных для сравнения</strong></div>`;
    return `<div class="erub-compare-card">
      <div class="erub-rate-winner ${siteBetter?'is-site':winBetter?'is-winance':'is-equal'}"><span>Где выгоднее покупать</span><strong>${winner}${validRates&&difference>0?` · +${difference.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2})}% ERUB`:''}</strong></div>
      <div class="erub-compare-columns erub-rate-columns">
        <div class="erub-rate-item"><span>eRub.site · базовый курс</span><strong>${fmtRate(baseRate?.rate)} ERUB</strong><small>за 1 ${unit} · без Bounty</small></div>
        <div class="erub-rate-item ${siteBetter?'is-best':winBetter?'is-loser':''}"><span>eRub.site · Bounty +10%</span><strong class="bonus-value ${siteBetter?'is-better':winBetter?'is-worse':''}">${fmtRate(eEff)} ERUB</strong><small>за 1 ${unit}</small></div>
        <div class="erub-rate-item ${winBetter?'is-best':siteBetter?'is-loser':''}"><span>Winance · ASK</span><strong class="${winBetter?'is-better':siteBetter?'is-worse':''}">${fmtRate(winanceBase)} ERUB</strong><small>за 1 ${unit}</small></div>
      </div>
      ${differenceMarkup}
    </div>`;
  };



  return `<div class="erub-overview"><div class="erub-total"><div><span class="eyebrow">ДАННЫЕ ERUB.SITE</span><strong>Всего куплено</strong></div><b>${fmt(d.totalBought,4)} <small>ERUB</small></b><span class="live-pill">${erubIsStale||winanceIsStale?"● НЕАКТУАЛЬНЫЕ ДАННЫЕ":"● LIVE"}</span></div>
    <div class="erub-bounty-banner"><div class="erub-bounty-mark">+10%</div><div><strong>Bounty за каждую покупку</strong><span>Дополнительные ERUB начисляются к балансу. Бонус уже учтён в эффективном курсе ниже.</span></div></div></div>
    <section class="erub-purchase-section erub-rates-overview"><div class="erub-section-heading"><span>01</span><div><h3>Курсы покупки ERUB</h3><p>Актуальные курсы eRub.site и Winance</p></div></div>
      ${(erubIsStale||winanceIsStale)?`<div class="erub-data-warning" role="status">⚠ ${erubIsStale?"Курс eRub.site показан из последнего успешного обновления.":"Данные Winance показаны из последнего успешного обновления."} Новые расчёты могут быть неактуальны.</div>`:""}
      <div class="erub-rates-grid">
        <div class="erub-rates-currency"><h4>Покупка за USDT</h4>${rateCard(usdtErub,"USDT",winUsdtAsk>0?1/(winUsdtAsk*1.002):null)}</div>
        <div class="erub-rates-currency"><h4>Покупка за RUB</h4>${rateCard(rubErub,"RUB",winRubAsk>0?1/(winRubAsk*1.002):null)}</div>
      </div>
    </section>
    <div class="erub-merged-group erub-merged-buying">
      <div class="erub-section-heading erub-group-heading"><span>02</span><div><h3>Сравнение и калькулятор покупки</h3><p>Сравни стоимость покупки и рассчитай количество ERUB на eRub.site и Winance.</p></div></div>
      <section class="erub-purchase-section erub-cost-comparison erub-merged-module">
      <div class="erub-subsection-heading"><h4>Сравнение стоимости</h4><p>Стоимость одинакового количества ERUB на двух площадках.</p></div>
      <label>Количество ERUB для покупки<input id="erubComparePurchaseAmount" type="number" min="0" step="any" inputmode="decimal" value="${esc(erubInputs.comparePurchase||"1000")}" placeholder="Например, 1000"></label>
      <div class="erub-cost-compare-grid"
        data-win-usdt-ask="${winUsdtAsk??""}" data-win-rub-ask="${winRubAsk??""}"
        data-erub-usdt-rate="${usdtErub?.rate?Number(usdtErub.rate)*1.10:""}"
        data-erub-rub-rate="${rubErub?.rate?Number(rubErub.rate)*1.10:""}">
        <div class="erub-cost-currency">
          <h4>Покупка за USDT</h4>
          <div class="erub-cost-options">
            <div class="erub-cost-option" data-cost-option="win-usdt"><span>Winance</span><strong id="erubCompareWinUsdt">— USDT</strong><small>Цена ASK + комиссия 0,2%</small></div>
            <div class="erub-cost-option" data-cost-option="site-usdt"><span>eRub.site</span><strong id="erubCompareSiteUsdt">— USDT</strong><small>С учётом Bounty +10%</small></div>
          </div>
          <p class="erub-cost-difference" id="erubCompareDiffUsdt">Укажи количество ERUB для сравнения</p>
        </div>
        <div class="erub-cost-currency">
          <h4>Покупка за RUB</h4>
          <div class="erub-cost-options">
            <div class="erub-cost-option" data-cost-option="win-rub"><span>Winance</span><strong id="erubCompareWinRub">— RUB</strong><small>Цена ASK + комиссия 0,2%</small></div>
            <div class="erub-cost-option" data-cost-option="site-rub"><span>eRub.site</span><strong id="erubCompareSiteRub">— RUB</strong><small>С учётом Bounty +10%</small></div>
          </div>
          <p class="erub-cost-difference" id="erubCompareDiffRub">Укажи количество ERUB для сравнения</p>
        </div>
      </div>
      <p class="muted">Для обеих площадок рассчитывается стоимость одного и того же количества ERUB. Комиссия Winance 0,2% включена в итог; Bounty eRub.site +10% учтён в эффективном курсе. USDT и RUB сравниваются отдельно.</p>
      </section>
      <section class="erub-purchase-section erub-calculator-panel erub-platform-converter erub-merged-module"
      data-win-usdt-ask="${winUsdtAsk??""}" data-erub-usdt-rate="${usdtErub?.rate??""}" data-win-rub-ask="${winRubAsk??""}" data-erub-rub-rate="${rubErub?.rate??""}">
      <div class="erub-subsection-heading"><h4>Сколько ERUB получу?</h4><p>Введи бюджет в USDT или RUB — сравним количество ERUB, которое можно получить на каждой площадке.</p></div>
      <div class="erub-platform-directions">
        <div class="erub-platform-direction">
          <label>Бюджет покупки в USDT
            <input id="erubPlatformBuyUsdt" type="number" min="0" step="any" inputmode="decimal" value="${esc(erubInputs.platformBuyUsdt||"")}" placeholder="Например, 100">
          </label>
          <div class="erub-calc-result erub-platform-result">
            <div class="erub-platform-line"><span>Winance · комиссия 0,2%</span><strong id="erubPlatformWinUsdt">— ERUB</strong></div>
            <div class="erub-platform-line"><span>eRub.site · Bounty +10%</span><strong id="erubPlatformSiteUsdt">— ERUB</strong></div>
          </div>
        </div>
        <div class="erub-platform-direction">
          <label>Бюджет покупки в RUB
            <input id="erubPlatformBuyRub" type="number" min="0" step="any" inputmode="decimal" value="${esc(erubInputs.platformBuyRub||"")}" placeholder="Например, 10000">
          </label>
          <div class="erub-calc-result erub-platform-result">
            <div class="erub-platform-line"><span>Winance · комиссия 0,2%</span><strong id="erubPlatformWinRub">— ERUB</strong></div>
            <div class="erub-platform-line"><span>eRub.site · Bounty +10%</span><strong id="erubPlatformSiteRub">— ERUB</strong></div>
          </div>
        </div>
      </div>
      <p class="muted erub-platform-note">Введи бюджет в USDT или RUB — сравнение покажет количество ERUB на обеих площадках. Winance: комиссия 0,2% учитывается внутри бюджета. eRub.site: Bounty +10% добавляется к количеству начисляемых ERUB. Для расчёта стоимости заданного количества используй блок сравнения выше.</p>
      </section>
    </div>
    <div class="erub-merged-group erub-merged-convert">
      <div class="erub-section-heading erub-group-heading"><span>03</span><div><h3>Конвертер ERUB и Bounty</h3><p>Два независимых расчёта: стоимость заданного количества ERUB и начисление ERUB за заданный бюджет.</p></div></div>
      <div class="erub-converter-tools-grid">
      <section class="erub-purchase-section erub-converter-section erub-converter-v2 erub-merged-module">
      <div class="erub-subsection-heading"><h4>1. Стоимость заданного количества ERUB</h4><p>Введи количество ERUB — увидишь, сколько оно стоит в USDT и RUB, до и после учёта Bounty.</p></div>
      <div class="erub-converter-input-card">
        <label for="erubConvertAmount">Количество ERUB</label>
        <div class="erub-converter-input-wrap"><input id="erubConvertAmount" type="number" min="0" step="any" inputmode="decimal" value="${esc(erubInputs.convert)}" placeholder="Например, 1000"><span>ERUB</span></div>
        <p>Результаты обновляются автоматически при изменении суммы и актуальных курсов.</p>
      </div>
      <div class="erub-converter-currency-grid">
        <div class="erub-converter-currency-card">
          <div class="erub-converter-currency-heading"><strong>USDT</strong><span>Стоимость покупки</span></div>
          <div class="erub-converter-line"><span>Без Bounty</span><strong id="erubConvertUsdtBase">— USDT</strong></div>
          <div class="erub-converter-line bonus"><span>С Bounty +10%</span><strong id="erubConvertUsdt">— USDT</strong></div>
        </div>
        <div class="erub-converter-currency-card">
          <div class="erub-converter-currency-heading"><strong>RUB</strong><span>Стоимость покупки</span></div>
          <div class="erub-converter-line"><span>Без Bounty</span><strong id="erubConvertRubBase">— RUB</strong></div>
          <div class="erub-converter-line bonus"><span>С Bounty +10%</span><strong id="erubConvertRub">— RUB</strong></div>
        </div>
      </div>
      <p class="erub-converter-footnote">Bounty +10% уменьшает эффективную стоимость ERUB. Базовая стоимость показана отдельно для сравнения.</p>
      </section>
      <section class="erub-purchase-section erub-calculator-panel erub-bounty-calculator erub-merged-module">
      <div class="erub-subsection-heading"><h4>2. Сколько ERUB начислят за покупку?</h4><p>Введи бюджет в USDT или RUB — калькулятор покажет базовое начисление, Bounty +10% и итог на баланс.</p></div>
      <div class="erub-bounty-cards">
        <article class="erub-bounty-calc-card">
          <div class="erub-bounty-calc-head"><span class="erub-bounty-currency">USDT</span><span class="erub-bounty-rate">Bounty <strong>+10%</strong></span></div>
          <label>Сумма покупки<input id="erubBuyUsdt" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(erubInputs.buyUsdt)}" placeholder="Например, 100"></label>
          <div class="erub-bounty-breakdown">
            <div class="erub-bounty-result-row"><span>Базовое начисление</span><strong id="erubBaseUsdt">— ERUB</strong></div>
            <div class="erub-bounty-result-row bonus"><span>Бонус +10%</span><strong id="erubBonusUsdt" class="bonus-value">— ERUB</strong></div>
          </div>
          <div class="erub-bounty-total"><span>Итого на баланс</span><strong id="erubTotalUsdt">— ERUB</strong></div>
        </article>
        <article class="erub-bounty-calc-card">
          <div class="erub-bounty-calc-head"><span class="erub-bounty-currency">RUB</span><span class="erub-bounty-rate">Bounty <strong>+10%</strong></span></div>
          <label>Сумма покупки<input id="erubBuyRub" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(erubInputs.buyRub)}" placeholder="Например, 10000"></label>
          <div class="erub-bounty-breakdown">
            <div class="erub-bounty-result-row"><span>Базовое начисление</span><strong id="erubBaseRub">— ERUB</strong></div>
            <div class="erub-bounty-result-row bonus"><span>Бонус +10%</span><strong id="erubBonusRub" class="bonus-value">— ERUB</strong></div>
          </div>
          <div class="erub-bounty-total"><span>Итого на баланс</span><strong id="erubTotalRub">— ERUB</strong></div>
        </article>
      </div>
      </section>
      </div>
    </div>
    <p class="market-updated">${updatedAtMarkup(d.receivedAt||source.checkedAt)} <span class="updated-version">Версия курса: ${esc((d.rates||[]).map(x=>x.version).filter(Boolean).sort().at(-1)??"—")}</span></p>
    <p class="muted">Bounty рассчитывается как 10% от суммы ERUB, полученной по базовому курсу: итоговое зачисление = базовое начисление × 1,10. Фактические правила начисления и ограничения программы должны соответствовать условиям сайта.</p>`;
}


let loadInProgress = false;
// Preserve the user's reading position when live market snapshots rerender cards.
function captureScrollPositions(){
  const page={x:window.scrollX,y:window.scrollY};
  const elements=[];
  const counters=new Map();
  document.querySelectorAll("body *").forEach(el=>{
    let key;
    if(el.id) key=`#${el.id}`;
    else if(el.dataset.candleSource&&el.dataset.candlePair) key=`candle:${el.dataset.candleSource}:${el.dataset.candlePair}:${el.className}`;
    else if(el.dataset.candlePanel) key=`panel:${el.dataset.candlePairName||""}:${el.className}`;
    else {
      const cls=typeof el.className==="string"?el.className.trim().split(/\\s+/).filter(Boolean).sort().join("."):"";
      const base=`.${cls||el.tagName.toLowerCase()}`;
      const n=counters.get(base)||0; counters.set(base,n+1); key=`${base}:${n}`;
    }
    const canScrollY=el.scrollHeight>el.clientHeight+2;
    const canScrollX=el.scrollWidth>el.clientWidth+2;
    if(canScrollY||canScrollX) elements.push({key,x:el.scrollLeft,y:el.scrollTop});
  });
  return {page,elements};
}
function restoreScrollPositions(saved){
  if(!saved) return;
  const elements=[];
  const counters=new Map();
  document.querySelectorAll("body *").forEach(el=>{
    let key;
    if(el.id) key=`#${el.id}`;
    else if(el.dataset.candleSource&&el.dataset.candlePair) key=`candle:${el.dataset.candleSource}:${el.dataset.candlePair}:${el.className}`;
    else if(el.dataset.candlePanel) key=`panel:${el.dataset.candlePairName||""}:${el.className}`;
    else {
      const cls=typeof el.className==="string"?el.className.trim().split(/\\s+/).filter(Boolean).sort().join("."):"";
      const base=`.${cls||el.tagName.toLowerCase()}`;
      const n=counters.get(base)||0; counters.set(base,n+1); key=`${base}:${n}`;
    }
    elements.push({key,el});
  });
  const byKey=new Map(elements.map(x=>[x.key,x.el]));
  for(const item of saved.elements){
    const el=byKey.get(item.key);
    if(el){el.scrollLeft=item.x;el.scrollTop=item.y;}
  }
  window.scrollTo(saved.page.x,saved.page.y);
}

function captureInteractiveState(){
  const regions=["sources","winanceData","erubData","blackbitData","historyData","withdrawCalculators"];
  const active=document.activeElement;
  // Android can retain activeElement after the soft keyboard is dismissed.
  // Restore focus only while the on-screen keyboard is actually visible.
  const viewport=window.visualViewport;
  const isTouchDevice=!!(
    (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
    (navigator.maxTouchPoints && navigator.maxTouchPoints>0)
  );
  // Desktop/laptop inputs use a physical keyboard and must keep focus.
  // On touch devices, restore focus only while the software keyboard is open.
  const viewportGap=viewport ? Math.max(0,window.innerHeight-viewport.height) : 0;
  const keyboardVisible=!isTouchDevice || viewportGap>110; 
  const hasInputFocus=!!(active && active.matches?.("input,textarea,select"));
  const snapshot={
    regions:{},
    focus:hasInputFocus && keyboardVisible ? {
      id:active.id||null,
      name:active.name||null,
      region:active.closest("[id]")?.id||null,
      start:typeof active.selectionStart==="number"?active.selectionStart:null,
      end:typeof active.selectionEnd==="number"?active.selectionEnd:null,
      direction:active.selectionDirection||"none"
    } : null
  };
  for(const id of regions){
    const root=$(id); if(!root) continue;
    const controls=[...root.querySelectorAll("input,textarea,select")];
    snapshot.regions[id]={
      controls:controls.map((el,index)=>({
        key:el.id?`id:${el.id}`:el.name?`name:${el.name}`:`pos:${index}`,
        value:el.value,
        checked:("checked" in el)?el.checked:undefined
      })),
      details:[...root.querySelectorAll("details")].map(el=>!!el.open)
    };
  }
  return snapshot;
}
function restoreInteractiveState(snapshot){
  if(!snapshot?.regions) return;
  for(const [id,state] of Object.entries(snapshot.regions)){
    const root=$(id); if(!root) continue;
    const controls=[...root.querySelectorAll("input,textarea,select")];
    const byKey=new Map(controls.map((el,index)=>[
      el.id?`id:${el.id}`:el.name?`name:${el.name}`:`pos:${index}`,el
    ]));
    state.controls.forEach(item=>{
      const el=byKey.get(item.key); if(!el) return;
      if(item.value!==undefined) el.value=item.value;
      if(item.checked!==undefined) el.checked=item.checked;
      el.dispatchEvent(new Event("input",{bubbles:true}));
      el.dispatchEvent(new Event("change",{bubbles:true}));
    });
    [...root.querySelectorAll("details")].forEach((el,index)=>{
      if(index<state.details.length) el.open=state.details[index];
    });
  }
  // Restore keyboard focus and caret after the live snapshot replaces the form DOM.
  // preventScroll keeps the user's viewport steady while typing.
  const focus=snapshot.focus;
  if(focus){
    const region=focus.region?$(focus.region):document;
    const target=focus.id?$(focus.id):focus.name
      ? region.querySelector(`[name="${CSS.escape(focus.name)}"]`)
      : null;
    if(target && target.matches("input,textarea,select")){
      try{target.focus({preventScroll:true});}catch{target.focus();}
      if(focus.start!==null&&focus.end!==null&&typeof target.setSelectionRange==="function"){
        try{target.setSelectionRange(focus.start,focus.end,focus.direction);}catch{}
      }
    }
  }
}

// Live polling must never replace a DOM subtree containing the user's active field.
// Keep it mounted until the user leaves the field; this also handles Android when
// the user dismisses the soft keyboard but the input remains focused.
function hasActiveFormControl(root){
  const active=document.activeElement;
  return !!(root && active && active.matches?.("input,textarea,select") && root.contains(active));
}

function renderWithdrawalCalculators(snapshot){
  const root=$("withdrawCalculators");
  if(!root || hasActiveFormControl(root)) return;

  const savedWithdrawMode=(()=>{
    try{
      const saved=window.localStorage.getItem("cf-withdraw-calculator-mode");
      return saved==="forward" || saved==="reverse" ? saved : "reverse";
    }catch(_error){
      return "reverse";
    }
  })();
  const state=window.__withdrawCalculatorState ||= {mode:savedWithdrawMode,asset:"ECR",venue:"blackbit",pair:"erubUsdt",amount:1000};
  // On first render after a full page load, restore the persisted mode.
  if(!window.__withdrawModeRestored){
    state.mode=savedWithdrawMode;
    window.__withdrawModeRestored=true;
  }
  if(!["forward","reverse"].includes(state.mode)) state.mode=savedWithdrawMode;
  if(!["ECR","ECT","ERUB"].includes(state.asset)) state.asset="ECR";
  if(state.venue!=="blackbit") state.venue="blackbit";
  if(!state.pair || !["erubUsdt","erubRub"].includes(state.pair)) state.pair="erubUsdt";
  const blackbit=snapshot?.sources?.blackbit;
  const winance=snapshot?.sources?.winance;
  const winPairs=winance?.data?.pairs||{};
  const winBooks=winance?.data?.orderBooks||{};
  const pickRate=(book,pair)=>{
    const bid=Number(book?.bestBid);
    const last=Number(pair?.rate);
    return Number.isFinite(bid)&&bid>0?bid:(Number.isFinite(last)&&last>0?last:NaN);
  };
  const rates={
    blackbit:pickRate(blackbit?.data?.pairs?.ecrUsdt?.data||blackbit?.data, (blackbit?.data?.pairs?.ecrUsdt?.data||blackbit?.data)?.pair),
    ecrUsdt:pickRate(blackbit?.data?.pairs?.ecrUsdt?.data||blackbit?.data, (blackbit?.data?.pairs?.ecrUsdt?.data||blackbit?.data)?.pair),
    ectUsdt:pickRate(blackbit?.data?.pairs?.ectUsdt?.data, blackbit?.data?.pairs?.ectUsdt?.data?.pair),
    erubUsdt:pickRate(winBooks.erubUsdt,winPairs.erubUsdt),
    erubRub:pickRate(winBooks.erubRub,winPairs.erubRub)
  };
  const fmt=(value,digits=8)=>{
    const n=Number(value);
    return Number.isFinite(n)?n.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:digits}):"—";
  };
  const spotFee={blackbit:0.001,winance:0.002};
  const pairMeta={
    erubUsdt:{label:"ERUB/USDT",currency:"USDT",unit:"USDT"},
    erubRub:{label:"ERUB/RUB",currency:"RUB",unit:"RUB"}
  };

  // Spot sale only. No withdrawal, transfer or network fees are included.
  const solve=(asset,venue,pair,mode,amount)=>{
    const source=asset==="ERUB"?"winance":venue;
    const rate=asset==="ERUB"?rates[pair]:(asset==="ECT"?rates.ectUsdt:rates.ecrUsdt);
    const quote=asset==="ERUB"?pairMeta[pair].currency:"USDT";
    if(!(rate>0)||!Number.isFinite(rate)) return {valid:false,rate,reason:`Курс ${asset==="ERUB"?pairMeta[pair].label:`${asset}/USDT`} пока недоступен`,quote,pair,source};
    if(!(amount>0)||!Number.isFinite(amount)) return {valid:false,rate,reason:"Введите сумму больше нуля",quote,pair,source};
    const feeRate=spotFee[source];
    let quantity=0,grossSale=0,tradeFee=0,balance=0;
    if(mode==="reverse"){
      balance=amount;
      grossSale=balance/(1-feeRate);
      tradeFee=grossSale*feeRate;
      quantity=grossSale/rate;
    }else{
      quantity=amount;
      grossSale=quantity*rate;
      tradeFee=grossSale*feeRate;
      balance=grossSale-tradeFee;
    }
    const valid=Number.isFinite(quantity)&&quantity>0&&Number.isFinite(balance)&&balance>=0;
    return {valid,rate,quantity,grossSale,tradeFee,balance,source,feeRate,quote,pair};
  };

  root.innerHTML=`
    <div class="withdraw-workspace">
      <header class="withdraw-page-heading">
        <div><span class="withdraw-route-kicker">ТОРГОВЫЕ ОПЕРАЦИИ</span><h1>Продажа активов</h1>
        <p>Рассчитайте количество актива для продажи или итоговый баланс после сделки.</p></div>
        <span class="withdraw-page-mark" aria-hidden="true">⇄</span>
      </header>
      <div class="withdraw-mode-switch" role="group" aria-label="Режим расчёта">
        <button type="button" data-withdraw-mode="forward" class="${state.mode==="forward"?"is-active":""}" aria-pressed="${state.mode==="forward"}">
          <strong>Сколько получу?</strong><small>Ввод количества ECR / ECT / ERUB</small>
        </button>
        <button type="button" data-withdraw-mode="reverse" class="${state.mode==="reverse"?"is-active":""}" aria-pressed="${state.mode==="reverse"}">
          <strong>Сколько нужно продать?</strong><small>Ввод желаемого баланса</small>
        </button>
      </div>

      <section class="withdraw-route withdraw-route-primary withdraw-main-card">
        <header class="withdraw-route-header">
          <div><span class="withdraw-route-kicker">РАСЧЁТ ПРОДАЖИ</span><h2>Калькулятор баланса</h2>
          <p>Расчёт продажи ECR, ECT или ERUB с учётом комиссии спотовой торговли.</p></div>
          <span class="withdraw-live-pill" id="withdrawRouteBadge">● BLACKBIT</span>
        </header>

        <div class="withdraw-input-grid">
          <label class="withdraw-field" for="withdrawTarget">
            <span class="withdraw-field-label" id="withdrawTargetLabel">${state.mode==="reverse"?"Желаемый баланс":"Количество для продажи"}</span>
            <span class="withdraw-input-wrap"><input id="withdrawTarget" type="number" min="0" step="any" inputmode="decimal" value="${Number(state.amount)||1000}"><b id="withdrawInputUnit">${state.mode==="reverse"?(state.asset==="ERUB"?pairMeta[state.pair].currency:"USDT"):state.asset}</b></span>
          </label>
          <div class="withdraw-asset-picker">
            <span class="withdraw-field-label">Актив для продажи</span>
            <div class="withdraw-asset-options withdraw-asset-options-three" role="group" aria-label="Выберите актив">
              <button type="button" data-withdraw-asset="ECR" class="${state.asset==="ECR"?"is-active":""}" aria-pressed="${state.asset==="ECR"}">ECR</button>
              <button type="button" data-withdraw-asset="ECT" class="${state.asset==="ECT"?"is-active":""}" aria-pressed="${state.asset==="ECT"}">ECT</button>
              <button type="button" data-withdraw-asset="ERUB" class="${state.asset==="ERUB"?"is-active":""}" aria-pressed="${state.asset==="ERUB"}">ERUB</button>
            </div>
          </div>
        </div>

        <div class="withdraw-route-info" id="withdrawVenuePicker">
          <span class="withdraw-route-info-icon" aria-hidden="true">↗</span>
          <div><strong id="withdrawVenueLabel">BlackBit · ECR/USDT</strong>
          <small class="withdraw-venue-note" id="withdrawVenueNote">Спотовая продажа · комиссия 0,1%</small></div>
        </div>

        <div class="withdraw-venue-picker" id="withdrawPairPicker">
          <span class="withdraw-field-label">Торговая пара ERUB</span>
          <div class="withdraw-asset-options" role="group" aria-label="Выберите торговую пару ERUB">
            <button type="button" data-withdraw-pair="erubUsdt" class="${state.pair==="erubUsdt"?"is-active":""}" aria-pressed="${state.pair==="erubUsdt"}">ERUB / USDT</button>
            <button type="button" data-withdraw-pair="erubRub" class="${state.pair==="erubRub"?"is-active":""}" aria-pressed="${state.pair==="erubRub"}">ERUB / RUB</button>
          </div>
          <small class="withdraw-venue-note" id="withdrawPairNote">Продажа ERUB за USDT на Winance.</small>
        </div>

        <div class="withdraw-output-panel" id="withdrawOutputPanel">
          <div class="withdraw-output-heading"><span id="withdrawOutputLabel">Необходимо продать</span><small id="withdrawRateLabel">Курс продажи</small></div>
          <strong id="withdrawOutputValue">—</strong>
          <span id="withdrawOutputRate">—</span>
        </div>

        <div class="withdraw-breakdown">
          <h3>Детализация продажи</h3>
          <div class="withdraw-breakdown-row"><span>Сумма продажи до комиссии</span><strong id="withdrawSaleProceeds">—</strong></div>
          <div class="withdraw-breakdown-row"><span>Комиссия спотовой торговли</span><strong id="withdrawTradeFee">—</strong></div>
          <div class="withdraw-breakdown-row withdraw-breakdown-total"><span id="withdrawFinalLabel">Баланс после продажи</span><strong id="withdrawFinalValue">—</strong></div>
          <p class="withdraw-validation" id="withdrawValidation" aria-live="polite"></p>
        </div>
        <div class="withdraw-limit-grid">
          <div><span>Спотовая комиссия BlackBit</span><strong>0,1%</strong></div>
          <div><span>Спотовая комиссия Winance</span><strong>0,2%</strong></div>
        </div>
      </section>

      <section class="withdraw-route withdraw-compare-card" style="display:flex!important" aria-live="polite">
        <div class="ecr-converter-heading withdraw-compare-heading"><span>01</span><div><h3>Сравнение вариантов продажи</h3><p id="withdrawCompareSubtitle">Сравнение итогового баланса по актуальным курсам.</p></div></div>
        <div class="withdraw-compare-groups" id="withdrawCompareGroups"></div>
        <p class="withdraw-footnote">Показан итог после спотовой комиссии. Комиссии вывода, перевода и сети не учитываются.</p>
      </section>
    </div>`;

  const $w=id=>root.querySelector(`#${id}`);
  const set=(id,value)=>{const el=$w(id);if(el)el.textContent=value;};
  const renderResults=()=>{
    const amount=Math.max(0,Number($w("withdrawTarget")?.value)||0);
    state.amount=amount;
    const result=solve(state.asset,state.venue,state.pair,state.mode,amount);
    const source=result.source|| (state.asset==="ERUB"?"winance":state.venue);
    const venueName=source==="blackbit"?"BlackBit":"Winance";
    const quote=result.quote||(state.asset==="ERUB"?pairMeta[state.pair].currency:"USDT");
    const quoteDigits=quote==="RUB"?2:2;
    set("withdrawTargetLabel",state.mode==="reverse"?`Желаемый баланс ${quote}`:"Количество для продажи");
    set("withdrawInputUnit",state.mode==="reverse"?quote:state.asset);
    set("withdrawOutputLabel",state.mode==="reverse"?"Необходимо продать":`Баланс ${quote} после продажи`);
    set("withdrawRateLabel",`Курс продажи · ${state.asset==="ERUB"?pairMeta[state.pair].label:venueName}`);
    set("withdrawOutputValue",result.valid
      ?(state.mode==="reverse"?`${fmt(result.quantity,8)} ${state.asset}`:`${fmt(result.balance,quoteDigits)} ${quote}`)
      :"Расчёт недоступен");
    set("withdrawOutputRate",`${fmt(result.rate,6)} ${quote} / ${state.asset}`);
    set("withdrawSaleProceeds",`${fmt(result.grossSale,8)} ${quote}`);
    set("withdrawTradeFee",`${fmt(result.tradeFee,8)} ${quote} (${(result.feeRate*100).toLocaleString("ru-RU")}%)`);
    set("withdrawFinalLabel",`Баланс ${quote} после продажи`);
    set("withdrawFinalValue",`${fmt(state.mode==="reverse"?amount:result.balance,quoteDigits)} ${quote}`);
    set("withdrawValidation",result.valid
      ?"Учтена только комиссия спотовой торговли. Комиссии вывода и перевода не вычитаются."
      :(result.reason||"Нет данных для расчёта. Проверьте сумму и актуальность курса."));
    const output=$w("withdrawOutputPanel");
    if(output){output.classList.toggle("is-invalid",!result.valid);output.classList.toggle("is-valid",result.valid);}
    set("withdrawVenueNote",state.asset==="ERUB"?`Спотовая продажа на Winance · комиссия ${(spotFee.winance*100).toLocaleString("ru-RU")}%.`:`Спотовая продажа на BlackBit · комиссия ${(spotFee.blackbit*100).toLocaleString("ru-RU")}%.`);
    set("withdrawVenueLabel",state.asset==="ERUB"?`Winance · ${pairMeta[state.pair].label}`:`BlackBit · ${state.asset}/USDT`);
    set("withdrawRouteBadge",state.asset==="ERUB"?"● WINANCE":"● BLACKBIT");
    set("withdrawPairNote",state.pair==="erubRub"
      ?"Продажа ERUB за RUB на Winance. Баланс рассчитывается в рублях."
      :"Продажа ERUB за USDT на Winance. Баланс рассчитывается в USDT.");
    const venuePicker=$w("withdrawVenuePicker");
    if(venuePicker)venuePicker.style.display=state.asset!=="ERUB"?"flex":"none";
    const pairPicker=$w("withdrawPairPicker");
    if(pairPicker)pairPicker.style.display=state.asset==="ERUB"?"flex":"none";

    const compareRows=[
      {label:"BlackBit",pairLabel:"ECR / USDT",asset:"ECR",venue:"blackbit",pair:"erubUsdt",quote:"USDT"},
      {label:"BlackBit",pairLabel:"ECT / USDT",asset:"ECT",venue:"blackbit",pair:"ectUsdt",quote:"USDT"},
      {label:"Winance",pairLabel:"ERUB / USDT",asset:"ERUB",venue:"winance",pair:"erubUsdt",quote:"USDT"},
      {label:"Winance",pairLabel:"ERUB / RUB",asset:"ERUB",venue:"winance",pair:"erubRub",quote:"RUB"}
    ].filter(item=>item.asset===state.asset && (state.mode==="forward" || item.quote===quote));
    const compared=compareRows.map(item=>{
      const solved=solve(item.asset,item.venue,item.pair,state.mode,amount);
      return {...item,solved,
        selected:item.asset===state.asset && (item.asset==="ERUB"?item.pair===state.pair:true)
      };
    });
    const groups=[...new Set(compared.map(item=>item.quote))];
    const groupHtml=groups.map(groupQuote=>{
      const items=compared.filter(item=>item.quote===groupQuote);
      const validItems=items.filter(item=>item.solved.valid);
      const best=validItems.length>1
        ? validItems.reduce((winner,item)=>{
            if(!winner) return item;
            return state.mode==="forward"
              ? (item.solved.balance>winner.solved.balance?item:winner)
              : (item.solved.quantity<winner.solved.quantity?item:winner);
          },null)
        : null;
      const cards=items.map(item=>{
        const solved=item.solved;
        const isBest=!!best && item===best;
        const rateValue=solved.valid?`${fmt(solved.rate,6)} ${groupQuote} / ${item.asset}`:"—";
        const outcome=solved.valid
          ?(state.mode==="forward"
            ?`${fmt(solved.balance,groupQuote==="RUB"?2:2)} ${groupQuote}`
            :`${fmt(solved.quantity,8)} ${item.asset}`)
          :"Расчёт недоступен";
        const outcomeLabel=state.mode==="forward"?"Получу после комиссии":"Нужно продать";
        return `<article class="withdraw-compare-option ${isBest?"is-best":""} ${item.selected?"is-current":""}">
          <div class="withdraw-compare-option-head">
            <div><strong>${item.label}</strong><small>${item.pairLabel}</small></div>
            ${isBest?'<span class="withdraw-compare-best">Выгоднее</span>':""}
          </div>
          <div class="withdraw-compare-option-metrics">
            <div><span>Курс</span><strong>${rateValue}</strong></div>
            <div><span>${outcomeLabel}</span><strong class="withdraw-compare-result">${outcome}</strong></div>
          </div>
          ${!solved.valid?`<p class="withdraw-compare-unavailable">${esc(solved.reason||"Нет актуального курса")}</p>`:""}
        </article>`;
      }).join("");
      return `<section class="withdraw-compare-group"><h4>Результат в ${groupQuote}</h4><div class="withdraw-compare-options">${cards}</div></section>`;
    }).join("");
    if($w("withdrawCompareGroups"))$w("withdrawCompareGroups").innerHTML=groupHtml||'<p class="muted">Нет вариантов для сравнения.</p>';
    set("withdrawCompareSubtitle",state.mode==="reverse"
      ?`Сравнение вариантов для получения ${fmt(amount,2)} ${quote}.`
      :`Сравнение итогового баланса при продаже ${state.asset} в доступных торговых парах.`);
    const compareCard=root.querySelector(".withdraw-compare-card");
    if(compareCard){compareCard.style.setProperty("display","flex","important");compareCard.hidden=false;compareCard.removeAttribute("aria-hidden");}
  };

  root.querySelectorAll("[data-withdraw-mode]").forEach(button=>button.addEventListener("click",()=>{
    state.mode=button.dataset.withdrawMode;
    try{window.localStorage.setItem("cf-withdraw-calculator-mode",state.mode);}catch(_error){}
    renderWithdrawalCalculators(window.__lastMonitorSnapshot||snapshot);
  }));
  root.querySelectorAll("[data-withdraw-asset]").forEach(button=>button.addEventListener("click",()=>{
    state.asset=button.dataset.withdrawAsset;
    renderWithdrawalCalculators(window.__lastMonitorSnapshot||snapshot);
  }));
  root.querySelectorAll("[data-withdraw-venue]").forEach(button=>button.addEventListener("click",()=>{
    state.venue=button.dataset.withdrawVenue;
    renderWithdrawalCalculators(window.__lastMonitorSnapshot||snapshot);
  }));
  root.querySelectorAll("[data-withdraw-pair]").forEach(button=>button.addEventListener("click",()=>{
    state.pair=button.dataset.withdrawPair;
    renderWithdrawalCalculators(window.__lastMonitorSnapshot||snapshot);
  }));
  $w("withdrawTarget")?.addEventListener("input",renderResults);
  renderResults();
}

async function load() {
  if (loadInProgress || document.hidden) return;
  loadInProgress = true;
  let savedScroll=null;
  try {
    const s=await api("/status");
    window.__lastMonitorSnapshot=s;
    renderWithdrawalCalculators(s);
    // The rates summary contains no form controls and can refresh independently.
    renderRatesSources(s);
    savedScroll=captureScrollPositions();
    $("overall").textContent="● Сервер работает"; $("overall").className="status ok";
    $("updated").textContent=s.updatedAt?`Последнее обновление: ${formatUpdatedAt(s.updatedAt)}`:"Ожидание первого обновления";
    const renderIfIdle=(id,html)=>{
      const root=$(id);
      if(root && !hasActiveFormControl(root)) root.innerHTML=html;
    };
    renderIfIdle("sources",Object.entries(s.sources||{}).map(([k,v])=>sourceCard(k,v)).join("")||'<div class="card">Источники ещё не опрошены</div>');
    // Each market panel is refreshed independently; a focused form is never replaced.
    renderIfIdle("winanceData",winanceView(s.sources?.winance));
    const erubIdle=!hasActiveFormControl($("erubData"));
    if(erubIdle){
      captureErubInputsFromDom();
      $("erubData").innerHTML=erubView(s.sources?.erub,s.sources?.winance);
    }
    renderIfIdle("blackbitData",blackbitView(s.sources?.blackbit));
    if(erubIdle) bindErubCalculator();
    renderIfIdle("historyData",(s.history||[]).slice(-30).reverse().map(x=>`<div class="source-state">${esc(x.at)} · ${esc(x.source)}</div>`).join("")||"История пока пуста");
    requestAnimationFrame(()=>requestAnimationFrame(()=>restoreScrollPositions(savedScroll)));
  } catch(e) {
    $("overall").textContent="● Сервер недоступен"; $("overall").className="status error";
    $("sources").innerHTML=`<div class="card"><strong>Не удалось получить данные API</strong><p>${esc(e.message)}</p><p class="muted">Откройте приложение через запущенный Node.js сервер.</p></div>`;
  } finally { loadInProgress = false; }
}
$("refresh").addEventListener("click",async()=>{
  const b=$("refresh");
  if(b.disabled) return;
  b.disabled=true;
  b.textContent="Обновление…";
  try {
    await api("/refresh");
    await load();
  } catch(error) {
    alert(error?.name==="TimeoutError" ? "Обновление заняло слишком много времени. Проверьте статусы источников и повторите попытку." : error.message);
  } finally {
    b.disabled=false;
    b.textContent="Обновить сейчас";
  }
});


load();
let refreshTimer = null;
function scheduleRefresh(){
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
  if (!document.hidden) refreshTimer = setInterval(load,5000);
}
document.addEventListener("visibilitychange",()=>{scheduleRefresh(); if(!document.hidden){load();}});
scheduleRefresh();
function updateErubBounty(inputId,rate,baseId,bonusId,totalId){
  const input=$(inputId); if(!input) return;
  const amount=Math.max(0,Number(input.value)||0);
  const base=Number(rate)>0?amount*Number(rate):null;
  const bonus=base===null?null:base*0.10;
  const total=base===null?null:base+bonus;
  const show=v=>v===null?"— ERUB":`${v.toLocaleString("ru-RU",{maximumFractionDigits:8})} ERUB`;
  $(baseId).textContent=show(base); $(bonusId).textContent=show(bonus); $(totalId).textContent=show(total);
}
function updateErubPurchaseCostComparison(){
  const root=$("erubData");
  const box=root?.querySelector(".erub-cost-compare-grid");
  if(!box) return;
  const amount=Math.max(0,Number($("erubComparePurchaseAmount")?.value)||0);
  const winUsdt=Number(box.dataset.winUsdtAsk), winRub=Number(box.dataset.winRubAsk);
  const siteUsdt=Number(box.dataset.erubUsdtRate), siteRub=Number(box.dataset.erubRubRate);
  const feeRate=0.002;
  const fmtCost=(value,decimals,unit)=>Number.isFinite(value)
    ? value.toLocaleString("ru-RU",{minimumFractionDigits:decimals,maximumFractionDigits:decimals})+" "+unit
    : "— "+unit;
  const compare=(currency,ask,siteRate,ids)=>{
    const decimals=currency==="USDT"?8:2;
    const winTotal=ask>0&&amount>0?amount*ask*(1+feeRate):null;
    const siteTotal=siteRate>0&&amount>0?amount/siteRate:null;
    const winValue=$(ids.win),siteValue=$(ids.site);
    [winValue,siteValue].forEach(el=>el?.classList.remove("is-better","is-worse"));
    if(winValue) winValue.textContent=amount===0?fmtCost(0,decimals,currency):winTotal===null?"Нет данных":fmtCost(winTotal,decimals,currency);
    if(siteValue) siteValue.textContent=amount===0?fmtCost(0,decimals,currency):siteTotal===null?"Нет данных":fmtCost(siteTotal,decimals,currency);
    const diffId=ids.diff, diffEl=$(diffId);
    if(diffEl){
      diffEl.classList.remove("is-better","is-worse");
      if(winTotal!==null&&siteTotal!==null){
        const diff=Math.abs(winTotal-siteTotal);
        const winner=winTotal<siteTotal?"Winance":"eRub.site";
        diffEl.textContent=`Экономия: ${fmtCost(diff,decimals,currency)} · выгоднее ${winner}`;
        diffEl.classList.add("is-better");
        (winTotal<siteTotal?winValue:siteValue)?.classList.add("is-better");
        (winTotal<siteTotal?siteValue:winValue)?.classList.add("is-worse");
      }else{
        diffEl.textContent=amount===0?"Укажи количество ERUB для сравнения":"Недостаточно данных для сравнения";
      }
    }
  };
  compare("USDT",winUsdt,siteUsdt,{win:"erubCompareWinUsdt",site:"erubCompareSiteUsdt",diff:"erubCompareDiffUsdt"});
  compare("RUB",winRub,siteRub,{win:"erubCompareWinRub",site:"erubCompareSiteRub",diff:"erubCompareDiffRub"});
}

function updateErubPlatformConverter(){
  const box=$("erubData")?.querySelector(".erub-platform-converter");
  if(!box) return;
  const askUsdt=Number(box.dataset.winUsdtAsk), siteRateUsdt=Number(box.dataset.erubUsdtRate);
  const askRub=Number(box.dataset.winRubAsk), siteRateRub=Number(box.dataset.erubRubRate);
  const usdt=Math.max(0,Number($("erubPlatformBuyUsdt")?.value)||0);
  const rub=Math.max(0,Number($("erubPlatformBuyRub")?.value)||0);
  const feeRate=0.002, set=(id,value)=>{const el=$(id);if(el)el.textContent=value;};
  const fmt=(value,unit)=>Number.isFinite(value)?value.toLocaleString("ru-RU",{minimumFractionDigits:8,maximumFractionDigits:8})+" "+unit:"— "+unit;
  const mark=(winId,siteId,winBetter,valid)=>{
    const w=$(winId),s=$(siteId);
    [w,s].forEach(el=>el?.classList.remove("is-better","is-worse"));
    if(!valid)return;
    (winBetter?w:s)?.classList.add("is-better");
    (winBetter?s:w)?.classList.add("is-worse");
  };
  const winUsdtQty=usdt>0&&askUsdt>0?usdt/(1+feeRate)/askUsdt:null;
  const siteUsdtQty=usdt>0&&siteRateUsdt>0?usdt*siteRateUsdt*1.10:null;
  const winRubQty=rub>0&&askRub>0?rub/(1+feeRate)/askRub:null;
  const siteRubQty=rub>0&&siteRateRub>0?rub*siteRateRub*1.10:null;
  set("erubPlatformWinUsdt",usdt<=0?fmt(0,"ERUB"):winUsdtQty===null?"— ERUB":fmt(winUsdtQty,"ERUB"));
  set("erubPlatformSiteUsdt",usdt<=0?fmt(0,"ERUB"):siteUsdtQty===null?"— ERUB":fmt(siteUsdtQty,"ERUB"));
  set("erubPlatformWinRub",rub<=0?fmt(0,"ERUB"):winRubQty===null?"— ERUB":fmt(winRubQty,"ERUB"));
  set("erubPlatformSiteRub",rub<=0?fmt(0,"ERUB"):siteRubQty===null?"— ERUB":fmt(siteRubQty,"ERUB"));
  mark("erubPlatformWinUsdt","erubPlatformSiteUsdt",winUsdtQty!==null&&siteUsdtQty!==null?winUsdtQty>siteUsdtQty:false,winUsdtQty!==null&&siteUsdtQty!==null);
  mark("erubPlatformWinRub","erubPlatformSiteRub",winRubQty!==null&&siteRubQty!==null?winRubQty>siteRubQty:false,winRubQty!==null&&siteRubQty!==null);
}
function bindErubCalculator(){
  const erubSource=window.__erubLatest;
  const rates=erubSource?.data?.rates||[];
  const usdt=rates.find(x=>x.from==="USDT"&&x.to==="ERUB")?.rate;
  const rub=rates.find(x=>x.from==="RUB"&&x.to==="ERUB")?.rate;
  updateErubBounty("erubBuyUsdt",usdt,"erubBaseUsdt","erubBonusUsdt","erubTotalUsdt");
  updateErubBounty("erubBuyRub",rub,"erubBaseRub","erubBonusRub","erubTotalRub");
  updateErubConverter(usdt,rub);
  updateErubPurchaseCostComparison();
  updateErubPlatformConverter();
}
function updateErubConverter(usdtRate,rubRate){
  const input=$("erubConvertAmount");
  if(!input) return;
  const amount=Math.max(0,Number(input.value)||0);
  // Base calculation and effective calculation with +10% Bounty.
  const usdtBase=Number(usdtRate)>0?amount/Number(usdtRate):null;
  const rubBase=Number(rubRate)>0?amount/Number(rubRate):null;
  const usdtBonus=Number(usdtRate)>0?amount/(Number(usdtRate)*1.10):null;
  const rubBonus=Number(rubRate)>0?amount/(Number(rubRate)*1.10):null;
  const format=(value,decimals,unit)=>{
    if(value===null||!Number.isFinite(value)) return "— "+unit;
    return value.toLocaleString("ru-RU",{
      minimumFractionDigits:decimals,
      maximumFractionDigits:decimals
    })+" "+unit;
  };
  // Explicit precision per currency: USDT = 8 decimals, RUB = 2 decimals.
  $("erubConvertUsdtBase").textContent=format(usdtBase,8,"USDT");
  $("erubConvertUsdt").textContent=format(usdtBonus,8,"USDT");
  $("erubConvertRubBase").textContent=format(rubBase,2,"RUB");
  $("erubConvertRub").textContent=format(rubBonus,2,"RUB");
}
function saveErubInputValue(target){
  if(!target?.id) return;
  const values=window.__erubInputValues||(window.__erubInputValues={convert:"",buyUsdt:"",buyRub:"",comparePurchase:"1000",platformBuyUsdt:"",platformBuyRub:""});
  if(target.id==="erubConvertAmount") values.convert=target.value;
  if(target.id==="erubBuyUsdt") values.buyUsdt=target.value;
  if(target.id==="erubBuyRub") values.buyRub=target.value;
  if(target.id==="erubComparePurchaseAmount") values.comparePurchase=target.value;
  if(target.id==="erubPlatformBuyUsdt") values.platformBuyUsdt=target.value;
  if(target.id==="erubPlatformBuyRub") values.platformBuyRub=target.value;
}
document.addEventListener("input",event=>{
  saveErubInputValue(event.target);
  if(event.target?.id==="erubBuyUsdt") bindErubCalculator();
  if(event.target?.id==="erubBuyRub") bindErubCalculator();
  if(event.target?.id==="erubConvertAmount") bindErubCalculator();
  if(event.target?.id==="erubComparePurchaseAmount") updateErubPurchaseCostComparison();
  if(event.target?.id==="erubPlatformBuyUsdt"||event.target?.id==="erubPlatformBuyRub") updateErubPlatformConverter();
});
document.addEventListener("change",event=>saveErubInputValue(event.target));
document.addEventListener("focusout",event=>saveErubInputValue(event.target),true);
