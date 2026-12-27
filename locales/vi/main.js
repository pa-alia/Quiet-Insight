// Quiet Insight 1.5.22  |  Myriad Fates, mod API v1
// Display helpers and ingredient tracking. Optional prepaid deliveries, herbs, tending and stipends.
(() => {
'use strict';
const ID = 'quiet_insight';
const ROW = 'Tới cảnh giới mới';
let tt, mod, live = false;
const errors = new Set();
function safe(key, body, otherwise) {
  try { return body(); }
  catch (err) {
    if (!errors.has(key)) {
      errors.add(key);
      mod?.log?.('Quiet Insight · Không dùng được [' + key + ']. ' + String(err?.message || err).slice(0,135));
    }
    return otherwise;
  }
}
function read(fn) {
  if (!live || !tt.state().run || tt.state().run.ketThuc) return;
  return tt.game.read(ctx => fn(ctx, tt.core.index));
}
const rounded = (v,d=2) => String(Number(v.toFixed(d))).replace('.',',');
const times = n => '×' + rounded(n,3);
function duration(y) {
  if (!(y >= 0 && Number.isFinite(y))) return '—';
  const m = Math.ceil(y * 12 - 1e-7);
  if (m < 12) return m + ' tháng';
  if (m > 1200) return rounded(m / 12, 1) + ' năm';
  return Math.floor(m / 12) + ' năm' + (m % 12 ? ' ' + m % 12 + ' tháng' : '');
}

// Use a fixed benchmark (ordinary site, moderate qi), never the best site
// in the world. The same site can change as the player's realm changes.
function caveStars(factor) {
  if (!(factor > 0)) return 0;
  return 1 + [0.85,1,1.15,1.4].filter(t=>factor+1e-9 >= t).length;
}
let gardens=false, timedPreview=false;
const growthBonus=stars=>stars===5?25:stars===4?10:0;
function ownedCave(ctx,slot,lib) {
  if (typeof lib.dongPhuTai==='function') return lib.dongPhuTai(ctx,slot);
  const place=ctx?.run?.noiChon?.[slot];
  return place?.chuNhan==='nguoi_choi' ? place.dongPhu : undefined;
}
function bedBonus(ctx,slot) {
  if (!gardens || !slot || !ctx?.run) return 0;
  const lib=tt.core.index;
  const cave=ownedCave(ctx,slot,lib);
  if (!cave) return 0;
  // The planting picker passes a smaller context than the planting action.
  const full=ctx.world?ctx:(live?{...tt.game.env,...ctx}:null);
  if (!full?.world) return 0;
  const qi=lib.linhKhiTai(full,slot);
  return growthBonus(caveStars(cave.heSo * qi.heSo));
}
// Read-only suitability hints. The general item tier is not a minimum
// cultivation level. Use the rule for each action, including difficulty.
function qiPillRealm(it,battleOnly=false){
  if(it?.loai!=='dan_duoc')return;
  const L=tt.core.index,nv=tt.state()?.run?.nhanVat,now=nv?.canhGioi;
  const max=L.CANH_GIOI_MAX??L.CANH_GIOI.length-1;
  const name=r=>L.canhGioi(r).ten;
  const cap=test=>{for(let r=max;r>=0;--r)if(test(r))return r;return -1};
  const hint=(title,note='',state='any')=>({title,note,state});
  const exact=(r,use,title=name(r),condition='')=>{
    const state=now==null?'any':now<r?'future':now>r?'past':condition?'blocked':'match';
    const status={future:'Chưa đạt cảnh giới này',past:'Đã vượt cảnh giới này',match:'Đúng cảnh giới hiện tại',blocked:condition}[state];
    return hint(title,[use,status].filter(Boolean).join(' · '),state);
  };
  const range=r=>r===max?'Mọi cảnh giới':r===0?name(0):'Đến '+name(r);
  const transition=r=>name(r-1)+' → '+name(r);
  const aid=it.dot_pha;
  if(Number.isInteger(it.tu_luyen?.canh_gioi))
    return exact(it.tu_luyen.canh_gioi,'Bế quan');
  if(Number.isInteger(aid?.canh_gioi))
    return exact(aid.canh_gioi-1,'Đột phá',transition(aid.canh_gioi));
  if(aid){
    // A calming pill can still ease Heart Demon one barrier after its
    // bonus ends. Ask the game about both effects independently.
    const fits=r=>r>0&&!L.breakthroughPillBlockReason(it,r);
    const limit=cap(fits);
    const last=aid.ti_le?cap(r=>fits(r)&&L.pillRateApplies(it,r)):limit;
    if(last<1)return hint('Không dùng được cho lần đột phá nào','','blocked');
    const calm=limit>last&&aid.tam_ma&&(!nv||L.pathOf?.(nv)!=='ta');
    const extra=calm?name(limit)+' · Chỉ giảm tâm ma':'';
    const aim=last===max?'Mọi lần đột phá':(aid.ti_le?'Tăng tỉ lệ đột phá đến ':'Hỗ trợ đột phá đến ')+name(last);
    const grade=aid.pham&&!aid.ti_le?'Tăng phẩm chất từ '+name(2):'';
    const past=now!=null&&now>=(calm?limit:last);
    return hint(aim,extra||grade,past?'past':now===last&&calm?'future':'any');
  }
  const effects=it.dung??[];
  for(const d of effects){
    const cell=d.unlock_cell??d.heal_cell;
    if(cell&&L.vungCuaBac){
      const limit=cell.chung?max:L.vungCuaBac(cell.bac??1);
      return hint('Mọi cảnh giới',limit===max?'Mọi vùng kinh mạch':'Ô kinh mạch đến bậc '+name(limit));
    }
    const gate=d.pha_binh_canh?.canh_gioi,nurture=d.duong_pham?.canh_gioi,scar=d.heal_breakthrough_scar;
    if(Number.isInteger(gate))return exact(gate,'Bình cảnh');
    if(Number.isInteger(scar))return exact(scar-1,'Sau khi đột phá lên '+name(scar)+' thất bại');
    if(Number.isInteger(nurture)){
      const blocked=now===nurture&&L.nurtureBlockReason?.(nv,nurture);
      const why=blocked?(nv.nurturedRealms?.includes(nurture)?'Đã dùng':'Đã đạt Thượng phẩm trở lên'):'';
      return exact(nurture,'Chỉ dùng cho Hạ phẩm hoặc Trung phẩm',name(nurture),why);
    }
  }
  const wounds=!battleOnly&&effects.some(d=>d.heal>0);
  const note=[];
  if(it.tran){
    // Battle rank is 4 * major realm + minor stage. MINOR_REALM_STEP
    // is a scaling coefficient, unrelated to the number of stages.
    const full=cap(r=>L.heSoPhamPhu(it,{bac:4*r})>=1);
    const power=full<0?'Trong trận · Giảm hiệu lực ở mọi cảnh giới':
      full===max?'Trong trận · Đủ hiệu lực ở mọi cảnh giới':'Trong trận · Giảm hiệu lực khi vượt '+name(full);
    note.push(power);
  }
  if(wounds){
    const end=cap(r=>!L.healTooWeak({canhGioi:r},it));
    if(effects.some(d=>d.tho_nguyen))note.push('Tăng thọ nguyên ở mọi cảnh giới');
    if(end===max)return hint('Mọi cảnh giới',note.join(' · '));
    return hint('Trị thương · '+range(end),note.join(' · '),now>end?'past':'any');
  }
  return hint('Mọi cảnh giới',note.join(' · '));
}
function qiPillBanner(it){
  if(!live||it?.loai!=='dan_duoc')return null;
  return safe('pill realm',()=>{
    const h=tt.React.createElement,info=qiPillRealm(it);
    return h('div',{key:'qi-pill-realm',className:'qi-pill-realm','data-fit':info.state},
      h('span',{className:'qi-pill-label'},'Cảnh giới · '),h('strong',null,info.title),
      info.note&&h('div',{className:'qi-pill-note'},info.note));
  },null);
}
function setupPillRealms(handle){
  const files=handle.patchable('hud/');
  const has=(path,name)=>files.some(f=>f.path===path&&f.names?.includes(name));
  // Generic cards include vendors, the Apothecary and expanded recipes.
  // The character's pouch renders a different full-size item panel.
  for(const [path,name] of [['hud/ui/ItemCard','ItemCard'],['hud/screens/character/ItemInfo','ThongTinVat']]){
    if(!has(path,name))continue;
    handle.patch(path,name,original=>function(props,...args){
      const tree=original.call(this,props,...args);
      if(!live||!tree||!props?.it)return tree;
      const kind=props.it.loai;
      if(kind!=='dan_duoc'&&kind!=='cong_phap'&&kind!=='phap_khi')return tree;
      return safe('item card hints',()=>{
        const children=tree.props.children,line=kind==='dan_duoc'?qiPillBanner(props.it):qiLayoutBanner(props.it);
        if(!line||!Array.isArray(children))return tree;
        // Older versions have a floating icon and several header rows.
        const legacy=children.findIndex(c=>c?.props?.className==='bnv-tt-dong');
        const pos=legacy>=0?legacy+1:1;
        return tt.React.cloneElement(tree,{},...children.slice(0,pos),line,...children.slice(pos));
      },tree);
    });
  }
  // Show the output's limits before buying or studying a recipe.
  // The expanded result supplies its own full card, so never add two.
  const cards='hud/ui/ItemCard';
  if(has(cards,'RecipeProduct'))handle.patch(cards,'RecipeProduct',original=>function(props,...args){
    const tree=original.call(this,props,...args);
    if(!tree||!live||!props?.it?.day)return tree;
    return safe('recipe realm',()=>{
      const rows=tree.props.children;
      if(!Array.isArray(rows)||rows.some(x=>x?.props?.className==='ui-recipe-product'))return tree;
      const dp=tt.content.donPhuong.get(props.it.day);
      const line=dp&&qiPillBanner(tt.content.items.get(dp.ra));
      if(!line)return tree;
      const index=rows.findIndex(x=>x?.props?.className==='ui-recipe-ra');
      const at=index>=0?index+1:rows.length;
      return tt.React.cloneElement(tree,{},...rows.slice(0,at),line,...rows.slice(at));
    },tree);
  });
  const battle='hud/combat_info';
  if(has(battle,'combatItemInfo'))handle.patch(battle,'combatItemInfo',original=>function(ctx,it,...args){
    const rows=original.call(this,ctx,it,...args);
    if(!live||it?.loai!=='dan_duoc'||!Array.isArray(rows))return rows;
    return safe('battle pill',()=>{
      const {title,note}=qiPillRealm(it,true);
      return [['Cảnh giới',title,note].filter(Boolean).join(' · '),...rows];
    },rows);
  });
}

// The commission picker already creates one native item card per pill.
// Its long-press tooltip is unavailable on touch-only devices. Put the
// selected card in the same dialog, leaving selection and payment native.
function setupApothecary(handle){
  const screen='hud/screens/admin/AdminTrade';
  if(!handle.patchable('hud/').some(f=>f.path===screen&&f.names?.includes('CommissionDialog')))return;
  handle.patch(screen,'CommissionDialog',original=>function(props,...args){
    const dialog=original.call(this,props,...args);
    if(!live||props?.s?.line!=='field'||!dialog)return dialog;
    return safe('apothecary card',()=>{
      const R=tt.React,h=R.createElement,grid=dialog.props.children;
      const entries=grid?.props?.entries;
      if(!Array.isArray(entries)||!entries.length)return dialog;
      const entry=entries.find(el=>el.key===grid.props.selectedKey);
      const card=entry?.tip;
      if(entry&&!R.isValidElement(card))return dialog;
      const details=entry?h('section',{key:entry.key,className:'qi-pill-preview',
        'aria-label':entry.item.ten,tabIndex:0},card)
        :h('div',{className:'hud-phu qi-pill-help'},'Chạm vào đan dược để xem công dụng trước khi đặt luyện.');
      return R.cloneElement(dialog,{className:(dialog.props.className||'')+' qi-apothecary'},
        grid,h('div',{className:'qi-pill-info','aria-live':'polite'},details));
    },dialog);
  });
}

// Use the game's own upgrade quote for the button, confirmation, balance
// checks and payment. Never alter a save, a storage price or a realm gate.
let qiBedPrices=false;
function setupBedPrices(handle){
  if(handle.options?.balanced_beds!==true)return;
  const path='core/progress/dong_phu';
  if(!handle.patchable('core/').some(f=>f.path===path&&f.names?.includes('upgradeCost'))){
    handle.log?.('Không thể chỉnh giá khai luống. Vẫn dùng giá gốc.');
    return;
  }
  handle.patch(path,'upgradeCost',base=>function(kind,dp,...args){
    const quote=base.call(this,kind,dp,...args);
    if(kind!=='field'||!quote||quote.add!==1)return quote;
    const level=dp?.fieldLevel??0;
    if(!Number.isSafeInteger(level)||level<0)return quote;
    const cost=750*(level+1);
    return cost<quote.cost?{...quote,cost}:quote;
  });
  qiBedPrices=true;
  handle.log?.('Đã cân chỉnh giá khai luống · Mỗi luống sau đắt hơn luống trước 750 linh thạch');
}

function setupGardens(handle) {
  if (handle.options?.herb_growth !== true) return;
  // The original cave fields predate Mountain Estate and its automatic
  // replanting. Only manual planting is required. Resolve each hook separately.
  const files=handle.patchable('core/');
  const beds='core/progress/dong_phu';
  function locate(name,preferred=beds) {
    const matches=files.filter(f=>f.names?.includes(name));
    return matches.find(f=>f.path===preferred)?.path ?? (matches.length===1?matches[0].path:null);
  }
  const sow=locate('gieoLinhDien'), clock=locate('sowYears'), picker=locate('sowYearsAt');
  const estate=locate('tendSeatField','core/progress/estate');
  if(!sow) throw new Error('Thiếu hàm gieo trồng thủ công (gieoLinhDien). Tốc độ sinh trưởng giữ nguyên.');

  // A scope supplies the slot to the base-year calculation. Auto-tending
  // must use the field being tended, even if the player is somewhere else.
  let frame;
  function scope(path,name) {
    handle.patch(path,name,original=>function(ctx,...args){
      const manual=name==='gieoLinhDien';
      const slot=manual?ctx?.run?.viTri:args[0];
      const parent=frame;
      const current={ctx,slot,scaled:false};
      const before=manual && gardens ? safe('field lookup',()=>{
        const plots=ownedCave(ctx,slot,tt.core.index)?.linhDien;
        return Array.isArray(plots) ? plots.length : undefined;
      }) : undefined;
      frame=current;
      let result;
      try { result=original.call(this,ctx,...args); }
      finally { frame=parent; }
      // Some builds calculate maturity inline. Only touch the single new
      // matching crop, and only if the duration hook wasn't used.
      if (manual && !current.scaled && !result && before!==undefined) {
        safe('new planting',()=>{
          const plots=ownedCave(ctx,slot,tt.core.index)?.linhDien;
          if (!Array.isArray(plots) || plots.length!==before+1) return;
          const bed=plots[before], now=ctx.run.nam;
          if (!bed || bed.item!==args[0] || !Number.isFinite(now) ||
              !Number.isFinite(bed.chinNam) || bed.chinNam<=now ||
              (bed.sownAt!=null && bed.sownAt!==now)) return;
          const bonus=bedBonus(ctx,slot);
          if (bonus) bed.chinNam=now+(bed.chinNam-now)/(1+bonus/100);
        });
      }
      return result;
    });
  }
  scope(sow,'gieoLinhDien');
  gardens=true;
  // Scale the base duration before arrays. When the base helper doesn't
  // exist, retain the original picker and only report the percentage.
  const useClock=clock && safe('planting timer',()=>{
    handle.patch(clock,'sowYears',original=>function(ctx,...args){
      const years=original.call(this,ctx,...args);
      if (!frame || frame.ctx!==ctx || !(years>0 && Number.isFinite(years))) return years;
      const bonus=safe('herb speed',()=>bedBonus(ctx,frame.slot),0);
      if (!bonus) return years;
      frame.scaled=true;
      return years/(1+bonus/100);
    });
    return true;
  },false);
  if(useClock && picker) timedPreview=safe('planting preview',()=>{
    scope(picker,'sowYearsAt');
    return true;
  },false);
  if(useClock && estate) safe('estate sowing',()=>scope(estate,'tendSeatField'));
  handle.log?.('Đã tăng tốc sinh trưởng của linh dược trong động phủ · '+(useClock?'thời gian sinh trưởng':'luống mới trong động phủ')+' · 4★ +10%, 5★ +25%');
}
// Keep the original per-life settings. The optional third column contains
// explicit supply orders. An old gathering switch never authorizes spending.
const orderStorage=ID+'.tending.1';
const zones=['pond','coop','brew'];
const orderKey=(run,slot,dp)=>JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,slot,dp.namLap]);
let orders=new Map(), collectionReady=false, estateUI=false;
// Row order belongs to one character and estate. Save it in the same
// transaction as other orders, but do not activate automation for sorting.
let qiPriorities=new Map();
const qiZoneRows=()=>({pond:[],coop:[],brew:[]});
const blankPlan=()=>({zones:[],crops:[],vessels:[],targets:[],cropMode:'stock',priority:[],goals:qiZoneRows(),ranks:qiZoneRows(),brewFrom:0});
function qiPriority(place,zone='field'){
  return (qiPriorities.get(place)?.[zone]||[]).slice();
}
function qiGoalList(values){
  const unique=new Map();
  if(Array.isArray(values))for(const p of values){
    if(typeof p?.id!=='string'||!p.id||unique.has(p.id)||!Number.isSafeInteger(p.count)||p.count<=0)continue;
    unique.set(p.id,{id:p.id,count:p.count});
  }
  return [...unique.values()];
}
function qiOrderedIds(incoming,previous,targets){
  // Leave an absent herb its position if its last copy has been used.
  // Only rows visible at the time of the edit take part in that move.
  const known=new Set(Array.isArray(incoming)?incoming.filter(id=>typeof id==='string'&&id):[]);
  const ranked=[...known],ids=new Set();
  let index=0;
  for(const id of previous)ids.add(known.has(id)?ranked[index++]:id);
  for(;index<ranked.length;index++)ids.add(ranked[index]);
  for(const {id} of targets)ids.add(id);
  return [...ids];
}
function qiRankOrder(plan,previous={}){
  function rows(incoming,order,zone){
    const targets=qiGoalList(incoming);
    const priority=qiOrderedIds(order,previous[zone]||[],targets);
    const byId=new Map(targets.map(t=>[t.id,t]));
    return [priority,priority.map(id=>byId.get(id)).filter(Boolean)];
  }
  [plan.priority,plan.targets]=rows(plan.targets,plan.priority,'field');
  const ranks=qiZoneRows(),goals=qiZoneRows();
  for(const zone of zones)[ranks[zone],goals[zone]]=rows(plan.goals?.[zone],plan.ranks?.[zone],zone);
  plan.goals=goals;
  plan.ranks=ranks;
  return {field:plan.priority,...ranks};
}
function qiRememberOrder(next,priorities,key,plan){
  const order=qiRankOrder(plan,priorities.get(key));
  if(Object.values(order).some(ids=>ids.length))priorities.set(key,order);
  if(plan.zones.length||plan.crops.length||plan.targets.length||zones.some(z=>plan.goals[z].length))next.set(key,plan);
  else next.delete(key);
}
function loadOrders() {
  const data=JSON.parse(localStorage.getItem(orderStorage)||'[]');
  if(!Array.isArray(data))return;
  const active=new Map(),priorities=new Map();
  for(const row of data) {
    if(!Array.isArray(row)||typeof row[0]!=='string'||!Array.isArray(row[1]))continue;
    const plan=blankPlan(), opts=row[2];
    plan.zones=zones.filter(z=>row[1].includes(z));
    plan.crops=qiGoalList(opts?.crops);
    // Retain the active rule when upgrading from a bed-only plan or from
    // a two-tab plan. Editing the target column replaces the old rule.
    if(opts?.cropMode==='beds'||(!opts?.cropMode&&plan.crops.length))plan.cropMode='beds';
    plan.targets=opts?.targets;
    plan.priority=opts?.priority;
    plan.goals=opts?.goals;
    plan.ranks=opts?.ranks;
    if(Number.isFinite(opts?.brewFrom))plan.brewFrom=opts.brewFrom;
    if(Array.isArray(opts?.vessels))
      plan.vessels=opts.vessels.map(v=>typeof v?.herb==='string'&&typeof v.recipe==='string'&&Number.isFinite(v.from)?v:null);
    qiRememberOrder(active,priorities,row[0],plan);
  }
  orders=active;
  qiPriorities=priorities;
}
function writeOrders(next,priorities=qiPriorities) {
  const rows=[...next].map(([key,plan])=>[key,plan.zones,{
    crops:plan.crops,vessels:plan.vessels,targets:plan.targets,cropMode:plan.cropMode,priority:plan.priority,
    goals:plan.goals,ranks:plan.ranks,brewFrom:plan.brewFrom
  }]);
  for(const [key,{field,...ranks}] of priorities)
    if(!next.has(key))rows.push([key,[],{priority:field,ranks}]);
  if(rows.length)localStorage.setItem(orderStorage,JSON.stringify(rows));
  else localStorage.removeItem(orderStorage);
  orders=next;
  qiPriorities=priorities;
}
function editOrder(place,changes) {
  const next=new Map(orders),priorities=new Map(qiPriorities);
  const old=orders.get(place)||blankPlan(),current={...old,...changes};
  current.goals={...old.goals,...changes.goals};
  current.ranks={...old.ranks,...changes.ranks};
  if(Array.isArray(changes.targets)){
    current.cropMode='stock';
    current.crops=[];
  }
  qiRememberOrder(next,priorities,place,current);
  writeOrders(next,priorities);
}
const herbName=id=>tt.content.items.get(id)?.ten||id;
const supply=(run,dp,id)=>run.nhanVat.lockedItems?.includes(id)?0:Math.max(0,dp.kho[id]||0);
const planted=(dp,id)=>dp.linhDien.filter(b=>b.item===id).length;
const rulesPending=()=>!collectionReady&&orders.size>0;
const canStop=()=>!qiTreasuryOrders.size&&!qiBedPrices&&!qiDeliveryReady()&&collectionReady&&!orders.size&&!gardens&&!stipends.size;
function estateInfo(run,dp,zone,plan) {
  const lib=tt.core.index;
  const blocked=id=>id&&!lib.khoConCho(dp,id);
  if(zone==='brew'){
    if(dp.brew.some(b=>b&&blocked(tt.content.brewRecipes.get(b.recipe)?.output?.item)))
      return 'Hãy dọn chỗ trong kho phủ đệ. Các mẻ đã xong sẽ chờ nhập kho.';
    if(plan.vessels.some(Boolean))return 'Đang hoạt động · Làm xong mẻ nào, cất vào kho mẻ đó. Tắt để hủy các lệnh ủ chế liên tục.';
    return 'Chỉ thu · Làm xong mẻ nào, cất vào kho mẻ đó. Chọn ủ chế liên tục bên dưới để làm tiếp mẻ mới.';
  }
  const pens=dp[zone].filter(Boolean);
  if(!pens.length)return zone==='pond'?'Hãy thả cá giống trước.':'Hãy thả linh cầm vào chuồng trước.';
  const ids=[...new Set(pens.map(p=>lib.penProduct({run,content:tt.content},zone,p.item)).filter(Boolean))];
  if(ids.some(blocked))return 'Hãy dọn chỗ trong kho phủ đệ. Mỗi ổ chỉ chứa được 3 sản vật.';
  const count=ids.reduce((n,id)=>n+(dp.kho[id]||0),0);
  const due=pens.some(p=>p.nest)?'Đã có thể thu. Người nhà sẽ thu khi thời gian trôi tiếp.':
    'Lần thu tới sau '+duration(Math.max(0,Math.min(...pens.map(p=>p.nextAt))-run.nam))+'.';
  return 'Đang hoạt động · '+(zone==='pond'?'Vớt lá và cất cá con vào kho.':'Cho linh cầm ăn và cất sản vật vào kho.')+
    ' '+due+' Trong kho · '+count+'.';
}
// Use the game's switch and save routine for both kinds of collection.
function CollectionSwitch({label,on,write,hint,reload}) {
  const R=tt.React,h=R.createElement;
  const [,refresh]=R.useReducer(n=>n+1,0);
  const [err,error]=R.useState('');
  function change(checked) {
    try {write(checked);error('');refresh()}
    catch {error('Không lưu được thay đổi trên thiết bị này. Vẫn dùng thiết lập cũ.')}
  }
  async function restart(){
    try {
      if (localStorage.getItem('tu-tien:mods.booting')) {
        error('Hãy đợi trò chơi khởi động xong rồi thử lại.');return;
      }
      if (await tt.game.saveAllNow()!==true)throw Error();
      window.location.reload();
    } catch {error('Chưa xác nhận được trò chơi đã lưu. Hãy tự lưu rồi tải lại.')}
  }
  const enabled=on?.();
  const Toggle=tt.hud?.['ui/Toggle']?.Toggle;
  const control=Toggle?h(Toggle,{checked:enabled,onChange:change},label):
    h('label',{className:'ui-toggle'+(enabled?' bat':'')},
      h('input',{type:'checkbox',checked:enabled,onChange:e=>change(e.target.checked)}),
      h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,label));
  return h(R.Fragment,null,
    label&&h('div',{className:'estate-tend'},control),
    h('div',{className:'qi-tend-note','aria-live':'polite'},err||hint(enabled)),
    reload()&&h('button',{type:'button',className:'qi-reload',onClick:restart},'Lưu và tải lại'));
}
function availablePlants(run,dp) {
  const ids=new Set([...Object.keys(dp.kho),...Object.keys(run.nhanVat.tuiDo),...dp.linhDien.map(b=>b.item)]);
  return [...ids].filter(id=>tt.core.index.canSow(tt.content.items.get(id)))
    .sort((a,b)=>herbName(a).localeCompare(herbName(b),'vi'));
}
// Bind a recipe to a single explicitly selected herb. Unknown recipes or
// recipes with more than one requirement are left to the game's picker.
function batchSize(lib,content,index,r,id){
  if(!r||r.vessel!==lib.brewVesselAt(index)||r.inputs?.length!==1||
     !Number.isFinite(r.brew_years)||r.brew_years<=0||!Number.isSafeInteger(r.output?.count)||r.output.count<1||
     !content.items.has(r.output.item))return 0;
  const input=r.inputs[0],item=content.items.get(id);
  return item&&lib.canSow(item)&&lib.matchBrewInput(input,item)&&Number.isSafeInteger(input.count)&&input.count>0?input.count:0;
}
function BrewOrders({run,dp,plan,change}) {
  const h=tt.React.createElement,lib=tt.core.index;
  const plants=availablePlants(run,dp);
  const waiting=plan.vessels.filter((v,i)=>{
    if(!v)return false;
    const r=tt.content.brewRecipes.get(v.recipe),n=batchSize(lib,tt.content,i,r,v.herb);
    return !n||qiBrewSupply(run,dp,v.herb)<n||!lib.khoConCho(dp,r.output.item);
  }).length;
  const count=plan.vessels.filter(Boolean).length;
  return h('details',{className:'qi-plan'},h('summary',null,'Ủ chế liên tục'+(count?' · Đã đặt '+count:'')+(waiting?' · Đang chờ '+waiting:'')),
    h('p',null,'Chọn linh dược từ kho phủ đệ. Số trong ngoặc là lượng có thể dùng. Người nhà không lấy từ túi đồ.'),
    dp.brew.map((batch,i)=>{
      const jar=lib.brewVesselAt(i)==='jar',label=jar?'Vò rượu '+(i+1):'Chảo sao trà';
      const v=plan.vessels[i], r=tt.content.brewRecipes.get(v?.recipe);
      const recipes=[...tt.content.brewRecipes.values()].filter(x=>x.vessel===lib.brewVesselAt(i));
      const n=v?batchSize(lib,tt.content,i,r,v.herb):0, have=v?qiBrewSupply(run,dp,v.herb):0;
      const choose=(recipe,herb)=>{
        const vessels=plan.vessels.slice();
        vessels[i]=recipe?{recipe,herb,from:run.nam}:null;
        change({vessels});
      };
      const options=recipes.flatMap(recipe=>[...new Set([...plants,...(v?[v.herb]:[])])].map(id=>{
        const count=batchSize(lib,tt.content,i,recipe,id);
        if(!count)return null;
        return h('option',{key:recipe.id+id,value:JSON.stringify([recipe.id,id])},
          (jar?'Rượu':herbName(recipe.output.item).replace(/ (?:(?:Spirit|Ancient) Tea|(?:Linh|Cổ) Trà)$/,''))+' · '+count+' × '+herbName(id)+' ('+qiBrewSupply(run,dp,id)+')');
      }).filter(Boolean));
      let status='Không có linh dược phù hợp trong kho, trên luống hay trong túi.';
      if(v)status=!n?'Không dùng được công thức này. Hãy chọn lại.':
        herbName(r.output.item)+' · '+n+' × '+herbName(v.herb)+' mỗi mẻ. '+
        (run.nhanVat.lockedItems?.includes(v.herb)?'Linh dược đã khóa.':have<n?'Cần thêm '+(n-have)+' cây trong kho.':
         !lib.khoConCho(dp,r.output.item)?'Cần chỗ trống trong kho.':'Có thể dùng '+have+' cây. '+(batch?'Thu xong sẽ làm tiếp mẻ mới.':'Bắt đầu khi thời gian trôi.'));
      return h('label',{key:i},label,
        h('select',{'aria-label':label,value:v?JSON.stringify([v.recipe,v.herb]):'',
          onChange:e=>choose(...(e.target.value?JSON.parse(e.target.value):[]))},
          h('option',{value:''},'Chỉ thu'),...options),
        (v||!options.length)&&h('small',null,status));
    }));
}
// The native estate deposits harvest minus one seed. Stock mode returns
// that seed if it does not need the automatically renewed bed.
function qiCropYield(){
  const value=tt.core['balance/cultivation']?.SO_THU??tt.core.index.SO_THU??3;
  return Number.isSafeInteger(value)&&value>0?value:3;
}
function qiStock(run,dp,id){
  const stored=dp.kho[id]||0, pouch=run.nhanVat.tuiDo[id]||0, growing=planted(dp,id);
  return {stored,pouch,growing,projected:stored+pouch+growing*qiCropYield()};
}
function qiPlantToStock(ctx,slot,dp,targets,ripe){
  const lib=tt.core.index,now=ctx.run.nam,limit=lib.fieldBeds(dp),yieldPerBed=qiCropYield();
  if(!Number.isSafeInteger(limit)||limit<1||yieldPerBed<2||!dp.tended)return [];
  const goals=targets.filter(p=>p.count>0&&Number.isSafeInteger(p.count)&&lib.canSow(ctx.content.items.get(p.id)));
  if(!goals.length)return [];
  // Plan with copies so a failed calculation cannot lose a harvested seed.
  const ids=new Set(goals.map(t=>t.id)),kho={...dp.kho},beds=[],other=[],released=new Map(),sown=new Map();
  const update=(m,id)=>m.set(id,(m.get(id)||0)+1);
  function release(b){
    kho[b.item]=(kho[b.item]||0)+1;
    update(released,b.item);
  }
  for(const b of dp.linhDien){
    // Native family tending already collected the crop and kept one seed.
    // Only release seeds from successful renewals, never from immature beds
    // or blocked harvests. All stock is still local to this estate.
    const renewed=ripe.has(b)&&b.sownAt===now&&b.chinNam>now&&lib.khoConCho(dp,b.item);
    if(renewed&&ids.has(b.item))release(b);
    else {beds.push(b);if(renewed)other.push(b)}
  }
  const free=()=>beds.length<=limit?limit-beds.length+other.length:0;
  function sow(id,max){
    const n=Math.min(free(),supply(ctx.run,{kho},id),max);
    if(!Number.isSafeInteger(n)||n<1)return;
    const years=lib.sowYears(ctx,id)/(1+bedBonus(ctx,slot)/100);
    if(!(Number.isFinite(years)&&years>0))return;
    // Use empty beds before changing a different freshly harvested herb.
    while(beds.length+n>limit){
      const old=other.shift();
      beds.splice(beds.indexOf(old),1);
      release(old);
    }
    kho[id]-=n;
    if(!kho[id])delete kho[id];
    for(let i=0;i<n;i++)beds.push({item:id,sownAt:now,chinNam:now+years,arrayGrowth:true});
    sown.set(id,(sown.get(id)||0)+n);
  }
  // Each bed spends one stored seed and contributes a whole harvest.
  // Fill shortages in table order before starting any extra production.
  const gap=({id,count})=>count-qiStock(ctx.run,{kho,linhDien:beds},id).projected;
  for(const goal of goals){
    if(!free())break;
    sow(goal.id,Math.ceil(gap(goal)/(yieldPerBed-1)));
  }
  if(free()&&goals.every(goal=>gap(goal)<=0)){
    for(const {id} of goals){
      if(!free())break;
      sow(id,free());
    }
  }
  if(!released.size&&!sown.size)return [];
  const notes=[];
  for(const [id,n] of released){
    const returned=n-(sown.get(id)||0);
    if(returned>0)notes.push('trả '+herbName(id)+' ×'+returned+' về kho');
  }
  for(const [id,n] of sown){
    const added=n-(released.get(id)||0);
    if(added>0)notes.push('gieo '+herbName(id)+' ×'+added);
  }
  dp.kho=kho;
  dp.linhDien=beds;
  return notes;
}

// Keep the same item ID and badge path as the planting screen. A permanent
// wrapper lets a tracker edit add its first gear without reloading the list.
function QiStockIcon({id,open,onToggle}){
  const h=tt.React.createElement,it=tt.content.items.get(id),Icon=tt.src['hud/ui/ItemIcon']?.ItemIcon;
  const name=it?.ten||herbName(id);
  return h('button',{type:'button',className:'qi-stock-icon','aria-expanded':!!open,
    'aria-label':(open?'Ẩn công dụng của ':'Xem công dụng của ')+name,'data-herb':id,
    onClick:e=>{e.stopPropagation();onToggle(id)}},
    h('span',{className:identify('qi-stock-glyph qi-small qi-vessel-icon',it)},
      Icon&&it?h(Icon,{it,size:32,className:'bnv-anh'}):name.slice(0,2)));
}
// Only an open card checks the recipes. A compatible secondary ingredient is
// an alternative, so keep those recipes separate from named requirements.
function qiStockRecipes(id){
  const main=[],side=[];
  for(const dp of tt.content.donPhuong.values()){
    if(!formulaType(dp)||!tt.content.items.has(dp.ra))continue;
    const n=(dp.chu||[]).reduce((sum,p)=>sum+(p.id===id?p.so||1:0),0);
    if(n)main.push({dp,n});
    else if(dp.phu?.some(slot=>qiFits({slot},id)))side.push({dp});
  }
  return {main,side};
}
function QiStockInfo({id,onClose}){
  const R=tt.React,h=R.createElement,it=tt.content.items.get(id),Card=tt.src['hud/ui/ItemCard']?.ItemCard;
  const ref=R.useRef(null),[expanded,expand]=R.useState(null);
  R.useSyncExternalStore(qiListen,qiVersion,qiVersion);
  const {main,side}=R.useMemo(()=>safe('herb recipes',()=>qiStockRecipes(id),{main:[],side:[]}),[id]);
  R.useLayoutEffect(()=>{ref.current?.scrollIntoView?.({block:'nearest',inline:'nearest'})},[id]);
  if(!it)return null;
  const known=new Set(tt.state().run?.nhanVat?.donPhuong||[]);
  const rows=matches=>[...matches].sort((a,b)=>Number(known.has(b.dp.id))-Number(known.has(a.dp.id))||
    qiName(a.dp).localeCompare(qiName(b.dp),'vi')).map(({dp,n})=>{
    const variant=qiVariant(dp),name=[qiName(dp),variant].filter(Boolean).join(' · ');
    const state=qiRecipeState(dp),all=state==='all',caption=all?'Bỏ theo dõi':state==='some'?'Theo dõi tất cả':'Theo dõi';
    const meta=[formulaType(dp),known.has(dp.id)?'Đã học':'Chưa học',n?'×'+n+' mỗi mẻ':''].filter(Boolean).join(' · ');
    return h('div',{className:'qi-herb-use',key:dp.id},
      h('div',null,h('b',null,name),h('small',null,meta)),
      h('button',{type:'button','data-recipe':dp.id,'aria-pressed':state==='some'?'mixed':all,
        'aria-label':caption+' · Bí phương '+name,onClick:()=>qiToggleRecipe(dp)},caption));
  });
  return h('section',{className:'qi-stock-info','aria-label':'Công dụng của '+it.ten,onClick:e=>e.stopPropagation()},
    h('div',{className:'qi-stock-info-head',ref},h('b',null,'Công dụng'),
      h('button',{type:'button',onClick:()=>qiOpenTracker()},'Danh sách'),
      h('button',{type:'button','aria-label':'Đóng chi tiết vật phẩm',onClick:()=>onClose()},'×')),
    Card?h(Card,{it}):h('div',null,h('b',null,it.ten),h('p',null,it.mo_ta)),
    main.length>0&&h('div',{className:'qi-herb-group'},h('b',null,'Chủ liệu'),rows(main)),
    side.length>0&&h('div',{className:'qi-herb-group'},
      h('button',{type:'button',className:'qi-herb-secondary','aria-expanded':expanded===id,
        onClick:()=>expand(expanded===id?null:id)},(expanded===id?'▾ ':'▸ ')+'Có thể làm phụ liệu · '+side.length+' bí phương'),
      expanded===id&&rows(side)));
}

// Per-estate stock targets use product IDs. Do not count a breeder as a
// second product or a pending harvest as stock already in hand.
function qiTableData(run,dp,place,plan,zone){
  const L=tt.core.index,items=tt.content.items,ctx={content:tt.content,run};
  const field=zone==='field',brew=zone==='brew',goals=field?plan.targets:plan.goals[zone];
  const qty=new Map(goals.map(t=>[t.id,t.count])),held=id=>(dp.kho[id]||0)+(run.nhanVat.tuiDo[id]||0);
  const ids=new Set(qty.keys()),parents=new Map(),recipes=new Map(),pending=new Map();
  if(field){
    for(const id of availablePlants(run,dp))if(held(id)||planted(dp,id))ids.add(id);
    if(plan.cropMode==='beds')for(const c of plan.crops)ids.add(c.id);
  }else if(brew){
    for(const r of tt.content.brewRecipes.values()){
      const id=r.output?.item;
      if(id&&items.has(id)&&dp.brew.some((b,i)=>L.brewVesselAt(i)===r.vessel)){
        ids.add(id);recipes.set(id,r);
      }
    }
    for(const b of dp.brew){
      const out=b&&tt.content.brewRecipes.get(b.recipe)?.output;
      if(out)pending.set(out.item,(pending.get(out.item)||0)+out.count);
    }
  }else{
    const stockable=tt.core['progress/estate'].canStock;
    for(const it of items.values()){
      if(!stockable(zone,it))continue;
      const id=L.penProduct(ctx,zone,it.id);
      if(!id||!items.has(id))continue;
      if(!parents.has(id))parents.set(id,[]);
      parents.get(id).push(it.id);
      if(held(id)||held(it.id)||dp[zone].some(p=>p?.item===it.id))ids.add(id);
    }
  }
  const sorted=[...new Set([...qiPriority(place,zone),...qty.keys(),...[...ids].sort((a,b)=>herbName(a).localeCompare(herbName(b),'vi'))])].filter(id=>ids.has(id));
  return sorted.map(id=>{
    const stored=dp.kho[id]||0,pouch=run.nhanVat.tuiDo[id]||0,now=pouch+stored,target=qty.get(id)||0;
    let expected=now,state='',extra='';
    if(field){
      const {growing,projected}=qiStock(run,dp,id);
      expected=projected;
      extra='Đang trồng '+growing+' luống · Dự kiến '+projected+' cây';
      if(!items.has(id))state='Không có';
      else if(run.nhanVat.lockedItems?.includes(id))state='Đã khóa';
      else if(growing)state='Đang trồng '+growing+' luống';
      else if(!stored&&target)state='Cất giống vào kho';
      else if(plan.cropMode==='beds'&&plan.crops.some(c=>c.id===id))state='Theo luống cũ';
    }else if(brew){
      const r=recipes.get(id),n=pending.get(id)||0;
      expected+=n;
      if(n)state='Đang ủ chế ×'+n;
      if(r){
        const ok=Object.keys(dp.kho).filter(k=>qiBrewSupply(run,dp,k)>0&&L.matchBrewInput(r.inputs[0],items.get(k)));
        const need=r.inputs[0].count;
        extra=need+' cây linh dược → '+r.output.count+' mỗi mẻ · '+duration(r.brew_years)+'. '+(ok.length?'Dùng được trong kho · '+ok.map(k=>herbName(k)+' ×'+qiBrewSupply(run,dp,k)).join(', '):'Kho không có linh dược phù hợp.');
        if(target&&!n&&ok.reduce((a,k)=>a+qiBrewSupply(run,dp,k),0)<need)state='Thiếu linh dược';
      }else state='Không có';
    }else{
      const breeders=parents.get(id)||[],pens=dp[zone].filter(p=>p&&breeders.includes(p.item));
      const ready=pens.reduce((a,p)=>a+p.nest,0);
      expected+=ready;
      extra=breeders.map(k=>herbName(k)+' ×'+(dp.kho[k]||0)+' trong kho').join(' · ')+
        ' · Đã thả '+pens.length+' con · Có thể thu '+ready;
      if(pens.length)state=ready?'Có thể thu '+ready:'Đã thả '+pens.length+' con';
      else if(target&&!breeders.some(k=>supply(run,dp,k)>0))state=zone==='pond'?'Cất cá giống vào kho':'Cất linh cầm vào kho';
    }
    return {id,now,target,expected,state,extra,pouch,stored};
  });
}
// Grade is an attribute of the product, including when it has zero stock.
// The game normalizes unknown grades to Yellow, so check the registry first.
function qiStockGrades(rows){
  const L=tt.core.index,known=L.gradeIds?.()||[1,2,3,4,5,6,7,8],grades=new Map();
  for(const row of rows){
    const item=tt.content.items.get(row.id),raw=item?.pham_cap;
    const id=known.includes(raw)?raw:0;
    if(!grades.has(id)){
      const name=id?(L.phamAt?.(id)?.ten||craftGrades[id]||'Phẩm '+id).replace(/ (Grade|phẩm)$/u,''):'Chưa xếp phẩm';
      grades.set(id,{id,name,rank:id?(L.gradeRank?.(id)??known.indexOf(id)):Infinity});
    }
    row.grade=grades.get(id);
  }
  return [...grades.values()].sort((a,b)=>a.rank-b.rank);
}
// Keep the full plan and original indices for all writes. While typing, hold
// the edited row in its original view until blur, even across a filter boundary.
function qiStockView(rows,sort,grade,filter,editing){
  const list=[];
  for(const [index,row] of rows.entries()){
    if(grade!=='all'&&grade!==String(row.grade.id))continue;
    const target=editing?.id===row.id?editing.target:row.target;
    const gap=Math.max(0,target-row.expected);
    if(filter==='short'&&!gap||filter==='covered'&&(!target||gap)||
       filter==='active'&&!target||filter==='off'&&target)continue;
    list.push({row,index,gap});
  }
  if(sort!=='priority')list.sort((a,b)=>{
    const x=a.row,y=b.row;
    let delta=0;
    if(sort==='high'||sort==='low'){
      if(!x.grade.id||!y.grade.id)delta=Number(!!y.grade.id)-Number(!!x.grade.id);
      else delta=(x.grade.rank-y.grade.rank)*(sort==='high'?-1:1);
    }else if(sort==='name')delta=herbName(x.id).localeCompare(herbName(y.id),'vi');
    else if(sort==='stock')delta=x.now-y.now;
    else if(sort==='gap')delta=b.gap-a.gap;
    return delta||a.index-b.index;
  });
  return list;
}
function QiTargetInput({id,target,set,editing}){
  const R=tt.React,[empty,blank]=R.useState(false);
  return R.createElement('input',{type:'number',min:0,inputMode:'numeric',step:1,
    'aria-label':'Mức dự trữ '+herbName(id),value:empty?'':target,
    onFocus:e=>{editing?.({id,target});e.target.select()},onKeyDown:e=>{if(e.key==='Enter')e.target.blur()},
    onChange:e=>{
      const value=e.target.value;
      if(value===''){blank(true);return}
      const n=Number(value);
      if(Number.isSafeInteger(n)&&n>=0){blank(false);set(id,n)}
    },onBlur:()=>{if(empty){blank(false);set(id,0)}editing?.(null)}});
}
function QiStockTable({run,dp,zone,place,plan,change}){
  const R=tt.React,h=R.createElement;
  const [opened,open]=R.useState(null),[focus,mark]=R.useState(null),root=R.useRef(null);
  const field=zone==='field',brew=zone==='brew',legacy=field&&plan.cropMode==='beds'&&plan.crops.length;
  const rows=qiTableData(run,dp,place,plan,zone),ids=rows.map(x=>x.id);
  const [sort,by]=R.useState('priority'),[grade,choose]=R.useState('all'),[filter,limit]=R.useState('all');
  const [editing,edit]=R.useState(null);
  const [saved,report]=R.useState(false);
  const grades=qiStockGrades(rows);
  const browsing=sort!=='priority'||grade!=='all'||filter!=='all';
  const visible=qiStockView(rows,sort,grade,filter,editing);
  function reset(){
    mark(null);open(null);edit(null);by('priority');choose('all');limit('all');report(false);
  }
  const pick=(key,label,value,write,opts)=>h('select',{
    className:'qi-stock-'+key,'aria-label':label,title:label,value,'data-active':value!==opts[0][0],
    onChange:e=>{mark(null);open(null);edit(null);report(false);write(e.target.value)}
  },opts.map(([v,name])=>h('option',{key:v,value:v},name)));
  const gradeOptions=[['all','Mọi phẩm'],...grades.map(g=>[String(g.id),g.name])];
  if(!gradeOptions.some(([k])=>k===grade))gradeOptions.push([grade,'Phẩm '+grade]);
  const tools=h('div',{className:'qi-stock-tools',role:'group','aria-label':'Hiển thị dự trữ'},
    pick('sort','Sắp xếp theo',sort,by,[['priority','Ưu tiên'],['high','Phẩm ↓'],['low','Phẩm ↑'],['name','Tên A–Z'],['gap','Thiếu nhất'],['stock','Hiện có ↑']]),
    pick('grade','Lọc theo phẩm',grade,choose,gradeOptions),
    pick('filter','Lọc theo mức dự trữ',filter,limit,[['all','Tất cả'],['short','Thiếu'],['covered','Đủ'],['active','Đã đặt'],['off','Chưa đặt']]));
  const active=rows.filter(x=>x.target),covered=active.filter(x=>x.expected>=x.target).length;
  const on=field?dp.tended:plan.zones.includes(zone);
  const hasRepeats=brew&&plan.vessels.some(Boolean);
  const kind={field:'Linh dược',pond:'Cá',coop:'Sản vật',brew:'Rượu trà'}[zone];
  const put=(priority,targets)=>{
    const updates=field?{priority}:{ranks:{[zone]:priority}};
    if(targets){
      if(field)updates.targets=targets;
      else updates.goals={[zone]:targets};
    }
    if(brew){
      updates.brewFrom=run.nam;
      if(targets&&!targets.length&&hasRepeats)updates.vessels=plan.vessels.map(v=>v&&{...v,from:run.nam});
    }
    return change(updates);
  };
  // A filtered sort is a permutation of the visible slots. Keep hidden
  // ranks, saved counts and legacy plans intact, even in a sparse list.
  const sorted=sort!=='priority',partial=visible.length!==ids.length;
  const hasChange=sorted&&visible.some(({index},i)=>i>0&&visible[i-1].index>index);
  function adopt(){
    if(!hasChange||editing)return;
    const ranked=ids.slice(),slots=visible.map(x=>x.index).sort((a,b)=>a-b);
    for(const [i,x] of visible.entries())ranked[slots[i]]=x.row.id;
    if(put(ranked)){
      reset();
      report(true);
    }
  }
  function set(id,n){
    const targets=rows.map(x=>({id:x.id,count:x.id===id?n:x.target})).filter(t=>t.count>0);
    put(ids,targets);
  }
  function move(i,j){
    if(browsing||i===j||j<0||j>=ids.length)return;
    const ranked=ids.slice(),[id]=ranked.splice(i,1);
    ranked.splice(j,0,id);if(put(ranked)){report(false);mark(id);open(null)}
  }
  R.useLayoutEffect(()=>{
    if(focus)root.current?.querySelector('.qi-moved')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
  },[focus,ids.join('|')]);
  const arrow=(i,d)=>h('button',{type:'button',className:d<0?'qi-up':'qi-down',
    disabled:i+d<0||i+d>=ids.length,
    'aria-label':'Chuyển '+herbName(ids[i])+(d<0?' lên':' xuống'),onClick:()=>move(i,i+d)},
    h('svg',{viewBox:'0 0 16 16',width:16,height:16,'aria-hidden':true},
      h('path',{d:d<0?'M3 10.5 8 5.5 13 10.5':'M3 5.5 8 10.5 13 5.5',fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round'})));
  const cells=visible.map(({row,index:i})=>{
    const {id,now,target,expected,state,extra,pouch,stored,grade:g}=row,expanded=opened===id;
    const show=()=>{mark(null);open(expanded?null:id)};
    return h(R.Fragment,{key:id},h('tr',{'data-qi-stock-id':id,'data-qi-grade':g.id,
      style:g.id>1?{'--qi-grade':'var(--pham-'+g.id+',var(--muc,#302e26))'}:undefined,
      className:[focus===id?'qi-moved':'',expanded?'qi-shown':'',target?'qi-planned':''].join(' ')},
      h('th',{scope:'row'},h('div',{className:'qi-stock-label'},
        h(QiStockIcon,{id,open:expanded,onToggle:show}),
        h('div',null,h('button',{type:'button',className:'qi-stock-name',onClick:show,'aria-expanded':expanded},
          g.id===8?h('span',{className:'ten-vat pham-8'},herbName(id)):herbName(id)),
          h('small',null,h('span',{className:'qi-grade-text'},g.name),state?' · '+state:'')))),
      h('td',null,browsing?h('span',{className:'qi-stock-rank','aria-label':'Ưu tiên '+(i+1)},'#'+(i+1)):h('div',{className:'qi-rank'},arrow(i,-1),arrow(i,1))),
      h('td',{className:'qi-current','data-met':target?(now>=target?'yes':expected>=target?'soon':'no'):'off',
        title:'Kho '+stored+' · Túi '+pouch},now),
      h('td',null,h(QiTargetInput,{id,target,set,editing:sort==='gap'||filter!=='all'?edit:null}))),
      expanded&&h('tr',{className:'qi-stock-expanded'},h('td',{colSpan:4},
        h('div',{className:'qi-stock-counts'},h('b',null,'Kho '+stored+' · Túi '+pouch),
          h('div',null,extra),!browsing&&i>1&&h('button',{type:'button',onClick:()=>move(i,0)},'Đưa lên đầu')),
        h(QiStockInfo,{id,onClose:()=>open(null)}))));
  });
  return h('details',{ref:root,className:'qi-plan qi-stock-plan','data-qi-zone':zone},
    h('summary',null,'Mức dự trữ'+(active.length?' · Dự kiến đủ '+covered+'/'+active.length+' loại':'')+(!on&&active.length?' · Tạm dừng':'')),
    h('p',null,(browsing?'':'Ưu tiên từ trên xuống. ')+'Cột “Có” tính cả túi đồ và kho tại đây. Chạm vào biểu tượng để xem công dụng.'),
    !!legacy&&h('p',{className:'qi-notice'},'Vẫn gieo theo số luống cũ cho đến khi ngươi đổi mức dự trữ hoặc xóa kế hoạch.'),
    !!hasRepeats&&h('p',{className:'qi-notice'},active.length?'Tạm dừng ủ chế liên tục khi đang có mức dự trữ.':'Đặt mức dự trữ sẽ tạm dừng ủ chế liên tục.'),
    rows.length||browsing?tools:null,
    browsing&&h('div',{className:'qi-stock-status'},
      h('span',{role:'status'},visible.length+' / '+rows.length+(sorted?'':' · Giữ nguyên ưu tiên')),
      sorted&&h('button',{type:'button',className:'qi-use-priority',onClick:adopt,disabled:!hasChange},'Đặt thứ tự ưu tiên'),
      h('button',{type:'button',className:'qi-stock-reset',onClick:reset,'aria-label':'Đặt lại cách hiển thị dự trữ'},'Đặt lại')),
    sorted&&visible.length>0&&h('p',{className:'qi-sorted-note'},hasChange?
      (partial?'Chỉ những món đang hiện mới đổi thứ tự.':'Cột “Hạng” vẫn hiện thứ tự ưu tiên cũ cho đến khi ngươi áp dụng thứ tự mới.'):
      'Danh sách đã đúng thứ tự ưu tiên.'),
    saved&&h('p',{role:'status',className:'qi-saved-order'},'Đã lưu thứ tự ưu tiên.'),
    rows.length||browsing?h('table',{className:'qi-stock-table'+(browsing?' qi-browsing':''),'aria-label':'Mức dự trữ · '+kind},
      h('colgroup',null,h('col'),h('col',{className:'qi-col-prio'}),h('col',{className:'qi-col-now'}),h('col',{className:'qi-col-goal'})),
      h('thead',null,h('tr',null,...[kind,browsing?'Hạng':'Ưu tiên','Có','Mức'].map(name=>h('th',{scope:'col',key:name},name)))),
      h('tbody',null,cells.length?cells:h('tr',{className:'qi-no-results'},h('td',{colSpan:4},'Không có kết quả. Hãy đổi bộ lọc hoặc chọn Đặt lại.')))):h('p',null,field?'Mang theo linh dược gieo được hoặc cất vào kho ở đây.':zone==='pond'?'Mang theo cá giống hoặc thả cá vào ao.':'Mang theo linh cầm hoặc thả vào chuồng.'),
    h('small',null,browsing?'Chọn Đặt lại để hiện toàn bộ danh sách và các mũi tên ưu tiên. Nhập 0 để bỏ mức dự trữ.':'Nhập 0 để bỏ mức dự trữ. Khi dự kiến đã đủ mọi loại, người nhà vẫn tiếp tục làm theo thứ tự từ trên xuống.'),
    h('small',null,field?'Tính cả linh dược đang trồng. Mỗi luống cần một cây chưa khóa trong kho làm giống.':
      brew?(qiKeepOne(run,dp)?'Khi ủ chế, người nhà để lại trong kho một cây mỗi loại.':'Người nhà chỉ dùng linh dược chưa khóa trong kho và luôn làm trọn mẻ.'):
      'Người nhà lấy con giống chưa khóa từ kho thả vào ô trống. Những con ngươi tự thả vẫn ở chỗ cũ.'),
    !on&&h('small',null,'Bật “Giao người nhà chăm” để áp dụng mức dự trữ.'),
    !browsing&&(active.length>0||!!legacy)&&h('button',{className:'qi-clear',type:'button',onClick:()=>put(ids,[])},legacy?'Xóa kế hoạch gieo trồng':'Xóa các mức dự trữ'),
    h('small',null,'Không thể Tỉ thí PvP khi bật bản mod này.'));
}
function FamilySwitch({zone,place,run,dp}) {
  const R=tt.React,h=R.createElement;
  const [,refresh]=R.useReducer(n=>n+1,0);
  const [err,error]=R.useState('');
  const plan=orders.get(place)||blankPlan();
  function change(updates){
    try{editOrder(place,updates);error('');refresh();return true}
    catch{error('Không lưu được thay đổi này. Vẫn dùng kế hoạch đã lưu gần nhất.');return false}
  }
  const props={zone,place,run,dp,plan,change};
  const table=h(QiStockTable,props);
  const waiting=rulesPending()||canStop();
  if(zone==='field')return h('div',{className:'qi-field-plan'},
    waiting&&h(CollectionSwitch,{hint:()=>rulesPending()?'Đang chờ áp dụng. Hãy lưu và tải lại để kích hoạt.':'Tải lại để cập nhật kế hoạch.',reload:()=>true}),
    err,table);
  const enabled=plan.zones.includes(zone),targeted=plan.goals[zone].length>0;
  return h('div',{'data-qi-tending':zone},
    h(CollectionSwitch,{
      label:'Giao người nhà chăm',on:()=>orders.get(place)?.zones.includes(zone)??false,
      write(checked){
        const next=zones.filter(k=>k===zone?checked:plan.zones.includes(k));
        editOrder(place,{zones:next,...(zone==='brew'?{brewFrom:run.nam,...(!checked?{vessels:[]}:{} )}:{})});
        error('');refresh();
      },
      hint:on=>rulesPending()?'Đang chờ áp dụng. Hãy lưu và tải lại để kích hoạt.':
        canStop()?'Đã dừng thu tự động. Tải lại để áp dụng.':
        on?(targeted?'Người nhà kiểm tra lượng dự trữ mỗi khi thời gian trôi.':safe('estate storage',()=>estateInfo(run,dp,zone,plan),'Hãy kiểm tra kho sau khi thời gian trôi.')):
        targeted?'Tạm dừng áp dụng mức dự trữ.':'Thu thủ công. Bật “Giao người nhà chăm” để thu tự động.',
      reload:()=>rulesPending()||canStop()
    }),err,table,enabled&&zone==='brew'&&!targeted&&h(BrewOrders,props));
}

// An order is valid for one membership, including promotions. Leaving and
// rejoining the sect, changing sects or starting a new life requires opting in.
// One order per life and clan leadership. Keep the activation date so that
// loading an older save or settling a backlog never pays an earlier term.
const qiTreasuryStorage=ID+'.clanDraw.1';
let qiTreasuryOrders=new Map();
function qiTreasuryKey(run,key,st){
  if(!run||run.ketThuc||!key||st?.kind!=='clan'||st.role!=='head'||!Number.isFinite(st.since))return;
  return JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,key,st.since]);
}
function qiSaveTreasury(next){
  if(next.size)localStorage.setItem(qiTreasuryStorage,JSON.stringify([...next]));
  else localStorage.removeItem(qiTreasuryStorage);
  qiTreasuryOrders=next;
}
function qiTreasuryPanel(root){
  const doc=root.ownerDocument,message=doc.createElement('p'),button=doc.createElement('button');
  message.textContent='Vào Gia vụ → Kho để quản lý việc tự rút linh thạch. Tại đây, ngươi có thể xóa mọi lệnh tự rút trên thiết bị này, kể cả lệnh của các nhân vật cũ.';
  button.type='button';button.className='qi-reload';button.textContent='Dừng mọi lệnh tự rút';
  let confirm=false;
  button.onclick=()=>{
    if(!confirm){confirm=true;button.textContent='Xác nhận cho mọi gia tộc';return}
    try{
      qiSaveTreasury(new Map());button.remove();
      message.textContent='Đã dừng tự rút cho mọi gia tộc.';
    }catch{message.textContent='Không xóa được các lệnh trên thiết bị này.'}
  };
  root.append(message,button);
}
function qiDrawAtClose(ctx,key,st,year){
  const run=ctx?.run,L=tt.core.index;
  if(!run||ctx.readOnly||run.realmTrip||run.ketThuc||st?.kind!=='clan'||st.role!=='head')return;
  const since=qiTreasuryOrders.get(qiTreasuryKey(run,key,st));
  if(!Number.isFinite(since)||!(year>since)||year!==st.year||!(year>=st.councilNext)||
     !(year>(st.termStart??st.since)))return;
  const own=L.clanAdmin(ctx);
  if(own?.key!==key||own.st!==st)return;
  const log=text=>L.logAt(ctx,year,'Kho nhà · '+text,{group:'nha',slot:st.seatSlot});
  const cap=L.withdrawRoom?.(st),free=L.freeDrawRoom?.(st);
  if(!Number.isSafeInteger(cap)||!Number.isSafeInteger(free)||cap<=0||free<=0||
     !Number.isFinite(st.treasury)||cap>st.treasury)return;
  const room=Math.min(cap,free);
  // Use the same eligibility and transaction as Withdraw. The higher-level
  // doWithdraw calls syncAdmin again and would recurse during settlement.
  const block=L.actBlock(ctx,key,st);
  if(block){log('Bỏ qua lần tự rút này. '+block);return}
  // The game's penalty flag also goes false after a previous penalty.
  // Always require the independent free allowance, even in that case.
  if(L.drawPenaltyDue?.(st,room)!==false)return;
  const error=L.withdrawTreasury(ctx,key,st,room);
  if(error){log('Bỏ qua lần tự rút này. '+error);return}
  log('Cuối kỳ đã rút '+room+' linh thạch mà không bị trách.');
}
function QiTreasurySwitch({identity,treasury}){
  const {room,free}=treasury;
  const limit=[room,free].every(n=>Number.isSafeInteger(n)&&n>=0)?Math.min(room,free):0;
  return tt.React.createElement(CollectionSwitch,{
    label:'Tự rút (không bị trách)',
    on:()=>qiTreasuryOrders.has(identity),
    write(enabled){
      const next=new Map(qiTreasuryOrders);
      if(enabled){
        const run=tt.state().run,clan=tt.core.index.clanAdmin({run});
        if(!clan||qiTreasuryKey(run,clan.key,clan.st)!==identity||!Number.isFinite(run.nam))throw Error();
        next.set(identity,run.nam);
      }else next.delete(identity);
      qiSaveTreasury(next);
    },
    hint:()=> 'Cuối kỳ, tự rút số linh thạch tối đa mà không bị trách (hiện là '+limit+'). Ngươi phải ở phủ đệ hoặc tại một chi nhánh đang hoạt động.',
    reload:()=>false
  });
}
function qiSetupTreasury(handle){
  const L=tt.core.index,R=tt.React,path='core/admin/stats',screen='hud/screens/admin/AdminTreasury';
  const has=(p,k)=>handle.patchable(p).some(f=>f.path===p&&f.names?.includes(k));
  if(!has(path,'closeTerm')||!has(screen,'AdminTreasury')||
     !['clanAdmin','actBlock','withdrawRoom','freeDrawRoom','drawPenaltyDue','withdrawTreasury','logAt'].every(k=>typeof L[k]==='function'))return;
  safe('clan withdrawal settings',()=>{
    const saved=JSON.parse(localStorage.getItem(qiTreasuryStorage)||'[]');
    if(Array.isArray(saved))qiTreasuryOrders=new Map(saved.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&Number.isFinite(x[1])));
  });
  // closeTerm runs once per actual boundary, after yearly income and before
  // the old allowance expires. No calendar polling or save-field changes.
  handle.patch(path,'closeTerm',base=>function(ctx,key,st,year){
    if(qiTreasuryOrders.size)safe('clan withdrawal',()=>qiDrawAtClose(ctx,key,st,year));
    return base.apply(this,arguments);
  });
  handle.patch(screen,'AdminTreasury',base=>function(props){
    const node=base.apply(this,arguments),v=props?.view;
    if(!live||v?.kind!=='clan'||v.role!=='head')return node;
    return safe('clan withdrawal control',()=>{
      const run=tt.state().run,identity=qiTreasuryKey(run,v.key,run?.admin?.[v.key]),rows=node?.props?.children;
      if(!identity||!Array.isArray(rows))return node;
      const buttons=rows.find(el=>el?.props?.className==='ql-hang-nut');
      if(!buttons||!Array.isArray(buttons.props.children))return node;
      const extra=R.createElement(QiTreasurySwitch,{key:identity,identity,treasury:v.treasury});
      const controls=R.cloneElement(buttons,{className:'ql-hang-nut qi-treasury'},...buttons.props.children,extra);
      return R.cloneElement(node,{},...rows.map(el=>el===buttons?controls:el));
    },node);
  });
}

const stipendStorage=ID+'.stipends.1';
let stipends=new Set(), stipendReady=false;
function membership(run) {
  const sect=run?.tongMon;
  if(!sect?.slot || sect.slot!==run.flags?.mon_phai || run.ketThuc ||
     ![1,2,3,4].includes(sect.capBac) || !Number.isFinite(sect.namVao) ||
     !Number.isFinite(sect.namBongLoc))return;
  return JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,sect.slot,sect.namVao]);
}
function saveStipends(next) {
  if(next.size)localStorage.setItem(stipendStorage,JSON.stringify([...next]));
  else localStorage.removeItem(stipendStorage);
  stipends=next;
}
function stipendStatus(root) {
  const doc=root.ownerDocument, note=doc.createElement('p'), button=doc.createElement('button');
  note.textContent='Chỉnh cách lĩnh bổng ở Nhân vật → Tông môn. Xóa tất cả sẽ dừng tự lĩnh bổng cho mọi kiếp trên thiết bị này, kể cả những lần nhập tông trước.';
  button.type='button';button.className='qi-reload';button.textContent='Xóa mọi lệnh lĩnh bổng';
  let confirm=false;
  button.onclick=()=>{
    if(!confirm){confirm=true;button.textContent='Xác nhận cho mọi kiếp';return}
    try {
      saveStipends(new Set());button.remove();
      note.textContent='Đã dừng tự lĩnh bổng. Lưu và tải lại để áp dụng.';
    } catch {note.textContent='Không xóa được các lệnh lĩnh bổng trên thiết bị này.'}
  };
  root.append(note,button);
}
// The Deacon Hall resets the clock even on an empty claim. Elders also
// earn a peak item per two complete years, so don't settle year one alone.
const stipendInterval=sect=>sect.capBac===4?2:1;
function collectStipend(ctx) {
  const run=ctx.run;
  if(ctx.readOnly||!run||run.realmTrip||!stipends.has(membership(run)))return;
  const sect=run.tongMon, interval=stipendInterval(sect), lib=tt.core.index;
  if(!(run.nam-sect.namBongLoc>=interval)||lib.isSectLeader(ctx))return;
  const due=lib.bongLoc(ctx);
  if(!(due?.nam>=interval && (due.linhThach>0 || due.congHien>0)))return;
  // Run the ordinary payout exactly once in the current transaction. Keep
  // encounter continuations and dialogue separate. The game logs the payout,
  // handles caps, attendant goods and merit, and sets its own claim date.
  lib.applyEffects([{linh_bong_loc:true}],{...ctx,enc:undefined,transcript:undefined});
}
function StipendRow({identity,interval}) {
  const h=tt.React.createElement;
  const stop=()=>!qiTreasuryOrders.size&&!qiBedPrices&&!qiDeliveryReady()&&stipendReady&&!stipends.size&&!orders.size&&!gardens;
  const start=()=>!stipendReady&&stipends.has(identity);
  return h('div',{className:'qi-stipend'},
    h('dt',null,'Bổng lộc'),
    h('dd',null,h(CollectionSwitch,{
      label:'Tự lĩnh bổng lộc tông môn',
      on:()=>stipends.has(identity),
      write(checked){
        const next=new Set(stipends);
        if(checked)next.add(identity);else next.delete(identity);
        saveStipends(next);
      },
      hint:on=>start()?'Lưu và tải lại để bắt đầu tự lĩnh bổng.':
        stop()?'Đã dừng tự lĩnh bổng. Tải lại để áp dụng.':
        !on?'Lĩnh bổng cả khi đi xa.':
        (interval===2?'Đợi đủ hai năm mới lĩnh để nhận cả vật phẩm từ ngọn núi của ngươi.':'Lĩnh khi đủ một năm, kể cả lúc đi xa.')+' Vẫn phải về tông môn khi có lệnh.',
      reload:()=>start()||stop()
    })));
}
function loadStipends(){
  safe('saved stipends',()=>{
    const keys=JSON.parse(localStorage.getItem(stipendStorage)||'[]');
    if(Array.isArray(keys))stipends=new Set(keys.filter(k=>typeof k==='string'));
  });
}
function setupStipends(handle) {
  const screen='hud/screens/character/SectLawRows',events='core/kernel/modHooks';
  const available=(path,name)=>handle.patchable(path).some(f=>f.path===path&&f.names?.includes(name));
  if(!available(screen,'SectLawRows')||!available(events,'emitModEvent')||
     !['bongLoc','isSectLeader','applyEffects'].every(name=>typeof tt.core.index[name]==='function'))
    throw Error('Phiên bản này không hỗ trợ tự lĩnh bổng. Hãy tới Chấp sự đường để lĩnh.');
  handle.patch(screen,'SectLawRows',base=>function(props){
    const rows=base.apply(this,arguments);
    if(!live||props.part==='urgent'||!props.tm||props.tm.admin)return rows;
    return safe('sect controls',()=>{
      const run=tt.state().run,identity=membership(run);
      if(!identity)return rows;
      const R=tt.React,h=R.createElement;
      return h(R.Fragment,null,h(StipendRow,{key:identity,identity,interval:stipendInterval(run.tongMon)}),rows);
    },rows);
  });
  // A display-only session must stay eligible for Sparring. Register the
  // gameplay hook only at startup, once a gameplay option is enabled.
  if(!stipends.size&&!orders.size&&!gardens)return;
  handle.patch(events,'emitModEvent',original=>function(ctx,event,data){
    const result=original.apply(this,arguments);
    // timePass is emitted after the clock moves and before the sect checks
    // for unpaid stipends. Never advance time or trigger a return visit.
    if(event==='timePass'&&data?.years>0&&stipends.size)
      safe('sect payout',()=>collectStipend(ctx));
    return result;
  });
  stipendReady=true;
}

// A lost clan seat or an old life must not leave an inaccessible order
// blocking Sparring. Only the estate tabs can turn collection on.
function tendingStatus(root) {
  const doc=root.ownerDocument, message=doc.createElement('p'),reset=doc.createElement('button');
  message.textContent='Vào Sơn trang để chỉnh kế hoạch gieo trồng và giao việc ở từng khu. Xóa tất cả sẽ hủy việc đã giao cho người nhà ở mọi kiếp trên thiết bị này, kể cả ủ chế liên tục. Tùy chọn chăm Linh điền có sẵn của trò chơi vẫn giữ nguyên.';
  reset.className='qi-reload';reset.type='button';reset.textContent='Xóa mọi lệnh chăm sóc';
  let confirm=false;
  reset.onclick=()=>{
    if(!confirm){confirm=true;reset.textContent='Xác nhận xóa lệnh ở mọi kiếp';return}
    try {
      writeOrders(new Map());reset.remove();
      message.textContent='Đã xóa các lệnh. Lưu và tải lại để áp dụng.';
    } catch {message.textContent='Không xóa được các lệnh trên thiết bị này.'}
  };
  root.append(message,reset);
}
// Manual wine and tea use the storehouse at the current estate only.
// The game still chooses eligible items, prices, locks, vessels and timing.
// Offer a standard Crafting choice in the two home menus. Native waiting,
// batch history, venue bonuses and return to the menu work as for other
// home activities. Never edit the shared encounter definitions.
function setupHomeWorkshop(handle){
  const path='core/encounter/encounter';
  if(!handle.patchable('core/').some(x=>x.path===path&&x.names?.includes('currentChoices')))return;
  handle.patch(path,'currentChoices',original=>function(ctx,def,enc){
    const choices=original.apply(this,arguments);
    if(!live||!enc||enc.scene||enc.rival||enc.done||
       (enc.id!=='ev.dong_phu'&&enc.id!=='ev.dong_phu_phu_chinh'))return choices;
    return safe('crafting at home',()=>{
      const run=ctx.run,slot=enc.slot,L=tt.core.index;
      if(run.viTri!==slot||run.oNoi!==slot||run.ketThuc||run.tran||
         !Array.isArray(choices)||choices.some(c=>c.effects?.some(x=>x.luyen_che!==undefined)))return choices;
      const dp=L.dongPhuTai(ctx,slot),place=run.noiChon[slot];
      if(!dp||!((place?.chuNhan==='nguoi_choi'&&place.dongPhu===dp)||
         L.seatOwnerHere(ctx,slot)?.st?.seatCave===dp))return choices;
      const craft=ctx.content.encounters.get('ev.luyen_che');
      if(!craft)return choices;
      const action={text:craft.ten,requires:craft.requires,effects:[{luyen_che:true},{repeat_choices:true}]};
      return [...choices,action];
    },choices);
  });
}

// Project just recipe ingredients for the workshop. Worn tools, flames,
// currency, output capacity and time all continue to use the real character.
const qiWorkshopSources=new Map();
const qiMaterials=new Set(['linh_duoc','yeu_tai','nguyen_lieu','dan_duoc']);
function qiLocalInventory(run,committing=false){
  if(!live||!run?.nhanVat||run.ketThuc||run.tran||!run.viTri||run.viTri!==run.oNoi)return;
  const enc=run.active,slot=run.viTri;
  if(!enc||enc.slot!==slot||!['ev.dong_phu','ev.dong_phu_phu_chinh','ev.luyen_che'].includes(enc.id))return;
  if(!committing&&(enc.waiting?.kind!=='luyen_che'||!enc.waiting.data?.sheltered))return;
  const L=tt.core.index,ctx={...tt.game.env,run,content:tt.content},dp=L.dongPhuTai(ctx,slot),place=run.noiChon?.[slot];
  if(!dp||!((place?.chuNhan==='nguoi_choi'&&place.dongPhu===dp)||
      L.seatOwnerHere?.(ctx,slot)?.st?.seatCave===dp))return;
  const key=orderKey(run,slot,dp),source=qiWorkshopSources.get(key)||'both';
  const store=qiIngredientStock(run,dp),nv=run.nhanVat,pouch=nv.tuiDo;
  const pool={...pouch},locked=new Set(nv.lockedItems||[]);
  for(const id of new Set([...Object.keys(store),...Object.keys(pouch)])){
    if(!qiMaterials.has(tt.content.items.get(id)?.loai))continue;
    const a=source==='store'?0:pouch[id]??0,b=source==='pouch'?0:store[id]??0;
    if(locked.has(id)||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<0||a+b===0)delete pool[id];
    else pool[id]=a+b;
  }
  return {key,source,store,raw:dp.kho,reserved:qiKeepOne(run,dp),pouch,pool,view:{...run,nhanVat:{...nv,tuiDo:pool}}};
}
function qiCraftAvailable(id){
  const run=tt.state().run;
  return (qiLocalInventory(run)?.pool||run?.nhanVat?.tuiDo)?.[id]??0;
}
function setupLocalRecipes(handle){
  const has=(path,...keys)=>handle.patchable(path).some(f=>f.path===path&&keys.every(k=>f.names.includes(k)));
  const page='hud/screens/ManLuyenChe',old='core/progress/luyen_che',modern=has('core/progress/crafting','runCraft');
  const base=modern?'core/progress/craft_base':old,actions=modern?'core/progress/crafting':old;
  const [preview,normalize,runCraft,take,materials]=modern?
    ['previewCraft','normalizeCraftChoice','runCraft','removeFromBag','batchMaterials']:
    ['chuanBiLuyen','chuanHoaLuyen','luyen','bot','canMoiMe'];
  if(!has(page,'KhungLuyenChe')||!has('hud/context','useGame')||!has(actions,preview,normalize,runCraft)||
    !has(base,take,materials))return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement,attempt=new WeakMap();
  const measure=tt.core[base.slice(5)]?.[materials];
  if(typeof measure!=='function')return;
  let rendering;
  // Return the ingredient projection only for the current crafting panel.
  // The original selector stays subscribed to actual game state.
  handle.patch('hud/context','useGame',original=>function(){
    const val=original.apply(this,arguments);
    return rendering&&val===rendering.run?rendering.view:val;
  });
  function projected(ctx,stock){return {...ctx,run:stock.view}}
  handle.patch(actions,preview,original=>function(ctx,choice,venue,...args){
    const tx=attempt.get(ctx);
    const stock=tx?qiLocalInventory(ctx.run,true):rendering||qiLocalInventory(ctx.run);
    if(!stock||tx&&(stock.key!==tx.key||stock.source!==tx.source)){
      if(tx)return {chan:'Không thể dùng kho tại đây nữa.',soMeToiDa:0};
      return original.apply(this,arguments);
    }
    const view=projected(ctx,stock);
    const result=original.call(this,view,choice,venue,...args);
    if(!result)return result;
    // A missing optional catalyst normally drops out silently. Stop instead,
    // including if a harvest or family order changed stock between batches.
    const missing=choice.dan&&!stock.pool[choice.dan]||choice.phu?.some(id=>id&&!stock.pool[id]);
    if(!tx&&rendering)Object.assign(rendering,{choice,result,missing});
    return missing?{...result,chan:'Không có nguyên liệu đã chọn. Hãy đổi nguồn hoặc đặt lại nguyên liệu.',soMeToiDa:0}:result;
  });
  handle.patch(actions,normalize,original=>function(ctx,...rest){
    const tx=attempt.get(ctx);
    if(!tx)return original.apply(this,arguments);
    const stock=qiLocalInventory(ctx.run,true);
    if(!stock||stock.key!==tx.key)throw Error('Nơi luyện chế đã thay đổi');
    return original.call(this,projected(ctx,stock),...rest);
  });
  // The action clears waiting before entering runCraft. Scope deductions to
  // this one call and use native per-batch preview again as time advances.
  handle.patch(actions,runCraft,original=>function(ctx,choice,venue,...rest){
    const stock=qiLocalInventory(ctx.run,true);
    if(!stock||ctx.readOnly||!choice?.dp||!venue?.sheltered)return original.apply(this,arguments);
    attempt.set(ctx,{key:stock.key,source:stock.source});
    try{return original.apply(this,arguments)}
    finally{attempt.delete(ctx)}
  });
  handle.patch(base,take,original=>function(ctx,id,n,...args){
    const tx=attempt.get(ctx);
    if(!tx)return original.apply(this,arguments);
    const stock=qiLocalInventory(ctx.run,true);
    if(!stock||stock.key!==tx.key||tx.source!==stock.source||!Number.isSafeInteger(n)||n<=0||
       (stock.pool[id]||0)<n)throw Error('Lượng nguyên liệu đã thay đổi');
    const used=stock.source==='pouch'?0:Math.min(n,stock.store[id]||0);
    if(used){
      if(used===stock.raw[id])delete stock.raw[id];
      else stock.raw[id]-=used;
    }
    if(n>used)return original.call(this,ctx,id,n-used,...args);
  });
  const cls=(el,name)=>el?.props?.className?.split?.(' ').includes(name);
  function walk(el,fn){
    if(Array.isArray(el)){
      const arr=el.map(c=>walk(c,fn));
      return arr.some((c,i)=>c!==el[i])?arr:el;
    }
    if(!R.isValidElement(el))return el;
    const next=fn(el);
    if(next)return next;
    const children=walk(el.props.children,fn);
    return children===el.props.children?el:clone(el,{children});
  }
  function panel(frame,update,reset){
    const {key,source,store,pool,result,choice,missing}=frame;
    const buttons=h('div',{className:'qi-brew-source',role:'group','aria-label':'Nguồn nguyên liệu cho công thức'},
      ...[['both','Cả hai'],['store','Kho'],['pouch','Túi đồ']].map(([id,label])=>
        h('button',{key:id,type:'button','aria-pressed':source===id,onClick:()=>{
          if(source===id)return;
          qiWorkshopSources.set(key,id);
          update();
        }},label)));
    let detail=null;
    if(result?.dp&&choice){
      const batches=Math.max(1,Math.min(choice.soMe||1,result.soMeToiDa||1));
      let stored=0,bag=0,short=0;
      const rows=[];
      for(const [id,n] of measure(result.dp,choice)){
        const need=n*batches,have=Math.min(need,pool[id]||0);
        const a=source==='pouch'?0:Math.min(have,store[id]||0),b=have-a;
        stored+=a;bag+=b;short+=need-have;
        rows.push(h('div',{key:id},herbName(id)+' · '+[a&&'Kho ×'+a,b&&'Túi đồ ×'+b,need>have&&'Thiếu ×'+(need-have)].filter(Boolean).join(' · ')));
      }
      const incomplete=result.dp.phu?.some((_,i)=>!choice.phu?.[i]);
      const info=[stored&&'Kho ×'+stored,bag&&'Túi đồ ×'+bag,short&&'Thiếu ×'+short,incomplete&&'Chọn nguyên liệu'].filter(Boolean).join(' · ');
      if(info)detail=h('details',{key:result.dp.id},h('summary',{className:short?'qi-shortfall':''},info),...rows);
    }
    return h('div',{className:'qi-local-craft',key:'qi-local-craft'},
      h('div',{className:'qi-source-title'},'Nguyên liệu',h('small',null,source==='both'?'Ưu tiên kho · Bỏ qua vật phẩm đã khóa':'Bỏ qua vật phẩm đã khóa')),
      buttons,frame.reserved&&source!=='pouch'&&h('small',null,'Trong kho luôn giữ lại 1 nguyên liệu mỗi loại.'),detail,missing&&reset&&h('button',{type:'button',className:'qi-reset',onClick:reset},'Đặt lại nguyên liệu'));
  }
  handle.patch(page,'KhungLuyenChe',original=>function(){
    const [,update]=R.useReducer(v=>v+1,0);
    const run=tt.state().run,stock=safe('craft stock',()=>qiLocalInventory(run)),prev=rendering;
    const frame=stock&&{...stock,run};
    let tree;
    rendering=frame;
    try{tree=original.apply(this,arguments)}
    finally{rendering=prev}
    if(!tree||!frame)return tree;
    let reset;
    return walk(tree,el=>{
      if(cls(el,'lc-ds')){
        walk(el,e=>{if(cls(e,'dang-mo')&&e.type==='button')reset=e.props.onClick});
        return el;
      }
      if(cls(el,'lc-chon')&&Array.isArray(el.props.children))
        return clone(el,{children:[panel(frame,update,reset),...el.props.children]});
    });
  });
  setupHomeWorkshop(handle);
}

let manualBrewing=false;
function brewStock(run,source){
  const ctx={run,content:tt.content},dp=tt.core.index.dongPhuTai(ctx,run.viTri);
  if(!dp?.kho||!Array.isArray(dp.brew))return;
  const nv=run.nhanVat,bag=source==='pouch'?nv.tuiDo:source==='store'?{}:{...nv.tuiDo};
  const store=qiIngredientStock(run,dp);
  if(source!=='pouch')for(const [id,count] of Object.entries(store)){
    if(!Number.isSafeInteger(count)||count<=0||!tt.content.items.has(id))continue;
    bag[id]=(bag[id]||0)+count;
  }
  return {dp,source,store,reserved:qiKeepOne(run,dp),view:{...ctx,run:{...run,nhanVat:{...nv,tuiDo:bag}}}};
}
function manualPlan(stock,recipe){
  const plan=tt.core.index.brewPlan(stock.view,recipe);
  // Aggregate IDs before splitting so no unit can satisfy two inputs.
  const totals=new Map(),store=[],pouch=[];
  for(const [id,n] of plan.take)totals.set(id,(totals.get(id)||0)+n);
  for(const [id,n] of totals){
    const fromStore=stock.source==='pouch'?0:Math.min(n,stock.store[id]||0);
    if(fromStore>0)store.push([id,fromStore]);
    if(n>fromStore)pouch.push([id,n-fromStore]);
  }
  return {plan,store,pouch,signature:JSON.stringify([store,pouch])};
}
function setupManualBrewing(handle){
  const path='core/progress/estate',screen='hud/screens/estate/EstateScreen';
  const has=(p,names)=>handle.patchable(p).some(f=>f.path===p&&names.every(k=>f.names.includes(k)));
  if(!has(path,['brewPlan','startBrew'])||!has(screen,['PickDialog','tabHint']))return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement;
  const selections=new Map(),pending=new WeakMap();
  // Only a confirmed manual action gets a split plan. Never transfer items
  // through the live pouch, which could be full or trigger pickup events.
  handle.patch(path,'brewPlan',original=>function(ctx,recipe,...args){
    const tx=pending.get(ctx);
    if(!tx||tx.recipe!==recipe.id)return original.call(this,ctx,recipe,...args);
    if(tx.used)return {...tx.plan,ok:false,take:[]};
    tx.used=true;
    return {...tx.plan,take:tx.pouch};
  });
  function start(ctx,place,index,id,source,expected){
    const {run,content}=ctx,recipe=content.brewRecipes.get(id);
    const stock=brewStock(run,source),dp=stock?.dp;
    const changed='Nguyên liệu đã thay đổi. Hãy mở lại công thức để kiểm tra mẻ này.';
    if(ctx.readOnly||run.ketThuc||!recipe||!dp||orderKey(run,run.viTri,dp)!==place||
       !Number.isInteger(index)||index<0||index>=dp.brew.length||dp.brew[index])return changed;
    const tx=manualPlan(stock,recipe);
    if(!tx.plan.ok||tx.signature!==expected)return changed;
    tx.recipe=id;
    pending.set(ctx,tx);
    try {
      const reason=tt.core.index.startBrew(ctx,index,id);
      if(reason)return reason;
      if(!tx.used||dp.brew[index]?.recipe!==id)throw Error(changed);
    } finally {pending.delete(ctx)}
    if(!run.dev?.infinite)for(const [key,n] of tx.store){
      dp.kho[key]-=n;
      if(dp.kho[key]===0)delete dp.kho[key];
    }
  }
  handle.patch(screen,'tabHint',original=>function(zone,...rest){
    return manualBrewing&&zone==='brew'?'Chọn linh dược từ túi đồ, kho tại đây hoặc cả hai. Làm xong thì thu vào túi đồ.':
      original.call(this,zone,...rest);
  });
  handle.patch(screen,'PickDialog',original=>function(props,...rest){
    const {run,pick}=props;
    const [,refresh]=R.useReducer(i=>i+1,0);
    const options=live&&pick?.kind==='brew'&&typeof tt.game.actKinhMach==='function'&&safe('brewing inventory',()=>{
      const dp=tt.core.index.dongPhuTai({run,content:tt.content},run.viTri);
      if(!dp?.kho||!Array.isArray(dp.brew))return;
      const place=orderKey(run,run.viTri,dp),source=selections.get(place)||'both';
      return {place,source,stock:brewStock(run,source)};
    });
    // Keep the native picker and its translated requirement text. If its
    // structure changes, keep native pouch-only actions and counts together.
    const dialog=original.call(this,props,...rest);
    if(!options||!dialog)return dialog;
    return safe('brewing choices',()=>{
      const {stock,place,source}=options;
      const [filter,list,hint]=dialog.props.children,rows=list.props.children;
      if(!Array.isArray(rows)||!rows.length||!hint||!rows.every(row=>
        row?.props?.actions?.props&&tt.content.brewRecipes.has(row.key)))return dialog;
      const buttons=h('div',{className:'qi-brew-source',role:'group','aria-label':'Nguồn nguyên liệu'},
        ...[['both','Cả hai'],['store','Kho'],['pouch','Túi đồ']].map(([key,label])=>
        h('button',{key,type:'button','aria-pressed':source===key,onClick:()=>{selections.set(place,key);refresh()}},label)));
      const cards=rows.map(row=>{
        const recipe=tt.content.brewRecipes.get(row.key),tx=manualPlan(stock,recipe);
        const action=clone(row.props.actions,{disabled:!tx.plan.ok,onClick:()=>{
          tt.game.actKinhMach(ctx=>start(ctx,place,pick.index,recipe.id,source,tx.signature));
          props.onClose();
        }});
        const [need,separator,time]=row.props.children;
        let i=0;
        const summary=need.replace(/\d+\/(\d+)/g,(_,n)=>tx.plan.have[i++]+'/'+n);
        if(i!==recipe.inputs.length)throw Error('Không nhận ra thẻ công thức');
        const lines=(label,items)=>items.map(([id,n])=>h('div',{className:'qi-brew-portion',key:label+id},
          h('span',null,label),' ',herbName(id)+' ×'+n));
        return clone(row,{actions:action},summary,separator,time==='1 years'?'1 năm':time,...lines('Kho',tx.store),...lines('Túi đồ',tx.pouch));
      });
      const note='Ưu tiên linh dược chưa khóa có giá thấp nhất.'+(source==='both'?' Nếu cùng loại, lấy trong kho trước.':'')+(stock.reserved&&source!=='pouch'?' Giữ lại trong kho 1 linh dược mỗi loại.':'');
      return clone(dialog,{},filter,buttons,clone(list,{},...cards),clone(hint,{},note));
    },dialog);
  });
  manualBrewing=true;
}

const estateReadyListeners=new Set();
function watchEstate(fn){estateReadyListeners.add(fn);return ()=>estateReadyListeners.delete(fn)}
function setupEstateUI(handle) {
  const screen='hud/screens/estate/EstateScreen';
  if(!handle.patchable('hud/').some(f=>f.path===screen&&f.names?.includes('EstateScreen')))return;
  handle.patch(screen,'EstateScreen',original=>function(props){
    const base=original.apply(this,arguments);
    const ready=tt.React.useSyncExternalStore(watchEstate,()=>live);
    if(!base||!ready)return base;
    return safe('estate controls',()=>{
      const R=tt.React,{run,dp}=props,slot=run.viTri,rows=base.props.children;
      if(!Array.isArray(rows))return base;
      const zone=rows.find(r=>r?.props?.className==='estate-tabs')?.props?.value;
      const body=rows.find(r=>r?.props?.className==='estate-body');
      if(!Array.isArray(body?.props?.children)||!(zone==='field'||(zones.includes(zone)&&Array.isArray(dp?.[zone]))))return base;
      if(!clanEstate({...tt.game.env,run,content:tt.content},slot,dp,tt.core.index))return base;
      const place=orderKey(run,slot,dp);
      const control=R.createElement(FamilySwitch,{key:place+zone,zone,place,run,dp});
      const [intro,...rest]=body.props.children;
      // Keep the original controls and avoid promising that auto-collected brews go to the pouch.
      const text=zone==='field'?null:zone==='brew'&&R.isValidElement(intro)
        ?R.cloneElement(intro,{},manualBrewing?'Chọn linh dược từ kho, túi đồ hoặc cả hai. Người nhà chỉ lấy từ kho.':'Tự ủ chế thì lấy nguyên liệu từ túi đồ. Người nhà lấy từ kho phủ đệ.')
        :intro;
      const decorated=R.cloneElement(body,{},text,control,...rest);
      return R.cloneElement(base,{},...rows.map(el=>el===body?decorated:el));
    },base);
  });
  estateUI=true;
}
function clanEstate(ctx,slot,dp,lib) {
  if (!dp?.kho || dp.seatTier===undefined || !slot) return false;
  const st=lib.seatOwnerAt(ctx,slot)?.st;
  return st?.kind==='clan' && (st.role==='head' || st.role==='ancestor') &&
    lib.dongPhuTai(ctx,slot)===dp;
}
// Pond and coop stock targets use only the storehouse attached to this seat.
// A breeder is never counted as available stock while it occupies a pen.
function qiTendPens(ctx,slot,dp,plan,zone,units,chores,notes){
  const lib=tt.core.index,run=ctx.run,now=run.nam,items=ctx.content.items;
  const targets=plan.goals?.[zone],original=dp[zone];
  if(ctx.readOnly||run.ketThuc||!plan.zones.includes(zone)||!Array.isArray(original)||
     !original.length||!targets?.length||!Number.isFinite(now))return;
  const goals=targets.filter(t=>Number.isSafeInteger(t.count)&&t.count>0&&items.has(t.id));
  if(!goals.length)return;
  const balances=tt.core['balance/cultivation'];
  const growth=balances?.ESTATE_GROW_YEARS??1,cap=balances?.ESTATE_NEST_MAX??3;
  if(!(Number.isFinite(growth)&&growth>0&&Number.isSafeInteger(cap)&&cap>0))return;
  const pens=original.map(p=>p&&{...p}),kho={...dp.kho},view={...dp,kho};
  const locked=id=>run.nhanVat.lockedItems?.includes(id);
  const product=item=>lib.penProduct(ctx,zone,item);
  const gap=g=>g.count-(run.nhanVat.tuiDo[g.id]||0)-(kho[g.id]||0);
  const jobKind=zone==='pond'?'leaves':'grain',done=new Set();
  const earned=new Map(),stocked=new Map(),returned=new Map(),ready=new Map();
  const record=(map,id,n)=>map.set(id,(map.get(id)||0)+n);
  const room=id=>items.has(id)&&lib.khoConCho(view,id);
  const put=(id,n)=>{
    const sum=(kho[id]||0)+n;
    if(n<=0||!Number.isSafeInteger(sum)||!room(id))return false;
    kho[id]=sum;
    return true;
  };
  const chore=i=>chores.find(c=>c.kind===jobKind&&c.target===i);
  // Read the pre-advance counter only once, even if a second pass is due.
  // The native nest holds up to the game's cap between collections.
  function collectGoal(g,extra){
    const id=g.id;
    if(locked(id)||!room(id))return;
    for(const [i,p] of pens.entries()){
      const need=extra?Infinity:gap(g);
      if(need<=0)break;
      if(!p||locked(p.item)||product(p.item)!==id||!lib.penGrown(p,now))continue;
      if(!ready.has(i))ready.set(i,units(original[i],now,lib));
      const have=ready.get(i);
      if(!Number.isSafeInteger(have)||have<0)continue;
      const job=original[i].nest<cap&&chore(i);
      const bonus=job&&!done.has(job)&&need>have?1:0;
      const count=Math.min(need,have+bonus);
      if(!put(id,count))continue;
      if(bonus)done.add(job);
      ready.set(i,have+bonus-count);
      p.nest=Math.min(cap,ready.get(i));
      record(earned,id,count);
    }
  }
  for(const g of goals)collectGoal(g,false);
  const covered=goals.every(g=>gap(g)<=0);
  const assigned=new Set();
  const movable=(i,swap=false)=>{
    const p=pens[i];
    if(p?.qiStocked!==true||assigned.has(i)||!lib.penGrown(p,now)||
       locked(p.item)||locked(product(p.item))||!room(p.item))return false;
    if(!p.nest)return true;
    // A full nest must not strand a family pen on the old priority.
    // Check both deposits together before collecting an existing nest.
    const id=product(p.item);
    return swap&&goals.some(g=>g.id===id)&&room(id)&&
      lib.khoConCho({...view,kho:{...kho,[id]:(kho[id]||0)+p.nest}},p.item);
  };
  const release=(i,swap=false)=>{
    const p=pens[i];
    if(!movable(i,swap))return false;
    if(p.nest){
      const id=product(p.item),count=ready.get(i)??units(original[i],now,lib);
      if(!Number.isSafeInteger(count)||count<p.nest||!put(id,count))return false;
      record(earned,id,count);
      p.nest=0;
    }
    if(!put(p.item,1))return false;
    // A seasonal job for the previous animal cannot feed its replacement.
    const j=chore(i);
    if(j)done.add(j);
    record(returned,p.item,1);
    pens[i]=null;
    return true;
  };
  function fill(g,extra){
    if(locked(g.id)||!room(g.id))return;
    // Keep existing pens and reuse their progress. Never move a manual
    // breeder or a growing animal. Store any ready produce before a swap.
    let needed=extra?Infinity:gap(g);
    if(needed<=0)return;
    for(const [i,p] of pens.entries()){
      if(!p||product(p.item)!==g.id||locked(p.item))continue;
      assigned.add(i);
      if(--needed<=0)return;
    }
    for(let left=pens.length;left>0&&needed>0;left--){
      const item=Object.keys(kho).find(id=>Number.isSafeInteger(kho[id])&&kho[id]>0&&
        !locked(id)&&lib.canStock(zone,items.get(id))&&product(id)===g.id);
      if(!item)break;
      const every=lib.penEveryFor(items.get(item));
      if(every!=null&&!(Number.isFinite(every)&&every>0))break;
      let index=pens.findIndex(p=>!p);
      if(index<0){
        index=pens.findIndex((p,i)=>product(p.item)!==g.id&&movable(i));
        if(index<0)index=pens.findIndex((p,i)=>product(p.item)!==g.id&&movable(i,true));
        if(index<0||!release(index,true))break;
      }
      if(--kho[item]===0)delete kho[item];
      pens[index]={item,since:now,nest:0,nextAt:now+Math.max(growth,every||0),
        ...(every?{every}:{}),qiStocked:true};
      assigned.add(index);
      record(stocked,item,1);
      needed--;
    }
  }
  if(covered){
    // After every goal is met, give each available slot to the first
    // feasible product. Leave other ready nests for later shortages.
    const top=goals.find(g=>!locked(g.id)&&room(g.id)&&(
      pens.some(p=>p&&!locked(p.item)&&product(p.item)===g.id)||
      (pens.some((p,i)=>!p||movable(i,true))&&Object.keys(kho).some(id=>
        kho[id]>0&&!locked(id)&&lib.canStock(zone,items.get(id))&&product(id)===g.id))));
    if(top)collectGoal(top,true);
  }
  for(const g of goals)fill(g,covered);
  // When a product is removed from the plan, return an idle family
  // breeder. Other idle animals can keep their progress until needed.
  for(const [i,p] of pens.entries())if(p&&!goals.some(g=>g.id===product(p.item)))release(i);
  if(!earned.size&&!stocked.size&&!returned.size)return;
  dp.kho=kho;
  dp[zone]=pens;
  for(let i=chores.length-1;i>=0;i--)if(done.has(chores[i]))chores.splice(i,1);
  for(const [id,n] of earned){
    lib.noteEstateYield(dp,now,'animals',n);
    notes.push('cất vào kho '+herbName(id)+' ×'+n);
  }
  for(const [id,n] of returned)notes.push('trả '+herbName(id)+' ×'+n+' vào kho');
  for(const [id,n] of stocked)notes.push('thả nuôi '+herbName(id)+' ×'+n);
}

// Service the whole brewery together, in time order. At each opportunity,
// the first feasible target chooses its ingredients before any lower row.
function qiTendBrews(ctx,slot,dp,plan,elapsed,stock,notes){
  const {run,content}=ctx,lib=tt.core.index,now=run.nam,jobs=dp.brew;
  if(!Array.isArray(jobs)||!jobs.length||ctx.readOnly||run.ketThuc||
     !Number.isFinite(now)||!Number.isFinite(elapsed)||elapsed<=0)return;
  const recipes=content.brewRecipes,owner=run.nhanVat;
  const goals=[];
  for(const {id,count} of plan.goals.brew){
    if(!(Number.isSafeInteger(count)&&count>0&&content.items.has(id)))continue;
    const r=[...recipes.values()].find(r=>r.output?.item===id);
    if(r&&r.inputs?.length===1&&r.inputs[0].kind==='linh_duoc'&&
       Number.isSafeInteger(r.inputs[0].count)&&r.inputs[0].count>0&&
       Number.isSafeInteger(r.output.count)&&r.output.count>0&&
       Number.isFinite(r.brew_years)&&r.brew_years>0)goals.push({id,count,r});
  }
  const spent=new Map(),stored=new Map();
  function collectReady(at){
    for(const [i,b] of jobs.entries()){
      if(!b||!lib.brewReady(b,at))continue;
      const out=recipes.get(b.recipe)?.output;
      if(!out||!content.items.has(out.item)||!lib.khoConCho(dp,out.item))continue;
      const n=dp.kho[out.item]??0;
      if(!(Number.isSafeInteger(n)&&n>=0&&Number.isSafeInteger(out.count)&&out.count>0&&Number.isSafeInteger(n+out.count)))continue;
      dp.kho[out.item]=n+out.count;
      jobs[i]=null;
      lib.noteEstateYield(dp,now,'brews',1);
      stored.set(out.item,(stored.get(out.item)||0)+out.count);
    }
  }
  function start(i,r,at){
    const end=at+r.brew_years;
    if(!(Number.isFinite(end)&&end>at))return false;
    // Before this step ends, only pre-harvest stock can have been used.
    const bag={};
    for(const id of Object.keys(dp.kho)){
      const have=qiBrewSupply(run,dp,id,slot),n=at<now?Math.min(have,stock.get(id)||0):have;
      if(n>0&&Number.isSafeInteger(n)&&content.items.get(id)?.loai==='linh_duoc')bag[id]=n;
    }
    // Use the game's own price, tie breaks and matching logic. Its planner
    // only reads the detached inventory. No pouch transfer is required.
    const view={content,run:{...run,nhanVat:{...owner,tuiDo:bag}}};
    const pick=lib.brewPlan(view,r);
    if(!pick?.ok||!pick.take?.length)return false;
    const take=new Map();
    let total=0;
    for(const [id,n] of pick.take){
      const q=(take.get(id)||0)+n;
      if(!Number.isSafeInteger(n)||n<=0||!(q<=bag[id]))return false;
      take.set(id,q);total+=n;
    }
    if(total!==r.inputs[0].count)return false;
    for(const [id,n] of take){
      dp.kho[id]-=n;
      if(!dp.kho[id])delete dp.kho[id];
      stock.set(id,Math.max(0,(stock.get(id)||0)-n));
      const label=herbName(id)+' để làm '+herbName(r.output.item);
      spent.set(label,(spent.get(label)||0)+n);
    }
    jobs[i]={recipe:r.id,readyAt:end};
    return true;
  }
  const from=Number.isFinite(plan.brewFrom)?plan.brewFrom:now;
  let at=Math.min(now,Math.max(now-elapsed,from));
  for(;;){
    collectReady(at);
    if(at>=from&&jobs.some(b=>!b)){
      // Count active batches, including manual ones. Also reserve room
      // for their outputs before promising a slot to another drink.
      const expected={...dp.kho};
      for(const b of jobs)if(b){
        const out=recipes.get(b.recipe)?.output;
        if(out)expected[out.item]=(expected[out.item]||0)+out.count;
      }
      const covered=({id,count})=>(expected[id]||0)+(owner.tuiDo[id]||0)>=count;
      function fill(extra){
        for(const goal of goals){
          const {id,r}=goal;
          if(!extra&&covered(goal))continue;
          if(!lib.khoConCho({...dp,kho:expected},id))continue;
          for(const [i,b] of jobs.entries()){
            if(b||lib.brewVesselAt(i)!==r.vessel)continue;
            if(!start(i,r,at))break;
            expected[id]=(expected[id]||0)+r.output.count;
            if(!extra&&covered(goal))break;
          }
        }
      }
      fill(false);
      // Once all positive targets are covered (including in-flight batches),
      // keep spare vessels working on the first feasible drink in the list.
      if(goals.every(covered)&&jobs.some(b=>!b))fill(true);
    }
    if(at>=now)break;
    let next=now;
    for(const b of jobs)if(b&&b.readyAt>at&&b.readyAt<next)next=b.readyAt;
    at=next;
  }
  for(const [label,n] of spent)notes.push('dùng '+n+' × '+label);
  for(const [id,n] of stored)notes.push('cất vào kho '+herbName(id)+' ×'+n);
}

function setupCollection(handle) {

  const path='core/progress/estate';
  const hooks=handle.patchable('core/').find(f=>f.path===path)?.names;
  if (!['advancePen','tendSeatField'].every(k=>hooks?.includes(k)))
    throw Error('Không thể tự động thu ở Sơn trang. Hãy thu thủ công.');

  safe('saved orders',loadOrders);
  setupEstateUI(handle);
  if(!estateUI||(!orders.size&&!gardens&&!stipends.size))return;
  // One time step may cover years. The game advances nextAt for every
  // interval, but only displays three products. Remember this step only.
  const steps=new WeakMap();
  handle.patch(path,'advancePen',original=>function(pen,now){
    const start=pen?.nextAt, before=pen?.nest;
    const result=original.apply(this,arguments);
    if (pen && typeof pen==='object') {
      steps.delete(pen);
      if (Number.isFinite(start) && start<=now && pen.nextAt>now &&
          Number.isSafeInteger(before) && before>=0 && before<=3)
        steps.set(pen,{now,start,before,end:pen.nextAt,after:pen.nest,item:pen.item});
    }
    return result;
  });
  function units(pen,now,lib) {
    const frame=steps.get(pen);
    steps.delete(pen);
    if (!frame || frame.now!==now || frame.end!==pen.nextAt ||
        frame.after!==pen.nest || frame.item!==pen.item || pen.nest!==3) return pen.nest;
    const interval=lib.penEvery(pen);
    const cycles=(frame.end-frame.start)/interval, n=Math.round(cycles);
    if (!(interval>0 && Number.isSafeInteger(n) && n>0 &&
          Math.abs(cycles-n)<1e-6 && frame.end-now<=interval+1e-6)) return pen.nest;
    return Math.max(pen.nest,frame.before+n);
  }
  // A native harvest reserves a seed of the same species. If a bed changes
  // crop, return that seed. Never exchange an immature or blocked crop.
  function plant(ctx,slot,dp,plan,ripe) {
    const lib=tt.core.index, beds=dp.linhDien, now=ctx.run.nam;
    if(!dp.tended)return [];
    if(plan.cropMode==='stock')return plan.targets.length?qiPlantToStock(ctx,slot,dp,plan.targets,ripe):[];
    if(!plan.crops.length)return [];
    const limit=lib.fieldBeds(dp);
    const wants=new Map(plan.crops.map(p=>[p.id,p.count]));
    const notes=[];
    if([...wants.values()].reduce((a,b)=>a+b,0)>limit)return notes;
    for(const [id,target] of wants) {
      if(!lib.canSow(ctx.content.items.get(id)))continue;
      let n=0;
      while(planted(dp,id)<target&&supply(ctx.run,dp,id)>=1) {
        let old;
        if(beds.length>=limit) {
          old=beds.find(b=>ripe.has(b)&&b.sownAt===now&&b.chinNam>now&&
            planted(dp,b.item)>(wants.get(b.item)||0)&&lib.khoConCho(dp,b.item));
          if(!old)break;
        }
        const years=lib.sowYears(ctx,id)/(1+bedBonus(ctx,slot)/100);
        if(!(Number.isFinite(years)&&years>0))break;
        const next={item:id,sownAt:now,chinNam:now+years,arrayGrowth:true};
        if(old){
          dp.kho[old.item]=(dp.kho[old.item]||0)+1;
          ripe.delete(old);
          Object.assign(old,next);
        }else beds.push(next);
        if(--dp.kho[id]===0)delete dp.kho[id];
        n++;
      }
      if(n)notes.push('gieo '+herbName(id)+' ×'+n);
    }
    return notes;
  }
  const frames=new WeakMap();
  function active(ctx,slot,dp) {
    if(!live||ctx?.readOnly||!ctx?.run||ctx.run.ketThuc||!orders.size||!dp?.kho)return;
    const plan=orders.get(orderKey(ctx.run,slot,dp));
    if(plan&&clanEstate(ctx,slot,dp,tt.core.index))return plan;
  }
  handle.patch(path,'tendSeatField',original=>function(ctx,slot,dp){
    const frame=safe('manor schedule',()=>{
      const plan=active(ctx,slot,dp);
      if(!plan)return;
      const now=ctx.run.nam;
      const ripe=new Set(dp.linhDien.filter(b=>b.chinNam<=now));
      const stock=new Map(plan.vessels.filter(Boolean).map(v=>[v.herb,qiBrewSupply(ctx.run,dp,v.herb,slot)]));
      if(plan.goals?.brew?.length)for(const id of Object.keys(dp.kho))stock.set(id,qiBrewSupply(ctx.run,dp,id,slot));
      return {plan,ripe,stock,now,notes:[]};
    });
    const result=original.apply(this,arguments);
    if(frame){
      frames.set(dp,frame);
      frame.notes=safe('planned crops',()=>plant(ctx,slot,dp,frame.plan,frame.ripe),[]);
    }
    return result;
  });
  function collect(ctx,slot,dp,elapsed) {
    const plan=active(ctx,slot,dp);
    if(!plan)return;
    const lib=tt.core.index,now=ctx.run.nam;
    const f=frames.get(dp);
    frames.delete(dp);
    const frame=f?.now===now&&f.plan===plan?f:null;
    const notes=frame?.notes||[],stock=frame?.stock||new Map();
    const enabled=plan.zones;
    const valid=id=>id&&ctx.content.items.has(id)&&lib.khoConCho(dp,id);
    function store(id,n) {
      if(!valid(id)||!Number.isSafeInteger(n)||n<1)return false;
      const old=dp.kho[id]??0;
      if(!Number.isSafeInteger(old)||old<0||!Number.isSafeInteger(old+n))return false;
      dp.kho[id]=old+n;
      return true;
    }
    // Only complete chores the game actually rolled for the current season.
    // In the native action, grain and leaves each add one free nest product.
    const chores=lib.choresOf(ctx.run,dp);
    for(const zone of ['pond','coop'])if(enabled.includes(zone)){
      if(plan.goals?.[zone]?.length){qiTendPens(ctx,slot,dp,plan,zone,units,chores,notes);continue}
      const products=new Map();
      for(const [index,pen] of (dp[zone]??[]).entries()){
        if(!pen)continue;
        const id=lib.penProduct(ctx,zone,pen.item);
        if(!valid(id))continue;
        let count=units(pen,now,lib);
        const job=chores.findIndex(c=>c.target===index&&c.kind===(zone==='pond'?'leaves':'grain'));
        if(job>=0&&pen.nest<3)count++;
        if(!store(id,count))continue;
        if(job>=0&&pen.nest<3)chores.splice(job,1);
        pen.nest=0;
        lib.noteEstateYield(dp,now,'animals',count);
        products.set(id,(products.get(id)||0)+count);
      }
      for(const [id,n] of products)notes.push('cất vào kho '+herbName(id)+' ×'+n);
    }
    if(enabled.includes('brew')&&plan.goals?.brew?.length){
      qiTendBrews(ctx,slot,dp,plan,elapsed,stock,notes);
    }else if(enabled.includes('brew')) {
      const recipes=ctx.content.brewRecipes;
      const stored=new Map();
      function deliver(r,n) {
        const out=r?.output;
        if(!out||!store(out.item,n*out.count))return false;
        lib.noteEstateYield(dp,now,'brews',n);
        stored.set(out.item,(stored.get(out.item)||0)+n*out.count);
        return true;
      }
      const jobs=[];
      for(const [i,b] of (dp.brew??[]).entries()){
        let start=now-elapsed;
        if(b){
          if(!lib.brewReady(b,now)||!deliver(recipes.get(b.recipe),1))continue;
          dp.brew[i]=null;
          start=Math.max(start,b.readyAt);
        }
        const v=plan.vessels[i];
        if(!v||now<v.from)continue;
        const r=recipes.get(v.recipe),qty=batchSize(lib,ctx.content,i,r,v.herb);
        if(qty)jobs.push({i,r,qty,id:v.herb,at:Math.max(start,v.from)});
      }
      // All vessels share the same inventory. Start each batch in time
      // order, breaking ties by vessel number. Newly harvested herbs
      // are available only at the end of this time step.
      const spent=new Map();
      while(jobs.length){
        jobs.sort((a,b)=>a.at-b.at||a.i-b.i);
        const job=jobs.shift(),{i,r,qty,id,at}=job;
        const have=qiBrewSupply(ctx.run,dp,id,slot);
        if(!Number.isSafeInteger(have)||have<qty||!valid(r.output.item))continue;
        const old=Math.min(have,stock.get(id)||0);
        if(old<qty&&at<now){job.at=now;jobs.push(job);continue}
        const end=at+r.brew_years;
        if(!(end>at))continue;
        if(end<=now+1e-9){
          if(!deliver(r,1))continue;
          job.at=end;jobs.push(job);
        }else dp.brew[i]={recipe:r.id,readyAt:end};
        stock.set(id,Math.max(0,old-qty));
        dp.kho[id]-=qty;
        if(!dp.kho[id])delete dp.kho[id];
        const usage=herbName(id)+' để làm '+herbName(r.output.item);
        spent.set(usage,(spent.get(usage)||0)+qty);
      }
      for(const [usage,count] of spent)notes.push('dùng '+count+' × '+usage);
      for(const [id,n] of stored)notes.push('cất vào kho '+herbName(id)+' ×'+n);
    }
    if(notes.length)lib.log(ctx,'Người nhà trong phủ · '+notes.join(', ')+'.','system',undefined,{group:'nha',slot});
  }
  // Run after estate production, harvest and seasonal jobs, including when
  // away from home. Re-entering the menu is never a collection trigger.
  handle.patch('core/kernel/modHooks','emitModEvent',original=>function(ctx,event,data){
    const result=original.apply(this,arguments);
    if(event==='timePass'&&data?.years>0&&orders.size&&live&&!ctx.readOnly&&!ctx.run?.ketThuc)
      safe('family collection',()=>{
        const lib=tt.core.index;
        for(const slot of lib.dongPhuCua(ctx)) {
          const dp=lib.dongPhuTai(ctx,slot);
          if(dp?.seatTier!==undefined)safe('manor delivery',()=>collect(ctx,slot,dp,data.years));
        }
      });
    return result;
  });
  collectionReady=true;
  handle.log?.('Có thể giao người nhà chăm · Bật hoặc tắt riêng cho Ao, Chuồng và Ủ chế.');
}
// Card hints reflect recipe eligibility, regardless of current stock or
// locks. The brewery's own matcher handles dual elements and excluded fish.
const qiBrewStyles=new Map();
function qiBrewMatches(id) {
  const {items,brewRecipes}=tt.content, item=items.get(id);
  const match=tt.core.index.matchBrewInput;
  if(item?.loai!=='linh_duoc'||!brewRecipes||typeof match!=='function')return [];
  const matches=[];
  for(const r of brewRecipes.values()){
    const type=r.vessel==='jar'?'wine':r.vessel==='pan'?'tea':null;
    const product=items.get(r.output?.item);
    if(!type||!product?.ten||!r.inputs?.length)continue;
    const input=r.inputs.find(slot=>match(slot,item));
    if(input)matches.push({type,r,input,product});
  }
  return matches;
}
function qiBrewHints(id) {
  const hints=[];
  for(const {type,r,input,product} of qiBrewMatches(id)){
    const supply=input.count+' cây linh dược';
    const detail=supply+(r.inputs.length>1?' + nguyên liệu khác':'')+' → '+product.ten+' ×'+r.output.count;
    hints.push(detail);
    qiBrewStyles.set(detail,type);
  }
  return hints;
}
// The lower corner is independent of the gear and familiar markers. Don't
// take over the game's own ::after, which it uses for bulk selection.
function qiVesselMask(id) {
  if(!id || !live)return 0;
  let mask=0;
  for(const {type} of qiBrewMatches(id))mask|=type==='wine'?1:2;
  return mask;
}
function qiMarkVessels(cell,mask){
  if(!mask && !cell.hasAttribute('data-qi-vessels'))return;
  const current=cell.querySelector(':scope > .qi-brew-marks');
  if(!mask){
    current?.remove();
    delete cell.dataset.qiVessels;
    return;
  }
  const code=String(mask);
  if(current?.dataset.mask===code && cell.dataset.qiVessels===code)return;
  const group=document.createElement('span');
  group.className='qi-brew-marks';
  group.dataset.mask=code;
  group.setAttribute('role','img');
  group.setAttribute('aria-label',mask===3?'Dùng để ủ rượu và sao trà':mask===1?'Dùng để ủ rượu':'Dùng để sao trà');
  for(const [bit,kind] of [[1,'wine'],[2,'tea']]){
    if(!(mask&bit))continue;
    const badge=document.createElement('span');
    badge.className='qi-brew-badge qi-brew-'+kind;
    group.appendChild(badge);
  }
  cell.dataset.qiVessels=code;
  if(current)current.replaceWith(group);
  else cell.appendChild(group);
}
// Keep the native item card text and add a small vessel beside our lines.
// React can reuse a row when switching items, so clear stale styling too.
function qiStyleBrews(){
  if(!qiBrewStyles.size)return;
  for(const row of document.querySelectorAll('.bnv-tt > .hud-phu')){
    const type=row.childElementCount?null:qiBrewStyles.get(row.textContent);
    if(type){
      if(row.dataset.qiBrew!==type)row.dataset.qiBrew=type;
    }else if(row.hasAttribute('data-qi-brew'))delete row.dataset.qiBrew;
  }
}

function herbPreview(item) {
  if(!gardens) return;
  const it=tt.content.items.get(item), check=tt.core.index.canSow;
  if(!it || !(check ? check(it) : it.loai==='linh_duoc' && !it.tag?.some(t=>t.startsWith('ca_')))) return;
  return read((ctx,lib)=>{
    const slot=ctx.run.viTri,bonus=bedBonus(ctx,slot);
    if (!bonus) return;
    const years=timedPreview && lib.sowYearsAt?.(ctx,slot,item);
    if (Number.isFinite(years) && years>0)
      return 'Gieo ở đây · ≈ '+duration(years)+' (lớn nhanh hơn '+bonus+'%)';
    return 'Gieo ở đây · Lớn nhanh hơn '+bonus+'%';
  });
}

function caveSpeed(factor) {
  const delta = (factor-1)*100;
  if (Math.abs(delta) < 1e-7) return 'Tốc độ chuẩn';
  const p = Math.abs(delta);
  return (delta>0?'Nhanh hơn ':'Chậm hơn ')+(p<0.1 ? '<0,1' : rounded(p,1))+'%';
}
function caveTooltip(view) {
  if (!view) return [];
  const stars = '★'.repeat(view.stars)+'☆'.repeat(5-view.stars);
  const lines = [(view.label?view.label+' ':view.own?'Động phủ của ngươi ':'Động phủ ')+stars+' · '+view.speed];
  if (view.rate) lines.push(view.rate+' · '+view.qi);
  if (view.herbs) lines.push(view.herbs);
  if (view.warning) lines.push(view.warning);
  return lines;
}
// A selected place must already be in the character's discovery record, or
// physically underfoot. Never iterate over the world or inspect event rewards.
function caveAt(slot) {
  return read((ctx, lib) => {
    const run = ctx.run;
    if (!slot || (run.viTri !== slot && !run.daKhamPha?.includes(slot))) return;
    return qiKnownCave(ctx,lib,slot);
  });
}
function qiKnownCave(ctx,lib,slot){
    const run=ctx.run;
    const own = ownedCave(ctx,slot,lib);
    if(tt.core['admin/manor_town']?.townKind(ctx,slot))return qiManorRating(ctx,lib,slot,own);
    const type = lib.placeKind(ctx,run,slot)?.id;
    const terrain = type === 'noi.son_thuy' ? 'son_thuy' : type === 'noi.phe_tich' ? 'phe_tich' : 'trong';
    if (!own && type && !['noi.son_thuy','noi.phe_tich','noi.hoang_da'].includes(type)) return;
    if (!own && lib.isAbyss?.(ctx,slot)) return {stars:0,speed:'Không khả dụng',warning:'Không thể lập động phủ ở Vô Nhai Uyên'};
    const danger = lib.mucHiem(lib.doChenh(ctx,run,slot));
    if (!own && danger?.id === 'tu_dia') return {stars:0,speed:'Không khả dụng',warning:'Tử địa · Không thể lập động phủ'};
    const block = !own && lib.lyDoKhongLap(ctx,slot);
    const scale = own?.heSo ?? lib.HE_SO_DONG_PHU[terrain];
    const bonus = !own && lib.isWildMasterVacant?.(ctx,slot)
      ? tt.core['balance/encounter']?.WILD_MASTER_LAIR_BONUS ?? 1 : 1;
    const site = scale * bonus;
    // For a prospective cave use a temporary view with the new site present.
    // This is important because the outdoor qi cap differs from cave qi.
    const preview = own ? ctx : {...ctx,run:{...run,viTri:slot,noiChon:{...run.noiChon,
      [slot]:{...run.noiChon[slot],chuNhan:'nguoi_choi',dongPhu:{heSo:site}}
    }}};
    const qi = own ? lib.linhKhiTai(ctx,slot) : lib.linhKhiTai(preview,slot,[],true);
    const factor = site * qi.heSo;
    const rate = lib.tuViMotNamBeQuan(ctx) * factor;
    if (!(rate > 0 && Number.isFinite(rate))) return;
    const stars=caveStars(factor),growth=gardens?growthBonus(stars):0;
    return {
      stars, speed:caveSpeed(factor), own:!!own,
      herbs:growth?'Linh dược lớn nhanh hơn '+growth+'% · Chỉ áp dụng cho cây mới gieo':'',
      rate:'≈ '+rounded(rate)+' tu vi/năm', qi:'Linh khí '+qi.ten,
      breakdown:'Địa thế '+times(site)+' · Linh khí '+qi.ten+' '+times(qi.heSo)+' = '+times(factor),
      warning:block ? 'Hiện chưa thể lập động phủ ở đây' : ''
    };
}

function forecast() {
  return read((ctx, lib) => {
    const nv = ctx.run.nhanVat;
    const max = lib.CANH_GIOI_MAX ?? lib.CANH_GIOI.length - 1;
    if (nv.canhGioi >= max) return { value:'Cảnh giới tối cao', detail:'Không còn đại cảnh giới nào cao hơn.' };
    const next = lib.canhGioi(nv.canhGioi + 1);
    const current = tt.game.cultivationAtLocation();
    const rate = current?.tuViNam;
    if (!(rate > 0) || current.chan) {
      return {value:'Tạm dừng', detail:current?.chan || 'Không thể bế quan ở đây.'};
    }
    // Current through Great Perfection, including the difficulty-adjusted
    // remaining bottleneck cost. No pills, prospective formation or auto-break.
    const need = lib.retreatTargetGain(ctx,{untilExhausted:true,autoBreak:[]});
    const stage = lib.retreatTargetGain(ctx,{nextMinorRealm:true,autoBreak:[]});
    const speed = lib.tocDoTuLuyen(nv,ctx.content);
    const trials = lib.namLichLuyenCon(nv,speed,rate/(lib.TU_VI_MOI_NAM * speed));
    const slow = lib.HE_SO_NGUNG_TRE_BE_QUAN;
    if (![need,stage,rate,next.namXungKich].every(Number.isFinite) ||
        !(trials >= 0 && slow > 0)) return;
    function years(gain) {
      const base = gain/rate;
      return Math.min(trials,base) + Math.max(0,base-trials)/slow;
    }
    const study = years(need);
    const attempt = next.namXungKich;
    const total = study + attempt;
    const left = lib.thoNguyenToiDa(nv) - nv.tuoi;
    const lines = [next.ten + ' · ' + (study > 0.00001 ? 'Bế quan '+duration(study) : 'Tu vi đã đầy')
      +' + '+duration(attempt)+' để đột phá nếu thành công ngay lần đầu.'];
    if (stage + 0.00001 < need) lines.push('Lên tiểu cảnh giới kế tiếp sau khoảng ' + duration(years(stage)) + '.');
    lines.push('Tại đây, tu vi tăng ' + rounded(rate) + '/năm' + (study > trials
      ? (trials > 0 ? ' trong ' + duration(trials) + ', sau đó còn ' : ' khi còn lịch luyện, nay chỉ còn ') +
         rounded(rate*slow) + '/năm do cạn lịch luyện.' : '.'));
    lines.push('Đã tính thời gian phá bình cảnh. Giả định bế quan liên tục tại đây, không dùng đan dược và đã đủ các điều kiện khác.');
    if (total >= left) lines.push('Với tốc độ này, thọ nguyên còn lại không đủ để đột phá.');
    return {value: (total >= left ? '! ' : '') + '≈ ' + duration(total), detail:lines.join('\n')};
  });
}

// Read-only item uses for the player's entire familiar pouch, including reserves.
// Ask the public mod API about each individual. No feeding, planning or equipping
// actions run here, and we never initialize a missing familiars array in the save.
function makePetIndex(tt, run, catalog = false) {
  const result = new Map();
  const owner = run?.nhanVat;
  const pets = owner?.familiars?.filter(p =>
    p && ['linh_thu', 'thu', 'trung'].includes(p.kind) && !p.buried);
  if (!pets?.length) return result;

  const data = tt.content;
  const api = tt.core;
  const familiar = api['familiar/familiar'];
  const growth = api['familiar/growth'];
  const spirit = api['familiar/pet'];
  const swarm = api['familiar/swarm'];
  const training = api['familiar/refine'];
  const form = api['familiar/transform'];
  const bag = api['character/tui_do'];
  const maxRealm = api['kernel/realms']?.CANH_GIOI_MAX ?? 5;
  const stock = new Map();
  for (const [id, count] of Object.entries(owner.tuiDo ?? {})) {
    if (!(count > 0)) continue;
    const item = data.items.get(id);
    if (!item) continue;
    if (owner.kinhMach?.manh && bag?.soTrongTui?.(owner, id) <= 0) continue;
    stock.set(id, item);
  }
  // Merchants, chests and material pickers can display items we don't own.
  // Cache the evolution plans once, then check only IDs actually rendered.
  if (!catalog && !stock.size) return result;
  const meals = [];

  const uses = new Map();
  function mark(id, priority, tag, detail) {
    if (!id || (!catalog && !stock.has(id))) return;
    if (!uses.has(id)) uses.set(id, []);
    uses.get(id).push({ priority, tag, detail });
  }

  for (const pet of pets) {
    const name = familiar.familiarName(data, pet);
    const gu = swarm.isSwarm(pet);
    const atPeak = growth.isBottleneck(pet);
    const canFeed = !atPeak || (gu && swarm.swarmOf(pet) < swarm.SWARM_FULL);
    const canTrain = training?.refineLock && !training.refineLock(pet, data);
    const remaining = canTrain
      ? training.refineThreshold(pet, data) - training.refinePoints(pet) : 0;

    // The owner may be at the same realm. Preview the next realm in a detached
    // record so that the future core rank doesn't get capped to today's rank.
    if (pet.realm < maxRealm && data.enemies.has(pet.template)) {
      const next = pet.realm + 1;
      const preview = owner.canhGioi >= next ? owner : { ...owner, canhGioi: next };
      const branches = growth.evolveBranches(data, pet);
      for (const branch of branches) {
        const target = data.enemies.get(branch.id)?.ten;
        const materials = growth.evolveMaterials(data, preview, pet, branch);
        for (const [id, qty] of Object.entries(materials)) {
          const route = target ? name + ' → ' + target : name;
          mark(id, 6, 'Tiến', route + ' · Nguyên liệu tiến hóa ×' + qty);
        }
      }
      if (form?.needsTransform?.(pet)) {
        for (const id of form.transformRelics(data, pet)) {
          mark(id, 6, 'Tiến', name + ' · Có thể chọn làm vật quý để hóa hình');
        }
      } else {
        const realm = growth.evolvedRealm?.(data, preview, pet) ?? next;
        for (const id of growth.evolveAuxOptions?.(data, pet, realm) ?? []) {
          mark(id, 3.5, 'Trợ', name + ' · Phụ liệu không bắt buộc cho lần tiến hóa tới');
        }
      }
    }

    meals.push((id, item) => {
      const standard = item.cho_an?.loai?.includes(pet.kind);
      if (canFeed) {
        if (gu) {
          const food = swarm.swarmFood(data, pet, item);
          if (food?.fit === 'fit') {
            mark(id, 4, 'Thích', name + ' · Món trùng ưa thích, bổ sung gấp đôi số con cho đàn');
          } else if (food) {
            mark(id, 2, 'Ăn', name + (food.fit === 'off'
              ? ' · Trùng ăn được, chỉ nhận nửa tu vi' : ' · Thức ăn cho trùng'));
          }
        } else if (standard) {
          const favorite = spirit.isPet(pet) && spirit.isFavoriteFood({ content: data }, pet, id);
          mark(id, favorite ? 4 : 2, favorite ? 'Thích' : 'Ăn', name + (favorite ? ' · Món ưa thích' : ' · Thức ăn cho thú'));
        }
      }
      if (standard && familiar.isTreatItem?.(data, pet, id)) {
        if (remaining > 0) {
          mark(id, 3, 'Luyện', name + ' · Nâng tư chất cần thêm ' + remaining +
            ' phần thức ăn và linh thạch');
        } else if (!canFeed) {
          mark(id, 1, 'Luyện', name + ' · Đủ phẩm để đổi chiêu');
        }
      }
    });
  }

  function get(id) {
    if (!id || result.has(id)) return result.get(id);
    const item = catalog ? data.items.get(id) : stock.get(id);
    if (!item) return;
    for (const check of meals) check(id, item);
    const entries = uses.get(id);
    if (!entries?.length) {
      if (catalog) result.set(id, null);
      return;
    }
    entries.sort((a, b) => b.priority - a.priority);
    const lines = new Set(entries.map(e => e.detail));
    if (owner.lockedItems?.includes(id)) lines.add('Vật phẩm đã khóa');
    result.set(id, { tag: entries[0].tag, detail: [...lines].join('\n') });
    return result.get(id);
  }
  if (catalog) return {get};
  for (const id of stock.keys()) get(id);
  return result;
}
// This is a per-life notebook on this device. No game-state changes or extra
// actions are required. Map previews never write to the notebook.
let notebook, inlineVisits = false;
function visitKey(run) {
  return ID+'.visits.1.'+JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau]);
}
function trackVisits() {
  const run=tt.state()?.run;
  if (!run?.viTri || !Number.isFinite(run.nam) || run.ketThuc) {
    notebook=null;
    return;
  }
  const key=visitKey(run), slot=run.viTri, now=run.nam;
  const changed=key!==notebook?.key;
  let dirty=false;
  if (changed) {
    const stored=safe('lịch sử ghé thăm trên thiết bị',()=>JSON.parse(localStorage.getItem(key)||'{}'),{});
    notebook={key,dates:Object.create(null)};
    for(const [id,date] of Object.entries(stored || {})) {
      if(Number.isFinite(date) && date<=now && run.daKhamPha?.includes(id)) notebook.dates[id]=date;
      else dirty=true;
    }
  }
  const book=notebook;
  // Rolling back a save must not reveal entries from later in this life.
  if(now<book.time || (book.here && book.here!==slot && !run.daKhamPha?.includes(book.here))) {
    for(const [id,date] of Object.entries(book.dates)) {
      if(date>now || !run.daKhamPha?.includes(id)) delete book.dates[id];
    }
    book.here=null;
    dirty=true;
  }
  if(book.here!==slot) {
    // The time before departure excludes time spent on the road.
    if(book.here) book.dates[book.here]=book.time;
    book.dates[slot]=now;
    book.here=slot;
    dirty=true;
  }
  book.time=now;
  if(dirty) safe('lịch sử ghé thăm trên thiết bị',()=>localStorage.setItem(key,JSON.stringify(book.dates)));
}
// Use the game's calendar months, including the rollover from month 12 to 1.
// Subtract the month indices so a partial month doesn't shift the label.
const visitMonth = year => Math.floor(year * 12 + 1e-9);
function visitAge(now, date, estimated=false) {
  if (!Number.isFinite(now) || !Number.isFinite(date)) return 'Chưa rõ lần ghé gần nhất';
  const elapsed=Math.max(0,visitMonth(now)-visitMonth(date));
  if (!elapsed) return estimated ? 'Lần ghé gần nhất · tháng này (ước tính)' : 'Lần ghé gần nhất · tháng này';
  const years=Math.floor(elapsed/12), months=elapsed%12;
  const parts=[];
  if (years) parts.push(years+' năm');
  if (months) parts.push(months+' tháng');
  return (estimated?'Lần ghé gần nhất ≈ ':'Lần ghé gần nhất · ')+parts.join(' ')+' trước';
}
function visitNote(slot) {
  if(!live || !slot) return;
  const run=tt.state().run;
  if(!run || run.ketThuc) return;
  if(run.viTri===slot) return 'Đang ở đây';
  if(!run.daKhamPha?.includes(slot)) return 'Chưa từng đến';
  let date=notebook?.key===visitKey(run)?notebook.dates[slot]:undefined;
  if(!Number.isFinite(date)) {
    // An established cave may retain an actual visit date from before install.
    date=read((ctx,lib)=>ownedCave(ctx,slot,lib)?.lastVisit);
  }
  if(Number.isFinite(date) && date<=run.nam) return visitAge(run.nam,date);
  // Only use the structured travel events, never a mention in quest text.
  // Log timestamps round to tenths of a year. Keep that estimate visible.
  const log=run.log || [];
  for(let i=log.length-1;i>=0;i--) {
    const {msg,nam}=log[i];
    if(!msg || !Number.isFinite(nam) || nam>run.nam+0.051) continue;
    const id=msg.k==='Thuyền tuyến {tuyen} cập bến {ben}.' ? msg.p?.ben?.noi :
      ['Ngươi đi tới {noi} ({thoi}).','Ngươi đi tới {noi} ({thoi}, có qua đò).',
       'Ngươi truyền tống tới {noi} (0,05 năm).'].includes(msg.k) ? msg.p?.noi?.noi : null;
    if(id===slot) return visitAge(run.nam,nam,true);
  }
  return 'Chưa rõ lần ghé gần nhất';
}
// Use the same matching and item selectors as the fishing activities. Only an
// opened card asks for candidates. No roll, map note or change to the run.
const fishingIds=['ev.cau_ca_lang_chai','ev.cau_ca_ben_do','ev.cau_ca_dam_hoang'];
function fishingHere(ctx,lib,slot) {
  if(!ctx.world.slotById.has(slot)) return [];
  const entries=[];
  for(const id of fishingIds) {
    const event=ctx.content.encounters.get(id);
    if(event && lib.matchesPlace(ctx,event,slot)) entries.push(event);
  }
  return entries;
}
function fishingText(slot) {
  return read((ctx,lib)=>{
    if(ctx.run.viTri!==slot && !ctx.run.daKhamPha?.includes(slot)) return [];
    const lines=[];
    for(const event of fishingHere(ctx,lib,slot)) {
      lines.push('🎣 '+event.ten);
      const fish=safe('các loại cá có thể câu',()=>{
        const vars=lib.encounterVars(event);
        return [...new Set([vars.ca,vars.ca_phu].filter(v=>v?.from==='item')
          .flatMap(v=>lib.ungVien(ctx,v,slot)).map(f=>f.ten).filter(Boolean))];
      },[]);
      if(fish.length) lines.push('Có thể câu được · '+fish.join(' hoặc '));
    }
    return lines;
  });
}
function fishingLayer(layer,api) {
  const pins=new Map();
  let scale,previous,history,where,region,year,mask;
  layer.label='Quiet Insight · Điểm câu cá';
  layer.eventMode='none';
  function scalePins() {
    const z=api.map?.cam?.scale;
    if(!z || z===scale) return;
    scale=z;
    // Keep the icon legible at normal zoom and small in a world overview.
    const k=Math.min(1,Math.max(.46,z*.85))/z;
    for(const pin of pins.values()) pin.scale.set(k);
  }
  function sync(){
    const run=api.state().run;
    const active=run&&!run.ketThuc?run:null;
    const shown=qiMapMatches(active);
    if(mask===shown && active===previous && history===active?.daKhamPha?.length &&
      where===active?.viTri && region===active?.noiChon && year===active?.nam) return;
    const targets=new Map();
    if(active) api.game.read(ctx=>{
      const known=new Set(ctx.run.daKhamPha);
      known.add(ctx.run.viTri);
      for(const slot of known) {
        if(slot && (!shown||shown.has(slot)) && fishingHere(ctx,api.core.index,slot).length)
          targets.set(slot,ctx.world.slot(slot));
      }
    });
    mask=shown;previous=active;history=active?.daKhamPha?.length;where=active?.viTri;
    region=active?.noiChon;year=active?.nam;
    let changed=false;
    for(const [slot,pin] of pins) if(!targets.has(slot)){
      pins.delete(slot);
      pin.destroy();
      changed=true;
    }
    for(const [slot,pt] of targets) {
      let pin=pins.get(slot);
      if(!pin) {
        pin=new api.pixi.Graphics();
        pin.label='qi-fish-'+slot;
        pin.eventMode='none';
        // A fish silhouette on a teal seal, set clear of the location name.
        pin.circle(-22,0,9).fill(0x124f51).stroke({width:1.4,color:0xffefbd});
        pin.ellipse(-20.6,0,4.65,3.05).fill(0xfff3d2);
        pin.poly([-28,-3.1,-23.6,0,-28,3.1]).fill(0xfff3d2);
        pin.circle(-18.65,-.5,.86).fill(0x124f51);
        layer.addChild(pin);
        pins.set(slot,pin);
        changed=true;
      }
      if(pin.x!==pt.x||pin.y!==pt.y) {
        pin.position.set(pt.x,pt.y);
        changed=true;
      }
    }
    if(changed) {
      scale=undefined;
      scalePins();
      api.map?.requestRender?.();
    }
  }
  const refresh=()=>safe('bản đồ điểm câu cá',sync);
  layer.onRender=()=>safe('thu phóng điểm câu cá',scalePins);
  refresh();
  const stop=api.subscribe(refresh),stopFilter=qiWatchPlaces(refresh);
  return ()=>{stop?.();stopFilter();layer.onRender=null;pins.clear();};
}
function setupVisits(handle) {
  handle.patch('hud/MapPanel','NodeInfo',base=>function(props) {
    const panel=base.call(this,props);
    if(!live || !panel) return panel;
    return safe('lần ghé gần nhất',()=>{
      const R=tt.React;
      const rows=panel.props.children;
      if(!Array.isArray(rows)) return panel;
      const last=rows[rows.length-1];
      const note=visitNote(props.slot);
      if(!note || !R.isValidElement(last) || last.props.className!=='hud-phu') return panel;
      const travel=last.props.children;
      const info=R.createElement('span',{className:'qi-last'},note);
      const line=R.cloneElement(last,{},...(Array.isArray(travel)?travel:[travel]),info);
      return R.cloneElement(panel,{},...rows.slice(0,-1),line);
    },panel);
  });
  inlineVisits=true;
}
function compactVisits() {
  return !inlineVisits || safe('chế độ thu gọn',()=>localStorage.getItem('thanhThiGon')==='1',false);
}
// Only decorate the choice cards. Never change eligibility, order or selection.
function masterLine(id) {
  const n=tt.state().run?.npc?.[id],lib=tt.core.index;
  const person=n && tt.game.masterPerson?.(id);
  const score=person?.affinity??n?.haoCam;
  if (!n || person?.stranger || n.chuaGap || !Number.isFinite(score))
    return {text:'Chưa rõ quan hệ',tone:'unknown'};
  const enemy=lib.actsHostile?.(n), bond=person?.bond?.label||lib.bondLabel?.(n);
  const status=lib.tenHaoCam(score);
  const tone=enemy||score<=-50?'hostile':score<=-20?'cold':score>=20?'warm':'plain';
  const label=(score>0?'+':'')+rounded(score,1);
  return {text:(tone==='hostile'?'⚠ ':'')+[bond,status+' ('+label+')'].filter(Boolean).join(' · '),tone};
}
function setupMasters(handle) {
  const files=handle.patchable('hud/');
  const current=files.some(f=>f.path==='hud/screens/MasterPicker'&&f.names.includes('MasterPicker'));
  const path=current?'hud/screens/MasterPicker':'hud/RunPanels', name=current?'MasterPicker':'HoSoSuPhu';
  if (!files.some(f=>f.path===path&&f.names.includes(name))) return;
  handle.patch(path,name,original=>function(props){
    const base=original.apply(this,arguments);
    if(!live||!base)return base;
    return safe('quan hệ với sư phụ',()=>{
      const R=tt.React,children=base.props.children;
      const list=current?children.find(el=>el?.props?.className==='master-pick-list'):base;
      const cards=list?.props?.children;
      if(!Array.isArray(cards))return base;
      const views=cards.map((card,i)=>{
        const id=current?props.choices[i]?.person:props.ids[i];
        if (!id||!R.isValidElement(card))return card;
        const {text,tone}=masterLine(id);
        const line=R.createElement('span',{key:'qi_bond',className:'qi-bond qi-'+tone},text);
        if(current) return R.cloneElement(card,{},line,...R.Children.toArray(card.props.children));
        return R.cloneElement(card,{title:R.createElement('span',{},card.props.title,line)});
      });
      const updated=R.cloneElement(list,{},...views);
      return current?R.cloneElement(base,{},...children.map(x=>x===list?updated:x)):updated;
    },base);
  });
}
// A local shortlist, keyed by life and formula. Distinct recipes for the
// same pill need different ingredients, even when the result is identical.
const gear='⚙︎';
const baseId=id=>id && typeof tt.itemBase==='function'?tt.itemBase(id):id;
let targetBook, itemNames, nameSource;
function lookupName(name) {
  if (!name) return;
  if (nameSource!==tt.content.items) {
    nameSource=tt.content.items;
    itemNames=new Map();
    for (const it of nameSource.values()) {
      if (!it.ten || !it.id) continue;
      const id=baseId(it.id);
      if (itemNames.has(it.ten) && itemNames.get(it.ten)!==id) itemNames.set(it.ten,null);
      else itemNames.set(it.ten,id);
    }
  }
  return itemNames.get(name.trim());
}
const craftGrades=['','Phàm','Hoàng','Huyền','Địa','Thiên','Tiên','Thần','Nghịch Thiên'];
const craftElements={kim:'Kim',moc:'Mộc',thuy:'Thủy',hoa:'Hỏa',tho:'Thổ',bang:'Băng',loi:'Lôi',am:'Ám',phong:'Phong'};
function sideName(slot) {
  const kind={yeu_tai:'Yêu tài',linh_duoc:'Linh dược',nguyen_lieu:'Nguyên liệu'}[slot.loai]||'Nguyên liệu';
  const el=slot.he?.map(e=>craftElements[e]||e).join('/');
  return [kind,el?'hệ '+el:'',slot.pham>1?(craftGrades[slot.pham]||slot.pham)+'+':''].filter(Boolean).join(' ');
}
// Craft preview and consumption both use exact pouch IDs, including locked
// items. Two compatible herbs do not make one stack for a secondary slot.
function qiFits(row,id) {
  if(!id||!row)return false;
  if(row.id)return row.id===id;
  if(!row.slot)return false;
  const fits=tt.core.index.fitsSide??tt.core.index.hopPhu;
  return !!fits?.(tt.content.items.get(id),row.slot);
}
function qiRecipeNeeds(run,dp,batches=1,picks={},only=null) {
  if(typeof dp==='string')dp=tt.content.donPhuong.get(dp);
  if(!dp)return [];
  const items=tt.content.items, bag=run?.nhanVat?.tuiDo??{};
  const times=Number.isFinite(batches)?Math.max(1,Math.floor(batches)):1;
  const main=new Map();
  for(const {id,so} of dp.chu??[])main.set(id,(main.get(id)||0)+(so||1));
  const rows=Array.from(main,([id,n])=>({key:id,id,need:n*times}));
  for(const [index,slot] of (dp.phu??[]).entries()) {
    const key='side:'+index,pin=picks?.[key]||picks?.phu?.[index];
    rows.push({key,slot,id:qiFits({slot},pin)?pin:null,need:(slot.so||1)*times});
  }
  const catalyst=picks?.catalyst||picks?.dan;
  if(catalyst&&['linh_duoc','yeu_tai'].includes(items.get(catalyst)?.loai))
    rows.push({key:'catalyst',id:catalyst,need:times});
  const used=new Map();
  const left=id=>Math.max(0,(bag[id]||0)-(used.get(id)||0));
  const apply=(row,id)=>{
    row.name=row.id?(items.get(row.id)?.ten||row.id):sideName(row.slot);
    row.have=id?left(id):0;
    row.owned=id?bag[id]||0:0;
    row.locked=!!id&&!!run?.nhanVat?.lockedItems?.includes(id);
    if(id&&(!only||only.includes(row.key)))used.set(id,(used.get(id)||0)+row.need);
  };
  // Reserve all named items before checking flexible slots. Some formulas
  // accept the very same plant in both their main and secondary slots.
  for(const row of rows)if(row.id)apply(row,row.id);
  for(const row of rows)if(!row.id) {
    let best=null,amount=0;
    for(const id of Object.keys(bag)) {
      const stock=left(id);
      if(stock>amount&&qiFits(row,id)){best=id;amount=stock}
    }
    row.bestId=best;
    apply(row,best);
  }
  return rows;
}
// Flat list of tracked rows => row object to combined stock summary.
// An unpinned slot can draw from one remaining stack. Allocate narrower
// choices first. This is a shopping estimate and never reserves game items.
function qiSharedNeeds(run,rows) {
  const bag=run?.nhanVat?.tuiDo??{},byId=new Map(),result=new Map(),open=[];
  const add=(row,id)=>{
    let total=byId.get(id);
    if(!total){
      total={id,need:0,have:bag[id]||0,count:0};
      byId.set(id,total);
    }
    total.count++;
    total.need+=row.need;
    total.missing=Math.max(0,total.need-total.have);
    result.set(row,total);
  };
  for(const row of rows) {
    if(row.id)add(row,row.id);
    else if(row.slot)open.push({row,choices:Object.keys(bag).filter(id=>bag[id]>0&&qiFits(row,id))});
  }
  const exhausted=new Set();
  const left=id=>exhausted.has(id)?0:Math.max(0,bag[id]-(byId.get(id)?.need||0));
  open.sort((a,b)=>a.choices.length-b.choices.length||b.row.need-a.row.need);
  for(const {row,choices} of open) {
    let id=null,have=0;
    for(const choice of choices) {
      const n=left(choice);
      if(have<row.need?n>have:n>=row.need&&n<have){id=choice;have=n}
    }
    if(have>=row.need)add(row,id);
    else {
      // A short flexible slot can be filled by a different item. Do not
      // turn that gap into a demand for the main ingredient by name.
      if(have)exhausted.add(id);
      result.set(row,{id:null,need:row.need,have,missing:row.need-have,count:1});
    }
  }
  return result;
}
// Preview each familiar's next ritual, even if the owner still needs a realm.
// Only the game can approve an evolution. Optional aids and Gu sacrifices
// are not prerequisites, and none are selected on the player's behalf.
function qiPetNeeds(run) {
  const owner=run?.nhanVat;
  if(!owner?.familiars?.length)return [];
  const api=tt.core, data=tt.content, fam=api['familiar/familiar'];
  const growth=api['familiar/growth'], form=api['familiar/transform'];
  const train=api['familiar/refine'], realms=api['kernel/realms'];
  // Match the exact ritual check, which excludes meridian placements. The
  // game uses a separate, unlocked pool of foods for bloodline training.
  const count=id=>Math.max(0,api['character/tui_do'].soTrongTui(owner,id));
  const label=id=>data.items.get(id)?.ten||id;
  const result=[];
  for(const p of owner.familiars){
    if(!p||p.buried||!['linh_thu','thu','trung'].includes(p.kind)||!data.enemies.has(p.template))continue;
    safe('kế hoạch nuôi ngự linh',()=>{
      const next=p.realm+1, max=next>(realms?.CANH_GIOI_MAX??5);
      const human=!max&&form?.needsTransform?.(p);
      const preview=owner.canhGioi>=next?owner:{...owner,canhGioi:next};
      const notes=[p.kind==='trung'?'Trùng':p.kind==='thu'?'Ngự thú':'Linh thú',
        max?'Cảnh giới tối cao':growth.isBottleneck(p)?'Đã chạm bình cảnh':'Đang trưởng thành'];
      if(!max&&owner.canhGioi<next)notes.push('Ngươi cần đạt '+(realms?.canhGioi?.(next)?.ten||'cảnh giới '+next));
      const training=safe('ước tính chi phí nâng tư chất',()=>{
        if(!train?.refineLock||train.refineLock(p,data))return;
        const need=train.refineThreshold(p,data)-train.refinePoints(p);
        if(need<=0)return;
        const have=train.treatItems(data,owner,p).reduce((sum,id)=>sum+count(id),0);
        const cost=fam.feedStone(p.realm)*need;
        return 'Nâng tư chất · '+have+'/'+need+' phần thức ăn'+(cost?' + '+cost+' linh thạch':'');
      });
      if(training)notes.push(training);
      const paths=max?[]:growth.evolveBranches(data,p);
      // A familiar with no branch still has a ritual in its current form.
      if(!max&&!paths.length)paths.push(null);
      const branches=paths.map(path=>{
        const plan=human?form.transformPlan(data,preview,p,path?.id):null;
        const need={...(plan?.materials??growth.evolveMaterials(data,preview,p,path))};
        const relics=human?(plan?.relics??form.transformRelics(data,p)):[];
        const single=relics.length===1?relics[0]:null;
        // A required core may also be the relic. It costs one extra copy.
        if(single)need[single]=(need[single]||0)+1;
        const rows=Object.entries(need).map(([id,qty])=>({
          id,name:label(id),have:count(id),need:qty,
          note:[id===single?(qty>1?'Đã tính cả 1 vật quý':'Vật quý để hóa hình'):'',
            owner.lockedItems?.includes(id)?'Đã khóa':''].filter(Boolean).join(' · ')
        }));
        if(human&&!single)rows.push({
          id:null,name:relics.map(label).join(' hoặc ')||'Không có vật quý phù hợp',
          have:relics.reduce((sum,id)=>sum+Math.max(0,count(id)-(need[id]||0)),0),
          need:1,note:'Vật quý để hóa hình · chọn một'
        });
        const stones=plan?.stone??fam.ritualStone(growth.evolvedRealm(data,preview,p,path?.id));
        if(stones>0)rows.push({id:null,name:'Linh thạch',have:owner.linhThach??0,need:stones});
        const target=path&&data.enemies.get(path.id)?.ten;
        return {key:path?.id||'self',name:target||(human?'Hóa hình':'Tiến hóa'),
          note:human&&target?'Hóa hình':'',rows};
      });
      result.push({key:p.id,name:fam.familiarName(data,p),note:notes.join(' · '),branches});
    });
  }
  return result;
}
// Each life keeps its own list. Old previews stored an array of recipe IDs.
// A null selection means every mandatory slot, even after a game update.
let qiRevision=0;
const qiWatchers=new Set(),qiListen=fn=>{qiWatchers.add(fn);return ()=>qiWatchers.delete(fn)};
const qiVersion=()=>qiRevision;
const qiBatch=n=>Number.isFinite(+n)?Math.max(1,Math.min(999,Math.trunc(+n))):1;
const qiFormula=dp=>tt.content.donPhuong.get(typeof dp==='string'?dp:dp?.id);
function formulaType(dp) {
  return ({luyen_dan:'Luyện đan',che_phu:'Chế phù',luyen_bao:'Luyện bảo',tran_phap:'Trận pháp'})[dp?.nghe];
}
const qiName=dp=>tt.content.items.get(dp.ra)?.ten||dp.ten;
function qiVariant(dp){
  const text=dp.ten?.match(/\((.+)\)\s*$/)?.[1];
  return text||'';
}
function targets(run) {
  if(!run?.nhanVat||run.ketThuc)return;
  const key=visitKey(run).replace('.visits.1.','.targets.2.');
  if(targetBook?.key===key)return targetBook;
  const entries=new Map(),routes=new Map();
  const book={key,entries,routes};
  safe('đọc danh sách theo dõi',()=>{
    const current=localStorage.getItem(key);
    const raw=JSON.parse(current??localStorage.getItem(key.replace('.targets.2.','.targets.1.'))??'[]');
    const list=Array.isArray(raw)?raw.map(id=>[id,{}]):raw.entries;
    if(Array.isArray(list))for(const row of list){
      if(!Array.isArray(row)||typeof row[0]!=='string'||!row[1])continue;
      const [id,record]=row;
      const only=Array.isArray(record.only)?record.only.filter(k=>typeof k==='string'):null;
      const picks={};
      if(record.picks)for(const [k,v] of Object.entries(record.picks)){
        if((/^side:\d+$/.test(k)||k==='catalyst')&&typeof v==='string')picks[k]=v;
      }
      entries.set(id,{batches:qiBatch(record.batches??1),only,picks});
    }
    if(Array.isArray(raw.routes))for(const row of raw.routes)if(Array.isArray(row)&&row.length===2)routes.set(...row);
  });
  return targetBook=book;
}
function qiSaveBook(book){
  if(!book||targets(tt.state().run)!==book)return;
  try{
    localStorage.setItem(book.key,JSON.stringify({entries:[...book.entries],routes:[...book.routes]}));
    book.temporary=false;
  }catch{book.temporary=true}
  cached=null;qiRevision++;
  for(const fn of [...qiWatchers])safe('làm mới danh sách theo dõi',fn);
  safe('dấu nguyên liệu luyện chế',decorateItems);
}
function qiSelection(dp,batches=1){
  const run=tt.state().run, book=targets(run),formula=qiFormula(dp);
  if(!book||!formulaType(formula))return;
  const saved=book.entries.get(formula.id);
  const entry=saved?{...saved,picks:{...saved.picks}}:{batches:qiBatch(batches),only:[],picks:{}};
  const rows=qiRecipeNeeds(run,formula,entry.batches,entry.picks);
  const on=new Set(rows.filter(row=>!entry.only||entry.only.includes(row.key)).map(r=>r.key));
  return {book,formula,entry,rows,on};
}
function qiCommit(s){
  const {book,formula,entry,on}=s;
  if(!on.size)book.entries.delete(formula.id);
  else{
    for(const k in entry.picks)if(!on.has(k))delete entry.picks[k];
    const rows=qiRecipeNeeds(tt.state().run,formula,entry.batches,entry.picks);
    entry.only=rows.every(r=>on.has(r.key))?null:[...on];
    book.entries.set(formula.id,entry);
  }
  qiSaveBook(book);
}
function qiRecipeState(dp) {
  const s=qiSelection(dp);
  if(!s?.on.size)return 'none';
  return s.rows.every(r=>s.on.has(r.key))?'all':'some';
}
function qiItemTracked(dp,id){return qiSelection(dp)?.on.has(id)??false}
function qiToggleRecipe(dp,batches=1) {
  const s=qiSelection(dp,batches);
  if(!s)return;
  if(s.on.size&&s.rows.every(r=>s.on.has(r.key)))s.on.clear();
  else s.rows.forEach(r=>s.on.add(r.key));
  qiCommit(s);
}
function qiToggleItem(dp,id,batches=1){
  const s=qiSelection(dp,batches);
  if(!s||!s.rows.some(r=>r.key===id))return;
  if(s.on.has(id))s.on.delete(id);else s.on.add(id);
  qiCommit(s);
}
function qiIsPick(dp,key,id){
  const s=qiSelection(dp);
  return !!(id&&s?.on.has(key)&&s.entry.picks[key]===id);
}
function qiTogglePick(dp,key,id,batches=1){
  const s=qiSelection(dp,batches);
  if(!s||!id||!(key==='catalyst'||/^side:\d+$/.test(key)))return;
  if(s.entry.picks[key]===id){
    delete s.entry.picks[key];
    if(key==='catalyst')s.on.delete(key);
  }else{
    const rows=qiRecipeNeeds(tt.state().run,s.formula,s.entry.batches,{...s.entry.picks,[key]:id});
    if(!rows.some(r=>r.key===key&&r.id===id))return;
    s.entry.picks[key]=id;s.on.add(key);
  }
  qiCommit(s);
}
function forCrafts(book){
  if(!book?.entries.size)return;
  const tracked=[];
  for(const [id] of book.entries){
    const s=qiSelection(id);
    if(s)tracked.push({name:qiName(s.formula),rows:s.rows.filter(r=>s.on.has(r.key)),batches:s.entry.batches});
  }
  const memo=new Map();
  return id=>{
    if(!id)return;
    if(memo.has(id))return memo.get(id);
    const lines=[];
    for(const g of tracked){
      const hits=g.rows.filter(row=>qiFits(row,id));
      if(!hits.length)continue;
      for(const named of [true,false]){
        const n=hits.reduce((sum,row)=>sum+(!!row.id===named?row.need:0),0);
        if(n)lines.push(gear+' '+g.name+' · '+(named?'':'Có thể dùng làm phụ liệu · ')+
          'Cần '+n+' cho '+g.batches+' mẻ');
      }
    }
    const detail=lines.join('\n');memo.set(id,detail);return detail;
  };
}
function qiPlan(run,book) {
  const groups=[],selected=[],available=new Set(run.nhanVat.donPhuong||[]);
  for(const [id,entry] of book.entries){
    const dp=qiFormula(id);
    if(!formulaType(dp))continue;
    const rows=qiRecipeNeeds(run,dp,entry.batches,entry.picks,entry.only);
    for(const row of rows){
      row.on=!entry.only||entry.only.includes(row.key);
      row.note=[row.key==='catalyst'?'Dẫn dược':row.slot?(row.id?'Phụ liệu đã ghim':row.bestId?'Dùng '+herbName(row.bestId):'Dùng một loại phù hợp'):'',
        row.locked?'Đã khóa':''].filter(Boolean).join(' · ');
    }
    const on=rows.filter(r=>r.on);selected.push(...on);
    const partial=on.length<rows.length;
    const meta=[qiVariant(dp),!available.has(id)?'Chưa học':'',partial?'Theo dõi '+on.length+'/'+rows.length:'',
      entry.batches+' mẻ'].filter(Boolean).join(' · ');
    if(!partial&&dp.linh_thach){
      const fee={id:null,name:'Linh thạch',need:entry.batches*dp.linh_thach,have:run.nhanVat.linhThach||0,on:true,cost:true};
      rows.push(fee);selected.push(fee);
    }
    groups.push({key:id,name:qiName(dp),note:meta,dp,rows,entry,partial});
  }
  const pets=safe('nguyên liệu cho ngự linh',()=>qiPetNeeds(run),[]);
  for(const pet of pets){
    const branch=pet.branches.find(b=>b.key===book.routes.get(pet.key))??pet.branches[0];
    const rows=branch?.rows??[];
    for(const row of rows)row.on=true;
    selected.push(...rows);
    groups.push({...pet,pet:true,branch,rows});
  }
  const totals=qiSharedNeeds(run,selected),money=selected.filter(r=>!r.id&&r.name==='Linh thạch');
  const coins={id:null,have:run.nhanVat.linhThach||0,need:money.reduce((v,r)=>v+r.need,0),count:money.length};
  coins.missing=Math.max(0,coins.need-coins.have);
  const shortages=new Map();
  for(const row of selected){
    const total=money.includes(row)?coins:totals.get(row)??{...row,count:1,missing:Math.max(0,row.need-row.have)};
    if(!row.slot&&row.id&&row.owned==null&&row.have<total.have){
      total.have=row.have;total.missing=Math.max(0,total.need-total.have);
    }
    row.total=total;
    if(row.slot&&!row.id){
      row.have=total.have;
      row.note=(total.id?'Dùng '+herbName(total.id):'Dùng một loại phù hợp')+
        (total.id&&run.nhanVat.lockedItems?.includes(total.id)?' · Đã khóa':'');
    }
    row.short=total.missing;
    if(row.short>0)shortages.set(total,total.id?herbName(total.id):row.name);
  }
  for(const g of groups){
    for(const r of g.rows)if(r.on)r.short=Math.max(r.short||0,r.total.missing);
    g.missing=g.rows.filter(r=>r.on&&r.short).length;
  }
  return {groups,pets,shortages};
}
// The map has a native mod panel. Crafting and markets sit above that panel,
// so shortcuts reuse its contents in a modal and keep the active recipe open.
function qiNode(parent,tag,cls,text){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!=null)el.textContent=text;
  parent.append(el);
  return el;
}
function qiButton(parent,text,click,cls='qi-btn'){
  const b=qiNode(parent,'button',cls,text);b.type='button';b.onclick=click;return b;
}
function qiSelect(parent,label,options,value,change,cls='qi-input'){
  const select=qiNode(parent,'select',cls);select.setAttribute('aria-label',label);
  for(const [id,name] of options)qiNode(select,'option','',name).value=id;
  select.value=value;select.onchange=()=>change(select.value);
  return select;
}
function qiCheck(parent,label,value,change){
  const l=qiNode(parent,'label','qi-check');
  const b=qiNode(l,'input');b.type='checkbox';b.checked=value;
  l.append(label);b.onchange=()=>change(b.checked);return b;
}
function qiModal(title,mount){
  if(document.querySelector('dialog.qi-popup'))return;
  const d=qiNode(document.body,'dialog','qi-popup');
  d.setAttribute('aria-label',title);
  const header=qiNode(d,'div','qi-popup-head');
  qiNode(header,'b','',title);
  const close=qiButton(header,'',()=>d.close(),'qi-close');
  close.setAttribute('aria-label','Đóng '+title);
  for(const event of ['keydown','keyup','wheel','pointerdown','click'])d.addEventListener(event,e=>e.stopPropagation());
  d.addEventListener('click',e=>{
    if(e.target!==d)return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
  });
  const host=qiNode(d,'div');
  let off;
  d.onclose=()=>{off?.();d.remove()};
  try{d.showModal();off=mount(host,d)}
  catch(err){d.remove();throw err}
}
function qiOpenTracker(seed){
  safe('lối tắt danh sách theo dõi',()=>qiModal('Theo dõi và giao hàng',root=>mountTargets(root,null,seed)));
}
const qiNorm=text=>String(text||'').toLowerCase().replace(/đ/g,'d').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function mountTargets(root,api,seed){
  let run=tt.state().run;
  const book=targets(run);
  if(!book){root.textContent='Hãy tải nhân vật để xem nguyên liệu đang theo dõi.';return}
  const panel=qiNode(root,'section','qi-targets');
  const tabs=qiNode(panel,'div','qi-modes');
  const filters=qiNode(panel,'div','qi-controls');
  const list=qiNode(panel,'div','qi-results');
  const data=tt.content,items=data.items;
  let mode=seed?'Orders':'Tracked',kind='All groups',type='All crafts',term='',learned=false,missing=false,edit=null,limit=18,shopping=false;
  let order=seed||{},jump=false;
  const recipes=[...data.donPhuong.values()].filter(dp=>formulaType(dp)&&items.has(dp.ra));
  const searchIndex=new Map(recipes.map(dp=>[dp.id,qiNorm([dp.ten,qiName(dp),...dp.chu.map(p=>herbName(p.id)),...(dp.phu||[]).map(sideName)].join(' '))]));
  const views=['Tracked','Recipes','Orders'];
  function switchTo(name){
    if(mode!==name){mode=name;edit=null;jump=true;render()}
  }
  const buttons=views.map(name=>qiButton(tabs,{Tracked:'Theo dõi',Recipes:'Bí phương',Orders:'Đơn hàng'}[name],()=>switchTo(name)));
  function browse(){
    const known=new Set(run.nhanVat.donPhuong||[]);
    const search=qiNode(filters,'input','qi-input qi-find');
    search.type='search';search.value=term;search.placeholder='Tìm bí phương hoặc nguyên liệu';
    search.setAttribute('aria-label',search.placeholder);
    const bar=qiNode(filters,'div','qi-filters');
    const options=['All crafts','Luyện đan','Chế phù','Luyện bảo','Trận pháp'];
    qiSelect(bar,'Nghề',options.map(n=>[n,n==='All crafts'?'Tất cả các nghề':n]),type,v=>{type=v;reset()});
    qiCheck(bar,'Chỉ hiện bí phương đã học',learned,v=>{learned=v;reset()});
    const count=qiNode(filters,'div','qi-stat qi-note');
    function reset(){limit=18;list.scrollTop=0;results()}
    function results(){
      const q=qiNorm(term.trim());
      const visible=recipes.filter(dp=>(type==='All crafts'||formulaType(dp)===type)&&(!learned||known.has(dp.id))&&(!q||searchIndex.get(dp.id).includes(q)))
        .sort((a,b)=>Number(known.has(b.id))-Number(known.has(a.id))||items.get(a.ra).pham_cap-items.get(b.ra).pham_cap||qiName(a).localeCompare(qiName(b),'vi-VN'));
      count.textContent=visible.length+' bí phương · Trong túi / cần cho 1 mẻ';
      const scroll=list.scrollTop;list.replaceChildren();
      for(const dp of visible.slice(0,limit)){
        const state=qiRecipeState(dp),title=qiName(dp);
        const b=qiButton(list,'',()=>qiToggleRecipe(dp),'qi-recipe');
        b.dataset.recipe=dp.id;b.setAttribute('aria-pressed',state==='some'?'mixed':String(state==='all'));
        const top=qiNode(b,'span','qi-ghead');
        qiNode(top,'span','qi-output',title);
        qiNode(top,'span','qi-action',state==='all'?'✓ Bỏ theo dõi':state==='some'?'Theo dõi tất cả':'+ Theo dõi');
        qiNode(b,'span','qi-meta',[formulaType(dp),craftGrades[items.get(dp.ra).pham_cap],known.has(dp.id)?'Đã học':'Chưa học',qiVariant(dp)].filter(Boolean).join(' · '));
        const text=qiRecipeNeeds(run,dp).map(r=>r.name+' '+r.have+'/'+r.need);
        if(dp.linh_thach)text.push(dp.linh_thach+' linh thạch');
        qiNode(b,'span','qi-parts',text.join(' · '));
      }
      if(!visible.length)qiNode(list,'p','qi-empty','Không tìm thấy. Thử nguyên liệu hoặc nghề khác.');
      if(visible.length>limit)qiButton(list,'Xem thêm',()=>{limit+=18;results()});
      list.scrollTop=scroll;
    }
    search.oninput=()=>{term=search.value;reset()};
    results();
  }
  function drawGroup(g,elsewhere){
    const editing=edit===g.key, box=qiNode(list,'section','qi-group'+(g.pet?' qi-pet':''));
    box.dataset.group=g.key;
    const head=qiNode(box,'div','qi-ghead');
    qiNode(head,'strong','qi-headtext',g.name);
    if(!g.pet)qiButton(head,editing?'Xong':'Sửa',()=>{edit=editing?null:g.key;render()},'qi-link qi-x').setAttribute('aria-label',(editing?'Sửa xong ':'Sửa ')+g.name);
    if(g.note)qiNode(box,'span','qi-meta',g.note);
    if(g.pet&&g.branch){
      if(g.branches.length>1){
        qiSelect(box,'Hướng tiến hóa của '+g.name,g.branches.map(b=>[b.key,'→ '+b.name]),g.branch.key,key=>{
          book.routes.set(g.key,key);qiSaveBook(book)
        },'qi-route');
      }else qiNode(box,'div','qi-meta qi-ok','→ '+[g.branch.name,g.branch.note].filter(Boolean).join(' · '));
    }
    if(editing&&!g.pet){
      const bar=qiNode(box,'div','qi-editor');
      const change=n=>{g.entry.batches=qiBatch(n);qiSaveBook(book)};
      qiNode(bar,'span','','Số mẻ');
      qiButton(bar,'−',()=>change(g.entry.batches-1)).disabled=g.entry.batches<=1;
      const field=qiNode(bar,'input','qi-input');field.value=g.entry.batches;field.inputMode='numeric';field.setAttribute('aria-label','Số mẻ của '+g.name);
      field.onchange=()=>{if(/^\d+$/.test(field.value)&&Number(field.value)!==g.entry.batches)change(field.value);else field.value=g.entry.batches};
      field.onkeydown=e=>{if(e.key==='Enter')field.blur()};
      qiButton(bar,'+',()=>change(g.entry.batches+1)).disabled=g.entry.batches>=999;
    }
    const body=qiNode(box,'div');
    for(const row of g.rows){
      if(!editing&&(!row.on||missing&&!row.short))continue;
      const unit=qiNode(body,'div','qi-unit');
      const line=qiNode(unit,'div','qi-ghead');
      if(editing&&!row.cost&&!g.pet)qiCheck(line,row.name,row.on,()=>qiToggleItem(g.dp,row.key));
      else qiNode(line,'span','',row.name);
      const amount=qiNode(line,'span','qi-amount'+(row.on?(row.short?' qi-short':' qi-ok'):' qi-meta'),row.have.toLocaleString('vi-VN')+' / '+row.need.toLocaleString('vi-VN'));
      if(row.on){
        const both=row.total?.count>1;
        const needed=both?'Dùng chung · '+row.total.have.toLocaleString('vi-VN')+' / '+row.total.need.toLocaleString('vi-VN'):'';
        const deficit=row.short?'Thiếu '+row.short.toLocaleString('vi-VN'):'';
        if(!row.short)amount.prepend('✓ ');
        const status=[needed,deficit].filter(Boolean).join(' · ');
        if(status)qiNode(unit,'div','qi-stat '+(row.short?'qi-short':'qi-ok'),status);
      }
      if(row.note)qiNode(unit,'div','qi-pick-info',row.note);
      if(row.id&&row.on&&row.short&&elsewhere.has(row.id))qiNode(unit,'div','qi-pick-info qi-ok',elsewhere.get(row.id).join(' · '));
      if(editing&&row.slot&&row.id)qiButton(unit,'Dùng bất kỳ loại nào phù hợp',()=>qiTogglePick(g.dp,row.key,row.id),'qi-link');
    }
    if(editing&&!g.pet){
      const actions=qiNode(box,'div','qi-batch-actions');
      if(g.partial)qiButton(actions,'Theo dõi tất cả',()=>qiToggleRecipe(g.dp));
      qiButton(actions,'Bỏ theo dõi bí phương',()=>{book.entries.delete(g.dp.id);edit=null;qiSaveBook(book)},'qi-btn qi-remove');
    }
  }
  function overview(){
    const {groups,pets,shortages}=qiPlan(run,book);
    const recipeCount=groups.length-pets.length;
    const bar=qiNode(filters,'div','qi-filters');
    qiSelect(bar,'Xem nhóm',[['All groups','Tất cả các nhóm'],['Recipes','Bí phương ('+recipeCount+')'],['Familiars','Ngự linh ('+pets.length+')']],kind,v=>{kind=v;edit=null;jump=true;render()});
    qiCheck(bar,'Chỉ hiện món thiếu',missing,v=>{missing=v;edit=null;jump=true;render()});
    const line=qiNode(filters,'div','qi-stat qi-note');
    qiNode(line,'span','',recipeCount+' bí phương · '+pets.length+' ngự linh');
    qiNode(line,'b','','Trong túi / cần');
    const elsewhere=safe('số lượng trong kho',()=>qiOtherStock(run),new Map());
    if(shortages.size){
      const details=qiNode(list,'details','qi-shopping');details.open=shopping;
      qiNode(details,'summary','','Cần mua · Thiếu '+shortages.size+' loại');
      details.ontoggle=()=>{if(details.isConnected)shopping=details.open};
      qiNode(details,'div','qi-note','Tổng số còn thiếu của mọi nhóm. Chỉ tính đồ trong túi, chưa tính đồ trong kho và hàng đang giao.');
      for(const [v,name] of shortages){
        const el=qiNode(details,'div','qi-tot');
        const left=qiNode(el,'div');
        qiNode(left,'b','',name+' ×'+v.missing.toLocaleString('vi-VN'));
        if(elsewhere.has(v.id))qiNode(left,'div','qi-pick-info qi-ok',elsewhere.get(v.id).join(' · '));
      }
    }
    const shown=groups.filter(g=>(kind==='All groups'||(kind==='Familiars')===!!g.pet)&&(!missing||g.missing||edit===g.key));
    let label;
    for(const g of shown){
      const section=g.pet?'Ngự linh':'Bí phương';
      if(section!==label){label=section;qiNode(list,'div','qi-subhead',section)}
      drawGroup(g,elsewhere);
    }
    if(!shown.length&&missing&&groups.length)qiNode(list,'p','qi-empty','Các nhóm đang xem không thiếu gì.');
    if(!recipeCount&&kind!=='Familiars'){
      qiNode(list,'div','qi-note','Trong mục Luyện chế, chọn theo dõi cả bí phương hoặc chạm vào từng nguyên liệu. Cũng có thể lên kế hoạch trước tại đây.');
      qiButton(list,'Xem bí phương',()=>switchTo('Recipes'));
    }
    if(!pets.length&&kind==='Familiars')qiNode(list,'div','qi-note','Linh thú, ngự thú và trùng của ngươi sẽ tự hiện ở đây.');
    if(groups.length)qiNode(list,'div','qi-note','Chỉ tính nguyên liệu đang theo dõi. Hãy kiểm tra riêng yêu cầu về trang bị và cảnh giới.');
    if(book.temporary)qiNode(list,'div','qi-short','Không thể lưu trên thiết bị. Thay đổi chỉ có hiệu lực trong phiên này.');
  }
  function render(){
    if(targets(tt.state().run)!==book){panel.textContent='Mở lại danh sách theo dõi cho nhân vật mới.';return}
    const pos=jump?0:list.scrollTop;jump=false;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(views[i]===mode)));
    filters.replaceChildren();list.replaceChildren();
    if(mode==='Recipes')browse();
    else if(mode==='Orders')qiOrderForm(list,order,render);
    else overview();
    list.scrollTop=pos;
  }
  for(const name of ['keydown','keyup'])panel.addEventListener(name,e=>{if(e.key!=='Escape')e.stopPropagation()});
  render();
  const stop=qiListen(render);
  const off=tt.subscribe(()=>{
    if(!panel.isConnected||tt.state().run===run)return;
    run=tt.state().run;
    safe('cập nhật danh sách theo dõi',render);
  });
  return ()=>{stop();off?.();panel.remove()};
}
// Keep the game's recipe selection, previews and source hints. Use the real
// formula and item keys, including when two recipes craft the same item.
function setupTrackingUI(handle) {
  const R=tt.React,h=R.createElement,clone=R.cloneElement;
  const page='hud/screens/ManLuyenChe',main='hud/screens/craft/MainIngredients';
  const files=handle.patchable('hud/');
  const has=(file,name)=>files.some(f=>f.path===file&&f.names?.includes(name));
  if(!has(page,'KhungLuyenChe'))return;
  const ui=tt.src,Card=ui['hud/ui/ItemCard']?.ItemCard,useTip=ui['hud/ui/Tip']?.useTip;
  const useTracking=()=>R.useSyncExternalStore(qiListen,qiVersion,qiVersion);
  const btn=(name,caption,onClick,pressed,attrs={})=>h('button',{
    type:'button',className:'qi-watch '+name,onClick,'aria-pressed':pressed,...attrs
  },caption);
  function Controls({dp,batches}) {
    useTracking();
    return safe('nút theo dõi bí phương',()=>{
      const state=qiRecipeState(dp),all=state==='all',some=state==='some';
      return h('div',{className:'qi-tracking-bar'},
        btn('qi-track-recipe',all?'✓ Bỏ theo dõi bí phương':some?'Theo dõi tất cả':'+ Theo dõi bí phương',
          ()=>qiToggleRecipe(dp,batches),all),
        some&&h('small',{},'Một phần'),
        btn('qi-tracker-open','Danh sách',()=>qiOpenTracker()));
    });
  }
  function Pin({dp,batches,slot,id}) {
    useTracking();
    return safe('chọn nguyên liệu',()=>{
      const selected=qiIsPick(dp,slot,id),label=tt.content.items.get(id)?.ten||id;
      return btn('qi-track-pick',selected?'Bỏ ghim':'Ghim',()=>qiTogglePick(dp,slot,id,batches),selected,
        {'aria-label':(selected?'Bỏ ghim ':'Ghim ')+label+' cho bí phương này'});
    });
  }
  // A native hover tip dismisses itself before a touch can reach a control.
  // Render the same item card inline on tap and keep the native long press.
  function Ingredients({dp,batches,rows,source}) {
    const [open,setOpen]=R.useState(null),ref=R.useRef(null);
    const tip=useTip?.();
    useTracking();
    R.useLayoutEffect(()=>{
      if(!open||!ref.current)return;
      const hasBrew=safe('vị trí thẻ ủ rượu và sao trà',()=>qiBrewHints(open).length>0,false);
      ref.current.scrollIntoView?.({block:hasBrew?'start':'nearest',inline:'nearest'});
    },[open]);
    return safe('nguyên liệu của bí phương',()=>{
      const choices=rows.map(row=>{
        const id=row?.key,it=id&&tt.content.items.get(id);
        if(!it||!dp.chu.some(c=>c.id===id))return row;
        const active=id===open;
        const toggle=e=>{
          tip?.hide?.();
          row.props.onClick?.(e);
          setOpen(active?null:id);
        };
        return clone(row,{
          className:row.props.className+' qi-ingredient'+(active?' qi-selected':''),
          'aria-expanded':active,'data-qi-material':id,onClick:toggle,
          ...(row.type==='span'?{role:'button',tabIndex:0,onKeyDown:e=>{
            if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle(e)}
          }}:{})
        });
      });
      const item=open&&tt.content.items.get(open),part=dp.chu.find(c=>c.id===open);
      let card=null;
      if(item&&part){
        const tracked=qiItemTracked(dp,open);
        const count=qiCraftAvailable(open),need=(part.so||1)*batches;
        const close=e=>{rows.find(r=>r?.key===open)?.props?.onClick?.(e);setOpen(null)};
        card=h('div',{className:'qi-ingredient-card',role:'group','aria-label':item.ten},
          h('div',{className:'qi-ingredient-actions',ref},
            btn('qi-track-item',tracked?'✓ Bỏ theo dõi nguyên liệu':'+ Theo dõi nguyên liệu',
              ()=>qiToggleItem(dp,open,batches),tracked),
            h('span',{className:count<need?'chu-do':'',title:'Hiện có / cần'},count+' / '+need),
            btn('qi-ingredient-close','×',close,undefined,{'aria-label':'Đóng chi tiết nguyên liệu'})),
          Card?h(Card,{it:item}):h('b',{},item.ten));
      }
      return h(R.Fragment,{},choices,card,source);
    },h(R.Fragment,{},rows,source));
  }
  if(has(main,'MainIngredients'))handle.patch(main,'MainIngredients',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!props.qiBatches)return tree;
    return safe('danh sách nguyên liệu',()=>{
      const [rows,source]=tree.props.children;
      if(!Array.isArray(rows))return tree;
      return h(Ingredients,{key:props.recipe.id,dp:props.recipe,batches:props.qiBatches,rows,source});
    },tree);
  });
  if(has(page,'PhuLieuRow'))handle.patch(page,'PhuLieuRow',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!props.qiPin||!props.value)return tree;
    return safe('chọn phụ liệu',()=>{
      const [dt,dd]=tree.props.children;
      return clone(tree,{},dt,clone(dd,{},dd.props.children,h(Pin,{...props.qiPin,id:props.value})));
    },tree);
  });
  // Find and replace just the material list. Preserve native fragment and
  // array structure, keys and refs on sibling tabs, controls and footers.
  const cls=(el,name)=>el?.props?.className?.split?.(' ').includes(name);
  function scan(el,visit) {
    if(Array.isArray(el))return el.forEach(c=>scan(c,visit));
    if(R.isValidElement(el)&&!visit(el))scan(el.props.children,visit);
  }
  function swap(el,target,updated) {
    if(el===target)return updated;
    if(Array.isArray(el)){
      const rows=el.map(c=>swap(c,target,updated));
      return rows.some((r,i)=>r!==el[i])?rows:el;
    }
    if(!R.isValidElement(el))return el;
    const children=swap(el.props.children,target,updated);
    return children===el.props.children?el:clone(el,{children});
  }
  handle.patch(page,'KhungLuyenChe',original=>function(){
    const tree=original.apply(this,arguments);
    if(!tree||!live)return tree;
    return safe('theo dõi trong mục Luyện chế',()=>{
      let id,detail,batches=1;
      scan(tree,el=>{
        if(cls(el,'lc-ds')){
          scan(el,c=>{if(c.type==='li'&&cls(c.props.children,'dang-mo'))id=c.key});
          return true;
        }
        if(cls(el,'lc-chon')){detail=el;return true}
        if(cls(el,'lc-so-me'))batches=el.props.children?.[1]?.props?.value||1;
      });
      if(!detail||!Array.isArray(detail.props.children))return tree;
      const list=detail.props.children.find(el=>cls(el,'lc-lieu')),parts=list?.props.children;
      if(!Array.isArray(parts))return tree;
      const dd=parts[1],first=dd?.props?.children;
      const dp=first?.props?.recipe??tt.content.donPhuong.get(id);
      if(!dp?.id||!Array.isArray(dp.chu)||dd?.type!=='dd')return tree;
      const next=parts.slice();
      if(Array.isArray(first))next[1]=clone(dd,{},h(Ingredients,{key:dp.id,dp,batches,rows:first}));
      else if(first?.props?.recipe)next[1]=clone(dd,{},clone(first,{qiBatches:batches}));
      if(Array.isArray(parts[2]))next[2]=parts[2].map((el,i)=>el?.props?.value?
        clone(el,{qiPin:{dp,batches,slot:'side:'+i}}):el);
      const catalyst=parts[4]?.props?.children;
      if(parts[4]?.type==='dd'&&catalyst?.props?.value)
        next[4]=clone(parts[4],{},catalyst,h(Pin,{dp,batches,slot:'catalyst',id:catalyst.props.value}));
      const updated=clone(list,{children:next});
      const controls=h(Controls,{key:'qi-track-'+dp.id,dp,batches});
      const realm=qiPillBanner(tt.content.items.get(dp.ra));
      const children=detail.props.children.flatMap(el=>el===list?[controls,updated]:[el]);
      if(realm)children.unshift(realm);
      return swap(tree,detail,clone(detail,{children}));
    },tree);
  });
}
// Gameplay is opt-in on this device. The paid parcels themselves belong to
// the character save. Loading a backup also rolls back its charges and mail.
const qiDeliveryFlag=ID+'.delivery.1';
let qiCourier=false;
const qiDeliveryReady=()=>qiCourier;
const qiPackets=run=>run?.modData?.[ID]?.parcels??[];
const qiMaxOrders=()=>tt.core['encounter/shop/order'].MAX_ORDERS??3;
const qiDestLabel=(ctx,slot)=>ctx.world.info(slot)?.ten||slot;
function qiDestinations(ctx){
  const {run}=ctx,L=tt.core.index,tm=run.tongMon,targets=[];
  if(tm?.slot&&tm.slot===run.flags.mon_phai&&ctx.world.slotById.has(tm.slot)){
    const slot=tm.slot, capacity=L.sectStorageCapacity(tm.capBac);
    if(capacity>0)targets.push({
      key:JSON.stringify(['sect',slot,tm.namVao]),slot,type:'Quiet Room',name:'Tĩnh thất tông môn · '+qiDestLabel(ctx,slot),
      stock:tm.storage||{},room:id=>L.storageHasRoom(tm.storage||{},capacity,id),
      put(id,n){tm.storage??={};tm.storage[id]=(tm.storage[id]||0)+n}
    });
  }
  for(const slot of new Set(L.dongPhuCua(ctx))){
    const dp=L.dongPhuTai(ctx,slot);
    if(!clanEstate(ctx,slot,dp,L))continue;
    targets.push({key:JSON.stringify(['manor',slot,dp.namLap]),slot,type:'Mansion stash',name:'Kho phủ đệ · '+qiDestLabel(ctx,slot),
      stock:dp.kho,room:id=>L.khoConCho(dp,id),put(id,n){dp.kho[id]=(dp.kho[id]||0)+n}});
  }
  return targets;
}
function qiOtherStock(run){
  const map=new Map();
  function add(id,text){if(!map.has(id))map.set(id,[]);map.get(id).push(text)}
  read(ctx=>{
    for(const dest of qiDestinations(ctx)){
      for(const [id,n] of Object.entries(dest.stock))if(n>0)add(id,(dest.type==='Quiet Room'?'Tĩnh thất':'Kho phủ đệ')+' ×'+n);
    }
  });
  for(const p of qiPackets(run))add(p.itemId,(p.held?'Chờ chỗ trống':'Đã đặt')+' ×'+p.qty);
  return map;
}
function qiReceipt(ctx,text,slot){
  tt.core.index.log(ctx,'Giao hàng · '+text,'system',undefined,{group:'nha',slot});
}
// Record the outcome with the delivery itself. The Journal rolls over, and
// time can pass several times before the world map is visible again.
const qiHistoryLimit=20,qiPlaceVI=to=>String(to??'').replace(/^Sect Quiet Room · /,'Tĩnh thất tông môn · ').replace(/^Mansion stash · /,'Kho phủ đệ · ');
function qiHistory(run){
  const rows=run?.modData?.[ID]?.receipts;
  return Array.isArray(rows)?rows:[];
}
function qiClosed(run,p,outcome){
  const {key,itemId,qty,total,from,to}=p;
  const receipt={key,itemId,qty,total,from,to,outcome,at:run.nam};
  return [receipt,...qiHistory(run)].slice(0,qiHistoryLimit);
}
// Acknowledgements belong to this device and character. Reading an alert
// never calls a game action, advances time, or clears native notifications.
let qiReadBook;
const qiNoticeId=p=>JSON.stringify([p.key,p.outcome||'held',p.at??p.due,p.itemId,p.qty,p.total,p.to]);
function qiReadState(run){
  const key=visitKey(run).replace('.visits.1.','.deliveryRead.1.');
  if(qiReadBook?.key!==key){
    const ids=safe('load delivery notices',()=>JSON.parse(localStorage.getItem(key)));
    qiReadBook={key,ids:new Set(Array.isArray(ids)?ids:[])};
  }
  return qiReadBook;
}
function qiUpdates(run){
  // A parcel that has left the hold queue must never prompt for space.
  const held=qiPackets(run).filter(p=>p.held);
  const rows=qiHistory(run).concat(held);
  if(!rows.length)return [];
  const book=qiReadState(run);
  return rows.filter(p=>!book.ids.has(qiNoticeId(p)));
}
function qiAcknowledge(book,rows){
  const run=tt.state().run;
  if(!run||book!==qiReadState(run))return;
  for(const p of rows)book.ids.add(qiNoticeId(p));
  const current=qiHistory(run).concat(qiPackets(run).filter(p=>p.held));
  book.ids=new Set(current.map(qiNoticeId).filter(k=>book.ids.has(k)));
  safe('save delivery notices',()=>localStorage.setItem(book.key,JSON.stringify([...book.ids])));
  updateDeliveryNotice();
}
function qiNoticeText(p){
  const item=herbName(p.itemId)+' ×'+p.qty;
  if(!p.outcome)return {kind:'hold',title:'Tạm hoãn giao hàng',item,detail:'Kho đã đầy · '+qiPlaceVI(p.to)};
  if(p.outcome==='delivered')return {kind:'success',title:'Đã giao hàng',item,detail:qiPlaceVI(p.to)};
  const reason={unavailable:'Cửa hàng không tìm được món này.',lost:'Không còn nơi nhận hàng.',
    cancelled:'Ngươi đã hủy đơn đang chờ chỗ trống.',missing:'Món này không còn nữa.'};
  return {kind:'refund',title:'Đã hoàn '+Number(p.total).toLocaleString('vi-VN')+' linh thạch',
    item,detail:reason[p.outcome]||'Đã hủy giao hàng.'};
}
function updateDeliveryNotice(){
  const card=document.querySelector(trialCard);
  if(!card)return;
  const run=tt.state().run;
  const alerts=run&&!run.ketThuc?qiUpdates(run):[];
  const old=card.querySelector(':scope > .qi-mail');
  if(!alerts.length){old?.remove();return}
  const current=alerts[0],book=qiReadState(run);
  const id=JSON.stringify([book.key,qiNoticeId(current),alerts.length]);
  if(old?.dataset.qiMail===id)return;
  const {kind,title,item,detail}=qiNoticeText(current);
  const row=document.createElement('section');
  row.className='qi-mail qi-mail-'+kind;
  row.dataset.qiMail=id;
  row.setAttribute('aria-label','Thông báo giao hàng');
  const open=qiButton(row,'',()=>qiOpenTracker({}),'qi-mail-open');
  const label=qiNode(open,'span','qi-mail-label');
  qiNode(label,'strong','',title);
  qiNode(label,'span','qi-mail-link',alerts.length>1?'Đơn hàng ('+alerts.length+') ›':'Đơn hàng ›');
  const message=qiNode(open,'span','qi-mail-text');
  message.setAttribute('role','status');
  message.setAttribute('aria-atomic','true');
  qiNode(message,'b','',item);
  qiNode(message,'span','',detail);
  open.setAttribute('aria-label',title+'. '+item+'. '+detail+' Mở mục Đơn hàng.');
  const dismiss=qiButton(row,'×',()=>qiAcknowledge(book,[current]),'qi-mail-close');
  dismiss.setAttribute('aria-label','Đóng thông báo giao hàng');
  for(const name of ['pointerdown','click','keydown','keyup'])row.addEventListener(name,e=>e.stopPropagation());
  if(old)old.replaceWith(row);else card.append(row);
}
function qiDeliveryHistory(root,run,render){
  const rows=qiHistory(run),unread=qiUpdates(run);
  if(!rows.length&&!unread.length)return;
  const book=qiReadState(run);
  const line=qiNode(root,'div','qio-line qi-history-title');
  qiNode(line,'b','qi-subhead',rows.length?'Lịch sử giao hàng':'Thông báo giao hàng');
  if(unread.length)qiButton(line,'Đánh dấu tất cả là đã đọc',()=>{qiAcknowledge(book,unread);render()});
  for(const p of rows){
    const {kind,title,item,detail}=qiNoticeText(p);
    const group=qiNode(root,'div','qi-group qio-group qi-history qi-mail-'+kind);
    const head=qiNode(group,'div','qio-line');
    qiNode(head,'strong','',title);
    qiNode(head,'span','qi-meta',(book.ids.has(qiNoticeId(p))?'':'Mới · ')+'Năm '+Math.floor(p.at));
    qiNode(group,'b','',item);
    if(kind==='refund')qiNode(group,'div','',detail);
    qiNode(group,'span','qi-meta',p.from+' → '+qiPlaceVI(p.to));
  }
}
// Game time advances in years rounded to six decimals.
const qiArrived=(run,p)=>p.due<=run.nam+1e-6;
function qiSettle(ctx){
  const run=ctx.run,letters=qiPackets(run);
  if(!letters.length||!letters.some(p=>qiArrived(run,p)))return;
  const destinations=qiDestinations(ctx);
  // Remove each parcel in the same save transaction as delivery/refund.
  // A held parcel retains its original outcome and never rolls again.
  for(let i=0;i<letters.length;){
    const p=letters[i];
    if(!qiArrived(run,p)){i++;continue}
    const d=destinations.find(a=>a.key===p.destination);
    const label=herbName(p.itemId)+' ×'+p.qty;
    if(!p.found||!ctx.content.items.has(p.itemId)||!d){
      run.nhanVat.linhThach+=p.total;
      letters.splice(i,1);
      run.modData[ID].receipts=qiClosed(run,p,!d?'lost':!p.found?'unavailable':'missing');
      qiReceipt(ctx,label+' · '+(!d?'Không còn nơi nhận':'Không có hàng')+'. Đã hoàn '+p.total+' linh thạch.',p.slot);
    }else if(!d.room(p.itemId)){
      i++;
      if(!p.held){
        p.held=true;
        qiReceipt(ctx,label+' đang chờ chỗ trống tại '+d.name+'. Dọn trống một ô trong kho hoặc yêu cầu hoàn tiền ở mục Đơn hàng.',d.slot);
      }
    }else{
      d.put(p.itemId,p.qty);
      letters.splice(i,1);
      run.modData[ID].receipts=qiClosed(run,p,'delivered');
      qiReceipt(ctx,label+' đã đến '+d.name+'.',d.slot);
    }
  }
}
function qiSetupAvailable(){
  const L=tt.core.index;
  return typeof tt.game?.modAction==='function'&&typeof L.sectStorageCapacity==='function'&&
    typeof L.storageHasRoom==='function'&&typeof L.orderFound==='function'&&
    typeof tt.core['encounter/shop/orderActions']?.shopOrderOptions==='function';
}
async function qiSetDelivery(on){
  if(!on&&qiPackets(tt.state().run).length)return 'Hãy xử lý hết các đơn đang chờ trước.';
  if(on&&!qiSetupAvailable())return 'Phiên bản này chưa hỗ trợ giao hàng.';
  try{
    if(localStorage.getItem('tu-tien:mods.booting'))return 'Hãy chờ trò chơi khởi động xong rồi thử lại.';
    if(await tt.game.saveAllNow()!==true)return 'Chưa thể xác nhận đã lưu trò chơi. Hãy lưu rồi thử lại.';
    if(on)localStorage.setItem(qiDeliveryFlag,'1');else localStorage.removeItem(qiDeliveryFlag);
    window.location.reload();
  }catch{return 'Không lưu được thiết lập này. Chưa trừ linh thạch.'}
}
const qiPending=(run)=>qiPackets(run).map(p=>({key:p.key,name:herbName(p.itemId),qty:p.qty,total:p.total,
  shop:p.from,destination:qiPlaceVI(p.to),remaining:Math.max(0,p.due-run.nam),held:!!p.held}));
const qiUsed=run=>qiPackets(run).length+(run.orders?.length||0);
const qiBlock=run=>!run?.nhanVat||run.ketThuc?'Hãy mở bản lưu có nhân vật còn sống.':
  run.tran?'Hãy kết thúc trận đấu trước khi đặt hàng.':
  qiUsed(run)>=qiMaxOrders()?'Đã đủ số đơn tối đa, kể cả đơn nhận tại cửa hàng.':'';
function qiDuplicate(run,shop,id){
  return [ ...(run.orders||[]), ...qiPackets(run)].some(o=>o.slot===shop.slot&&o.encId===shop.encId&&o.itemId===id);
}
function qiAtCounter(ctx,q) {
  const {active,viTri}=ctx.run;
  return !!active&&viTri===q.slot&&active.id===q.encId&&active.slot===viTri&&
    ctx.content.encounters.get(active.id)?.kind==='cua_hang'&&tt.core.index.isShopEncounter(ctx.content,ctx.run);
}
function qiLocalOrder(ctx,q){
  if(!qiAtCounter(ctx,q))return;
  const L=tt.core.index;
  return L.withChoiceMemo(()=>L.shopOrderOptions(ctx)).find(o=>o.itemId===q.itemId);
}
function qiReject(message){return {ok:false,message}}
function qiPurchase(ctx,q,data){
  const {run}=ctx,L=tt.core.index;
  const reason=qiBlock(run);
  if(reason)return qiReject(reason);
  const stale=()=>qiReject('Báo giá đã thay đổi. Hãy kiểm tra lại đơn hàng.');
  if(!qiAtCounter(ctx,q))return qiReject('Hãy trở lại cửa hàng để thanh toán.');
  const d=qiDestinations(ctx).find(x=>x.key===q.destination);
  if(!d||q.now!==run.nam||!Number.isSafeInteger(q.qty)||q.qty<1||!Number.isSafeInteger(q.total)||q.total<=0||
     !Number.isFinite(q.wait)||q.wait<=0||run.nhanVat.linhThach<q.total)return stale();
  const old=data.data()||{},serial=(old.serial||0)+1;
  let itemId=q.itemId,qty=q.qty,found=true,from;
  if(q.stock){
    if(q.wait!==1/12||!Number.isInteger(q.offerIndex))return stale();
    const buy=qiBuyStock(ctx,q);
    if(buy.error)return qiReject(buy.error);
    itemId=buy.id;qty=buy.units;
    if(!ctx.content.items.has(itemId)||!Number.isSafeInteger(qty)||qty<=0)throw Error('Kết quả mua hàng không hợp lệ');
    from=ctx.content.encounters.get(q.encId).ten;
  }else{
    if(qiDuplicate(run,q,q.itemId))return stale();
    const o=qiLocalOrder(ctx,q);
    if(!o?.offered||o.price*q.qty!==q.total||o.maxQty<q.qty||o.wait!==q.wait)return stale();
    found=L.orderFound(ctx,ctx.content.items.get(itemId),q.encId,q.slot);
    from=ctx.content.encounters.get(q.encId).ten;
    run.nhanVat.linhThach-=q.total;
  }
  const parcel={key:String(serial),slot:q.slot,encId:q.encId,from,itemId,qty,total:q.total,found,
    destination:d.key,to:d.name,due:Math.round((run.nam+q.wait)*1e6)/1e6};
  data.setData({...old,serial,parcels:[...qiPackets(run),parcel]});
  const message='Đã trả '+q.total+' linh thạch để mua '+herbName(itemId)+' ×'+qty+' → '+d.name+' · '+duration(q.wait)+'.';
  qiReceipt(ctx,message,d.slot);
  return {ok:true,message};
}
function qiCancelHeld(ctx,key,data){
  const run=ctx.run,p=qiPackets(run).find(p=>p.key===key&&p.held);
  if(!p||!qiArrived(run,p))return qiReject('Đơn này không còn chờ chỗ trống.');
  data.setData({...data.data(),parcels:qiPackets(run).filter(x=>x.key!==key),receipts:qiClosed(run,p,'cancelled')});
  run.nhanVat.linhThach+=p.total;
  const message='Đã hoàn '+p.total+' linh thạch cho '+herbName(p.itemId)+' ×'+p.qty+'.';
  qiReceipt(ctx,message,p.slot);return {ok:true,message};
}
let qiResult;
function qiTransact(payload){
  if(!qiCourier)return qiReject('Hãy bật giao hàng trước.');
  const now=tt.state().run,prior=now?.modData?.[ID]?.serial;
  qiResult=undefined;
  safe('delivery action',()=>tt.game.modAction(ID,'prepay',payload));
  const after=tt.state().run;
  const applied=payload.refund?!qiPackets(after).some(p=>p.key===payload.refund):
    (after?.modData?.[ID]?.serial??0)===(prior??0)+1;
  if(qiResult&&(!qiResult.ok||applied))return qiResult;
  return qiReject('Chưa thể xác nhận giao dịch. Hãy kiểm tra mục Đơn hàng và số linh thạch còn lại.');
}
const qiCheckout=q=>qiTransact(q),qiRefund=key=>qiTransact({refund:key});
function setupDelivery(handle){
  if(safe('delivery preference',()=>localStorage.getItem(qiDeliveryFlag))!=='1')return;
  const hook='core/kernel/modHooks';
  if(!handle.patchable('core/').some(f=>f.path===hook&&f.names.includes('emitModEvent')))return;
  handle.addAction('prepay',(ctx,payload,data)=>{
    if(!live||!qiCourier||ctx.readOnly||!payload||ctx.run?.ketThuc)return 'khong_tick';
    qiResult=payload.refund?qiCancelHeld(ctx,payload.refund,data):qiPurchase(ctx,payload,data);
    return 'khong_tick';
  });
  handle.patch(hook,'emitModEvent',original=>function(ctx,event,data){
    const result=original.apply(this,arguments);
    if(live&&event==='timePass'&&data?.years>0&&!ctx.readOnly&&!ctx.run?.ketThuc&&qiPackets(ctx.run).length)
      safe('arrival',()=>qiSettle(ctx));
    return result;
  });
  qiCourier=true;
  handle.log?.('Đã bật giao hàng trả trước');
}
// Only show existing parcels here. Purchases and prepayment require a visit
// to an eligible shop. A held parcel can be refunded from this panel.
function qiOrderForm(parent,state,render){
  const run=tt.state().run;
  const pending=qiPending(run),enabled=qiDeliveryReady(),supported=qiSetupAvailable();
  const add=(p,tag,cls,text)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!==undefined)el.textContent=text;
    p.append(el);return el;
  };
  function button(p,text,cls,fn){
    const b=add(p,'button','qi-btn '+cls,text);
    b.type='button';b.onclick=fn;return b;
  }
  const note=(p,text)=>add(p,'div','qi-meta',text);
  const cost=n=>Number(n).toLocaleString('vi-VN')+' linh thạch';
  const root=add(parent,'section','qi-delivery');
  let busy=false;
  const title=add(root,'div','qio-line');
  add(title,'b','qi-subhead','Giao hàng trả trước');
  add(title,'span','qi-amount qi-ok',cost(run.nhanVat.linhThach));
  const status=add(root,'div','qio-status');
  status.setAttribute('role','status');
  function notice(text,error=false){
    status.textContent=text;
    status.className='qio-status '+(error?'qi-short':'qi-ok');
    if(text)queueMicrotask(()=>{if(status.isConnected)status.scrollIntoView?.({block:'nearest'})});
  }
  if(state.orderNotice){notice(state.orderNotice);delete state.orderNotice}
  async function toggle(b){
    if(busy||!root.isConnected)return;
    busy=true;b.disabled=true;
    try{
      const error=await qiSetDelivery(!enabled);
      if(error)notice(error,true);else return;
    }catch{notice('Không đổi được thiết lập giao hàng. Hãy kiểm tra bản lưu rồi thử lại.',true)}
    busy=false;b.disabled=false;
  }
  if(enabled||pending.length){
    const line=add(root,'div','qio-line');
    add(line,'strong','',pending.length?'Đang chờ · '+pending.length:'Không có đơn đang chờ');
    if(supported)add(line,'span','qi-meta','Số đơn '+qiUsed(run)+' / '+qiMaxOrders());
    if(run.orders?.length)note(root,'Đơn nhận tại cửa hàng cũng tính vào giới hạn này.');
  }
  for(const p of pending){
    const row=add(root,'div','qi-group qio-group');
    add(row,'strong','qi-headtext',p.name+' ×'+p.qty);
    note(row,p.shop+' → '+p.destination);
    const line=add(row,'div','qio-line');
    add(line,'span','qi-meta','Đã trả '+cost(p.total));
    add(line,'strong',p.held?'qi-short':'qi-ok',p.held?'Chờ chỗ trống':p.remaining>0?'Còn '+duration(p.remaining):'Đã đến hạn');
    if(!p.held)continue;
    note(row,'Kho đã đầy. Hãy dọn trống một ô rồi cho thời gian trôi qua, hoặc yêu cầu hoàn lại toàn bộ linh thạch.');
    if(!enabled)continue;
    const actions=add(row,'div','qio-line');
    button(actions,'Yêu cầu hoàn tiền','qi-remove',()=>{
      actions.replaceChildren();
      button(actions,'Chờ tiếp','',render);
      const refund=button(actions,'Hoàn '+cost(p.total),'qi-remove',()=>{
        if(busy||!refund.isConnected)return;
        const current=qiPending(tt.state().run).find(x=>x.key===p.key);
        if(!current?.held||current.total!==p.total){render();return}
        busy=true;refund.disabled=true;
        try{
          const result=qiRefund(p.key);
          if(result?.ok){state.orderNotice=result.message;render();return}
          notice(result?.message||'Không thể hoàn tiền cho đơn này. Hãy kiểm tra tình trạng giao hàng.',true);
        }catch{notice('Hãy kiểm tra số linh thạch và tình trạng giao hàng trước khi thử lại.',true)}
        busy=false;refund.disabled=false;
      });
    });
  }
  qiDeliveryHistory(root,run,render);
  const guide=add(root,'div','qi-group qio-group');
  add(guide,'strong','qi-headtext','Cách gửi hàng');
  note(guide,'Tại cửa hàng, chọn món và số lượng trong mục Mua hoặc Đặt hàng. Chọn giao hàng đến tĩnh thất tông môn hoặc kho phủ đệ, rồi xác nhận trả đủ linh thạch.');
  note(guide,'Hàng được giao tự động, không mất phí. Nếu thương nhân không tìm được hàng hoặc ngươi mất nơi nhận, toàn bộ linh thạch sẽ được hoàn lại.');
  if(!enabled){
    add(guide,'div','qi-short','Khi bật giao hàng, trò chơi sẽ lưu và tải lại.');
    if(supported)button(guide,'Bật và tải lại','qio-primary',e=>toggle(e.currentTarget));
    else note(guide,'Phiên bản này chưa hỗ trợ giao hàng.');
  }else{
    const footer=add(root,'div','qio-line');
    note(footer,'Đã tắt Tỉ thí PvP');
    const off=button(footer,'Tắt và tải lại','qio-disable',e=>toggle(e.currentTarget));
    if(pending.length){off.disabled=true;note(root,'Hãy xử lý hết các đơn đang chờ trước khi tắt.')}
  }
}
// Add a separate action to the native Place Order tab. The shop still
// owns selection, stock, maximum quantity, deposit and pickup actions.
function setupStoreUI(handle) {
  const path='hud/screens/shop/ShopExtras';
  if(!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('OrderPanel')))return;
  handle.patch(path,'OrderPanel',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!live||!tree||!props?.view?.order?.allowed)return tree;
    return safe('shop delivery link',()=>{
      const R=tt.React,body=tree.props.children,id=tree.props.side?.props?.it?.id;
      if(!id||!Array.isArray(body))return tree;
      // The native panel only renders its quantity and price block when
      // this shop has connections and can accept the selected order.
      const fields=body.find(el=>el?.type===R.Fragment&&Array.isArray(el.props?.children));
      const pick=fields?.props.children.find(el=>el?.props?.className==='ui-shop-pick-row');
      const rows=pick?.props.children?.props?.children;
      if(!Array.isArray(rows))return tree;
      const step=rows[0]?.props?.children?.find?.(el=>el?.props?.min===1&&el.props.max);
      const qty=step?.props.value??1;
      if(!Number.isSafeInteger(qty)||qty<1||rows[0]&&!step)return tree;
      const run=tt.state().run,slot=run?.active?.slot??run?.viTri;
      const encId=props.view.encounterId??run?.active?.id;
      if(!slot||!encId)return tree;
      const ready=qiDeliveryReady();
      const button=R.createElement('button',{
        key:'qi_delivery',type:'button',className:'nut-nho qi-delivery-link',
        style:{marginTop:5,minHeight:34,color:ready?'#145747':undefined},
        onClick:e=>{
          e.stopPropagation();
          safe('delivery options',()=>qiOpenDelivery(id,qty,slot,encId));
        }
      },ready?'Trả trước và giao hàng…':'Tùy chọn giao hàng');
      const block=R.cloneElement(pick.props.children,{},...rows,button);
      const next=R.cloneElement(pick,{},block);
      const group=R.cloneElement(fields,{},...fields.props.children.map(el=>el===pick?next:el));
      return R.cloneElement(tree,{},...body.map(el=>el===fields?group:el));
    },tree);
  });
}
// The shop passes the native quote and the selected stack to TradeModal.
// Extend only a normal spirit-stone Buy tab. Its native action, price,
// confirmation, shortcuts and other tabs must remain intact.
function setupStockUI(handle) {
  const path='hud/ui/TradeModal';
  if(!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('TradeModal')))return;
  handle.patch(path,'TradeModal',original=>function(props,...args){
    const next=safe('shop Buy delivery link',()=>{
      const view=props.notice?.props?.view;
      if(!live||!view?.offers?.length||view.treasury||view.currency!=='linh_thach')return props;
      const active=tt.state().run?.active;
      if(!active?.slot||active.id!==view.encounterId)return props;
      const buy=props.tabs.find(tab=>tab.key==='buy');
      if(!buy?.totalOf||buy.detailActions)return props;
      let quoted;
      const tab={...buy,
        totalOf(entry,qty){
          const amount=buy.totalOf(entry,qty);
          quoted={entry,qty,amount};
          return amount;
        },
        detailActions(entry){
          return safe('shop stock delivery',()=>{
            if(entry!==quoted?.entry||entry.lockedReason||entry.short||entry.priceInput)return null;
            const offer=view.offers.find(o=>String(o.index)===entry.key&&o.itemId===entry.item?.id);
            if(!offer||offer.currency!=='linh_thach'||offer.treasuryStones||offer.lockedReason||
              offer.fake||offer.treasure||!offer.stock)return null;
            const {qty,amount}=quoted;
            if(!Number.isInteger(qty)||qty<1||qty>offer.maxQty||!(amount>0))return null;
            const ready=qiDeliveryReady();
            return tt.React.createElement('button',{
              type:'button',className:'nut-nho qi-stock-delivery',
              style:{minHeight:34,color:ready?'#145747':undefined},
              onClick:e=>{
                e.stopPropagation();
                safe('shop stock checkout',()=>qiOpenStockDelivery(offer.itemId,qty,active.slot,view.encounterId,offer.index));
              }
            },ready?'Mua và giao hàng…':'Tùy chọn giao hàng');
          },null);
        }
      };
      return {...props,tabs:props.tabs.map(t=>t===buy?tab:t)};
    },props);
    return original.call(this,next,...args);
  });
}

// Revalidate against the live offer. Quantity is the number of purchases,
// which can differ from the number of units in a bundled offer.
function qiStockQuote(ctx,{slot,encId,itemId,qty,offerIndex}) {
  const active=ctx.run?.active,lib=tt.core.index;
  if(!active||!slot||!encId||active.slot!==slot||active.id!==encId||active.hang)
    return {error:'Hãy trở lại cửa hàng và chọn lại món này.'};
  if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(offerIndex)||offerIndex<0)
    return {error:'Hãy chọn vật phẩm và số lượng hợp lệ.'};
  const view=lib.viewShop(ctx);
  const offer=view?.offers?.find(o=>o.index===offerIndex&&o.itemId===itemId);
  if(!offer||view.encounterId!==encId||view.treasury||view.currency!=='linh_thach'||
    offer.currency!=='linh_thach'||offer.treasuryStones||offer.fake||offer.treasure)
    return {error:'Cửa hàng không giao món này.'};
  if(offer.lockedReason)return {error:offer.lockedReason};
  const units=qty*offer.perBuy;
  if(!Number.isSafeInteger(units)||units<1||units>offer.stock||qty>offer.maxQty)
    return {error:'Không đủ hàng hoặc linh thạch. Hãy chọn số lượng ít hơn.'};
  const total=lib.shopBuyQuote(ctx,offerIndex,qty);
  if(!Number.isSafeInteger(total)||total<=0||total>ctx.run.nhanVat.linhThach)
    return {error:'Hãy kiểm tra giá hiện tại và số linh thạch đang có.'};
  return {total,units};
}

// Call from game.act. Throw on checkout or shipping errors so the game
// discards the transaction. Native shopBuy owns stock, discounts, log,
// patron status and the possibility of receiving an undetected fake.
function qiBuyStock(ctx,order) {
  if(ctx.readOnly)return {error:'Phải đến cửa hàng mới mua được.'};
  const quote=qiStockQuote(ctx,order);
  if(quote.error)return quote;
  if(quote.total!==order.total)return {error:'Giá đã thay đổi. Hãy kiểm tra lại trước khi mua.'};
  const nv=ctx.run.nhanVat,before={...nv.tuiDo},worn=nv.trangBi&&{...nv.trangBi},stones=nv.linhThach;
  const reason=tt.core.index.shopBuy(ctx,order.offerIndex,order.qty);
  if(reason)return {error:String(reason)};
  const changed=Object.keys(nv.tuiDo).filter(k=>nv.tuiDo[k]!==before[k]);
  const id=changed[0],units=quote.units;
  const item=id&&ctx.content.items.get(id);
  if(changed.length!==1||!item||nv.tuiDo[id]-(before[id]??0)!==units||
    Object.keys(before).some(k=>!(k in nv.tuiDo))||stones-nv.linhThach!==quote.total||
    !(id===order.itemId||item.fake_of===order.itemId||id==='item.do_gia'))
    throw new Error('Không thể gộp đơn này thành một kiện để giao. Hãy mua trực tiếp.');
  if(before[id])nv.tuiDo[id]=before[id];
  else delete nv.tuiDo[id];
  // The base game auto-equips tools if a slot is empty. A parcel must
  // not leave a ghost tool or change the buyer's pouch capacity.
  if(worn)nv.trangBi=worn;
  else delete nv.trangBi;
  return {id,units};
}
// Both delivery paths require the player's actual open shop. No map action
// can create an order. Recompute its price and availability on confirmation.
function qiOpenDelivery(itemId,qty,slot,encId){
  qiCounter({itemId,qty,slot,encId,stock:false});
}
function qiOpenStockDelivery(itemId,qty,slot,encId,offerIndex){
  qiCounter({itemId,qty,slot,encId,offerIndex,stock:true});
}
function qiCounter(order){
  if(!qiCourier){qiOpenTracker({});return}
  const preview=read(ctx=>{
    const run=ctx.run;
    if(!qiAtCounter(ctx,order))return {error:'Hãy trở lại cửa hàng để chọn giao hàng.'};
    const issue=qiBlock(run);
    if(issue)return {error:issue};
    const choices=qiDestinations(ctx);
    if(!choices.length)return {error:'Cần có tĩnh thất tông môn hoặc kho phủ đệ để nhận hàng.'};
    let quote;
    if(order.stock)quote={...qiStockQuote(ctx,order),wait:1/12};
    else{
      if(qiDuplicate(run,order,order.itemId))return {error:'Ngươi đã đặt món này ở đây rồi.'};
      const o=qiLocalOrder(ctx,order);
      if(!o?.offered||order.qty>o.maxQty)return {error:'Cửa hàng tạm thời không nhận đơn này.'};
      quote={total:o.price*order.qty,units:order.qty,wait:o.wait};
    }
    if(quote.error)return quote;
    return {...quote,now:run.nam,stones:run.nhanVat.linhThach,shop:ctx.content.encounters.get(order.encId).ten,
      destinations:choices.map(d=>({key:d.key,name:d.name,space:d.room(order.itemId),sect:d.type==='Quiet Room'}))};
  });
  qiModal('Giao hàng trả trước',(host,dialog)=>{
    const panel=qiNode(host,'div','qi-targets');
    const el=qiNode(panel,'div','qi-delivery');
    const close=()=>dialog.close();
    if(!preview||preview.error){
      qiNode(el,'p','qi-short',preview?.error||'Cửa hàng hiện không thể giao hàng.');
      qiButton(el,'Về cửa hàng',close);return;
    }
    const {shop,now,units,total,stones,wait,destinations}=preview;
    const group=qiNode(el,'div','qi-group qio-group');
    qiNode(group,'span','qi-meta',shop+' · '+(order.stock?'Có sẵn':'Hàng đặt riêng'));
    qiNode(group,'b','qi-headtext',herbName(order.itemId)+' ×'+units);
    const line=qiNode(group,'div','qio-line');
    qiNode(line,'strong','qi-ok',total.toLocaleString('vi-VN')+' linh thạch');
    qiNode(line,'b','','Dự kiến sau '+duration(wait));
    const label=qiNode(group,'label','qio-field');
    qiNode(label,'b','qi-subhead','Nơi nhận');
    const pick=qiSelect(label,'Nơi nhận',destinations.map(d=>[d.key,d.name]),destinations[0].key,change,'qi-input qio-destination');
    const warning=qiNode(group,'span','qi-short');
    const risk=qiNode(group,'span','qi-meta');
    function change(){
      const dest=destinations.find(d=>d.key===pick.value);
      warning.textContent=dest?.space?'':'Kho đã đầy. Hàng sẽ được giữ lại đến khi kho có chỗ trống.';
      warning.hidden=!!dest?.space;
      risk.textContent=dest?.sect?'Nếu ngươi đi vắng lâu, đồ trong tĩnh thất có thể bị trộm.':'';
      risk.hidden=!dest?.sect;
    }
    change();
    qiNode(group,'div','qi-meta','Trả đủ ngay khi đặt, miễn phí giao hàng. Khi hàng đến, hãy vào kho nhận.');
    qiNode(group,'div','qi-meta','Nếu không có hàng hoặc mất nơi nhận, ngươi sẽ được hoàn lại toàn bộ linh thạch. Nếu kho đầy, hàng sẽ chờ đến khi có chỗ.');
    const enough=stones>=total;
    qiNode(el,'div',enough?'qi-ok':'qi-short',enough?'Sau khi trả còn '+(stones-total).toLocaleString('vi-VN')+' linh thạch':'Còn thiếu '+(total-stones).toLocaleString('vi-VN')+' linh thạch');
    const status=qiNode(el,'div','qi-short');status.setAttribute('role','status');
    const actions=qiNode(el,'div','qio-line');
    qiButton(actions,'Hủy',close);
    let busy=false;
    const pay=qiButton(actions,'Trả '+total.toLocaleString('vi-VN')+' và giao hàng',()=>{
      if(busy||!pay.isConnected||!enough)return;
      busy=true;pay.disabled=true;
      const result=qiCheckout({...order,destination:pick.value,total,wait,now});
      if(!result.ok){status.textContent=result.message;return}
      el.replaceChildren();
      qiNode(el,'b','qi-ok','Đã lên lịch giao hàng');
      qiNode(el,'div','',result.message);
      qiNode(el,'div','qi-meta','Thông báo giao hàng sẽ hiện trên bản đồ. Xem biên nhận trong mục Theo dõi và giao hàng → Đơn hàng.');
      qiButton(el,'Về cửa hàng',close);
    },'qi-btn qio-primary qio-pay');
    pay.disabled=!enough;
  });
}
// The hunt picker prints its public drops as a single string. Split only
// the visible list, leaving risk, click actions and hidden rewards alone.
function setupHuntDrops(handle) {
  let huntRun,shown;
  const path='hud/screens/HuntTargets';
  if (!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('HuntChoice')))return;
  handle.patch(path,'HuntChoice',original=>function(props,...args){
    const enriched=live && safe('hunt drops',()=>{
      const R=tt.React, rows=props.children, last=Array.isArray(rows)&&rows[rows.length-1];
      const parts=last?.props?.children, summary=Array.isArray(parts)&&parts[parts.length-1];
      if(typeof summary!=='string'||!summary.includes(' · '))return;
      const name=rows.find(x=>x?.type==='b')?.props?.children;
      if (huntRun!==tt.state().run){shown=tt.game.huntTargets();huntRun=tt.state().run}
      const beast=shown.find(x=>x.ten===name&&x.drops?.length&&summary.endsWith(x.drops.join(', ')));
      if(!beast)return;
      const tail=beast.drops.join(', '),out=[summary.slice(0,-tail.length)];
      beast.drops.forEach((drop,i)=>{
        if(i)out.push(', ');
        out.push(R.createElement('span',{key:i,className:'qi-drop'},drop));
      });
      const updated=R.cloneElement(last,{},...parts.slice(0,-1),...out);
      return {...props,children:[...rows.slice(0,-1),updated]};
    });
    return original.call(this,enriched||props,...args);
  });
}
// Mark shared game renderers with the real item ID. Localized labels,
// sorted slots and prices are deliberately not used to identify an item.
const badgeTargets='.bnv-tt-anh.qi-item,.bnv-o.qi-item,.bnv-pham.qi-item,.bnv-tui [data-tui],.qi-small,b.ten-vat,.qi-drop,[data-qi-sale],[data-qi-tag],[data-qi-vessels],[data-qi-owned],[data-qi-copies]';
function identify(cls,item) {
  if(!item?.id) return cls;
  return (cls ? cls+' ' : '')+'qi-item qi-id-'+encodeURIComponent(item.id);
}
function setupItems(handle) {
  safe('tile markers',()=>handle.patch('hud/ui/itemTileLook','itemTileLook',base=>function(item,...args){
    const look=base.call(this,item,...args);
    return safe('tile ID',()=>({...look,className:identify(look.className,item)}),look);
  }));
  safe('item names',()=>handle.patch('hud/ui/Item','phamClass',base=>function(item,...args){
    const cls=base.call(this,item,...args);
    return safe('name ID',()=>identify(cls,item),cls);
  }));
  // Some material pickers consist solely of an icon, with no item tile.
  // Keep the icon itself and its loading/error handlers intact.
  safe('small resources',()=>handle.patch('hud/ui/ItemIcon','ItemIcon',base=>function(props){
    const icon=base.call(this,props);
    if(!live || !icon || !props.it?.id || props.size===undefined ||
       props.className?.includes('bnv-anh')) return icon;
    return safe('resource icon',()=>{
      const R=tt.React;
      // Tiny glyphs inside text can't fit two symbols. Use the full item
      // card for those, and decorate standalone picker icons from 32px.
      const large=Number(props.size)>=32;
      if (!pouchView().tags.get(props.it.id) && !(large && qiVesselMask(props.it.id)))return icon;
      return R.createElement('span',{className:identify(large?'qi-small qi-vessel-icon':'qi-small',props.it)},icon);
    },icon);
  }));
}
function applyBadge(cell,use) {
  if (use) {
    if (cell.dataset.qiTag!==use.tag) cell.dataset.qiTag=use.tag;
    if(use.craft) {
      const other=use.tag.slice(gear.length).trim();
      if(cell.dataset.qiCraft!==other)cell.dataset.qiCraft=other;
    } else if (cell.hasAttribute('data-qi-craft')) delete cell.dataset.qiCraft;
    if (!cell.hasAttribute('data-qi-help') || cell.title!==cell.dataset.qiHelp)
      cell.dataset.qiOld=cell.getAttribute('title') || '';
    const help=[cell.dataset.qiOld,use.detail].filter(Boolean).join('\n');
    if (cell.dataset.qiHelp!==help) cell.dataset.qiHelp=help;
    if (cell.title!==help) cell.title=help;
  } else if (cell.hasAttribute('data-qi-tag')) {
    if (cell.title===cell.dataset.qiHelp) {
      if (cell.dataset.qiOld) cell.title=cell.dataset.qiOld;
      else cell.removeAttribute('title');
    }
    delete cell.dataset.qiOld;
    delete cell.dataset.qiTag;
    delete cell.dataset.qiCraft;
    delete cell.dataset.qiHelp;
  }
}
// A saved layout refers to an exact item ID, including its quality roll.
// The active layout's saved snapshot can be stale until the next switch.
// Its live pieces are already deducted by the game, so only count the rest.
function qiReserveForSale(nv,id) {
  const km=nv?.kinhMach;
  if(!km?.loadouts?.length || !(nv.tuiDo?.[id]>0))return false;
  if(km.manh?.some(p=>p.item===id))return false;
  return km.loadouts.some((layout,i)=>i!==(km.activeLoadout??0) &&
    layout?.pieces?.some(p=>p.item===id));
}
// Use live pieces for the active layout. Saved snapshots are plans, so a
// missing piece must never turn into an "already owned" or reserved item.
function qiLayoutNumbers(nv,id){
  const km=nv?.kinhMach,nums=[];
  if(!km?.loadouts?.length||!(nv.tuiDo?.[id]>0))return nums;
  const active=km.activeLoadout??0;
  km.loadouts.forEach((layout,i)=>{
    const pieces=i===active?km.manh:layout?.pieces;
    if(pieces?.some(p=>p.item===id))nums.push(String(i+1)+(i===active?' (đang dùng)':''));
  });
  return nums;
}
function qiLayoutText(nums){
  return 'Bộ kinh mạch '+nums.join(', ');
}
function qiLayoutBanner(it){
  const nv=tt.state()?.run?.nhanVat;
  const copies=qiCarried(nv,it.id),lines=[];
  if(copies)lines.push(copies.text);
  const many=(nv?.kinhMach?.loadouts?.length||0)>=2;
  if(!many&&!copies)return null;
  const own=many?qiLayoutNumbers(nv,it.id):[];
  if(own.length)lines.push(qiLayoutText(own)+' · Giữ lại 1 bản');
  // The ownership tick groups qualities. Protection only applies to the
  // specific variant on the grid, never another copy of a different roll.
  const base=qiBase(it.id);
  for(const id of Object.keys(nv.tuiDo)){
    if(!many||id===it.id||qiBase(id)!==base)continue;
    const nums=qiLayoutNumbers(nv,id);
    if(nums.length)lines.push(qiLayoutText(nums)+' · Khác phẩm chất');
  }
  if(!lines.length)return null;
  const h=tt.React.createElement;
  return h('div',{className:'qi-layout-note',key:'qi-layout-note'},
    ...lines.map((line,i)=>h('div',{key:i},line)));
}
// These sellers bypass the usual Sell and Quick Sell panels. Limit their
// sale paths only, leaving storage, withdrawals, equipping and buying alone.
function qiOtherLayoutSales(handle){
  const paths=handle.patchable('core/');
  const has=(path,name)=>paths.some(f=>f.path===path&&f.names?.includes(name));
  const auction='core/encounter/auction',branch='core/admin/branch_shop',att='core/admin/leader_attendant';
  const last=(nv,id)=>qiReserveForSale(nv,id)&&nv.tuiDo[id]<=1;
  if(has(auction,'consignable')&&has(auction,'auctionConsign')){
    handle.patch(auction,'consignable',base=>function(ctx,...args){
      const rows=base.call(this,ctx,...args),nv=ctx.run.nhanVat;
      if(!nv?.kinhMach?.loadouts?.length||!Array.isArray(rows))return rows;
      return rows.map(row=>qiReserveForSale(nv,row.itemId)?{...row,count:row.count-1}:row)
        .filter(row=>row.count>0);
    });
    handle.patch(auction,'auctionConsign',base=>function(ctx,id,...args){
      if(last(ctx.run.nhanVat,id))return 'Đã giữ lại cho bộ kinh mạch đã lưu.';
      return base.call(this,ctx,id,...args);
    });
  }
  if(has(branch,'sellable'))handle.patch(branch,'sellable',base=>function(ctx,it,...args){
    return base.call(this,ctx,it,...args)&&!last(ctx.run.nhanVat,it.id);
  });
  // The attendant's bag is shared with storage. Only trim sale requests.
  // Both the preview and the final sale call this quote.
  if(has(att,'attendantSellQuote'))handle.patch(att,'attendantSellQuote',base=>function(ctx,org,seat,items,...args){
    const nv=ctx.run.nhanVat;
    if(nv?.kinhMach?.loadouts?.length&&items){
      let limited;
      for(const [id,qty] of Object.entries(items)){
        if(!qiReserveForSale(nv,id)||qty<nv.tuiDo[id])continue;
        limited??={...items};
        limited[id]=nv.tuiDo[id]-1;
      }
      if(limited)items=limited;
    }
    return base.call(this,ctx,org,seat,items,...args);
  });
}
function setupLayoutReserve(handle){
  const view='core/encounter/shop/view',trade='core/encounter/shop/trade';
  const hooks=handle.patchable('core/encounter/shop/');
  for(const [path,names] of [[view,['sellView','buildShopView']],[trade,['shopSellQuote','previewBulkSell']]]){
    if(!hooks.some(f=>f.path===path&&names.every(name=>f.names.includes(name))))
      throw Error('Bản game này chưa hỗ trợ tự giữ lại vật phẩm khi bán. Hãy dùng Khóa hết.');
  }
  // shopSell checks this row again on confirmation, including for stale requests.
  handle.patch(view,'sellView',original=>function(ctx,id,...rest){
    const row=original.call(this,ctx,id,...rest);
    if(!row||!qiReserveForSale(ctx.run.nhanVat,id))return row;
    const count=Math.max(0,row.count-1);
    return {...row,count,maxQty:Math.min(row.maxQty,count),
      lockedReason:count?row.lockedReason:(row.lockedReason||'Đã giữ lại cho bộ kinh mạch đã lưu.')};
  });
  handle.patch(view,'buildShopView',original=>function(...args){
    const shop=original.apply(this,args);
    if(!shop?.sells?.some(row=>row.count===0))return shop;
    return {...shop,sells:shop.sells.filter(row=>row.count!==0)};
  });
  handle.patch(trade,'shopSellQuote',original=>function(ctx,id,qty,...rest){
    const nv=ctx.run.nhanVat;
    if(qiReserveForSale(nv,id)){
      const spare=nv.tuiDo[id]-1;
      if(!spare)return 0;
      qty=Math.min(qty,spare);
    }
    return original.call(this,ctx,id,qty,...rest);
  });
  // Both the Quick Sell dialog and its transaction call previewBulkSell.
  // Give only this calculation a reduced inventory. Native filters, locks,
  // per-line holds, prices and shop funds still use the game's own logic.
  handle.patch(trade,'previewBulkSell',original=>function(ctx,opts,...rest){
    const nv=ctx.run.nhanVat;
    if(nv?.kinhMach?.loadouts?.length>1&&opts?.keepEach===0){
      let bag;
      for(const id of Object.keys(nv.tuiDo)){
        if(!qiReserveForSale(nv,id))continue;
        bag??={...nv.tuiDo};
        bag[id]--;
      }
      if(bag){
        const run={...ctx.run,nhanVat:{...nv,tuiDo:bag}};
        ctx=Object.create(ctx,{run:{value:run,enumerable:true}});
      }
    }
    return original.call(this,ctx,opts,...rest);
  });
}
// Sale marks are instructions for this character, keyed by exact item ID.
// A new copy or a new quality roll never increases a marked quantity.
function qiSaleMarks(run){
  return run?.modData?.[ID]?.saleMarks??{};
}
function qiSaleStock(nv,it){
  const L=tt.core.index,id=it.id;
  if(!L.canSellItem(it)||L.laNghichThien(it))return {qty:0,reason:'Không thể bán hàng loạt'};
  if(L.isItemLocked(nv,id))return {qty:0,reason:'Đã khóa'};
  const spare=L.soTrongO(nv,tt.content,id);
  if(spare<=0)return {qty:0,reason:'Đang trang bị'};
  const qty=Math.max(0,spare-Number(qiReserveForSale(nv,id)));
  return {qty,reason:qty?'':'Giữ cho bộ kinh mạch'};
}
function qiMarkSale(id,qty){
  const before=tt.state().run;
  if(!live||!before||before.ketThuc)return false;
  tt.game.modAction(ID,'sale_mark',{id,qty});
  return (qiSaleMarks(tt.state().run)[id]??0)===qty;
}
function qiRegisterMarks(handle){
  // Only change the mod's own JSON. A mark has no cost or time tick.
  handle.addAction('sale_mark',(ctx,change,data)=>{
    if(!live||ctx.readOnly||ctx.run?.ketThuc||!change)return 'khong_tick';
    const {id,qty}=change,it=ctx.content.items.get(id);
    if(!it||!Number.isSafeInteger(qty)||qty<0||qty>qiSaleStock(ctx.run.nhanVat,it).qty)return 'khong_tick';
    const next={...data.data()},marks={...next.saleMarks};
    if(qty)marks[id]=qty;
    else delete marks[id];
    if(Object.keys(marks).length)next.saleMarks=marks;
    else delete next.saleMarks;
    data.setData(Object.keys(next).length?next:undefined);
    return 'khong_tick';
  });
  // The engine runs this after each action, on a draft before it commits.
  // Decrease marks when items leave the bag. A layout switch doesn't
  // consume inventory, so its marks simply wait while a copy is equipped.
  handle.patch('core/character/item_lock','pruneItemLocks',base=>function(run,content,...args){
    const out=base.call(this,run,content,...args);
    if(live&&run?.modData?.[ID]?.saleMarks)safe('sale mark cleanup',()=>{
      const data=run.modData[ID],marks=data.saleMarks;
      const current=run.nhanVat.tuiDo,before=tt.state().run?.nhanVat?.tuiDo??{};
      for(const [id,qty] of Object.entries(marks)){
        const have=current[id]??0,lost=Math.max(0,(before[id]??0)-have);
        const left=Math.min(qty-lost,have);
        if(!Number.isSafeInteger(left)||left<=0||!content.items.has(id))delete marks[id];
        else if(left!==qty)marks[id]=left;
      }
      if(!Object.keys(marks).length)delete data.saleMarks;
    });
    return out;
  });
}
function qiSaleShop(view){
  return !!view&&view.currency==='linh_thach'&&!view.offering&&!view.treasury&&Array.isArray(view.sells);
}
// Use the same quote engine and inventory order as Quick Sell. Its "hold"
// is relative to *available* copies after equipment and layout reserves.
function qiSalePlan(ctx,limits){
  const L=tt.core.index,run=ctx.run,nv=run.nhanVat,view=L.viewShop(ctx);
  if(!qiSaleShop(view)||view.encounterId!==run.active?.id||!view.buys)return;
  const listing=new Map(view.sells.map(row=>[row.itemId,row]));
  const marks=qiSaleMarks(run),rows=[],allowed=new Map(),kinds=new Set();
  const hold={...nv.tuiDo};
  for(const [id,marked] of Object.entries(marks)){
    const it=ctx.content.items.get(id),entry=listing.get(id);
    if(!it||!Number.isSafeInteger(marked)||marked<1||!(nv.tuiDo[id]>0))continue;
    const stock=qiSaleStock(nv,it);
    const max=Math.min(marked,stock.qty);
    const requested=Math.min(max,Math.max(0,limits.get(id)??max));
    const room=L.glutRoom?.(ctx,it)??Infinity;
    const reason=stock.reason||entry?.lockedReason||(!entry?'Tiệm không thu mua':room<=0?'Thị trường đã bão hòa':'');
    const qty=reason?0:Math.min(requested,room,entry.count);
    rows.push({id,it,marked,max,requested,reason,qty:0,total:0});
    if(!Number.isSafeInteger(qty)||qty<=0)continue;
    allowed.set(id,qty);
    kinds.add(it.loai);
    hold[id]=stock.qty-qty;
  }
  const opts={kinds:[...kinds],minGrade:1,maxGrade:L.gradeTop?.()??7,keepEach:0,
    trade:'all',hold,sellHigh:[...allowed.keys()]};
  const quote=L.previewBulkSell(ctx,opts);
  const lines=new Map();
  let qty=0,total=0,precious=false;
  for(const line of quote.lines){
    if(!line.qty)continue;
    const id=line.itemId;
    if(!allowed.has(id)||lines.has(id)||!Number.isSafeInteger(line.qty)||line.qty<1||
       line.qty>allowed.get(id)||!(line.total>0)||!Number.isFinite(line.total))return;
    lines.set(id,line);
    qty+=line.qty;
    total+=line.total;
    if(id.endsWith('~top'))precious=true;
  }
  if(qty!==quote.totalQty||total!==quote.totalPrice)return;
  for(const row of rows){
    const line=lines.get(row.id);
    if(line){row.qty=line.qty;row.total=line.total}
    if(!row.qty&&!row.reason)row.reason=!row.requested?'Đã bỏ qua':view.funds!=null?'Vượt vốn hoặc hạn mức của tiệm':'Tiệm không thu mua';
  }
  const stamp=JSON.stringify([run.active.id,run.active.slot,view.funds,
    rows.map(r=>[r.id,r.marked,r.requested,r.qty,r.total,r.reason])]);
  return {rows,qty,total,opts,stamp,lines,funds:view.funds,precious:precious||quote.hasHighGrade};
}
function qiSubmitSale(plan,limits){
  if(!plan?.qty||!live)return {error:'Chưa chọn vật phẩm nào.'};
  const L=tt.core.index;
  let result;
  const failed='Tiệm vừa đổi giá hoặc số lượng thu mua. Hãy kiểm tra lại trước khi bán.';
  tt.game.actKinhMach(ctx=>{
    const next=qiSalePlan(ctx,limits);
    if(!next||!next.qty||next.stamp!==plan.stamp)return failed;
    const nv=ctx.run.nhanVat,bag={...nv.tuiDo},wallet=nv.linhThach;
    const error=L.shopSellBulk(ctx,next.opts);
    if(error)return error;
    // A partially funded or saturated merchant can buy less than quoted.
    // Returning a reason aborts the draft if a different stack was touched.
    let sold=0;
    for(const [id,n] of Object.entries(bag)){
      const delta=n-(nv.tuiDo[id]||0);
      if(!delta)continue;
      if(delta<0||delta>(next.lines.get(id)?.qty??0))return failed;
      sold+=delta;
    }
    const paid=nv.linhThach-wallet;
    if(!sold||paid<=0)return 'Không bán được hàng tại tiệm này.';
    result={sold,paid};
  });
  const state=tt.state();
  if(!result||state.error)return {error:state.error||failed};
  return result;
}
function qiSaleBadge(cell,n){
  let tag=cell.querySelector(':scope > .qi-sale-tag');
  if(!n){
    if(tag)tag.remove();
    if(cell.hasAttribute('data-qi-sale'))delete cell.dataset.qiSale;
    return;
  }
  if(!tag){
    tag=document.createElement('span');
    tag.className='qi-sale-tag';
    tag.setAttribute('role','img');
    cell.appendChild(tag);
  }
  if(cell.dataset.qiSale!==String(n))cell.dataset.qiSale=String(n);
  const label='Đã đánh dấu bán ×'+n;
  if(tag.getAttribute('aria-label')!==label)tag.setAttribute('aria-label',label);
}
function qiSaleUI(handle){
  const R=tt.React,h=R.createElement,clone=R.cloneElement,L=tt.core.index;
  const Modal=tt.src['hud/ui/Modal'].Modal,Icon=tt.src['hud/ui/ItemIcon'].ItemIcon;
  const itemPanel='hud/screens/character/ItemInfo',character='hud/screens/character/CharacterPanel',trade='hud/ui/TradeModal';
  const num=n=>n.toLocaleString('vi-VN');
  const button=(name,label,click,disabled=false,extra={})=>h('button',{
    type:'button',className:'qi-sale-btn '+name,disabled,onClick:e=>{e.stopPropagation();click()},...extra
  },label);
  const state=()=>tt.state().run;
  const marks=()=>qiSaleMarks(state());
  const classes=(el,cls)=>el?.props?.className?.split?.(' ').includes(cls);
  const glyph=()=>h('span',{className:'qi-sale-symbol','aria-hidden':true});
  const toggle=(it,value)=>safe('mark stack',()=>qiMarkSale(it.id,value),false);
  function MarkItem({it}){
    const [error,setError]=R.useState('');
    const pass=qiSaleStock(state().nhanVat,it),n=marks()[it.id]||0;
    if(!n&&pass.reason==='Không thể bán hàng loạt')return null;
    const set=qty=>setError(toggle(it,qty)?'':'Không thể cập nhật dấu bán.');
    return h('div',{className:'qi-mark-card'},
      button('qi-mark-item',h(R.Fragment,null,glyph(),n?'Bỏ dấu':'Đánh dấu bán'),
        ()=>set(n?0:pass.qty),!n&&!pass.qty,{'aria-pressed':!!n}),
      n&&pass.qty?h('div',{className:'qi-sale-step'},
        button('', '−',()=>set(Math.min(n-1,pass.qty)),n<=1,{'aria-label':'Bớt một vật phẩm khỏi danh sách bán'}),
        h('b',null,n>pass.qty?'Có thể bán '+pass.qty:n+' / '+pass.qty),
        button('', '+',()=>set(n+1),n>=pass.qty,{'aria-label':'Đánh dấu bán thêm một vật phẩm'})):
        h('small',null,pass.reason||(pass.qty>1?'Có thể bán cả '+pass.qty:'Có thể bán 1')),
      error&&h('small',{role:'alert'},error));
  }
  function Pouch({grid}){
    const [edit,mode]=R.useState(false),[msg,note]=R.useState('');
    const clearing=classes(grid,'dang-don'),drag=classes(grid,'nhan-tha');
    R.useEffect(()=>{if(clearing||drag)mode(false)},[clearing,drag]);
    if(clearing||drag)return grid;
    const count=Object.keys(marks()).length;
    const tool=h('div',{className:'qi-mark-toolbar'},
      button('qi-mark-mode',h(R.Fragment,null,glyph(),edit?'Xong':'Đánh dấu bán'),
        ()=>{mode(!edit);note('')},false,{'aria-pressed':edit}),
      h('span',{'aria-live':'polite'},edit?(msg||'Chạm vào ô để đánh dấu hoặc bỏ dấu.'):count?'Đã đánh dấu '+count+' ô':'Bán cùng lúc tại cửa hàng'));
    const next=edit?clone(grid,{
      className:grid.props.className+' qi-marking',
      onPointerDownCapture:e=>e.stopPropagation(),
      onClickCapture:e=>{
        e.stopPropagation();
        e.preventDefault();
        const cell=e.target.closest('[data-tui]');
        if(!cell||cell.classList.contains('trong'))return;
        const nv=state().nhanVat;
        const id=L.bayTui(nv,tt.content)[Number(cell.dataset.tui)],it=tt.content.items.get(id);
        if(!it||!cell.classList.contains('qi-id-'+encodeURIComponent(id)))return;
        const n=marks()[id]?0:qiSaleStock(nv,it).qty;
        if(!n&&!marks()[id]){note(qiSaleStock(nv,it).reason);return}
        note(toggle(it,n)?(n?'Đã đánh dấu '+it.ten+' ×'+n:'Đã bỏ dấu '+it.ten):'Không thể cập nhật dấu bán.');
      }
    }):grid;
    return h(R.Fragment,null,tool,next);
  }
  // Keep the native sort/filter and drag handlers intact outside mark mode.
  function findPouch(el){
    if(Array.isArray(el)){
      const row=el.map(findPouch);
      return row.some((v,i)=>v!==el[i])?row:el;
    }
    if(!R.isValidElement(el))return el;
    if(classes(el,'bnv-tui'))return h(Pouch,{key:'qi-pouch',grid:el});
    const props=el.props;
    if(props.pieces?.bag){
      return clone(el,{pieces:{...props.pieces,bag:findPouch(props.pieces.bag)},original:findPouch(props.original)});
    }
    if(!props.children||classes(el,'bnv-trai')||classes(el,'bnv-giua')||classes(el,'bnv-tieu-de-tui'))return el;
    const children=findPouch(props.children);
    return children===props.children?el:clone(el,{children});
  }
  function Review({onClose,onSold}){
    const [limits,change]=R.useState(()=>new Map()),[error,show]=R.useState('');
    const busy=R.useRef(false);
    const plan=safe('marked quote',()=>tt.game.read(ctx=>qiSalePlan(ctx,limits)));
    const update=(id,n)=>{const cut=new Map(limits);cut.set(id,n);change(cut);show('')};
    const submit=()=>{
      if(!plan?.qty||busy.current)return;
      busy.current=true;
      const res=safe('sell marked',()=>qiSubmitSale(plan,limits),{error:'Chưa thể bán. Hãy kiểm tra túi đồ.'});
      if(res.error){busy.current=false;show(res.error);return}
      onSold(res);
    };
    const footer=h('div',{className:'qi-sale-actions'},
      button('qi-sale-cancel','Hủy',onClose),
      button('qi-sale-confirm',plan?.qty?'Bán '+num(plan.qty)+' lấy ≈ '+num(plan.total):'Không có gì để bán',submit,!plan?.qty));
    const line=row=>{
      const {id,it,qty,total,requested,max,marked,reason}=row;
      const name=it.ten;
      return h('div',{key:id,className:'qi-sale-row'+(!qty?' qi-held':''),'data-item':id},
        h('div',{className:'qi-sale-name'},
          h(Icon,{it,size:30}),
          h('div',null,h('b',null,name),
            h('small',null,reason||((qty<marked?qty+'/'+marked+' · ':'')+num(total)+' linh thạch')))),
        max>0&&(!reason||reason==='Đã bỏ qua'||reason==='Vượt vốn hoặc hạn mức của tiệm')?
          h('div',{className:'qi-sale-step'},
            button('qi-sale-minus','−',()=>update(id,Math.max(0,(qty||requested)-1)),!requested,{'aria-label':'Bán bớt một '+name}),
            button('qi-sale-count',qty||'0',()=>update(id,requested?0:max),false,{'aria-label':(requested?'Bỏ qua ':'Chọn bán ')+name}),
            button('qi-sale-plus','+',()=>update(id,requested+1),requested>=max,{'aria-label':'Bán thêm một '+name})):
          h('span',{className:'hud-phu'},'×'+marked));
    };
    return h(Modal,{title:'Bán đồ đã đánh dấu',className:'qi-sale-dialog',onClose,footer,fit:true,
      subtitle:plan?.funds!=null?'Vốn tiệm · '+num(plan.funds)+' linh thạch':undefined},
      error&&h('p',{className:'chu-do',role:'alert'},error),
      !plan?h('p',null,'Không thể bán tại tiệm này.'):h(R.Fragment,null,
        h('p',{className:'qi-sale-intro'},'Chạm vào số lượng để bỏ qua cả ô. Đồ chưa bán vẫn được đánh dấu.'),
        plan.precious&&h('p',{className:'qi-sale-warn'},'Có vật phẩm quý. Sau khi bán, có thể không mua lại được hết.'),
        ...plan.rows.map(line),
        h('small',{className:'qi-sale-estimate'},'Khi thị trường gần bão hòa, giá và số lượng thu mua có thể giảm.')));
  }
  function SaleShop({input,Base}){
    const [open,review]=R.useState(false),[result,report]=R.useState('');
    // A restored shop can mount before ready. Keep the native trade hooks
    // on the same component and refresh the labels when the mod is ready.
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    if(!ready)return h(Base,input);
    const count=Object.keys(marks()).length;
    const done=({sold,paid})=>{
      review(false);
      report('Đã bán '+num(sold)+' · +'+num(paid)+' linh thạch');
    };
    const tabs=input.tabs.map(tab=>{
      if(tab.key!=='sell')return tab;
      return {...tab,header:filter=>{
        const original=typeof tab.header==='function'?tab.header(filter):tab.header;
        const ctl=button('qi-sell-marked',h(R.Fragment,null,glyph(),'Bán đồ đã đánh dấu'+(count?' ('+count+')':'')),
          ()=>{report('');review(true)},!count);
        return h(R.Fragment,null,classes(original,'ui-shop-facts')?clone(original,{},original.props.children,ctl):
          h('div',{className:'ui-shop-facts'},original,ctl),
          result&&h('div',{className:'qi-sale-receipt',role:'status'},result));
      }};
    });
    return h(R.Fragment,null,h(Base,{...input,tabs}),open&&h(Review,{onClose:()=>review(false),onSold:done}));
  }
  qiRegisterMarks(handle);
  handle.patch(itemPanel,'KhungVat',base=>function(props,...rest){
    const next=safe('pouch mark button',()=>{
      const it=props?.children?.props?.it;
      if(!live||!it||!props.footer||props.className!=='bnv-vat-modal'||props.children.props.p)return props;
      return {...props,footer:h(R.Fragment,null,h(MarkItem,{it,key:it.id}),props.footer)};
    },props);
    return base.call(this,next,...rest);
  });
  handle.patch(character,'BangNhanVat',base=>function(...args){
    const panel=base.apply(this,args);
    return live&&panel?safe('pouch marking',()=>findPouch(panel),panel):panel;
  });
  handle.patch(trade,'TradeModal',base=>function(props,...args){
    const view=props.notice?.props?.view;
    if(!qiSaleShop(view)||!view.buys||!props.tabs?.some(tab=>tab.key==='sell'))
      return base.call(this,props,...args);
    return h(SaleShop,{input:props,Base:base,key:view.encounterId});
  });
}

// Loadouts are plans and can contain sold items. Actual equipped copies
// remain in tuiDo. Match variants by base ID, regardless of quality.
const qiBase=id=>id.split('~',1)[0];
function qiHoldings(run){
  const found=new Map(),nv=run?.nhanVat;
  function add(id,where){
    if(typeof id!=='string')return;
    const key=qiBase(id);
    if(!found.has(key))found.set(key,new Set());
    found.get(key).add(where);
  }
  function stock(bag,where){
    for(const [id,count] of Object.entries(bag||{}))if(count>0)add(id,where);
  }
  if(nv){
    for(const [id,count] of Object.entries(nv.tuiDo||{})){
      if(!(count>0))continue;
      const nums=qiLayoutNumbers(nv,id);
      add(id,nums.length?qiLayoutText(nums):'Trong túi hoặc đang trang bị');
    }
    add(nv.natal?.item,'Bản mệnh pháp bảo');
    stock(run.tongMon?.storage,'Tĩnh thất tông môn');
    safe('home holdings',()=>read((ctx,L)=>{
      for(const slot of L.dongPhuCua(ctx))stock(L.dongPhuTai(ctx,slot)?.kho,'Kho nhà');
    }));
  }
  return found;
}
function qiCarried(nv,id){
  const total=nv?.tuiDo?.[id]||0;
  if(total<2||tt.content.items.get(qiBase(id))?.loai!=='cong_phap')return;
  const equipped=nv.kinhMach?.manh?.filter(p=>p.item===id).length||0;
  if(equipped>=total)return;
  return {total,equipped,text:equipped?'Đã có '+total+' · Đang trang bị '+equipped+' · Còn dư '+(total-equipped):'Đã có '+total+' · Trong túi '+total};
}
function qiCountCopies(cell,id){
  const count=id&&cell.hasAttribute('data-tui')&&qiCarried(tt.state().run?.nhanVat,id);
  let num=cell.querySelector(':scope>.qi-copy-total');
  if(!count?.equipped){
    num?.remove();
    if(cell.hasAttribute('data-qi-copies'))delete cell.dataset.qiCopies;
    return;
  }
  if(!num){
    num=document.createElement('span');num.className='bnv-sl qi-copy-total';cell.appendChild(num);
  }
  if(num.textContent!==String(count.total))num.textContent=String(count.total);
  if(num.title!==count.text){num.title=count.text;num.setAttribute('aria-label',count.text)}
  if(!cell.hasAttribute('data-qi-copies'))cell.dataset.qiCopies='';
}

function qiOwnedMark(cell,where){
  let mark=cell.querySelector(':scope > .qi-owned');
  if(!where){
    mark?.remove();
    if(cell.hasAttribute('data-qi-owned'))delete cell.dataset.qiOwned;
    return;
  }
  if(!mark){
    mark=document.createElement('span');
    mark.className='qi-owned';
    mark.setAttribute('role','img');
    cell.appendChild(mark);
  }
  const label='Đã có · '+[...where].join(', ');
  if(mark.title!==label){
    mark.title=label;
    mark.setAttribute('aria-label',label);
  }
  if(!cell.hasAttribute('data-qi-owned'))cell.dataset.qiOwned='';
}
function decorateItems() {
  let holdings;
  const marks=qiSaleMarks(tt.state().run);
  const cells=document.querySelectorAll(badgeTargets);
  if(!cells.length) return;
  const {list,tags}=pouchView();
  const masks=new Map();
  const track=targets(tt.state().run)?.entries.size;
  for(const cell of cells) {
    let id;
    const named=cell.matches('b.ten-vat,.qi-drop');
    if(named) {
      if(track)id=lookupName(cell.textContent);
    } else if(cell.matches('.qi-item')) {
      const token=Array.from(cell.classList).find(n=>n.startsWith('qi-id-'));
      if(token) id=decodeURIComponent(token.slice(6));
    } else if(cell.hasAttribute('data-tui')) id=list[Number(cell.dataset.tui)];
    // A card can have both a standalone icon and a labelled title (e.g.
    // Plant Spirit Herb). The title carries tracking, the icon carries
    // brewing. Keep the icon ID even if this herb isn't tracked.
    const small=cell.matches('.qi-small');
    if(cell.matches('.trong,.ui-item-option>.bnv-pham') ||
       (small && (cell.closest('.bnv-o,.ui-item-name,.ui-item-option,.km-manh') ||
         cell.parentElement.querySelector(':scope>.bnv-pham.qi-item')))) id=null;
    const tagOnTitle=small && cell.closest('.ui-card-media')?.parentElement?.querySelector('.ui-card-title .bnv-pham.qi-item');
    if(cell.hasAttribute('data-tui')||cell.hasAttribute('data-qi-copies'))qiCountCopies(cell,id);
    const use=id && !tagOnTitle && safe('familiar needs',()=>tags.get(id));
    applyBadge(cell,(!named||use?.craft)?use:null);
    if(cell.matches('.bnv-o,.bnv-tt-anh')||cell.hasAttribute('data-qi-sale')){
      const show=id&&marks[id]>0&&(cell.hasAttribute('data-tui')||cell.closest('.ui-trade:has(.qi-sell-marked)'));
      qiSaleBadge(cell,show?marks[id]:0);
    }
    // One match per item per pass, independent of tracking and pet ownership.
    const tile=id && !named && cell.matches('.bnv-o,.bnv-tt-anh,.qi-vessel-icon,[data-tui]');
    // The pouch already subtracts active copies and dims other layouts.
    // Keep ownership checks in shops and cards, never on pouch slots.
    const showOwned=tile&&!cell.hasAttribute('data-tui');
    if(showOwned||cell.hasAttribute('data-qi-owned')){
      let where;
      if(showOwned){
        const key=qiBase(id),kind=tt.content.items.get(key)?.loai;
        if(kind==='cong_phap'||kind==='phap_khi'){
          holdings??=qiHoldings(tt.state().run);
          where=holdings.get(key);
        }
      }
      qiOwnedMark(cell,where);
    }
    if(tile && !masks.has(id))masks.set(id,safe('brew icon',()=>qiVesselMask(id),0));
    qiMarkVessels(cell,tile?masks.get(id):0);
  }
}
// The map status card already uses these bars on both wide and narrow screens.
// Keep the readout outside save data and attach it only to the normal map HUD.
const trialCard = '.hud-trang-thai';
const trialNumber=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1,useGrouping:false});
const trialViews=new WeakMap();
function trialDuration(years) {
  // Use the same thresholds as the Seclusion panel, with shorter units.
  if (!(years>0 && Number.isFinite(years))) return '';
  const days=Math.round(360*years), months=Math.round(12*years);
  if (days<30) return Math.max(1,days)+' ngày';
  if (months<12) return months+' tháng';
  return trialNumber.format(years)+' năm';
}
function trialView(ctx,lib) {
  const {run}=ctx, nv=run.nhanVat;
  if (!nv || run.realmTrip) return;
  const rules=tt.core['progress/lich_luyen'] || {};
  const get=lib.lichLuyen ?? rules.lichLuyen;
  const max=lib.lichLuyenToiDa ?? rules.lichLuyenToiDa;
  const raw=get ? get(nv) : (nv.lichLuyen ?? lib.LICH_LUYEN_DAU ?? rules.LICH_LUYEN_DAU);
  const cap=max ? max(nv.canhGioi) : (lib.LICH_LUYEN_TOI_DA ?? rules.LICH_LUYEN_TOI_DA)?.[nv.canhGioi];
  if (!Number.isFinite(raw) || !Number.isFinite(cap) || cap<=0) return;
  const amount=Math.min(cap,Math.max(0,raw));
  const count=amount>0 && amount<0.05 ? '<0,1' :
    amount<cap && amount>cap-0.05 ? '>'+rounded(cap-0.1,1) : trialNumber.format(amount);
  const slow=lib.HE_SO_NGUNG_TRE_BE_QUAN ?? rules.HE_SO_NGUNG_TRE_BE_QUAN;
  const penalty=Number.isFinite(slow) ? ' giảm còn '+rounded(slow*100,1)+'%' : ' chậm lại';
  const years=amount>0 ? safe('Trials duration',()=>{
    const remain=lib.namLichLuyenCon ?? rules.namLichLuyenCon;
    if (!remain || !lib.tocDoTuLuyen) return;
    const site=tt.game.cultivationAtLocation ? tt.game.cultivationAtLocation() : lib.chuanBiBeQuan?.(ctx,{});
    if (site?.chan || !(site?.tuViNam>0)) return;
    const speed=lib.tocDoTuLuyen(nv,ctx.content);
    const base=lib.TU_VI_MOI_NAM*speed;
    if (base>0) return remain(nv,speed,site.tuViNam/base);
  }) : 0;
  const time=trialDuration(years);
  const lead=time ? 'Tại đây có thể bế quan với tốc độ tối đa trong khoảng '+time+'. ' : '';
  const detail=lead+'Khi cạn lịch luyện, tốc độ tu luyện lúc bế quan'+penalty+'. Đi đây đó hoặc thắng trận để tích lũy lịch luyện.';
  return {amount,cap,count,detail,clock:amount===0?'Cạn':time};
}
function updateTrials() {
  const card=document.querySelector(trialCard);
  if (!card) return;
  let row=card.querySelector(':scope > .qi-trials');
  const bars=card.querySelectorAll(':scope > .hud-thanh:not(.qi-trials)');
  const anchor=bars[bars.length-1];
  // Bottleneck adds a native bar before Vitality. Keep Trials below Longevity.
  const nativeTrials=Array.from(bars).some(bar=>
    /^(?:Trials|Lịch luyện|历练|歷練)$/i.test((bar.firstElementChild?.textContent || '').trim()));
  if (bars.length<3 || nativeTrials || card.hasAttribute('data-hud-cover')) { row?.remove(); return; }
  const run=tt.state().run;
  if (!run || run.ketThuc || run.realmTrip) { row?.remove(); return; }
  if (!trialViews.has(run)) trialViews.set(run,read(trialView));
  const v=trialViews.get(run);
  if (!v) { row?.remove(); return; }
  if (!row) {
    row=document.createElement('div');
    row.className='hud-thanh qi-trials';
    row.tabIndex=0;
    row.setAttribute('role','button');
    row.setAttribute('aria-expanded','false');
    row.addEventListener('click',fold);
    row.addEventListener('keydown',fold);
    const label=document.createElement('span'), track=document.createElement('div');
    label.textContent='Lịch luyện';
    track.className='vach';
    track.setAttribute('aria-hidden','true');
    const fill=document.createElement('div');
    fill.className='day';
    track.appendChild(fill);
    const value=document.createElement('span');
    value.className='hud-phu';
    row.append(label,track,value);
  }
  if (anchor.nextElementSibling!==row) anchor.after(row);
  const points=v.count+' / '+v.cap;
  const suffix=v.clock?' · '+v.clock:'';
  const text=(points.length+suffix.length>15 ? v.count+'/'+v.cap : points)+suffix;
  if (row.qiTrialView===v) return;
  row.qiTrialView=v;
  if (row.lastElementChild.textContent!==text) row.lastElementChild.textContent=text;
  row.querySelector('.day').style.width=(100*v.amount/v.cap)+'%';
  row.toggleAttribute('data-empty',v.amount===0);
  row.dataset.hint=v.detail;
  row.setAttribute('aria-label','Lịch luyện '+points+'. '+v.detail);
}

// Mirror the game's formatted balance in the name line, which stays visible
// when the player folds the card. Leave all of the game's own nodes in place.
let stoneIcon;
function updateStones() {
  const card=document.querySelector(trialCard);
  const heading=card?.querySelector(':scope > .hud-danh');
  if (!heading?.querySelector(':scope > .ten')) return;
  const source=card.querySelector(':scope > .hud-phu > .linh-thach');
  const original=source?.parentElement;
  let wallet=heading.querySelector(':scope > .qi-stones');
  const value=tt.state().run?.nhanVat?.linhThach;
  const balance=source?.querySelector('b')?.textContent?.trim() ||
    (Number.isFinite(value)?value.toLocaleString('vi-VN'):'');
  if (!balance) {
    wallet?.remove();
    heading.removeAttribute('data-qi-funds');
    original?.removeAttribute('data-qi-balance');
    return;
  }
  const icon=source?.querySelector('img');
  if (icon?.src) stoneIcon=icon.src;
  if (!wallet) {
    wallet=document.createElement('span');
    wallet.className='qi-stones linh-thach';
    wallet.setAttribute('role','img');
    wallet.appendChild(document.createElement('b'));
    heading.appendChild(wallet);
    heading.setAttribute('data-qi-funds','');
  }
  if (stoneIcon && wallet.querySelector('img')?.src!==stoneIcon) {
    const img=document.createElement('img');
    img.className='vat-anh';img.alt='';img.draggable=false;img.src=stoneIcon;
    img.onerror=()=>{img.hidden=true;wallet.setAttribute('data-no-icon','')};
    wallet.removeAttribute('data-no-icon');
    wallet.querySelector('img')?.remove();
    wallet.prepend(img);
  }
  const number=wallet.querySelector('b');
  if (number.textContent!==balance) {
    number.textContent=balance;
    wallet.setAttribute('aria-label',balance+' linh thạch');
  }
  // The original row also carries the wound tooltip. Hide only its money.
  if (original) original.dataset.qiBalance=original.childElementCount>1?'injury':'only';
}


let cached, prognosis;
function pouchView() {
  const run = tt.state().run;
  const nv = run?.nhanVat;
  if (cached && cached.run === run) return cached;
  const craft=live && safe('craft list',()=>forCrafts(targets(run)));
  const list = live && (nv?.familiars?.length || craft) ? tt.core.index.bayTui(nv,tt.content) : [];
  const pets = live && nv?.familiars?.length ? safe('familiar items',()=>makePetIndex(tt,run,true),new Map()) : new Map();
  const tags=craft?{get(id){
    const pet=safe('pet material',()=>pets.get(id)),detail=craft(id);
    if(!detail)return pet;
    return {tag:gear+(pet?' '+pet.tag:''),detail:[detail,pet?.detail].filter(Boolean).join('\n'),craft:true};
  }}:pets;
  return cached = {run,list,tags};
}
// The manifest describes the mod even when no script is running. The guide
// uses its own data, so it does not depend on line breaks or markup there.
const qiSummary='So sánh động phủ, lên kế hoạch sản xuất và quản lý kho gia tộc. Hỗ trợ luyện chế, mua bán và chiến đấu. Không thể Tỉ thí PvP khi bật mod này.';
const qiFeatures=[
  ['Sơn trang','Ưu tiên sản xuất',
    'Sơn trang → Mức dự trữ','Sắp xếp theo phẩm, tên, số lượng còn thiếu hoặc hiện có. Nhấn “Đặt thứ tự ưu tiên” để lưu. Vật phẩm bị ẩn vẫn giữ nguyên vị trí.'],
  ['Kho đồ','Dự trữ nguyên liệu',
    'Kho đồ → Trong kho','Bật “Giữ lại 1 nguyên liệu mỗi loại”. Khi lấy đồ, luyện chế hoặc ủ, trong kho sẽ còn lại một đơn vị mỗi loại. Người nhà vẫn có thể dùng hạt giống cuối cùng để gieo trồng.'],
  ['Gia tộc','Rút linh thạch và cống nạp',
    'Gia vụ → Kho','Vào cuối kỳ, “Tự rút (không bị trách)” sẽ rút phần còn lại trong hạn mức nếu ngươi đang ở phủ đệ hoặc một chi nhánh đang hoạt động.',
    'Gia vụ → Ngoại giao','Nhấn “Mức cống ⓘ” để so sánh khoản cống nạp, mức thay đổi lòng trung và mục tiêu.'],
  ['Luyện chế','Theo dõi bí phương',
    'Luyện chế → Chọn bí phương','Nhấn “Theo dõi bí phương” để xem còn thiếu nguyên liệu nào. Khi ở nhà, ngươi có thể dùng nguyên liệu từ túi đồ, kho hoặc cả hai.'],
  ['Mua bán','Bán đồ và giao hàng',
    'Túi đồ → Đánh dấu bán','Tại cửa hàng, chọn “Bán đồ đã đánh dấu”. Mỗi công pháp dùng trong bộ kinh mạch đã lưu sẽ được giữ lại một bản.',
    'Theo dõi và giao hàng → Đơn hàng','Xem tiến độ giao hàng và biên nhận.'],
  ['Bản đồ','Hạng động phủ và hoạt động',
    'Thêm → Bản đồ → Địa điểm','Nhấn ✓ để chọn hoặc ✕ để loại một mức sao, hoạt động hay sự kiện. Nhấn lần nữa để bỏ điều kiện đó. “Tất cả” và “Bất kỳ” chỉ áp dụng cho hoạt động và sự kiện đã chọn. Điều kiện loại luôn có hiệu lực. Nhấn vào kết quả để tìm trên bản đồ. Chọn “Xóa bộ lọc” để hiện lại mọi địa điểm.',
    'Bản đồ → Thông tin địa điểm','Nhấn vào nơi đã ghé thăm để xem hạng động phủ. Khi chuyển nhà, ngươi có thể so sánh hai nơi sau khi tính cả hiệu quả của trận pháp tụ linh đang hoạt động.'],
  ['Chiến đấu','Tốc độ ×10 và ×20',
    'Chiến đấu → Tự động','Tiếp tục nhấn vào số chỉ tốc độ sau mức ×5 để tăng tốc hoạt ảnh và thao tác tự động.']
];
function qiFeatureList(doc){
  const list=doc.createElement('ul');
  list.className='qi-overview';
  list.setAttribute('aria-label','Hướng dẫn sử dụng Quiet Insight');
  for(const [topic,brief,...notes] of qiFeatures){
    const item=doc.createElement('li'),detail=doc.createElement('details');
    const label=doc.createElement('summary'),head=doc.createElement('strong');
    head.textContent=topic;
    label.append(head,' · '+brief);
    detail.appendChild(label);
    for(let i=0;i<notes.length;i+=2){
      const path=doc.createElement('b'),body=doc.createElement('p');
      path.textContent=notes[i];body.textContent=notes[i+1];
      detail.append(path,body);
    }
    item.appendChild(detail);
    list.appendChild(item);
  }
  return list;
}
function qiModOverview(){
  for(const box of document.querySelectorAll('.mod-ct>.mota')){
    // Only replace our own summary. Leave other mods and pack notices alone.
    if(box.querySelector('.qi-overview')||box.textContent.replace(/\s+/g,' ').trim()!==qiSummary)continue;
    const row=box.parentElement.previousElementSibling;
    if(!row?.textContent.includes('Quiet Insight'))continue;
    box.replaceChildren(qiFeatureList(box.ownerDocument));
  }
}

// A reserve belongs to this life and this storehouse. Use full quantities
// for capacity, inventory cards and planting. Only limit spending and taking.
const qiReservePref=ID+'.storehouse.1';
let qiReserves=new Set(),qiPillInputs;
function qiReserveKey(run,dp,slot){
  for(const [id,st] of Object.entries(run.admin||{})){
    if(st.seatCave===dp)return 'seat:'+orderKey(run,id,dp);
  }
  return 'cave:'+orderKey(run,slot,dp);
}
function qiKeepOne(run,dp,slot=run?.viTri){
  return !!(qiReserves.size&&slot&&dp&&qiReserves.has(qiReserveKey(run,dp,slot)));
}
function qiReserveMaterial(id){
  const item=tt.content.items.get(id);
  if(!item||!qiMaterials.has(item.loai))return false;
  if(item.loai!=='dan_duoc')return true;
  // A few drinks are also ingredients. Ordinary finished pills stay available.
  if(!qiPillInputs){
    qiPillInputs=new Set();
    for(const recipe of tt.content.donPhuong.values()){
      for(const i of recipe.chu||[])if(i.id)qiPillInputs.add(i.id);
    }
  }
  return qiPillInputs.has(id);
}
function qiReserveCount(run,dp,id,slot=run?.viTri){
  return qiKeepOne(run,dp,slot)&&qiReserveMaterial(id)?1:0;
}
function qiSetupReserve(handle){
  const core='core/progress/dong_phu',panel='hud/screens/ManDongPhu';
  const can=(path,name)=>handle.patchable(path).some(p=>p.path===path&&p.names?.includes(name));
  if(!can(core,'layKho')||!can(panel,'StorageModal'))return;
  const R=tt.React,h=R.createElement,clone=R.cloneElement,L=tt.core.index;
  safe('storehouse preferences',()=>{
    const data=JSON.parse(localStorage.getItem(qiReservePref)||'[]');
    if(Array.isArray(data))qiReserves=new Set(data.filter(x=>typeof x==='string'));
  });
  // The game calls layKho both for a single transfer and for each visible
  // stack in Take All. Recheck in the action to cover stale or rapid taps.
  handle.patch(core,'layKho',original=>function(ctx,id,qty=1,...rest){
    if(!live||!qiReserves.size||!ctx?.run)return original.apply(this,arguments);
    const dp=L.dongPhuTai(ctx,ctx.run.viTri);
    if(!qiReserveCount(ctx.run,dp,id))return original.apply(this,arguments);
    const n=Math.min(qty,(dp.kho[id]||0)-1);
    if(!Number.isSafeInteger(n)||n<=0)return 'Giữ lại 1 trong kho.';
    return original.call(this,ctx,id,n,...rest);
  });
  handle.patch(panel,'StorageModal',original=>function(props,...args){
    const base=original.call(this,props,...args);
    const ready=R.useSyncExternalStore(watchEstate,()=>live);
    const [error,report]=R.useState('');
    const [,refresh]=R.useReducer(x=>x+1,0);
    if(!ready||!base||!props?.store||!props.run)return base;
    return safe('storehouse switch',()=>{
      const {run,store}=props,slot=run.viTri,dp=L.dongPhuTai({run,content:tt.content},slot);
      // The sect Quiet Room shares this modal but has its own inventory.
      if(!dp||dp.kho!==store)return base;
      const {tabs}=base.props,tab=tabs?.find(t=>t.key==='kho');
      if(!Array.isArray(tab?.entries))return base;
      const key=qiReserveKey(run,dp,slot),enabled=qiReserves.has(key);
      function change(checked){
        try{
          const next=new Set(qiReserves);
          if(checked)next.add(key);else next.delete(key);
          if(next.size)localStorage.setItem(qiReservePref,JSON.stringify([...next]));
          else localStorage.removeItem(qiReservePref);
          qiReserves=next;report('');refresh();
        }catch{report('Không lưu được. Vẫn dùng thiết lập cũ.')}
      }
      const control=h('div',{className:'qi-keep-one'},
        h('label',{className:'ui-toggle'+(enabled?' bat':'')},
          h('input',{type:'checkbox',checked:enabled,onChange:e=>change(e.target.checked)}),
          h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,'Giữ lại 1 nguyên liệu mỗi loại')),
        error&&h('small',{role:'alert',className:'chu-do'},error),
        enabled&&h('small',null,'Khi lấy đồ, luyện chế hay ủ chế, mỗi loại nguyên liệu sẽ còn lại 1 trong kho. Người nhà vẫn có thể gieo hạt giống cuối cùng.'));
      const header=filter=>h(R.Fragment,null,typeof tab.header==='function'?tab.header(filter):tab.header,control);
      const next={...tab,header};
      if(enabled){
        const held=new Set();
        next.maxLabel='Tối đa';
        next.entries=tab.entries.map(entry=>{
          if(!qiReserveMaterial(entry.key))return entry;
          const maxQty=Math.max(0,Math.min(entry.maxQty,entry.count-1));
          if(!maxQty)held.add(entry.key);
          return {...entry,maxQty,lockedReason:entry.lockedReason||(!maxQty?'Giữ lại 1 trong kho':undefined),
            notes:maxQty?[...(entry.notes||[]),maxQty+' có thể lấy · Giữ lại 1 trong kho']:entry.notes};
        });
        if(tab.footerStart)next.footerStart=filter=>{
          const all=tab.footerStart(filter),ids=all?.props?.ids;
          if(!Array.isArray(ids))return all;
          return clone(all,{ids:ids.filter(id=>!held.has(id)),tip:'Lấy các chồng vật phẩm đang hiển thị, giữ lại trong kho 1 nguyên liệu mỗi loại.'});
        };
      }
      return clone(base,{tabs:tabs.map(t=>t===tab?next:t)});
    },base);
  });
}

// Preview all three rates with the game's own read-only calculators. Never
// change a tribute selection, even temporarily, to populate the tooltip.
function qiTributeQuotes(v,clan){
  return tt.game.read(ctx=>{
    const L=tt.core.index,V=tt.core['admin/vassal'],owner=L.adminForScope(ctx,clan);
    const st=owner?.st,subject=st?.vassals?.[v.key];
    if(!subject||st.role!=='head'||!V)return;
    const names=tt.src['hud/screens/admin/AdminDiplomacy']?.TRIBUTE_NAME?.()||['Nhẹ','Vừa','Nặng'];
    const quotes=names.map((name,tribute)=>{
      const copy={...st,vassals:{...st.vassals,[v.key]:{...subject,tribute}}};
      const args=[ctx,owner.key,copy,v.key];
      return {name,stones:Math.round(V.tributeOf(...args)),trend:Math.round(V.loyaltyTrend(...args)),goal:Math.round(V.loyaltyGoal(...args))};
    });
    // If the game changes its rules or another mod changes the live row,
    // fall back to the explanation instead of displaying stale projections.
    const chosen=quotes[v.tribute];
    if(quotes.length===3&&quotes.every(q=>[q.stones,q.trend,q.goal].every(Number.isFinite))&&
      chosen?.stones===v.tributeStones&&chosen.trend===v.trend&&subject.tribute===v.tribute)return quotes;
  });
}
function QiTributeTip({v,clan,id}){
  const h=tt.React.createElement,quotes=safe('tribute amounts',()=>qiTributeQuotes(v,clan),null);
  return h('div',{className:'qi-tribute-tip',id},
    h('b',null,'Cống của chư hầu · '+v.name),
    h('div',null,'Mức cống hằng năm càng cao, kho nhà càng thu được nhiều linh thạch nhưng mục tiêu lòng trung càng thấp.'),
    quotes&&h('table',null,
      h('thead',null,h('tr',null,...['Mức','Linh thạch','Lòng trung','Mục tiêu'].map((label,i)=>h('th',{key:label,scope:'col'},label,i===1||i===2?h('span',null,i===1?'mỗi năm':'mỗi kỳ'):null)))),
      h('tbody',null,quotes.map(({name,stones,trend,goal},i)=>h('tr',{key:i,'aria-current':i===v.tribute?'true':undefined},
        h('th',{scope:'row'},name),h('td',null,stones),h('td',null,trend>0?'+'+trend:trend||'0'),h('td',null,goal))))),
    h('div',null,'Lòng trung hiện là '+v.loyalty+'/100. Càng gần mục tiêu, lòng trung càng ít thay đổi qua mỗi kỳ.'));
}
function QiTributeHelp({v,clan}){
  const h=tt.React.createElement,{tip,hide}=tt.src['hud/ui/Tip'].useTip();
  const touch=tt.React.useRef(false),id=tt.React.useId();
  const events=tip(h(QiTributeTip,{v,clan,id}),undefined,undefined,'giu',el=>el.parentElement.getBoundingClientRect());
  // The native tip supports taps on terms on all three game versions.
  // Older versions reserve button taps for actions and hide their tips.
  return h('span',{className:'qi-tribute-help',role:'term','aria-describedby':id,
    'aria-label':'Mức cống của '+v.name+'. Mức cống hằng năm càng cao, mục tiêu lòng trung càng thấp.',
    ...events,tabIndex:0,
    // Ignore the synthetic mouse exit generated by a tap. The native tip
    // provider still closes the card on a second tap, outside tap or scroll.
    onPointerDown:e=>{touch.current=e.pointerType==='touch'},
    onPointerMove:e=>{if(e.pointerType==='mouse')touch.current=false},
    onMouseLeave:e=>{if(!touch.current)events.onMouseLeave?.(e)},
    onKeyDown:e=>{if(e.key==='Escape'&&document.querySelector('.qi-tribute-tip')){e.stopPropagation();hide()}}},
    h('span',null,'Mức cống'),h('svg',{'aria-hidden':true,width:18,height:18,viewBox:'0 0 18 18'},
      h('circle',{cx:9,cy:9,r:7.5,stroke:'currentColor',strokeWidth:1.4,fill:'none'}),
      h('circle',{cx:9,cy:5.8,r:1,fill:'currentColor'}),
      h('path',{d:'M9 9v3.4',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round'})));
}
function qiSetupTribute(handle){
  const path='hud/screens/admin/AdminDiplomacy';
  if(!tt.src['hud/ui/Tip']?.useTip||!handle.patchable('hud/').some(f=>f.path===path&&f.names?.includes('VassalLine')))return;
  handle.patch(path,'VassalLine',base=>function(props,...args){
    const row=base.call(this,props,...args);
    if(!live||!props?.v||!row)return row;
    return safe('tribute help',()=>{
      const R=tt.React,h=R.createElement,cols=row.props.children;
      const body=Array.isArray(cols)&&cols.find(c=>c?.props?.className==='chinh');
      const parts=body?.props?.children;
      const levels=Array.isArray(parts)&&parts.find(c=>c?.props?.className?.split(' ').includes('dg-cong'));
      if(!levels)return row;
      const controls=h('div',{className:'qi-tribute-controls'},h(QiTributeHelp,{v:props.v,clan:props.clan}),levels);
      const next=R.cloneElement(body,{},...parts.map(el=>el===levels?controls:el));
      return R.cloneElement(row,{},...cols.map(el=>el===body?next:el));
    },row);
  });
}

function qiBrewSupply(run,dp,id,slot=run.viTri){
  return Math.max(0,supply(run,dp,id)-qiReserveCount(run,dp,id,slot));
}
function qiIngredientStock(run,dp){
  const raw=dp.kho||{};
  if(!qiKeepOne(run,dp))return raw;
  const free={};
  for(const [id,n] of Object.entries(raw)){
    const count=n-qiReserveCount(run,dp,id);
    if(Number.isSafeInteger(count)&&count>0)free[id]=count;
  }
  return free;
}

// Settlements use a manor's neutral site multiplier. Moving carries the
// existing cave and any active formations with it. A full town or a locked
// gate can prevent a move today without changing the potential of the site.
function qiManorRating(ctx,lib,slot,own){
  const run=ctx.run,clan=lib.clanAdmin(ctx),st=clan?.st;
  const home=st?.seatSlot??run.factionOverlay?.[clan?.key]?.slot;
  const here=!!own||home===slot||lib.seatOwnerAt?.(ctx,slot)?.st?.kind==='clan';
  const carry=!here&&st?.role==='head'&&st.seatCave&&st.seatSlot;
  const site=own?.heSo??(carry?st.seatCave.heSo:1);
  const arrays=own?lib.formationsAt(ctx,slot):carry?lib.formationsAt(ctx,carry):[];
  // Residents have gate access. Keep the town kind intact (particularly
  // the capital qi floor), without founding a cave or recording a visit.
  const view={...ctx,run:{...run,viTri:slot,gateInside:slot}};
  const qi=lib.linhKhiTai(view,slot,arrays,true);
  const factor=site*qi.heSo;
  if(!Number.isFinite(factor)||factor<=0)return;
  const stars=caveStars(factor),growth=gardens?growthBonus(stars):0;
  const active=arrays.some(a=>a.kind==='tu_linh'&&a.f>0);
  return {stars,speed:caveSpeed(factor),own:here,manor:true,active,
    label:here?'Phủ đệ của ngươi':'Xem trước phủ đệ',
    rate:'Linh khí '+qi.ten.toLowerCase(),qi:'Tốc độ tu luyện '+times(factor),
    breakdown:'Địa thế '+times(site)+' · Linh khí '+qi.ten.toLowerCase()+' '+times(qi.heSo)+' = '+times(factor)+
      (active?' · Đã tính trận tụ linh đang hoạt động':''),
    herbs:growth?'Linh dược lớn nhanh hơn '+growth+'% · Chỉ áp dụng cho cây mới gieo':''};
}
function qiSetupManors(handle){
  const R=tt.React,h=R.createElement;
  function score(view,label){
    return h('div',{className:'qi-site-score','data-stars':view.stars},
      h('span',null,label),
      h('span',{className:'qi-site-stars',ref:el=>{
        if(el)el.replaceChildren(starBadge(el.ownerDocument,view));
      }}));
  }
  for(const name of ['FoundDialog','MoveManorDialog']){
    const path='hud/screens/admin/'+name,move=name==='MoveManorDialog';
    if(!handle.patchable(path).some(f=>f.path===path&&f.names.includes(name)))continue;
    handle.patch(path,name,base=>function(props,...rest){
      const modal=base.call(this,props,...rest);
      if(!live||!modal||(!move&&props?.route!=='manor'))return modal;
      return safe('xem trước phủ đệ',()=>{
        const body=modal.props.children,run=tt.state().run;
        if(!R.isValidElement(body)||body.props.className!=='fd-body'||!run)return modal;
        const next=caveAt(run.viTri);
        if(!next?.manor)return modal;
        const home=move&&read((ctx,L)=>{
          const c=L.clanAdmin(ctx);
          return c?.st.seatSlot??ctx.run.factionOverlay?.[c?.key]?.slot;
        });
        const old=home&&home!==run.viTri&&caveAt(home);
        const panel=h('section',{className:'qi-manor-score','aria-label':'Hạng động phủ tại phủ đệ'},
          h('b',null,'Hạng động phủ tại phủ đệ'),h('small',null,'So sánh tốc độ tu luyện với động phủ thường.'),
          old?.rate&&score(old,'Hiện tại'),
          score(next,move?'Nơi mới':'Nơi này'),
          h('small',null,next.rate+(next.active?' · Đã tính trận tụ linh đang hoạt động':'')+
            (next.herbs?' · '+next.herbs:'')));
        return R.cloneElement(modal,{},R.cloneElement(body,{},panel,body.props.children));
      },modal);
    });
  }
}

// Map filters are a temporary view for this life. No save fields, encounter
// refreshes or travel actions. Work from the current and visited slots only.
const qiActivityTypes=[
  ['fish','Câu cá'],['shop','Cửa hàng'],['auction','Đấu giá'],['van_bao','Vạn Bảo Thương Hội'],
  ['bounty','Treo thưởng'],['hunt','Săn bắn'],['mine','Đào khoáng'],['gather','Thu hái'],
  ['luyen_che','Luyện chế'],['tu_luyen','Tu luyện'],['travel','Đi lại'],
  ['nghi_chan','Nghỉ ngơi và trị thương'],['tham_hiem','Thám hiểm'],['su_vu','Việc cần làm'],
  ['mua_ban','Mua bán'],['sect','Tông vụ'],['people','Nhân mạch'],
  ['cong_hien','Cống hiến'],['other','Dịch vụ khác'],
  ['event','Mọi sự kiện'],['su_kien','Sự kiện tại chỗ'],['overlay','Sự kiện trên bản đồ'],
  ['the_cuc','Sự kiện thế cục'],['fight','Chiến đấu'],['realm','Bí cảnh'],
  ['break','Đột phá'],['danger','Nguy hiểm'],['chance','Cơ duyên'],
  ['fortune','Kỳ vận'],['karma','Nhân quả']
];
const qiTypesByKind={chien_dau:'fight',cua_hang:'shop',bi_canh:'realm',tong_mon:'sect',dot_pha:'break',tu_luyen:'tu_luyen'};
const qiTypesByTag={nguy_hiem:'danger',co_duyen:'chance',ky_van:'fortune',nhan_qua:'karma',giao_dich:'mua_ban',van_bao:'van_bao'};
function qiRecordActivity(row,name,groups){
  if(!name||/[{}]/.test(name))return;
  let tags=row.activities.get(name);
  if(!tags)row.activities.set(name,tags=new Set());
  for(const k of groups)if(k){tags.add(k);row.groups.add(k)}
}
function qiReadActivities(ctx,L,row){
  const {slot}=row;
  // Evaluate public activity choices in a read-only destination context.
  // Omit hidden events and unresolved or locked choices. No encounter rolls.
  const view={...ctx,noi:slot,enc:undefined,run:{...ctx.run,viTri:slot,oNoi:slot,subPlace:undefined,active:undefined}};
  for(const a of L.placeActivities(view,slot)){
    const e=ctx.content.encounters.get(a.id);
    if(!e||a.lockedReason||e.an||e.mat_bi&&!ctx.run.noiChon[slot]?.daLo)continue;
    const id=e.id,tags=[];
    if(a.loai!=='tien_ich')tags.push('event',a.loai);
    else{
      const group=a.group||e.nhom||'khac';
      tags.push(({dao_lu:'people',nhan_mach:'people',di_lai:'travel',the_luc:'sect',khac:'other'})[group]||group);
    }
    tags.push(qiTypesByKind[e.kind]);
    for(const t of e.tags?.tinh_chat||[])tags.push(qiTypesByTag[t]);
    if(e.dau_gia||/^ev\.(dau_gia_|festival_auction)/.test(id))tags.push('auction');
    if(e.ke_hang)tags.push('shop');
    if(id==='ev.bang_treo_thuong'||e.treo_thuong)tags.push('bounty');
    if(id==='ev.san_yeu'||id==='ev.san_yeu_thu'||id==='ev.vt_pl_san_da_thue')tags.push('hunt');
    if(['ev.km_dao_khoang','ev.hd_dao_quang_mach','ev.tm_khoang_mach'].includes(id))tags.push('mine');
    if(['ev.hd_hai_duoc_vien','ev.hd_thu_linh_dien','ev.hd_hai_thuoc_dai','ev.tm_duoc_vien'].includes(id))tags.push('gather');
    if(fishingIds.includes(id))tags.push('fish');
    let name=a.loai==='overlay'?L.describeNode(ctx,ctx.run,slot)?.ten:e.ten;
    if(name?.includes('{'))name=safe('tên hoạt động',()=>tt.core['kernel/text'].interpolate(view,name),'');
    qiRecordActivity(row,name?.trim(),tags);
  }
}
const qiPlaceListeners=new Set();
const qiWatchPlaces=fn=>{qiPlaceListeners.add(fn);return ()=>qiPlaceListeners.delete(fn)};
const qiPlaceState=()=>qiPlaceVersion;
const qiPlaceMaps=new WeakSet();
let qiPlaceVersion=0,qiLife,qiPlaces,qiLoadTimer,qiPendingMap,qiOpenPanels=0,qiActivityPanels=0;
// A rating floor and an optional upper cutoff are independent of the
// activity operator. Exclusions always win, even in "any" mode.
const qiRatingChoices=[1,2,3,4,5].map(n=>[n,n===5?'Chỉ 5★':n+'★ trở lên']);
const qiRules={rating:new Map(),activity:new Map(),event:new Map()};
let qiRequireAll=true,qiShown=null,qiResults=[];
function qiClearRules(){
  for(const m of Object.values(qiRules))m.clear();
  qiRequireAll=true;
}
function qiFiltering(){return !!(qiRules.rating.size||qiRules.activity.size||qiRules.event.size)}
function qiNeedsIndex(){return qiRules.event.size>0||[...qiRules.activity.keys()].some(k=>k!=='fish')}
function qiMatches(r){
  if(qiRules.rating.size&&!r.stars)return false;
  for(const [n,sign] of qiRules.rating)if((r.stars>=n)!==(sign===1))return false;
  let positives=0,hits=0;
  for(const [kind,values] of [['activity',r.groups],['event',r.activities]]){
    for(const [key,sign] of qiRules[kind]){
      const hit=values.has(key);
      if(sign<0){if(hit)return false}
      else{positives++;if(hit)hits++}
    }
  }
  return !positives||(qiRequireAll?hits===positives:hits>0);
}
function qiChoosePlaceRule(kind,key,sign){
  const rules=qiRules[kind];
  if(rules.get(key)===sign)rules.delete(key);
  else{
    // A new bound replaces the previous bound on its side or an
    // incompatible opposite bound. E.g. include 3+ and exclude 5 = 3–4.
    if(kind==='rating')for(const [k,s] of rules){
      if(s===sign||(sign===1?k<=key:k>=key))rules.delete(k);
    }
    rules.set(key,sign);
  }
  if(!qiFiltering())qiRequireAll=true;
  qiFilterRows();qiQueueActivities();
}
function qiMapMatches(run){return qiShown&&run&&!run.realmTrip&&!run.ketThuc?qiShown:null}
function qiNotifyPlaces(){
  qiPlaceVersion++;
  for(const fn of qiPlaceListeners)fn();
}
function qiFilterRows(){
  const map=tt.map,ui=tt.hud.getState(),limit=ui.mapView.nodeLimit;
  const rows=qiPlaces?.rows||[];
  // During an activity refresh keep the previous map visible, restricted
  // to still-known locations. The panel reports progress until it is ready.
  if(qiNeedsIndex()&&qiPlaces?.done<rows.length){
    const old=new Set(qiResults.map(r=>r.slot));
    qiResults=rows.filter(r=>old.has(r.slot));
  }else qiResults=rows.filter(qiMatches);
  const shown=limit?qiResults.slice(0,limit):qiResults;
  const was=qiShown;
  qiShown=qiFiltering()&&qiPlaces?new Set(shown.map(r=>r.slot)):null;
  if(qiShown||was){
    if(map){
      map.diaDanhCache=undefined;
      const hovered=ui.hover?.slot?.id;
      if(qiShown&&hovered&&!qiShown.has(hovered))tt.hud.setState({hover:null});
      map.requestRender();
    }
  }
  qiNotifyPlaces();
}
function qiPlaceData(ctx,L){
  const run=ctx.run,known=new Set(run.daKhamPha);
  known.add(run.viTri);
  const rows=[],here=ctx.world.slot(run.viTri);
  for(const slot of known){
    if(!slot||!ctx.world.slotById.has(slot))continue;
    const pt=ctx.world.slot(slot);
    const rating=safe('xếp hạng địa điểm',()=>qiKnownCave(ctx,L,slot));
    const name=safe('tên địa điểm',()=>L.tenNoi(ctx,run,slot))||ctx.world.info(slot).ten;
    const row={slot,name,stars:rating?.stars||0,d:Math.hypot(here.x-pt.x,here.y-pt.y),groups:new Set(),activities:new Map()};
    for(const f of fishingHere(ctx,L,slot))qiRecordActivity(row,f.ten,['fish']);
    rows.push(row);
  }
  rows.sort((a,b)=>a.d-b.d);
  return {rows,done:0};
}
// Build names in small batches outside the map draw loop. A new snapshot
// cancels unfinished work. Results contain plain strings and sets only.
function qiQueueActivities(){
  if(qiLoadTimer||!qiPlaces||qiPlaces.done>=qiPlaces.rows.length)return;
  if(!qiActivityPanels&&!qiNeedsIndex())return;
  const batch=qiPlaces;
  qiLoadTimer=setTimeout(()=>{
    qiLoadTimer=null;
    if(batch!==qiPlaces||batch.run!==tt.state().run)return;
    const end=performance.now()+9,before=batch.done;
    safe('hoạt động trên bản đồ',()=>read((ctx,L)=>{
      do{
        const row=batch.rows[batch.done++];
        safe('danh sách hoạt động',()=>qiReadActivities(ctx,L,row));
      }while(batch.done<batch.rows.length&&performance.now()<end);
    }));
    if(batch.done===before)return;
    if(batch.done>=batch.rows.length)qiFilterRows();
    else qiQueueActivities();
  },0);
}
function qiRefreshPlaces(){
  clearTimeout(qiPendingMap);qiPendingMap=null;
  const run=tt.state().run;
  const life=run&&!run.ketThuc?visitKey(run):null;
  if(life!==qiLife||run?.realmTrip){
    qiLife=life;qiClearRules();qiPlaces=null;
    if(qiShown)qiFilterRows();
  }
  if(!life||run.realmTrip||(!qiOpenPanels&&!qiFiltering()))return;
  if(qiPlaces?.run!==run){
    clearTimeout(qiLoadTimer);qiLoadTimer=null;
    qiPlaces=read(qiPlaceData);
    if(qiPlaces)qiPlaces.run=run;
  }
  qiFilterRows();qiQueueActivities();
}
function qiFocusPlace(slot){
  const map=tt.map,run=tt.state().run;
  if(!qiMapMatches(run)?.has(slot)||!(run.viTri===slot||run.daKhamPha.includes(slot)))return;
  const w=tt.game.env.world,pt=w.slot(slot),cam=map.cam;
  tt.hud.getState().dongPanel('banDo');
  cam.focusAt(pt.x,pt.y,cam.width/2,cam.height*.53,Math.max(cam.scale,2.2));
  tt.hud.setState({hover:{slot:pt,diaDanh:pt.dia_danh?w.diaDanh(pt.dia_danh):undefined}});
  map.requestRender();
}
// Apply the same mask to the map's node and label passes. The native
// renderer handles home, routes, quest pins and the player independently.
function qiConnectPlaceMap(map){
  if(!map||qiPlaceMaps.has(map))return;
  const nodes=map.nodes,nearest=nodes?.nearestNodes,marks=map.nodeMarks,update=nodes?.update;
  if(typeof nearest!=='function'||typeof marks!=='function'||typeof update!=='function')return;
  qiPlaceMaps.add(map);
  nodes.nearestNodes=function(run,limit){
    return qiMapMatches(run)||nearest.apply(this,arguments);
  };
  let items,mask;
  map.nodeMarks=function(){
    const data=marks.apply(this,arguments);
    if(!qiMapMatches(this.game.state.run))return data;
    if(items!==this.labels.items){
      items=this.labels.items;
      mask=new Set(items.filter(i=>i.style?.mark&&i.diaDanh).map(i=>i.diaDanh.id));
    }
    // Suppress duplicate place symbols printed under the interactive
    // markers. Leave region, river and lake names alone.
    return {...data,diaDanh:mask};
  };
  nodes.update=function(cam,run){
    const result=update.apply(this,arguments),shown=qiMapMatches(run);
    if(shown)safe('dấu nơi đã đến',()=>{
      const drawn=new Set(this.visibleNodes.map(p=>p.slot));
      for(const slot of shown){
        if(drawn.has(slot)||!this.world.slotById.has(slot))continue;
        const pt=this.world.slot(slot),[sx,sy]=cam.worldToScreen(pt.x,pt.y);
        if(sx<0||sy<0||sx>cam.width||sy>cam.height||map.trongMay(pt.x,pt.y))continue;
        // A visited wilderness site may lack a native node. Give it a
        // display-only marker and a normal tap target, never a save entry.
        this.g.circle(sx,sy,8).fill(0x205b49).stroke({width:1.5,color:0xffedb4});
        this.g.poly([sx,sy-5,sx+3.8,sy,sx,sy+5,sx-3.8,sy]).fill(0xffedb4);
        this.visibleNodes.push({slot,sx,sy});
      }
    });
    return result;
  };
}
function QiPlaceFilters({nearby,label}){
  const R=tt.React,h=R.createElement;
  R.useSyncExternalStore(qiWatchPlaces,qiPlaceState);
  const [open,setOpen]=R.useState(''),[query,setQuery]=R.useState('');
  R.useLayoutEffect(()=>{
    qiOpenPanels++;
    safe('tải bộ lọc bản đồ',()=>{qiConnectPlaceMap(tt.map);qiRefreshPlaces()});
    return ()=>{qiOpenPanels--};
  },[]);
  R.useLayoutEffect(()=>{
    if(open!=='activity'&&open!=='event')return;
    qiActivityPanels++;
    qiQueueActivities();
    return ()=>{qiActivityPanels--};
  },[open]);
  const active=qiFiltering(),rows=qiPlaces?.rows||[];
  const busy=!!qiPlaces&&qiPlaces.done<rows.length;
  const choices=R.useMemo(()=>{
    const counts={activity:new Map(),event:new Map(),rating:new Map()};
    const add=(m,k)=>m.set(k,(m.get(k)||0)+1);
    for(const r of rows){
      for(const [n] of qiRatingChoices)if(r.stars>=n)add(counts.rating,n);
      for(const g of r.groups)add(counts.activity,g);
      for(const name of r.activities.keys())add(counts.event,name);
    }
    return counts;
  },[qiPlaces,busy]);
  const names=new Set([...choices.event.keys(),...qiRules.event.keys()]);
  const options={rating:qiRatingChoices,
    activity:qiActivityTypes.filter(([k])=>k&&(k==='fish'||qiRules.activity.has(k)||choices.activity.has(k))),
    event:[...names].sort((a,b)=>a.localeCompare(b,'vi-VN')).map(n=>[n,n])};
  const titles={rating:'Hạng động phủ',activity:'Hoạt động',event:'Sự kiện và dịch vụ'};
  const toggle=key=>{setOpen(open===key?'':key);setQuery('')};
  const button=(key,cls)=>h('button',{type:'button',className:'qi-chooser '+cls,
    'aria-expanded':open===key,onClick:()=>toggle(key)},
    h('span',null,titles[key]),qiRules[key].size>0&&h('b',null,qiRules[key].size));
  const chips=[];
  let inc=0;
  for(const kind of ['rating','activity','event'])for(const [key,sign] of qiRules[kind]){
    if(kind!=='rating'&&sign>0)inc++;
    const name=options[kind].find(a=>a[0]===key)?.[1]||key;
    const action=sign===1?'Chọn':'Loại';
    chips.push(h('button',{key:kind+':'+key,type:'button',className:'qi-rule '+(sign===1?'qi-yes':'qi-no'),
      'aria-label':'Bỏ điều kiện '+action.toLowerCase()+' '+name,onClick:()=>qiChoosePlaceRule(kind,key,sign)},
      sign===1?'✓ ':'✕ ',name));
  }
  const choice=([key,name])=>{
    const polarity=(sign,action)=>h('button',{type:'button',className:sign===1?'qi-yes':'qi-no',
      'aria-label':action+' '+name,'aria-pressed':qiRules[open].get(key)===sign,
      onClick:()=>qiChoosePlaceRule(open,key,sign)},sign===1?'✓':'✕');
    return h('div',{className:'qi-pick-row',key},
      h('span',null,name),h('small',null,choices[open].get(key)||0),
      polarity(1,'Chọn'),polarity(-1,'Loại'));
  };
  const loading=busy&&qiNeedsIndex(),found=qiShown?.size||0;
  const status=loading?'Đang kiểm tra hoạt động…':!found?'Không có nơi phù hợp':found===qiResults.length?
    found+' nơi phù hợp':found+' nơi gần nhất trong số '+qiResults.length;
  const search=open==='event'&&(options.event.length>8||!!query);
  const filtered=open&&options[open].filter(([,name])=>!search||qiNorm(name).includes(qiNorm(query.trim())));
  const reset=()=>{qiClearRules();setQuery('');setOpen('');qiFilterRows()};
  return h('div',{className:'qi-place-filters'},
    h('div',{className:'qi-place-top'},h('div',{className:'qi-nearby'},label,nearby),
      button('rating','qi-min-stars'),button('activity','qi-activity'),button('event','qi-place-event')),
    open&&h('div',{className:'qi-picker',key:open},
      h('div',{className:'qi-pick-info'},h('span',null,
        h('b',{className:'qi-yes'},'✓ Chọn'),'   ',h('b',{className:'qi-no'},'✕ Loại')),
        h('small',{role:'status'},active?(loading?'…':status):rows.length+' nơi đã đến'),
        h('button',{type:'button',onClick:()=>toggle(open)},'Xong')),
      search&&h('input',{type:'search',value:query,'aria-label':'Tìm sự kiện hoặc dịch vụ',placeholder:'Tìm sự kiện hoặc dịch vụ',onChange:e=>setQuery(e.target.value)}),
      open!=='rating'&&busy?h('div',{className:'qi-pick-list'},
        open==='activity'&&choice(['fish','Câu cá']),
        h('div',{className:'qi-checking',role:'status'},'Đang kiểm tra các nơi đã đến…')):
        h('div',{className:'qi-pick-list'},filtered.length?filtered.map(choice):
          h('div',{className:'qi-checking'},search&&query?'Không tìm thấy tên phù hợp':'Chưa biết sự kiện hay dịch vụ nào'))),
    active&&h('div',{className:'qi-active-rules'},chips),
    inc>1&&h('div',{className:'qi-match-mode'},'Hoạt động và sự kiện đã chọn',
      ...[true,false].map(flag=>h('button',{key:String(flag),type:'button','aria-pressed':qiRequireAll===flag,
        onClick:()=>{qiRequireAll=flag;qiFilterRows()}},flag?'Tất cả':'Bất kỳ'))),
    h('div',{className:'qi-place-note'},h('span',null,open?'Nơi đã đến · Chạm lại để bỏ chọn.':'Chỉ lọc những nơi đã đến.'),
      active&&h('button',{type:'button',className:'nut-nho qi-place-reset',onClick:reset},'Xóa bộ lọc')),
    active&&(loading||!found?h('div',{className:'qi-no-places',role:'status'},status):
      h('details',{className:'qi-place-results'},
        h('summary',null,status+' · Xem trên bản đồ'),
        h('div',{className:'qi-place-list'},qiResults.slice(0,found).map(r=>
          h('button',{key:r.slot,type:'button','data-qi-slot':r.slot,onClick:()=>qiFocusPlace(r.slot)},
            h('span',null,r.name),r.stars>0&&h('b',null,r.stars+'★')))))));
}
function qiSetupPlaceFilters(handle){
  const path='hud/MapPanel',R=tt.React;
  if(!handle.patchable(path).some(f=>f.path===path&&f.names.includes('LayerPanel')))return;
  handle.patch(path,'LayerPanel',base=>function(){
    const panel=base.apply(this,arguments);
    if(!live||!panel||!tt.state().run||tt.state().run.realmTrip)return panel;
    return safe('bộ lọc bản đồ',()=>{
      const all=panel.props.children;
      if(!Array.isArray(all))return panel;
      const limit=String(tt.hud.getState().mapView.nodeLimit);
      const group=all.find(el=>Array.isArray(el?.props?.children)&&el.props.children.some(
        child=>child?.props?.value===limit&&Array.isArray(child.props.options)));
      if(!group)return panel;
      const [label,nearby,...other]=group.props.children;
      if(!nearby?.props?.options)return panel;
      const filter=R.createElement(QiPlaceFilters,{nearby,label});
      const copy=R.cloneElement(group,{},filter,...other);
      return R.cloneElement(panel,{},...all.map(el=>el===group?copy:el));
    },panel);
  });
}
function qiStartPlaceFilters(){
  qiConnectPlaceMap(tt.map);
  let last=tt.state().run;
  tt.subscribe(()=>{
    const run=tt.state().run;
    if(run===last)return;
    last=run;
    if(!run||run.ketThuc||run.realmTrip||qiLife!==visitKey(run)){
      qiPlaces=null;
      safe('map filter reset',qiRefreshPlaces);
    }else if(qiFiltering()||qiOpenPanels){
      clearTimeout(qiPendingMap);
      qiPendingMap=setTimeout(()=>safe('map filter refresh',qiRefreshPlaces),80);
    }else qiPlaces=null;
  });
  tt.hud.subscribe((state,prev)=>{
    if(state.mapView?.nodeLimit!==prev?.mapView?.nodeLimit&&qiFiltering())
      safe('map match limit',qiFilterRows);
  });
}

const sheet = `
.hud-phai>.hud-khung:not([data-ui]):has(>.qi-place-filters){overflow-x:hidden;overflow-y:auto}
.qi-place-filters{margin:0 0 6px;max-width:100%;min-width:0}
.qi-place-top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;align-items:end}
.qi-place-filters .hud-phu{display:block;margin:0 0 2px;line-height:1.25}
.qi-place-filters .ui-select{width:100%;max-width:100%;min-height:34px;box-sizing:border-box;justify-content:space-between}
.qi-place-filters .ui-select-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.qi-place-note{display:flex;align-items:center;justify-content:space-between;gap:2px 6px;margin-top:5px;color:var(--chu-phu,#645e50);font-size:.9em;line-height:1.3}
.qi-place-note .qi-place-reset{padding:4px 7px;min-height:31px;white-space:nowrap;font:inherit;color:#76271e}
.qi-place-results,.qi-no-places{font-size:.96em;margin:5px 0;background:#285d4f0c;border:1px solid #285d4f55;color:#205b49}
.qi-place-results>summary,.qi-no-places{cursor:pointer;padding:6px 8px;font-weight:600;line-height:1.35}
.qi-no-places{color:#793425;border-color:#79342555;cursor:auto}
.qi-place-list{max-height:min(24vh,170px);overflow:auto;overscroll-behavior:contain;touch-action:pan-y}
.qi-place-list button{font:inherit;color:var(--muc,#302e26);background:transparent;box-shadow:none;display:flex;justify-content:space-between;gap:6px;align-items:center;width:100%;min-height:36px;padding:5px 9px;text-align:left;border:0;border-top:1px solid #285d4f33}
.qi-place-list button:active{background:#285d4f22}
.qi-place-list button b{color:#805208;white-space:nowrap}
.qi-place-filters{--qi-ink:var(--muc,#302e26);--qi-line:#87796470;--qi-yes:#205b49;--qi-no:#852921;--qi-sheet:#fffbf58c}
.qi-place-filters .qi-place-top{gap:5px 8px}
.qi-place-filters .qi-nearby button.ui-select.ui-field-sm{min-height:38px}
.qi-place-filters :is(.qi-chooser,.qi-picker button,.qi-match-mode button,.qi-rule){min-width:0;font:inherit;color:var(--qi-ink);background:var(--qi-sheet);border:1px solid var(--qi-line);box-shadow:none;box-sizing:border-box;min-height:38px;cursor:pointer;line-height:1.2}
.qi-place-filters .qi-chooser{padding:4px 7px;display:flex;align-items:center;text-align:left;gap:5px;align-self:stretch;justify-content:space-between}
.qi-place-filters .qi-chooser:first-of-type{align-self:end}
.qi-place-filters .qi-chooser b{margin-left:auto;font-size:.9em;color:var(--qi-yes)}
.qi-place-filters .qi-chooser:after{content:"";display:block;width:5px;height:5px;flex:none;margin:0 3px 3px 0;border:solid var(--qi-no);border-width:0 1px 1px 0;transform:rotate(45deg)}
.qi-place-filters .qi-chooser[aria-expanded=true]{border-color:var(--qi-no);color:var(--qi-no);background:#8529210b;font-weight:bold}
.qi-place-filters .qi-chooser[aria-expanded=true]:after{transform:rotate(225deg);margin-block:3px 0}
.qi-place-filters .qi-picker{margin-top:5px;border:1px solid var(--qi-line);background:#fff9ec75}
.qi-place-filters .qi-pick-info{display:flex;gap:6px;justify-content:space-between;align-items:center;background:#8d6e400e;padding:3px 5px 3px 9px;font-size:.94em}
.qi-place-filters .qi-pick-info b+b{margin-left:5px}
.qi-place-filters .qi-pick-info small{color:var(--qi-yes);font-size:.96em;text-align:center;line-height:1.15}
.qi-place-filters .qi-pick-row button::before{content:"";display:block;box-sizing:border-box}
.qi-place-filters .qi-pick-row .qi-yes::before{width:8px;height:15px;border:solid currentColor;border-width:0 2.5px 2.5px 0;transform:translateY(-2px) rotate(45deg)}
.qi-place-filters .qi-pick-row .qi-no::before{width:17px;height:17px;transform:rotate(45deg);background:linear-gradient(currentColor,currentColor) center / 100% 2.5px no-repeat,linear-gradient(currentColor,currentColor) center / 2.5px 100% no-repeat}
.qi-place-filters .qi-pick-info button{min-height:32px;color:var(--qi-no);padding:3px 10px}
.qi-place-filters .qi-picker input{width:calc(100% - 12px);margin:3px 6px 6px;padding:5px 7px;min-height:36px;font:inherit;color:var(--qi-ink);background:#fffaf2;border:1px solid var(--qi-line);box-sizing:border-box}
.qi-place-filters .qi-pick-list{overflow:auto;max-height:min(28vh,229px);overscroll-behavior:contain;touch-action:pan-y}
.qi-place-filters .qi-checking{padding:7px}
.qi-place-filters .qi-pick-row{display:grid;grid-template-columns:minmax(0,1fr) auto 41px 41px;gap:5px;align-items:center;padding:3px 5px 3px 9px;border-top:1px solid #87796448;text-align:left;line-height:1.25}
.qi-place-filters .qi-pick-row span{overflow-wrap:anywhere}
.qi-place-filters .qi-pick-row small{color:var(--chu-phu,#645e50);padding-right:4px;font-size:.9em}
.qi-place-filters .qi-pick-row button{display:grid;place-items:center;font-size:0;padding:3px}
.qi-place-filters :is(.qi-picker,.qi-active-rules) .qi-yes{color:var(--qi-yes)}
.qi-place-filters :is(.qi-picker,.qi-active-rules) .qi-no{color:var(--qi-no)}
.qi-place-filters .qi-picker .qi-yes[aria-pressed=true],.qi-place-filters .qi-match-mode button[aria-pressed=true]{color:#fff;background:var(--qi-yes);border-color:var(--qi-yes)}
.qi-place-filters .qi-picker .qi-no[aria-pressed=true]{color:#fff;background:var(--qi-no);border-color:var(--qi-no)}
.qi-place-filters .qi-active-rules{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
.qi-place-filters .qi-active-rules .qi-rule{font-size:.93em;min-height:32px;padding:4px 7px;border-color:currentColor;max-width:100%;overflow-wrap:anywhere}
.qi-place-filters .qi-match-mode{display:flex;align-items:center;margin-top:5px;font-size:.94em;line-height:1.2}
.qi-place-filters .qi-match-mode button{min-height:34px;min-width:45px;padding:3px 7px}
.qi-place-filters .qi-match-mode button:first-of-type{margin-left:auto}

.ql-hang-nut.qi-treasury{flex-wrap:wrap;align-items:center;gap:3px 8px;margin-bottom:8px}
.qi-treasury .estate-tend{margin:0 0 0 auto}
.qi-treasury .ui-toggle{font-weight:600;min-height:34px}
.qi-treasury .qi-tend-note{flex-basis:100%;margin:0;line-height:1.32;font-size:.95em}


.fd-body .qi-manor-score{padding:7px 9px;margin:0 0 10px;background:#99825a12;border-inline-start:3px solid #988355;font-size:.94em;line-height:1.4}
.qi-manor-score>b{color:var(--chu-do,#782721)}
.qi-site-score{display:grid;grid-template-columns:5em 1fr;align-items:center;gap:2px;margin:3px 0}
.qi-site-stars .qi-score{display:flex;align-items:center;flex-wrap:wrap;gap:1px 7px}
.qi-site-stars svg{flex:none;width:80px;height:16px}
.qi-site-stars strong{color:#205b49;font-size:13px;white-space:nowrap}
.qi-site-score:is([data-stars="1"],[data-stars="2"]) strong{color:#852d20}
.qi-manor-score small{display:block;color:var(--chu-phu,#685c48);line-height:1.3}


.qi-tribute-controls{display:flex;align-items:center;gap:6px;container-type:inline-size;container-name:tribute}
.qi-tribute-controls .dg-cong{margin:0;flex:1;min-width:0}
.dg-chu-hau .qi-tribute-controls span.qi-tribute-help{display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;box-sizing:border-box;font:inherit;font-weight:600;font-size:.82rem;line-height:1.2;min-width:32px;min-height:34px;width:auto;height:auto;padding:2px 3px 2px 0;border:0;border-radius:0;background:none;color:var(--chu-do,#802a20);cursor:help;touch-action:manipulation}
.qi-tribute-help svg{flex:none}.qi-tribute-help>*{pointer-events:none}
.qi-tribute-help:focus-visible{outline:2px solid currentColor}
@container tribute (max-width:285px){.qi-tribute-help span{display:none}}
.qi-tribute-tip{width:min(336px,calc(100vw - 40px));max-width:100%;overflow-wrap:anywhere;line-height:1.35;white-space:normal}
.qi-tribute-tip>b{display:block;margin-bottom:3px;font-size:1.08em}
.qi-tribute-tip table{width:100%;margin:5px 0;border-collapse:collapse;font:inherit;font-variant-numeric:tabular-nums}
.qi-tribute-tip th,.qi-tribute-tip td{text-align:right;padding:3px 2px;background:none;border:0;border-bottom:1px solid #fff3;color:inherit}
.qi-tribute-tip thead th{vertical-align:bottom}
.qi-tribute-tip thead span{display:block;font-size:.95em;font-weight:400}
.qi-tribute-tip th:first-child{text-align:left}
.qi-tribute-tip tr[aria-current]{background:#ffffff1e;font-weight:700;color:#f7d391}


.ui-trade-header .qi-keep-one{display:block;flex:1 1 100%;box-sizing:border-box;min-width:0;max-width:100%;padding:0 2px;white-space:normal;line-height:1.25}
.qi-keep-one .ui-toggle{min-height:36px;cursor:pointer;touch-action:manipulation}
.qi-keep-one .ui-toggle:focus-within{outline:1px solid currentColor;outline-offset:1px}
.qi-keep-one small{display:block;font-size:.88em;color:var(--chu-phu,#655a48);margin:4px 0 3px;overflow-wrap:anywhere}
.qi-keep-one .chu-do{color:var(--chu-do,#782721)}


.mod-ct .qi-overview{padding:0 0 0 1.1em;margin:3px 0 8px;line-height:1.35;list-style:disc outside;color:var(--muc,#302e26);white-space:normal}
.mod-ct .qi-overview li{display:list-item;margin:0;padding:0;overflow-wrap:anywhere}
.mod-ct .qi-overview li+li{border-top:1px solid #98795544}
.mod-ct .qi-overview strong,.mod-ct .qi-overview li::marker{color:var(--chu-do,#782721)}
.mod-ct .qi-overview details{padding:0;margin:0;min-width:0}
.mod-ct .qi-overview summary{display:block;position:relative;box-sizing:border-box;list-style:none;cursor:pointer;min-height:34px;padding:7px 19px 7px 2px;line-height:1.35;white-space:normal;touch-action:manipulation}
.mod-ct .qi-overview summary::-webkit-details-marker{display:none}
.mod-ct .qi-overview summary::after{content:'';position:absolute;top:calc(50% - 4px);right:6px;width:6px;height:6px;border:solid currentColor;border-width:1.5px 1.5px 0 0;transform:rotate(45deg);opacity:.72}
.mod-ct .qi-overview details[open] summary::after{transform:rotate(135deg)}
.mod-ct .qi-overview details>b{display:block;font-size:.94em;color:#205b49;padding:1px 2px 0}
.mod-ct .qi-overview details>p{margin:0;padding:2px 3px 9px;font-size:.94em;line-height:1.4;text-align:left}
.qi-stock-plan .qi-stock-status .qi-use-priority{font-size:.91em;line-height:1.12;color:#205b49;background:#2a6a5211;border:1px solid #376b57;min-height:34px;font-weight:600;padding:3px 7px}
.qi-stock-plan .qi-stock-status .qi-use-priority:active:not(:disabled){color:#fff;background:#205b49}
.qi-stock-plan .qi-stock-status .qi-stock-reset{min-height:34px}
.qi-stock-plan .qi-stock-status{flex-wrap:wrap;justify-content:flex-end}
.qi-stock-plan .qi-stock-status span{margin-right:auto;font-variant-numeric:tabular-nums}
.qi-stock-plan .qi-sorted-note{font-size:.86em;margin-bottom:5px}
.qi-stock-plan .qi-saved-order{margin:2px 0 6px;color:#205b49;font-size:.93em;font-weight:600}


.qi-local-craft{margin:0 0 7px;line-height:1.3;color:var(--muc,#433526);font-size:.96em}
.qi-local-craft .qi-brew-source button{min-height:34px}
.qi-local-craft .qi-source-title{font-size:.95em;font-weight:600;margin-bottom:3px;display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap}
.qi-local-craft .qi-source-title small{color:var(--muc-nhat,#65543c);font-size:.94em;font-weight:400}
.qi-local-craft summary{cursor:pointer;color:#245542;font-weight:600;padding:2px 0;overflow-wrap:anywhere}
.qi-local-craft details{font-size:.94em}
.qi-local-craft details[open]{padding-bottom:4px}
.qi-local-craft .qi-shortfall{color:var(--chu-do,#8d2f28)}
.qi-local-craft button.qi-reset{font:inherit;border:1px solid currentColor;background:#fff6;color:#8d2f28;margin-top:4px;padding:4px 6px}


.qi-apothecary .ui-modal-body{display:flex;flex-direction:column;min-height:0;gap:8px}
.qi-apothecary .ui-item-grid{flex:none;max-height:clamp(104px,27dvh,216px)}
.qi-layout-note{clear:both;box-sizing:border-box;max-width:100%;padding:4px 7px;margin:5px 0;border-inline-start:3px solid currentColor;background:#2d735511;color:#205b49;font-weight:600;font-size:.94em;line-height:1.33;white-space:normal;overflow-wrap:anywhere;text-align:left}
.qi-pill-realm{display:block;clear:both;box-sizing:border-box;max-width:100%;min-width:0;margin:5px 0 6px;padding:4px 7px;border-inline-start:3px solid currentColor;background:#2d735511;color:#205b49;font-size:.95em;line-height:1.33;white-space:normal;overflow-wrap:anywhere;text-align:left}
.qi-pill-realm[data-fit="future"]{color:#78521a;background:#a6781814}
.qi-pill-realm[data-fit="past"],.qi-pill-realm[data-fit="blocked"]{color:#872e26;background:#a1312010}
.qi-pill-realm .qi-pill-note{color:var(--muc,#403730);font-size:.94em;margin-top:1px}
.qi-sale-btn{display:inline-flex;justify-content:center;align-items:center;gap:.36em;box-sizing:border-box;min-height:32px;border:1px solid #806f55;background:#fffcf46b;color:#554432;font:inherit;font-weight:600;line-height:1.2;padding:5px 8px;cursor:pointer;touch-action:manipulation}
.qi-sale-btn:disabled{opacity:.52;cursor:default}
.qi-sale-btn:focus-visible{outline:2px solid #14624d;outline-offset:2px}
.qi-sale-btn:not(:disabled):active{background:#bea36855}
.qi-sale-btn[aria-pressed=true],.qi-sell-marked:not(:disabled){color:#195c4a;border-color:#29705a;background:#35755812}
.qi-sale-symbol,.qi-sale-tag:before{content:'';width:15px;height:15px;flex:none;background:currentColor;display:inline-block;clip-path:polygon(evenodd,0 0,54% 0,100% 46%,46% 100%,0 54%,0 0,17% 17%,17% 34%,34% 34%,34% 17%,17% 17%)}
.qi-mark-card,.qi-mark-toolbar{display:flex;align-items:center;gap:6px 10px;min-width:0;flex-wrap:wrap;flex:0 0 100%;font-size:.94em}
.qi-mark-card{width:100%;padding-bottom:4px}
.qi-mark-toolbar{flex:0 0 auto;margin:3px 0 5px}
.qi-mark-toolbar>span{flex:1;min-width:74px;font-size:.91em;color:var(--muc-nhat,#63533c);line-height:1.26;overflow-wrap:anywhere}
.qi-marking .bnv-o:not(.trong){cursor:pointer}
.bnv-o[data-qi-sale],.bnv-tt-anh[data-qi-sale]{position:relative;outline:2px solid #97551d;outline-offset:-2px}
.qi-sale-tag{display:grid;place-items:center;position:absolute;z-index:4;right:0;top:0;width:17px;height:17px;border:1px solid #fff6d7;background:#8c480e;color:#fff6db;border-radius:3px;pointer-events:none;box-shadow:0 1px 2px #3b240740}
.qi-sale-tag:before{width:12px;height:12px}
.bnv-o:has(.ui-item-lock)>.qi-sale-tag{top:40%}
.ui-trade .qi-sell-marked{font-size:1em;margin:2px 0 3px auto;min-height:30px;padding:4px 8px}
.qi-sale-receipt{padding:3px 0;color:#126549;font-weight:bold}
.qi-sale-dialog .ui-modal-body{min-width:0;overflow-y:auto}
.qi-sale-dialog .qi-sale-intro,.qi-sale-dialog .qi-sale-warn{margin:3px 0 7px;line-height:1.35}
.qi-sale-dialog .qi-sale-warn{padding:5px 7px;background:#9a31200f;border-inline-start:3px solid;color:#802921;font-weight:bold}
.qi-sale-row{display:flex;align-items:center;gap:7px;justify-content:space-between;border-top:1px dotted #938771a0;padding:9px 0}
.qi-sale-name{flex:1;min-width:0;display:flex;align-items:center;gap:7px;overflow-wrap:anywhere;line-height:1.3}
.qi-sale-name img{flex:none;max-width:30px}
.qi-sale-name small,.qi-sale-estimate{display:block;color:var(--muc-nhat,#655640);font-size:.91em}
.qi-sale-name small{margin-top:2px;color:#23664e}
.qi-held .qi-sale-name small{color:#892f21}
.qi-sale-step{display:inline-flex;align-items:center;gap:3px;font-variant-numeric:tabular-nums}
.qi-sale-step .qi-sale-btn{min-width:33px;min-height:34px;padding:2px 5px}
.qi-sale-count{color:#214f40;background:#39775d0a}
.qi-sale-actions{display:flex;flex:1;justify-content:end;gap:8px}
.qi-sale-actions .qi-sale-btn{min-height:40px;padding-inline:12px}
.qi-sale-confirm:not(:disabled){background:#7d231d;color:#fff4de;border:3px double #f5eacb}
@media(max-width:360px){.qi-sale-step .qi-sale-btn{min-width:29px}.qi-sale-name img{display:none}.qi-sale-actions .qi-sale-btn{padding-inline:6px}}

.qi-apothecary .qi-pill-info{min-width:0;flex:none}
.qi-apothecary .qi-pill-help{color:var(--muc-nhat,#655742);padding:6px 0 2px;border-top:1px solid #96866466}
.qi-apothecary .qi-pill-preview{box-sizing:border-box;min-width:0;height:clamp(145px,32dvh,270px);overflow-y:auto;overscroll-behavior:contain;padding:9px 10px;border:1px solid #ac987e;border-left:3px solid var(--chu-do,#782721);background:#fffcf15c;line-height:1.36}
.qi-apothecary .qi-pill-preview .bnv-tt{padding:0;border:0;background:none}
.qi-apothecary .qi-pill-preview .bnv-tt-head{padding-right:0}
.qi-apothecary .qi-pill-preview:focus-visible{outline:2px solid #216351;outline-offset:-2px}
@media(max-height:520px){.qi-apothecary .ui-item-grid{max-height:108px}.qi-apothecary .qi-pill-preview{height:auto;overflow:visible}}
.hud-phu[data-qi-brew]{box-sizing:border-box;max-width:100%;position:relative;margin:4px 0;padding:3px 5px 3px 25px;line-height:1.28;text-align:left;font-weight:500;border-left:2px solid currentColor;white-space:normal;overflow-wrap:anywhere}
.hud-phu[data-qi-brew="wine"]{color:#7c352c;background:#9d3d2510}
.hud-phu[data-qi-brew="tea"]{color:#245e46;background:#39794b12}
.hud-phu[data-qi-brew]::before{content:"";position:absolute;left:4px;top:50%;transform:translateY(-50%);width:16px;height:16px;background:center/contain no-repeat}
.hud-phu[data-qi-brew="wine"]::before{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%237c352c' stroke-linejoin='round' stroke-linecap='round' stroke-width='1.5'%3E%3Cpath d='M5.5 2h9l1 5a5.5 5.5 0 1 1-11 0zM10 13v5M6 18h8'/%3E%3Cpath fill='%237c352c' d='M5 7q2-1 5 0t5 0a5 5 0 0 1-10 0'/%3E%3C/g%3E%3C/svg%3E")}
.hud-phu[data-qi-brew="tea"]::before{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%23245e46' stroke-linejoin='round' stroke-linecap='round' stroke-width='1.6'%3E%3Cpath d='M2 8h12v2a6 6 0 0 1-12 0zM14 8h2a2.5 2.5 0 0 1 0 5h-2.5M2 18h13M6 5c-1-2 1-2 0-4M10 5c-1-2 1-2 0-4'/%3E%3C/g%3E%3C/svg%3E")}
.estate-body:has(>.qi-field-plan)>.estate-tend{order:-1;margin-bottom:0}
.qi-brew-source{display:grid;grid-template-columns:1fr 1.65fr 1fr;flex-shrink:0;margin:2px 0 5px}
.qi-brew-source button{font:inherit;line-height:1.2;color:var(--muc,#302e26);border:1px solid #978b75;background:#fff6;min-height:38px;padding:5px 2px;cursor:pointer}
.qi-brew-source button+button{margin-left:-1px}
.qi-brew-source button[aria-pressed="true"]{background:#8b241b0e;position:relative;color:#812721;font-weight:bold;border-color:#812721;box-shadow:inset 3px 0 #812721}
.qi-brew-portion{font-size:.93em;line-height:1.32;color:var(--muc,#302e26);margin-top:4px;overflow-wrap:anywhere}
.qi-brew-portion span{font-weight:600;color:#28644e;margin-right:.4em}
.qi-plan{margin:5px 0 8px;border:1px solid #a8987588;background:#fbf6e950;padding:0 9px;line-height:1.3;color:var(--muc,#302e26)}
.qi-plan summary{font-weight:600;color:#782721;padding:9px 0;cursor:pointer}
.qi-plan p,.qi-plan small{font-weight:400;display:block;margin:3px 0 6px;color:var(--chu-phu,#685c48);font-size:.9em}
.qi-plan select,.qi-plan button{font:inherit;color:inherit;border:1px solid #998f79;background:#fff8;min-height:36px;cursor:pointer}
.qi-plan select{box-sizing:border-box;display:block;width:100%;min-width:0;max-width:100%;padding:4px;margin:4px 0 7px;text-overflow:ellipsis}
.qi-plan label{display:block;font-weight:600;margin:7px 0;min-width:0}
.qi-plan label select{font-weight:400}
.qi-field-plan,.qi-stock-plan{min-width:0;max-width:100%;box-sizing:border-box}
.qi-plan.qi-stock-plan{padding:0 6px;container-type:inline-size;container-name:stock}
.qi-stock-plan>summary{margin:0 2px}
.qi-stock-plan>p{margin:0 2px 7px}
.qi-stock-plan .qi-notice{color:#83291c}
.qi-stock-table{width:100%;border-collapse:collapse;table-layout:fixed;line-height:1.19;font:inherit;font-variant-numeric:tabular-nums}
.qi-stock-table .qi-col-prio{width:76px}
.qi-stock-table .qi-col-now{width:50px}
.qi-stock-table .qi-col-goal{width:60px}
.qi-stock-table th,.qi-stock-table td{padding:6px 1px;text-align:center;vertical-align:middle;white-space:normal;overflow-wrap:anywhere}
.qi-stock-table th:first-child,.qi-stock-table td:first-child{text-align:left}
.qi-stock-table thead th{background:#82734515;border-block:1px solid #98856572;font-weight:600;font-size:.91em;color:var(--muc,#55412b);padding:5px 0}
.qi-stock-table thead th:first-child{padding-left:5px}
.qi-stock-table tbody tr{border-bottom:1px solid #95805f66}
.qi-stock-table tr.qi-moved,.qi-stock-table tr.qi-shown{background:#507c5f18}
.qi-stock-table tr.qi-moved{scroll-margin-block:6px}
.qi-stock-table .qi-stock-label{display:flex;align-items:center;gap:6px;min-width:0}
.qi-stock-table .qi-stock-label>div{min-width:0}
.qi-stock-table button.qi-stock-name{display:block;font:inherit;font-size:.96em;text-align:left;padding:0;min-height:26px;line-height:1.16;background:none;border:0;white-space:normal;overflow-wrap:anywhere}
.qi-stock-table .qi-stock-label small{font-size:.84em;margin:1px 0 0;line-height:1.16}
.qi-stock-table .qi-stock-icon{flex:none;padding:0}
.qi-stock-table .qi-current{font-weight:600}
.qi-stock-table .qi-current[data-met=yes]{color:#15583f}
.qi-stock-table .qi-current[data-met=no]{color:#873416}
.qi-stock-table .qi-rank{display:flex;gap:2px;justify-content:center}
.qi-stock-table .qi-rank button{display:grid;place-items:center;min-width:0;min-height:36px;width:35px;padding:0;background:rgba(255,251,231,.42);border:1px solid #ac9976ac;touch-action:manipulation}
.qi-stock-table .qi-rank button:disabled{opacity:.28}
.qi-stock-table .qi-rank button:active:not(:disabled){background:#205b49;color:white}
.qi-stock-table input{box-sizing:border-box;min-width:0;width:100%;font:inherit;color:inherit;text-align:center;height:36px;padding:1px 2px;border:1px solid #a79879;background:#fff9;appearance:textfield;-moz-appearance:textfield}
.qi-stock-table input::-webkit-inner-spin-button,.qi-stock-table input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
.qi-stock-table .qi-planned input{font-weight:bold;color:#225b48;border-color:#49715e}
.qi-stock-table input:focus,.qi-stock-table button:focus-visible{outline:2px solid #83291c;outline-offset:-2px}
.qi-stock-counts{padding:6px 8px;background:#2c685416;border-left:3px solid #205b49;font-weight:400}
.qi-stock-counts button{margin-top:4px;padding:3px 6px;min-height:32px}
.qi-stock-table .qi-stock-expanded>td{padding:0 0 6px}
.qi-stock-plan>small{margin:6px 2px}
@container stock (max-width:313px){
.qi-stock-table .qi-col-prio{width:56px}
.qi-stock-table .qi-col-now{width:39px}
.qi-stock-table .qi-col-goal{width:49px}
.qi-stock-table .qi-rank{flex-direction:column;align-items:center;gap:1px}
.qi-stock-table .qi-rank button{width:41px;min-height:29px}
.qi-stock-table .qi-stock-label{gap:4px}
.qi-stock-table th,.qi-stock-table td{padding-block:4px}
.qi-stock-table thead th{font-size:.84em}
}

button.qi-stock-icon{display:inline-grid;place-items:center;box-sizing:border-box;vertical-align:middle;position:relative;min-width:38px;width:38px;height:38px;padding:0;line-height:1;touch-action:manipulation}
button.qi-stock-icon[aria-expanded=true]{border-color:#205b49;box-shadow:inset 0 0 0 1px #205b49;background:#2d73551a}
.qi-stock-icon .qi-stock-glyph{display:inline-grid;place-items:center;position:relative;width:36px;height:36px;pointer-events:none}
.qi-stock-icon .qi-stock-glyph .bnv-anh{margin:0;width:32px;height:32px}
.qi-stock-icon .qi-stock-glyph[data-qi-tag]::before{inset:0 auto auto 0}
.qi-stock-icon .qi-stock-glyph>.qi-brew-marks{bottom:0;left:0}
.qi-stock-icon .qi-stock-glyph>.qi-brew-marks .qi-brew-badge{width:13px;height:13px}
.qi-stock-info{display:block;min-width:0;max-width:100%;padding:6px 8px 8px;box-sizing:border-box;text-align:left;white-space:normal;overflow-wrap:anywhere;line-height:1.35;background:var(--giay,#f5efda);border-inline-start:3px solid #205b49}
.qi-stock-info .ui-the-vat{display:flow-root;white-space:normal}
.qi-stock-info-head,.qi-herb-use{display:flex;align-items:center;gap:6px}
.qi-stock-info-head{margin-bottom:5px;scroll-margin-block:45px}
.qi-stock-info-head>b,.qi-herb-use>div{flex:1;min-width:0}
.qi-stock-info button{font:inherit;cursor:pointer;min-width:34px;min-height:34px;padding:2px 7px;white-space:normal;color:#205b49;border:1px solid #a59880;background:#fffcf565;touch-action:manipulation}
.qi-stock-info button[aria-pressed=true]{background:#285d4f;color:white}
.qi-stock-info .qi-herb-group{clear:both;margin-top:7px}
.qi-stock-info .qi-herb-use{padding:5px 0;border-top:1px solid #a8987555}
.qi-stock-info .qi-herb-use small{display:block;margin:0;font-weight:400}
.qi-stock-info .qi-herb-secondary{text-align:left;width:100%}

.qi-plan button:disabled{opacity:.45}
.qi-stock-tools{display:grid;grid-template-columns:1.05fr 1fr 1fr;gap:4px;margin:0 0 6px}
.qi-stock-tools select{margin:0;min-height:36px;padding:4px 18px 4px 6px;appearance:none;font-size:.9em;line-height:1.22;background-color:#fff9e990;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-size:4px 4px;background-position:right 10px center,right 6px center;background-repeat:no-repeat}
.qi-stock-tools select[data-active=true]{border-color:var(--chu-do,#782721);color:var(--chu-do,#782721);background-color:#932c0c0b;font-weight:600}
.qi-stock-tools option{font-weight:400;color:var(--muc,#302e26);background:#f9f4e5}
.qi-stock-status{display:flex;align-items:center;gap:5px;justify-content:space-between;margin:-1px 0 5px 2px}
.qi-stock-status span{font-size:.88em;color:var(--chu-phu,#655a48)}
.qi-stock-status .qi-stock-reset{font-size:.9em;font-weight:600;color:var(--chu-do,#782721);padding:3px 8px;min-height:32px}
.qi-stock-status button:focus-visible,.qi-stock-tools select:focus-visible{outline:2px solid var(--chu-do,#782721);outline-offset:-2px}
.qi-stock-table.qi-browsing .qi-col-prio{width:47px}
.qi-stock-table .qi-stock-rank{font-size:.95em;font-weight:600;color:var(--chu-phu,#655a48)}
.qi-stock-table .qi-stock-label .qi-stock-name{min-height:0;line-height:1.18;padding:2px 0}
.qi-stock-table .qi-stock-label small{margin:0;line-height:1.2}
.qi-stock-table .qi-stock-label .qi-grade-text{font-weight:600}
.qi-stock-table .qi-stock-label .qi-stock-icon{border-color:var(--qi-grade,#998f79);box-shadow:0 0 0 .5px var(--qi-grade,#998f79)}
.qi-stock-table .qi-stock-label .qi-stock-icon[aria-expanded=true]{outline:2px solid var(--qi-grade,#205b49);outline-offset:1px}
.qi-stock-table .qi-grade-text,.qi-stock-table .qi-stock-label .qi-stock-name{color:var(--qi-grade,inherit);color:color-mix(in srgb,var(--qi-grade,var(--muc,#302e26)) 76%,#17150e)}
.qi-stock-table [data-qi-grade="1"] .qi-grade-text,.qi-stock-table [data-qi-grade="0"] .qi-grade-text{color:var(--chu-phu,#655a48)}
.qi-stock-table .qi-no-results td{text-align:center;padding:15px 5px;font-size:.95em}
@container stock (max-width:313px){
.qi-stock-tools{gap:3px}
.qi-stock-tools select{font-size:.84em;padding-inline:3px 14px;background-position:right 7px center,right 3px center}
.qi-stock-table.qi-browsing .qi-col-prio{width:39px}
}

.qi-plan .qi-clear{margin:5px 0;padding:0 8px;color:#782721}

.qi-tend-note{font-size:0.9em;line-height:1.3;color:var(--chu-phu,#685c48);margin-top:3px}
.fd-ds .qi-stipend{display:block;padding:7px 0;margin:5px 0;border-block:1px solid #9177514d}
.fd-ds .qi-stipend dt{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.fd-ds .qi-stipend dd{margin:0;text-align:left;font-weight:normal;white-space:normal;overflow-wrap:anywhere}
.qi-stipend .estate-tend{margin:0}
.qi-stipend .ui-toggle{font-weight:600}
.qi-reload{background:#812721;color:#fff6e5;border:1px solid #531912;padding:.4em .7em;margin-top:6px;font:inherit;cursor:pointer}
.qi-reload:focus-visible{outline:2px solid currentColor;outline-offset:-4px}

.mod-panel:has(.qi-targets){width:min(418px,calc(100vw - 28px));max-width:100%;max-height:min(86dvh,790px);box-sizing:border-box;padding:11px 12px}
.mod-panel:has(.qi-targets) .mod-panel-dau{font-size:15px;color:var(--chu-do,#812620)}
.mod-panel:has(.qi-targets) .mod-panel-dau .hud-phu{display:none}
dialog.qi-popup{padding:12px;box-sizing:border-box;border:1px solid #796c4c;outline:1px solid #b9b196;outline-offset:-5px;background:#f1ecd9;color:var(--muc,#302e26);width:min(445px,calc(100vw - 20px));max-height:90dvh;overflow:auto;font-family:inherit;pointer-events:auto;box-shadow:0 8px 40px #18100952}
dialog.qi-popup::backdrop{background:#20181070}
.qi-popup-head{display:flex;align-items:center;justify-content:space-between;padding:0 0 6px;color:#822520;font-size:17px}
.qi-popup-head .qi-close{position:relative;color:#782721;padding:0;min-width:38px;min-height:36px;background:#fff5;border:1px solid #908771;cursor:pointer}
.qi-popup-head .qi-close::before,.qi-popup-head .qi-close::after{content:"";position:absolute;top:50%;left:50%;height:1.6px;width:16px;background:currentColor;transform:translate(-50%,-50%) rotate(45deg)}
.qi-popup-head .qi-close::after{transform:translate(-50%,-50%) rotate(-45deg)}
.qi-targets{display:grid;grid-template-columns:minmax(0,1fr);gap:7px;color:var(--muc,#302e26);font-size:14px;line-height:1.3;text-align:left;min-width:0}
.qi-targets *{box-sizing:border-box}
.qi-targets :is(button,input,select){font:inherit;color:inherit;min-width:0;line-height:1.22}
.qi-targets :is(button,select){cursor:pointer}
.qi-targets :disabled{opacity:.56;cursor:default}
.qi-targets button:focus-visible,.qi-targets summary:focus-visible{outline:2px solid #196753;outline-offset:-3px}
.qi-targets .qi-btn,.qi-targets .qi-input{border:1px solid #998f79;background:#fff8;min-height:34px;padding:5px 7px;white-space:normal}
.qi-targets .qi-input{display:block;max-width:100%}
.qi-modes{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px}
.qi-modes .qi-btn[aria-pressed=true]{background:#852523;color:#fff9e6;border-color:#631816;font-weight:bold}
.qi-targets .qi-find{width:100%;font-size:16px}
.qi-filters,.qi-ghead,.qi-meta-line,.qi-stat,.qi-tot{display:flex;align-items:center;justify-content:space-between;gap:6px}
.qi-filters{flex-wrap:wrap}
.qi-filters label,.qi-targets .qi-check{display:flex;align-items:center;gap:6px;cursor:pointer;min-height:32px}
.qi-targets input[type=checkbox]{flex-shrink:0;width:17px;height:17px;accent-color:#166553;margin:0}
.qi-note,.qi-meta,.qi-targets .qi-filters{font-size:13px;line-height:1.32;color:#655946}
.qi-results{max-height:min(56dvh,550px);min-height:60px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;display:flex;flex-direction:column;gap:8px;padding:0 1px 2px}
.qi-results>*{flex:none;min-width:0}
.qi-results .qi-group,.qi-targets .qi-recipe{display:block;text-align:left;width:100%;padding:7px 9px;border:1px solid #ac9e83;background:#fffcf268;overflow-wrap:anywhere}
.qi-group .qi-headtext,.qi-recipe .qi-output{font-weight:650;color:#702820;font-size:15px;line-height:1.18;overflow-wrap:anywhere}
.qi-group.qi-pet .qi-headtext{color:#195b4f}
.qi-targets .qi-link{display:block;background:transparent;border:0;border-bottom:1px dotted;padding:4px 1px;color:#185846;font-size:13px;white-space:nowrap}
.qi-targets .qi-x{min-width:45px;flex:none}
.qi-recipe[aria-pressed=true]{background:#e6efdc;border-color:#35735d;box-shadow:inset 3px 0 #32735d}
.qi-recipe .qi-parts{display:block;font-size:13px;line-height:1.32;margin-top:4px}
.qi-recipe .qi-action{flex:none;color:#165945;font-size:13px;font-weight:700}
.qi-targets .qi-empty{margin:6px 0}
.qi-targets .qi-group .qi-meta{display:block;margin-top:3px}
.qi-targets .qi-ok{color:#12604d}
.qi-targets .qi-short{color:#922e25}
.qi-targets .qi-stat{font-size:13px;line-height:1.26;padding:1px 0}
.qi-targets .qi-amount{font-variant-numeric:tabular-nums;font-weight:bold;white-space:nowrap;text-align:right}
.qi-targets .qi-unit{padding:6px 0;border-top:1px solid #ab9e8066}
.qi-targets .qi-unit:first-of-type{margin-top:6px}
.qi-targets .qi-unit:last-child{padding-bottom:0}
.qi-targets .qi-route{color:#165945;background:#fff7;border:1px solid #998f79;font-size:13px;min-height:34px;display:block;width:100%;margin:6px 0;text-overflow:ellipsis}
.qi-targets .qi-editor{display:grid;grid-template-columns:minmax(0,1fr) 34px 48px 34px;align-items:center;gap:4px;margin:7px 0}
.qi-targets .qi-editor input{width:100%;padding:2px;text-align:center}
.qi-targets .qi-remove{color:#8c2720}
.qi-targets .qi-tot{padding:5px 0;border-bottom:1px solid #ab9e8066}
.qi-targets .qi-shopping{border-top:1px solid #ab9e80;border-bottom:1px solid #ab9e80;background:#fff3;padding:0 7px}
.qi-targets .qi-shopping>summary{font-weight:600;color:#822922;cursor:pointer;padding:9px 0}
.qi-targets .qi-shopping[open]{padding-bottom:6px}
.qi-targets .qi-subhead{font-weight:600;color:#74231e;letter-spacing:.02em;margin:2px 0 0}
.qi-targets .qi-batch-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px}
.qi-targets .qi-mini{font-size:12px;font-weight:500}
.qi-targets .qi-qty{font-variant-numeric:tabular-nums;font-weight:600;margin-left:auto}
.qi-targets .qi-pick-info{color:#5b5345;font-size:12px;margin-top:1px}
@media(max-width:360px){.qi-targets{font-size:13px}.qi-filters .qi-input{max-width:100%}.qi-modes .qi-btn{padding-inline:3px}.qi-targets .qi-group{padding:6px}}
@media(max-height:490px){.qi-targets .qi-results{max-height:48dvh}}
.qi-delivery .qio-field{display:grid;grid-template-columns:minmax(0,1fr);gap:4px}
.qi-targets .qi-delivery .qio-destination{width:100%;text-overflow:ellipsis}
.luyen-che .qi-tracking-bar,.luyen-che .qi-ingredient-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;line-height:1.18}
.luyen-che .qi-tracking-bar small{font-size:.9em;color:var(--muc-nhat,#655742)}
.luyen-che .qi-ingredient-actions{margin-bottom:8px;border-bottom:1px solid #a7977055;padding-bottom:7px}
.luyen-che button.qi-watch{font:inherit;line-height:1.15;cursor:pointer;min-height:34px;padding:4px 10px;color:#73201c;background:#fffcf1a6;border:1px solid #a88b72}
.luyen-che .qi-watch[aria-pressed=true]{color:#18573e;background:#ecf2dc;border-color:#49775c;box-shadow:inset 3px 0 #49775c}
.luyen-che button.qi-tracker-open,.luyen-che button.qi-ingredient-close{margin-left:auto;color:var(--muc,#302e26);border-color:#998f79}
.luyen-che button.qi-ingredient-close{font-size:1.2em;min-width:34px;padding:3px}
.luyen-che button.qi-track-pick{min-height:30px;padding:3px 8px}
.luyen-che .lc-chu.qi-ingredient{cursor:pointer;min-height:24px;align-content:center;max-width:100%}
.luyen-che .lc-chu.qi-selected{background:#fff4ce;outline:1px solid #b6906f}
.luyen-che .lc-lieu .qi-ingredient-card{box-sizing:border-box;flex:1 0 100%;min-width:0;max-width:100%;padding:8px;margin:4px 0;background:var(--giay,#f5efda);border:1px solid #ac987e;border-left:3px solid var(--chu-do,#782721);line-height:1.4;white-space:normal;overflow-wrap:anywhere}
.luyen-che .qi-ingredient-card .ui-the-vat{display:flow-root}
.luyen-che .qi-ingredient:focus-visible,.luyen-che .qi-watch:focus-visible{outline:2px solid #7b2922;outline-offset:1px}
.ui-trade-detail-controls>.ui-trade-detail-actions:has(.qi-stock-delivery){flex-basis:100%}
.qi-targets .qi-delivery,.qi-targets .qi-delivery .qio-group{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0;overflow-wrap:anywhere}
.qi-delivery .qio-line{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 8px;min-width:0}
.qi-targets .qi-delivery .qio-primary{color:#fff9e6;background:#852523;border-color:#651b17;min-height:38px;font-weight:600}
.qi-targets .qi-delivery .qio-primary:hover:not(:disabled){background:#681f1c;color:#fffcf2}
.qi-targets .qi-delivery .qio-group .qi-meta{margin:0}
.qi-targets .qi-delivery .qio-status{font-size:13px;line-height:1.34;background:#fff8;border-left:3px solid;padding:6px 8px}
.qi-delivery .qio-disable{font-size:13px}
.qi-delivery .qio-status:empty{display:none}
/* A persistent notice in the player's status card, outside the scrolling
   event list. Keep it visible when the rest of the card is collapsed. */
.qi-mail-success{--qi-ink:#155e4e;--qi-paper:#e5eee1}
.qi-mail-refund{--qi-ink:#852523;--qi-paper:#f8e8db}
.qi-mail-hold{--qi-ink:#77440e;--qi-paper:#f7ebce}
.hud-trang-thai>.qi-mail,.hud-trang-thai.thu-gon>.qi-mail{
  display:flex!important;align-items:stretch;grid-column:1/-1;position:relative;min-width:0;
  color:#302e26;background:var(--qi-paper);border:1px solid var(--qi-ink);
  border-inline-start-width:4px;margin-top:4px;text-align:left;pointer-events:auto;
  font-size:calc(14px * var(--co-chu,1));line-height:1.26;isolation:isolate;
}
.hud-trang-thai>.qi-mail button{
  display:block;font:inherit;white-space:normal;cursor:pointer;min-height:44px;
  margin:0;padding:0;box-shadow:none;outline-offset:-3px;border:0;background:none;
}
.hud-trang-thai>.qi-mail .qi-mail-open{flex:1;min-width:0;text-align:left;color:#2e2b22;padding:6px 8px}
.qi-mail-label{display:flex;gap:4px;justify-content:space-between;align-items:baseline;flex-wrap:wrap;color:var(--qi-ink)}
.qi-mail-link{font-size:.92em;white-space:nowrap;text-decoration:underline;text-underline-offset:2px}
.qi-mail-text{display:block;overflow-wrap:anywhere;margin-top:2px}
.qi-mail-text>span{display:block;font-size:.92em;color:#52493a;margin-top:1px}
.hud-trang-thai>.qi-mail .qi-mail-close{flex:0 0 42px;border-inline-start:1px solid #907b5850;font-size:24px;color:var(--qi-ink)}
.hud-trang-thai>.qi-mail button:focus-visible{outline:2px solid var(--qi-ink)}
.hud-trang-thai>.qi-mail button:active{background:#6f4c3012}
.qi-delivery .qi-history-title{margin-top:5px}
.qi-delivery .qi-group.qi-history{border-inline-start:3px solid var(--qi-ink);background:var(--qi-paper);gap:3px}
.qi-history strong{color:var(--qi-ink)}
.ten-vat[data-qi-tag]::before,.qi-drop[data-qi-tag]::before{margin-inline-end:3px;vertical-align:.08em}
.qi-bond{display:block;line-height:1.3;font-size:.95em;color:#5a503d;white-space:normal;overflow-wrap:anywhere}
.qi-bond.qi-unknown{font-style:italic}
.qi-bond.qi-cold{color:#8d4b0b;font-weight:600}
.qi-bond.qi-hostile{color:#95241c;font-weight:700}
.qi-bond.qi-warm{color:#146353;font-weight:600}

.hud-trang-thai .hud-danh[data-qi-funds]{grid-template-columns:minmax(0,1fr) auto;column-gap:6px}
.hud-trang-thai .hud-danh[data-qi-funds]>.ten:first-child{padding-right:0}
.hud-danh[data-qi-funds]>:not(:first-child):not(.qi-stones){grid-column:1/-1}
.hud-danh[data-qi-funds]>.qi-stones{
  grid-area:1/2;align-self:center;justify-self:end;padding-right:35px;
  line-height:1.3;font-size:calc(13px * var(--co-chu,1));font-variant-numeric:tabular-nums;
}
.qi-stones b:only-child::after,.qi-stones[data-no-icon] b::after{content:' LT'}
.hud-trang-thai>[data-qi-balance="only"],.hud-trang-thai>[data-qi-balance]>.linh-thach{display:none}
.hud-trang-thai>[data-qi-balance="injury"]{font-size:0}
.hud-trang-thai>[data-qi-balance="injury"]>:not(.linh-thach){font-size:calc(12px * var(--co-chu,1))}
@container (max-width:300px){
  .hud-trang-thai .hud-danh[data-qi-funds]>.ten:first-child{font-size:calc(14px * var(--co-chu,1))}
  .hud-danh[data-qi-funds]>.qi-stones{font-size:calc(12px * var(--co-chu,1));padding-right:32px}
}
@container (min-width:480px){
  .hud-trang-thai .hud-danh[data-qi-funds]{grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;column-gap:12px}
  .hud-danh[data-qi-funds]>:not(:first-child):not(.qi-stones){grid-column:auto}
  .hud-danh[data-qi-funds]>.qi-stones{grid-column:3}
}
@media(orientation:landscape) and (max-height:520px) and (min-width:701px){
  .hud-danh[data-qi-funds]>.qi-stones{padding-right:6px}
}
.hud-trang-thai>.hud-thanh:has(>.hud-phu.chu-do:last-child){
  grid-template-columns:calc(62px * var(--co-chu,1)) minmax(20px,1fr) fit-content(55%);
}
.hud-trang-thai>.hud-thanh>.hud-phu.chu-do:last-child{
  white-space:normal;overflow-wrap:anywhere;min-width:0;line-height:1.2;justify-self:end;
}
.hud-trang-thai .qi-trials{cursor:pointer}
.qi-trials>:first-child{justify-self:start;border-bottom:1px dotted currentColor}
.qi-trials .hud-phu{color:#285d4f;font-variant-numeric:tabular-nums;font-size:.95em}
.qi-trials[data-empty] .hud-phu{color:var(--chu-do,#922721)}
.qi-trials[aria-expanded="true"]::after{
  grid-column:1/-1;content:attr(data-hint);padding:4px 7px;line-height:1.4;
  background:#99825a12;border-inline-start:2px solid #988355;
}
.mod-khoi-noi .qi-score{display:inline-flex;align-items:center;gap:7px;flex-wrap:wrap;line-height:1.3;pointer-events:none}
.mod-khoi-noi .qi-score svg{display:block;width:85px;height:17px;flex:none}
.mod-khoi-noi .qi-score strong{font-size:13px;color:#285d4f;white-space:nowrap}
.mod-khoi-noi .qi-score[data-stars="0"] strong,.mod-khoi-noi .qi-score[data-stars="1"] strong,.mod-khoi-noi .qi-score[data-stars="2"] strong,.mod-khoi-noi .qi-warn{color:var(--chu-do,#922721)}
.mod-khoi-noi .qi-cave-row{display:flex;align-items:center;flex-wrap:wrap;gap:2px 10px;font-size:13px;line-height:1.4}
.mod-khoi-noi .qi-cave-row button{padding:3px 4px;min-height:28px;background:transparent;border:0;box-shadow:none;font:inherit;color:#285d4f;text-decoration:underline;text-underline-offset:3px}
.mod-khoi-noi .qi-cave-help{line-height:1.45;padding:3px 7px;border-inline-start:2px solid #988355;white-space:pre-line}
.mod-khoi-noi .qi-herbs{color:#285d4f;font-size:13px;line-height:1.4}
.hud-the .qi-last{display:block;color:#246052;white-space:normal;font-weight:600}
.ui-bulk-sell-name .bnv-pham[data-qi-tag]{white-space:normal;line-height:1.25;overflow-wrap:anywhere}
.bnv-tui [data-qi-copies]>.bnv-sl:not(.qi-copy-total){display:none}
.bnv-tui .qi-copy-total{z-index:3;pointer-events:none}
/* The game also uses ::after for the Clear Pouch selection check. */
.bnv-tui .bnv-o[data-tui].deo-bo-khac:not(.danh-dau)::after{content:none}
.bnv-tui .bnv-o[data-tui].deo-bo-khac.danh-dau::after{width:auto;height:auto;border-radius:0;box-shadow:none}
[data-qi-owned].bnv-tt-anh{position:relative}
.qi-owned{
  position:absolute;top:1px;left:50%;transform:translateX(-50%);z-index:3;
  width:14px;height:14px;box-sizing:border-box;border:1px solid #fff8de;
  border-radius:50%;background:#126548;box-shadow:0 1px 2px #33231355;
  pointer-events:none;user-select:none;
}
.bnv-tt-anh>.qi-owned{width:18px;height:18px}
.qi-owned::before{content:'';position:absolute;left:32%;top:10%;width:24%;height:54%;
  border:solid white;border-width:0 2px 2px 0;transform:rotate(45deg)}
[data-qi-vessels].bnv-tt-anh{position:relative}
.qi-brew-marks{
  position:absolute;bottom:1px;left:1px;z-index:3;pointer-events:none;
  display:flex;gap:1px;line-height:0;user-select:none;
}
.qi-brew-badge{
  display:block;width:14px;height:14px;border-radius:3px;box-shadow:0 0 0 1px #fff6daaa;
  background-position:center;background-repeat:no-repeat;background-size:93%;
}
.qi-brew-wine{background-color:#7c352c;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%23fff9e7' stroke-linejoin='round' stroke-linecap='round' stroke-width='1.9'%3E%3Cpath d='M5.5 2h9l1 5a5.5 5.5 0 1 1-11 0zM10 13v5M6 18h8'/%3E%3Cpath fill='%23fff9e7' d='M5 7q2-1 5 0t5 0a5 5 0 0 1-10 0'/%3E%3C/g%3E%3C/svg%3E")}
.qi-brew-tea{background-color:#245e46;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke='%23fff9e7' stroke-linejoin='round' stroke-linecap='round' stroke-width='2'%3E%3Cpath d='M2 8h12v2a6 6 0 0 1-12 0zM14 8h2a2.5 2.5 0 0 1 0 5h-2.5M2 18h13M6 5c-1-2 1-2 0-4M10 5c-1-2 1-2 0-4'/%3E%3C/g%3E%3C/svg%3E")}
/* Stack beside the quantity on narrow pouch and shop tiles. */
.bnv-o[data-qi-vessels]{container-type:inline-size}
@container (max-width:54px){
  .bnv-o>.qi-brew-marks{flex-direction:column}
  .bnv-o>.qi-brew-marks>.qi-brew-badge{width:clamp(9px,50cqw - 10px,14px);height:clamp(9px,50cqw - 10px,14px)}
  .bnv-o:has(.ui-item-lock)[data-qi-vessels][data-qi-tag]>.qi-brew-marks{left:auto;right:1px;top:1px;bottom:auto;flex-direction:row}
}
@container (max-width:42px){
  .bnv-o:has(.ui-item-lock)[data-qi-vessels][data-qi-tag]>.qi-brew-marks{flex-direction:column}
}
.qi-vessel-icon>.qi-brew-marks>.qi-brew-badge{width:11px;height:11px}
.ui-card-media>.qi-vessel-icon>.qi-brew-marks>.qi-brew-badge{width:14px;height:14px}
.qi-small:not([data-qi-tag]):not([data-qi-vessels]){display:contents}
.qi-small{display:inline-flex;position:relative;vertical-align:middle;flex:none}
[data-qi-tag]::before{
 content:attr(data-qi-tag);pointer-events:none;display:inline-block;box-sizing:border-box;width:max-content;height:auto;max-width:none;max-height:none;overflow:visible;
 font-size:10px;font-weight:bold;line-height:1.15;color:#fffef5;background:#146353;text-shadow:none;
 border-radius:3px;padding:1px 3px;z-index:3;box-shadow:0 0 0 1px #fff6da99;white-space:nowrap;
}
.bnv-tt-anh[data-qi-tag]{position:relative}
.bnv-tt-anh[data-qi-tag]::before,.bnv-o[data-qi-tag]::before,.qi-small[data-qi-tag]::before{position:absolute;inset:1px auto auto 1px}
.bnv-pham[data-qi-tag]::before{position:static;vertical-align:.1em;margin-inline-end:4px}
.ui-item-mini[data-qi-tag]::before,.qi-small[data-qi-tag]::before{font-size:8px;padding:1px 2px;inset:-2px auto auto -1px}
[data-qi-tag="Tiến"]::before{background:#863519}
[data-qi-tag="Trợ"]::before{background:#865620}
[data-qi-tag="Ăn"]::before{background:#3b596c}
.bnv-o[data-qi-tag]:has(.ui-item-lock)::before{inset:18px auto auto 1px}
[data-qi-tag="Luyện"]::before{background:#54417c}
/* A vector avoids missing emoji fonts in the Android web view. */
[data-qi-tag][data-qi-craft]::before{
  content:attr(data-qi-craft);display:inline-block;vertical-align:middle;
  height:15px;min-width:15px;line-height:15px;padding:0 2px 0 15px;
  background:#80450f url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PGcgZmlsbD0iI2ZmZjllNyI+PHJlY3QgeD0iMTAiIHk9IjEiIHdpZHRoPSI0IiBoZWlnaHQ9IjUiIHJ4PSIuNyIgdHJhbnNmb3JtPSJyb3RhdGUoMCAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSg0NSAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSg5MCAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSgxMzUgMTIgMTIpIi8+PHJlY3QgeD0iMTAiIHk9IjEiIHdpZHRoPSI0IiBoZWlnaHQ9IjUiIHJ4PSIuNyIgdHJhbnNmb3JtPSJyb3RhdGUoMTgwIDEyIDEyKSIvPjxyZWN0IHg9IjEwIiB5PSIxIiB3aWR0aD0iNCIgaGVpZ2h0PSI1IiByeD0iLjciIHRyYW5zZm9ybT0icm90YXRlKDIyNSAxMiAxMikiLz48cmVjdCB4PSIxMCIgeT0iMSIgd2lkdGg9IjQiIGhlaWdodD0iNSIgcng9Ii43IiB0cmFuc2Zvcm09InJvdGF0ZSgyNzAgMTIgMTIpIi8+PHJlY3QgeD0iMTAiIHk9IjEiIHdpZHRoPSI0IiBoZWlnaHQ9IjUiIHJ4PSIuNyIgdHJhbnNmb3JtPSJyb3RhdGUoMzE1IDEyIDEyKSIvPjxjaXJjbGUgY3g9IjEyIiBjeT0iMTIiIHI9IjYuMyIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmOWU3IiBzdHJva2Utd2lkdGg9IjQuNyIvPjwvZz48L3N2Zz4=") 1px center/13px 13px no-repeat;
}
[data-qi-tag][data-qi-craft=""]::before{padding-right:0}
.bnv .bnv-ds[data-qi-foundation]{display:flex;flex-direction:column;reading-flow:flex-visual}
.bnv .bnv-ds[data-qi-foundation]>div{flex-shrink:0}
.bnv [data-qi-foundation]>[data-qi-time]{order:1}
.bnv [data-qi-foundation]>[data-qi-rate]~div:not([data-qi-time]){order:2}
.bnv div[data-qi-time]{flex-wrap:wrap;row-gap:2px;cursor:pointer}
.bnv div[data-qi-time]>dd{border-bottom:1px dotted currentColor;color:#146353}
.bnv div[data-qi-late]>dd{color:var(--chu-do,#922721)}
.bnv .bnv-tiles:has(>[data-qi-time][aria-expanded="true"])::after,
.bnv .bnv-ds>div[data-qi-time][aria-expanded="true"]::after{
 content:attr(data-qi-time);white-space:pre-line;flex:1 1 100%;font-size:.91em;
 padding:4px 7px;line-height:1.42;background:#99825a12;border-inline-start:2px solid #988355;
}
.bnv .bnv-tiles[data-qi-detail]:has(>[data-qi-time][aria-expanded="true"])::after{
 content:attr(data-qi-detail);order:1;grid-column:1/-1;overflow-wrap:anywhere;
}
`;
function fold(e) {
  if (e.type === 'keydown' && !['Enter',' '].includes(e.key)) return;
  e.preventDefault(); e.stopPropagation();
  const el = e.currentTarget;
  el.setAttribute('aria-expanded',String(el.getAttribute('aria-expanded')!=='true'));
}
function decorate() {
  const card = document.querySelector('.bnv');
  if (!card) return;
  for (const dt of card.querySelectorAll('.bnv-ds dt,.bnv-tiles dt')) {
    if (dt.textContent !== ROW || !prognosis) continue;
    const el = dt.parentElement;
    // The game's stat hook only covers combat rows. Keep those nodes in
    // React's control and place the estimate after the annual rate via CSS.
    const group = el.parentElement;
    const rate = Array.from(group.children).find(row =>
      row.querySelector('.character-rate-info') ||
      /^(Cultivation( \/ yr)?|Tu (?:luyện|vi)( \/ năm)?)$/i.test(row.querySelector('dt')?.textContent?.trim() || '')
    );
    group.toggleAttribute('data-qi-foundation',!!rate);
    if(group.classList.contains('bnv-tiles'))group.dataset.qiDetail=prognosis.detail;
    if (rate) rate.toggleAttribute('data-qi-rate',true);
    if (!el.hasAttribute('data-qi-time')) {
      el.addEventListener('click',fold);
      el.addEventListener('keydown',fold);
      el.setAttribute('role','button');
      el.setAttribute('aria-expanded','false');
      el.tabIndex = 0;
    }
    el.dataset.qiTime = prognosis.detail;
    el.toggleAttribute('data-qi-late',prognosis.value.startsWith('!'));
    el.setAttribute('aria-label', ROW + ' ' + prognosis.value + '. ' + prognosis.detail);
  }
}
function attach() {
  const style = document.createElement('style');
  style.id = 'quiet-insight-styles';
  style.textContent = sheet;
  document.head.appendChild(style);
  const selector=trialCard+',.bnv,.bnv-tt,.mod-ct>.mota,'+badgeTargets;
  let pending = false;
  function plan() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(()=>{
      pending=false;
      safe('Spirit Stones',updateStones);
      safe('Trials bar',updateTrials);
      safe('delivery notice',updateDeliveryNotice);
      safe('mod overview',qiModOverview);
      safe('character panel',decorate);
      safe('resource badges',decorateItems);
      safe('brewing indicators',qiStyleBrews);
    });
  }
  const changes = new MutationObserver(records => {
    if(pending) return;
    for (const change of records) {
      if (change.type==='attributes') {
        if (change.target.matches('.qi-item,[data-qi-tag],[data-qi-vessels],[data-tui]')) return plan();
        continue;
      }
      if (change.target.matches?.(trialCard) || change.target.closest?.('.bnv,.bnv-tt,.qi-item,.mod-ct>.mota')) return plan();
      for (const el of change.addedNodes) {
        if (el.nodeType === 1 && (el.matches(selector) || el.querySelector(selector))) return plan();
      }
    }
  });
  changes.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-tui','class']});
  safe('visit tracking',trackVisits);
  tt.subscribe(()=>{
    cached=null;
    safe('visit tracking',trackVisits);
    if(document.querySelector(selector)) plan();
  });
  plan();
}
function displayHook(name, fn) {
  safe(name+' registration',()=>mod.modify(name,(args)=>{
    const value = args.value;
    if (!live) return value;
    return safe(name,()=>fn(value,args),value);
  }));
}
// Small outlined stars stay legible even on devices without a star glyph.
function starBadge(doc, view) {
  const box=doc.createElement('span');
  box.className='qi-score';
  box.dataset.stars=view.stars;
  const svgNS='http://www.w3.org/2000/svg';
  const svg=doc.createElementNS(svgNS,'svg');
  svg.setAttribute('viewBox','0 0 100 20');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label',view.stars+' trên 5 sao');
  for(let i=0;i<5;i++) {
    const star=doc.createElementNS(svgNS,'path');
    star.setAttribute('d','M10 1.4 12.7 7 19 7.9 14.4 12.3 15.5 18.6 10 15.6 4.5 18.6 5.6 12.3 1 7.9 7.3 7Z');
    star.setAttribute('transform','translate('+(i*20)+' 0)');
    star.setAttribute('fill',i<view.stars?'#b77b17':'none');
    star.setAttribute('stroke',i<view.stars?'#855407':'#897d65');
    star.setAttribute('stroke-linejoin','round');
    star.setAttribute('stroke-width','1.25');
    svg.appendChild(star);
  }
  const speed=doc.createElement('strong');
  speed.textContent=view.speed;
  box.append(svg,speed);
  return box;
}
function addPlace(host) {
  if (!live || tt.phase === 'boot') return;
  const section = host.closest('details');
  const heading = section?.querySelector('summary');
  const doc = host.ownerDocument;
  let badge, signature, expanded=false;
  function render() {
    const view = safe('place',()=>{
      const here = tt.game.noiView?.()?.slot ?? tt.state().run?.viTri;
      return here ? caveAt(here) : null;
    });
    if (section) section.hidden = !view;
    const next=JSON.stringify(view);
    if (signature===next && badge?.parentElement) return;
    signature=next;
    badge?.remove();
    host.replaceChildren();
    if (!view) return;
    badge=starBadge(doc,view);
    (heading||host).appendChild(badge);
    if (view.warning) {
      const warn=doc.createElement('div');
      warn.className='qi-warn';
      warn.textContent=view.warning;
      host.appendChild(warn);
    }
    if (!view.rate) return;
    const row=doc.createElement('div'),btn=doc.createElement('button'),info=doc.createElement('div');
    row.className='qi-cave-row';
    row.textContent=(view.label?view.label+' · ':view.own?'Động phủ của ngươi · ':'')+view.rate;
    info.className='qi-cave-help';
    info.textContent=[
      view.breakdown,
      ...(view.manor?['Hạng này được tính theo cảnh giới hiện tại của ngươi. Nơi được xếp hạng vẫn có thể hết đất xây phủ đệ.']:[]),
      'So sánh tốc độ tu luyện với động phủ thường ở nơi có linh khí trung bình.',
      '0★  Không thể lập động phủ',
      '1★  Chậm hơn trên 15%',
      '2★  Chậm hơn tối đa 15%',
      '3★  Bằng mức chuẩn hoặc nhanh hơn dưới 15%',
      '4★  Nhanh hơn từ 15% đến dưới 40%',
      '5★  Nhanh hơn ít nhất 40%',
      'Xếp hạng này không tính độ an toàn hay xác suất đột phá.',
      ...(gardens?['Linh dược lớn theo hạng lúc gieo. Ở 4 sao, cây lớn nhanh hơn 10%. Ở 5 sao, cây lớn nhanh hơn 25%.']:[])
    ].join('\n');
    btn.type='button';
    function showDetails(){
      info.hidden=!expanded;
      btn.textContent=expanded?'Ẩn chi tiết':'Chi tiết';
      btn.setAttribute('aria-expanded',String(expanded));
    }
    btn.addEventListener('click',ev=>{ev.stopPropagation();expanded=!expanded;showDetails()});
    showDetails();
    row.appendChild(btn);
    host.appendChild(row);
    if (view.herbs) {
      const note=doc.createElement('div');
      note.className='qi-herbs';
      note.textContent=view.herbs;
      host.appendChild(note);
    }
    host.appendChild(info);
  }
  render();
  const stop=tt.subscribe(render);
  return ()=>{stop?.();badge?.remove();};
}
// The game shares one speed between animation playback and the Auto timer.
// Keep the native preference at 5 when an extra speed is selected so older
// versions still have a valid speed. Leave both combat engines untouched.
function setupBattleSpeed(handle) {
  const fx='hud/fx/CombatFx',auto='hud/screens/combat/CombatAutomation';
  const hooks=handle.patchable('hud/');
  const has=(path,name)=>hooks.some(f=>f.path===path&&f.names?.includes(name));
  if(!has(fx,'useCombatPlayback')||!has(auto,'CombatAutomation')||
     typeof tt.React?.useSyncExternalStore!=='function')
    throw Error('Bản game này dùng các tốc độ chiến đấu mặc định.');
  const key=ID+'.combatSpeed.1';
  const modes=[1,2,3,5,10,20],listeners=new Set();
  const subscribe=fn=>{listeners.add(fn);return ()=>listeners.delete(fn)};
  const saved=safe('battle preference',()=>localStorage.getItem(key));
  let extra=saved==='10'?10:saved==='20'?20:5,ready=false;
  const snapshot=()=>extra;
  function choose(value) {
    if(value===extra)return;
    extra=value;
    safe('save battle speed',()=>{
      if(value===5)localStorage.removeItem(key);
      else localStorage.setItem(key,String(value));
    });
    for(const redraw of listeners)redraw();
  }
  const regular=b=>ready&&b&&!b.pvp&&!b.spectate;
  function useSpeed(battle,base) {
    const value=tt.React.useSyncExternalStore(subscribe,snapshot,snapshot);
    return regular(battle)&&base===5?value:base;
  }
  handle.patch(fx,'useCombatPlayback',original=>function(battle,base,...rest){
    return original.call(this,battle,useSpeed(battle,base),...rest);
  });
  handle.patch(auto,'CombatAutomation',original=>function(props,...rest){
    const {s,speed:base,onSpeedChange}=props, speed=useSpeed(s,base);
    const tree=original.call(this,speed===base?props:{...props,speed},...rest);
    if(!regular(s)||!tree||typeof onSpeedChange!=='function'||!modes.includes(base))return tree;
    return safe('battle speed button',()=>{
      const R=tt.React,rows=tree.props.children;
      if(!Array.isArray(rows))return tree;
      const bar=rows.find(el=>el?.props?.className==='combat-automation-nut');
      const buttons=bar?.props?.children,btn=buttons?.[0];
      if(!Array.isArray(buttons)||btn?.type!=='button'||btn.props.children?.[0]!=='×')return tree;
      const next=modes[(modes.indexOf(speed)+1)%modes.length];
      const button=R.cloneElement(btn,{
        'aria-label':'Tốc độ chiến đấu ×'+speed+'. Chuyển sang ×'+next,
        title:'Tốc độ chiến đấu · ×1 / ×2 / ×3 / ×5 / ×10 / ×20 · Ghi nhớ cho các trận sau',
        onClick:()=>{
          if(next>5){choose(next);return}
          choose(5);
          onSpeedChange(next);
        }
      });
      const updated=R.cloneElement(bar,{},button,...buttons.slice(1));
      return R.cloneElement(tree,{},...rows.map(el=>el===bar?updated:el));
    },tree);
  });
  ready=true;
  handle.log?.('Thêm tốc độ chiến đấu ×10 và ×20');
}
(window.tuTienMods = window.tuTienMods || []).push({
  id:ID, name:'Quiet Insight · Tiếng Việt', version:'1.5.22', apiVersion:1,
  boot(api,handle) {
    tt=api;mod=handle;
    setupItems(handle);
    safe('pill realm hints',()=>setupPillRealms(handle));
    safe('meridian layout reserve',()=>setupLayoutReserve(handle));
    safe('layout protection at other sellers',()=>qiOtherLayoutSales(handle));
    safe('apothecary preview',()=>setupApothecary(handle));
    safe('balanced bed prices',()=>setupBedPrices(handle));
    if(typeof setupTrackingUI==='function')safe('tracking controls',()=>setupTrackingUI(handle));
    if(typeof setupDelivery==='function')safe('prepaid orders',()=>setupDelivery(handle));
    if(typeof setupStockUI==='function')safe('stock delivery controls',()=>setupStockUI(handle));
    if(typeof setupStoreUI==='function')safe('shop delivery controls',()=>setupStoreUI(handle));
    safe('mark for sale',()=>qiSaleUI(handle));
    safe('extra speeds',()=>setupBattleSpeed(handle));
    safe('master list',()=>setupMasters(handle));
    safe('hunt preview',()=>setupHuntDrops(handle));
    safe('travel display',()=>setupVisits(handle));
    safe('place controls',()=>qiSetupPlaceFilters(handle));
    safe('herb growth',()=>setupGardens(handle));
    safe('manor cave preview',()=>qiSetupManors(handle));
    safe('material reserve',()=>qiSetupReserve(handle));
    safe('vassal tribute',()=>qiSetupTribute(handle));
    loadStipends();
    safe('clan treasury',()=>qiSetupTreasury(handle));
    safe('home crafting',()=>setupLocalRecipes(handle));
    safe('manual brewing',()=>setupManualBrewing(handle));
    safe('family collection',()=>setupCollection(handle));
    safe('sect stipends',()=>setupStipends(handle));
    displayHook('characterStats', (rows)=>{
      prognosis=forecast();
      if (!prognosis || !Array.isArray(rows)) return rows;
      return [...rows,{key:ID+'_time',label:ROW,value:prognosis.value}];
    });
    displayHook('mapTooltip',(rows,info)=>{
      if (!info.slot) return rows;
      const label=caveTooltip(caveAt(info.slot));
      const fishing=safe('fishing card',()=>fishingText(info.slot));
      if(fishing?.length) label.unshift(...fishing);
      if(compactVisits()) {
        const note=visitNote(info.slot);
        if(note) label.unshift(note);
      }
      return label?.length ? [...rows,...label] : rows;
    });
    displayHook('itemCard',(card,info)=>{
      if (!info.item || info.piece) return card;
      const use=pouchView().tags.get(info.item);
      const herb=safe('herb estimate',()=>herbPreview(info.item));
      const brews=safe('brew recipes',()=>qiBrewHints(info.item),[]);
      if (!use && !herb && !brews.length) return card;
      return {...card,extra:[...(card.extra||[]), ...brews, ...(herb?[herb]:[]), ...(use?use.detail.split('\n'):[])]};
    });
  },
  ready(api,handle) {
    if (live) return;
    tt=api;mod=handle;live=true;
    for(const fn of estateReadyListeners)fn();
    // Restoring a save can mount the location panel before the map finishes
    // loading. Register it here so its first render can read and subscribe.
    safe('place registration',()=>handle.ui.addSlot('placeInfo',{
      id:'cave',title:'Xếp hạng động phủ',mount:addPlace
    }));
    safe('fishing markers',()=>handle.ui.addSlot('mapLayer',{
      id:'fishing',title:'Điểm câu cá',mount:fishingLayer
    }));
    safe('map filters',qiStartPlaceFilters);
    safe('mobile interface',attach);
    if(orders.size)safe('tending status',()=>handle.ui.addPanel({id:'tending_status',title:'Tình hình chăm sóc',mount:tendingStatus}));
    if(qiTreasuryOrders.size)safe('clan withdrawal status',()=>handle.ui.addPanel({id:'clan_draw',title:'Rút linh thạch từ kho gia tộc',mount:qiTreasuryPanel}));
    if(stipends.size)safe('stipend status',()=>handle.ui.addPanel({id:'stipend_status',title:'Tình hình lĩnh bổng lộc',mount:stipendStatus}));
    safe('craft targets',()=>handle.ui.addPanel({id:'targets',title:'Theo dõi và giao hàng',mount:mountTargets}));
  }
});
})();
