// Quiet Insight 1.5.0  |  Myriad Fates, mod API v1
// Display helpers and local crafting targets. Optional faster herbs and clan collection.
(() => {
'use strict';
const ID = 'quiet_insight';
const ROW = 'Time to next realm';
let tt, mod, live = false;
const errors = new Set();
function safe(key, body, otherwise) {
  try { return body(); }
  catch (err) {
    if (!errors.has(key)) {
      errors.add(key);
      mod?.log?.('Quiet Insight · ' + key + ' unavailable. ' + String(err?.message || err).slice(0,135));
    }
    return otherwise;
  }
}
function read(fn) {
  if (!live || !tt.state().run || tt.state().run.ketThuc) return;
  return tt.game.read(ctx => fn(ctx, tt.core.index));
}
const rounded = (v,d=2) => String(Number(v.toFixed(d)));
const times = n => '×' + rounded(n,3);
function duration(y) {
  if (!(y >= 0 && Number.isFinite(y))) return '—';
  const m = Math.ceil(y * 12 - 1e-7);
  if (m < 12) return m + ' mo';
  if (m > 1200) return rounded(m / 12, 1) + ' yr';
  return Math.floor(m / 12) + 'y' + (m % 12 ? ' ' + m % 12 + 'm' : '');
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
  if(!sow) throw new Error('Manual planting (gieoLinhDien) is missing. Growth unchanged.');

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
  handle.log?.('Faster cave herbs active · '+(useClock?'planting timer':'new cave plots')+' · 4★ +10%, 5★ +25%');
}
// Independent orders belong to one life and one manor on this device.
// Core patches register at boot. Keep an unmodified session display-only
// until the player explicitly asks the family to collect something.
const orderStorage=ID+'.tending.1';
const zones=['pond','coop','brew'];
const orderKey=(run,slot,dp)=>JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,slot,dp.namLap]);
let orders=new Map(), collectionReady=false, estateUI=false;
function loadOrders() {
  const data=JSON.parse(localStorage.getItem(orderStorage)||'[]');
  if (!Array.isArray(data)) return;
  const list=new Map();
  for (const row of data) {
    if(!Array.isArray(row)||typeof row[0]!=='string'||!Array.isArray(row[1]))continue;
    const active=zones.filter(z=>row[1].includes(z));
    if(active.length)list.set(row[0],active);
  }
  orders=list;
}
function writeOrders(next) {
  if(next.size)localStorage.setItem(orderStorage,JSON.stringify([...next]));
  else localStorage.removeItem(orderStorage);
  orders=next;
}
function estateInfo(run,slot,dp,zone) {
  const lib=tt.core.index;
  const description={
    pond:'Your family stores young fish. Breeding fish stay in the pond.',
    coop:'Your family stores coop goods. Birds stay in the coop.',
    brew:'Your family stores finished tea and wine. Start new batches yourself.'
  }[zone];
  const blocked=id=>id&&!lib.khoConCho(dp,id);
  const full=zone==='brew'?dp.brew.some(b=>b&&blocked(tt.content.brewRecipes.get(b.recipe)?.output?.item)):
    dp[zone].some(p=>p&&blocked(lib.penProduct({run,content:tt.content},zone,p.item)));
  return full?'Make room in the manor storehouse to collect new goods.':description;
}
function FamilySwitch({zone,place,info}) {
  const R=tt.React,h=R.createElement;
  const [,refresh]=R.useReducer(n=>n+1,0);
  const [err,error]=R.useState('');
  const active=orders.get(place)||[], on=active.includes(zone);
  function change(checked) {
    safe('tending switch',()=>{
      const next=new Map(orders);
      const group=zones.filter(k=>k===zone?checked:active.includes(k));
      if(group.length)next.set(place,group);else next.delete(place);
      try {writeOrders(next);error('');refresh()}
      catch {error('Could not save the change on this device. The previous setting still applies.')}
    });
  }
  async function restart(){
    try {
      if (localStorage.getItem('tu-tien:mods.booting')) {
        error('Please wait for startup to finish, then try again.');return;
      }
      if (await tt.game.saveAllNow()!==true)throw Error();
      window.location.reload();
    } catch {error('Could not confirm a save. Save the game and reload when ready.')}
  }
  const start=!collectionReady&&orders.size>0;
  const stop=collectionReady&&!orders.size&&!gardens;
  const Toggle=tt.hud?.['ui/Toggle']?.Toggle;
  const label='Hand to family to tend';
  const control=Toggle?h(Toggle,{checked:on,onChange:change},label):
    h('label',{className:'ui-toggle'+(on?' bat':'')},
      h('input',{type:'checkbox',checked:on,onChange:e=>change(e.target.checked)}),
      h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,label));
  const hint=start?(on?'Save and reload to start tending. PvP Sparring will be unavailable.':'Manual collection here. Reload to start tending the other facilities.'):
    stop?'Collection stopped. Reload to restore Sparring if no other mod changes the rules.':
    on?info:orders.size?'Manual collection here.':'Manual collection. Enabling family tending disables PvP Sparring.';
  return h('div',{'data-qi-tending':zone},
    h('div',{className:'estate-tend'},control),
    h('div',{className:'qi-tend-note','aria-live':'polite'},err||hint),
    (start||stop)&&h('button',{type:'button',className:'qi-reload',onClick:restart},'Save and reload'));
}
// A lost clan seat or an old life must not leave an inaccessible order
// blocking Sparring. Only the estate tabs can turn collection on.
function tendingStatus(root) {
  const doc=root.ownerDocument, message=doc.createElement('p'),reset=doc.createElement('button');
  message.textContent='Manage each switch in Mountain Estate → Pond, Coop or Brewing. To remove orders from inaccessible manors, clear all three choices for every life on this device. This leaves Spirit Fields alone.';
  reset.className='qi-reload';reset.type='button';reset.textContent='Clear all tending orders';
  let confirm=false;
  reset.onclick=()=>{
    if(!confirm){confirm=true;reset.textContent='Confirm clearing orders for all lives';return}
    try {
      writeOrders(new Map());reset.remove();
      message.textContent='Orders cleared. Save and reload to apply the change to Sparring.';
    } catch {message.textContent='Could not clear orders on this device.'}
  };
  root.append(message,reset);
}
function setupEstateUI(handle) {
  const screen='hud/screens/estate/EstateScreen';
  if(!handle.patchable('hud/').some(f=>f.path===screen&&f.names?.includes('EstateScreen')))return;
  handle.patch(screen,'EstateScreen',original=>function(props){
    const base=original.apply(this,arguments);
    if(!live||!base)return base;
    return safe('estate controls',()=>{
      const R=tt.React,{run,dp}=props,slot=run.viTri,rows=base.props.children;
      if(!Array.isArray(rows))return base;
      const zone=rows.find(r=>r?.props?.className==='estate-tabs')?.props?.value;
      const body=rows.find(r=>r?.props?.className==='estate-body');
      if(!zones.includes(zone)||!Array.isArray(dp?.[zone])||!Array.isArray(body?.props?.children))return base;
      if(!clanEstate({run,content:tt.content},slot,dp,tt.core.index))return base;
      const place=orderKey(run,slot,dp);
      const info=safe('estate storage',()=>estateInfo(run,slot,dp,zone),'Family collection is on.');
      const control=R.createElement(FamilySwitch,{key:place+zone,zone,place,info});
      const [intro,...rest]=body.props.children;
      // Keep the original controls and avoid promising that auto-collected brews go to the pouch.
      const text=zone==='brew'&&R.isValidElement(intro)
        ?R.cloneElement(intro,{},'Brew tea or wine with herbs from your pouch. The family can store finished batches for you.')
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
function setupCollection(handle) {

  const path='core/progress/estate';
  const hooks=handle.patchable('core/').find(f=>f.path===path)?.names;
  if (!['advancePen','tendSeatField'].every(k=>hooks?.includes(k)))
    throw Error('Estate hooks missing. Use manual collection.');

  safe('saved orders',loadOrders);
  setupEstateUI(handle);
  if(!estateUI||(!orders.size&&!gardens))return;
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
  function collect(ctx,slot,dp) {
    if (!live || ctx?.readOnly || !ctx?.run || ctx.run.ketThuc || !dp || !orders.size) return;
    const lib=tt.core.index,now=ctx.run.nam;
    if (!Number.isFinite(now) || !clanEstate(ctx,slot,dp,lib)) return;
    const enabled=orders.get(orderKey(ctx.run,slot,dp));
    if (!enabled?.length) return;
    if (typeof lib.noteEstateYield!=='function') throw Error('Estate records missing.');
    const valid=id=>id && ctx.content.items.has(id) && lib.khoConCho(dp,id);
    function store(id,count) {
      if (!valid(id) || !Number.isSafeInteger(count) || count<1) return false;
      const old=dp.kho[id]??0;
      if (!Number.isSafeInteger(old) || old<0 || !Number.isSafeInteger(old+count)) return false;
      dp.kho[id]=old+count;
      return true;
    }
    for (const zone of ['pond','coop']) if(enabled.includes(zone)) for (const pen of dp[zone]??[]) {
      if (!pen?.nest) continue;
      const count=units(pen,now,lib);
      if (!store(lib.penProduct(ctx,zone,pen.item),count)) continue;
      pen.nest=0;
      lib.noteEstateYield(dp,now,'animals',count);
    }
    if(!enabled.includes('brew')) return;
    // The native yield counter records batches, not individual bottles.
    // Never spend another recipe's ingredients or restart a vessel.
    for (const [i,batch] of (dp.brew??[]).entries()) {
      if (!batch || !lib.brewReady(batch,now)) continue;
      const out=ctx.content.brewRecipes.get(batch.recipe)?.output;
      if (!out || !store(out.item,out.count)) continue;
      dp.brew[i]=null;
      lib.noteEstateYield(dp,now,'brews',1);
    }
  }
  handle.patch(path,'tendSeatField',original=>function(ctx,slot,dp){
    const result=original.apply(this,arguments);
    safe('family collection',()=>collect(ctx,slot,dp));
    return result;
  });
  collectionReady=true;
  handle.log?.('Family tending available · Pond, Coop and Brewing have independent switches.');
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
      return 'Sow here · ≈ '+duration(years)+' (herb growth +'+bonus+'%)';
    return 'Sow here · Herb growth +'+bonus+'%';
  });
}

function caveSpeed(factor) {
  const delta = (factor-1)*100;
  if (Math.abs(delta) < 1e-7) return 'Standard speed';
  const p = Math.abs(delta);
  return (p<0.1 ? '<0.1' : rounded(p,1))+'% '+(delta>0?'faster':'slower');
}
function caveTooltip(view) {
  if (!view) return [];
  const stars = '★'.repeat(view.stars)+'☆'.repeat(5-view.stars);
  const lines = [(view.own?'Your cave ':'Cave ')+stars+' · '+view.speed];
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
    const own = ownedCave(ctx,slot,lib);
    const type = lib.placeKind(ctx,run,slot)?.id;
    const terrain = type === 'noi.son_thuy' ? 'son_thuy' : type === 'noi.phe_tich' ? 'phe_tich' : 'trong';
    if (!own && type && !['noi.son_thuy','noi.phe_tich','noi.hoang_da'].includes(type)) return;
    if (!own && lib.isAbyss?.(ctx,slot)) return {stars:0,speed:'Unavailable',warning:'Cannot build in the abyss'};
    const danger = lib.mucHiem(lib.doChenh(ctx,run,slot));
    if (!own && danger?.id === 'tu_dia') return {stars:0,speed:'Unavailable',warning:'Death zone · Cannot build here'};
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
      herbs:growth?'Herb growth +'+growth+'% · New plantings':'',
      rate:'≈ '+rounded(rate)+' cultivation/year', qi:qi.ten+' qi',
      breakdown:'Site '+times(site)+' · '+qi.ten+' qi '+times(qi.heSo)+' = '+times(factor),
      warning:block ? 'Cannot build here now' : ''
    };
  });
}

function forecast() {
  return read((ctx, lib) => {
    const nv = ctx.run.nhanVat;
    const max = lib.CANH_GIOI_MAX ?? lib.CANH_GIOI.length - 1;
    if (nv.canhGioi >= max) return { value:'Final realm', detail:'No higher major realm is listed.' };
    const next = lib.canhGioi(nv.canhGioi + 1);
    const current = tt.game.cultivationAtLocation();
    const rate = current?.tuViNam;
    if (!(rate > 0) || current.chan) {
      return {value:'Paused', detail:current?.chan || 'Seclusion is unavailable here.'};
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
    const lines = [next.ten + ' · ' + (study > 0.00001 ? duration(study)+' to prepare' : 'Cultivation full')
      +' + '+duration(attempt)+' for one successful attempt.'];
    if (stage + 0.00001 < need) lines.push('Next stage in about ' + duration(years(stage)) + '.');
    lines.push('Here, ' + rounded(rate) + '/yr' + (study > trials
      ? (trials > 0 ? ' for ' + duration(trials) + ', then ' : ' before slowdown, now ') +
         rounded(rate*slow) + '/yr with trials depleted.' : '.'));
    lines.push('Includes bottlenecks. Assumes uninterrupted seclusion here, no pills and all other requirements met.');
    if (total >= left) lines.push('Longer than your remaining lifespan at this pace.');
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
      const branches = form?.needsTransform?.(pet) ? [] : growth.evolveBranches(data, pet);
      for (const branch of branches) {
        const target = data.enemies.get(branch.id)?.ten;
        const materials = growth.evolveMaterials(data, preview, pet, branch);
        for (const [id, qty] of Object.entries(materials)) {
          const route = target ? name + ' → ' + target : name;
          mark(id, 6, 'Evo', route + ' · Evolution material ×' + qty);
        }
      }
      if (form?.needsTransform?.(pet)) {
        for (const id of form.transformRelics(data, pet)) {
          mark(id, 6, 'Evo', name + ' · Relic option for Human Form');
        }
      } else {
        const realm = growth.evolvedRealm?.(data, preview, pet) ?? next;
        for (const id of growth.evolveAuxOptions?.(data, pet, realm) ?? []) {
          mark(id, 3.5, 'Aid', name + ' · Optional material for the next evolution');
        }
      }
    }

    meals.push((id, item) => {
      const standard = item.cho_an?.loai?.includes(pet.kind);
      if (canFeed) {
        if (gu) {
          const food = swarm.swarmFood(data, pet, item);
          if (food?.fit === 'fit') {
            mark(id, 4, 'Fav', name + ' · Preferred Gu food, double swarm refill');
          } else if (food) {
            mark(id, 2, 'Feed', name + (food.fit === 'off'
              ? ' · Other Gu food, half cultivation' : ' · Gu food'));
          }
        } else if (standard) {
          const favorite = spirit.isPet(pet) && spirit.isFavoriteFood({ content: data }, pet, id);
          mark(id, favorite ? 4 : 2, favorite ? 'Fav' : 'Feed', name + (favorite ? ' · Favorite food' : ' · Beast food'));
        }
      }
      if (standard && familiar.isTreatItem?.(data, pet, id)) {
        if (remaining > 0) {
          mark(id, 3, 'Train', name + ' · Bloodline training, ' + remaining +
            ' more food item' + (remaining === 1 ? '' : 's') + ' plus spirit stones');
        } else if (!canFeed) {
          mark(id, 1, 'Train', name + ' · Suitable grade for skill changes');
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
    if (owner.lockedItems?.includes(id)) lines.add('Item locked');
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
    const stored=safe('local visit history',()=>JSON.parse(localStorage.getItem(key)||'{}'),{});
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
  if(dirty) safe('local visit history',()=>localStorage.setItem(key,JSON.stringify(book.dates)));
}
function visitNote(slot) {
  if(!live || !slot) return;
  const run=tt.state().run;
  if(!run || run.ketThuc) return;
  if(run.viTri===slot) return 'Visiting now';
  if(!run.daKhamPha?.includes(slot)) return 'Not yet visited';
  let date=notebook?.key===visitKey(run)?notebook.dates[slot]:undefined;
  if(!Number.isFinite(date)) {
    // An established cave may retain an actual visit date from before install.
    date=read((ctx,lib)=>ownedCave(ctx,slot,lib)?.lastVisit);
  }
  if(Number.isFinite(date) && date<=run.nam) {
    const year=Math.floor(date);
    const month=Math.min(12,Math.floor((date-year)*12+1e-7)+1);
    return 'Last visit Y'+year+' M'+month;
  }
  // Only use the structured travel events, never a mention in quest text.
  // The log rounds years, so there is no reliable month for these entries.
  const log=run.log || [];
  for(let i=log.length-1;i>=0;i--) {
    const {msg,nam}=log[i];
    if(!msg || !Number.isFinite(nam) || nam>run.nam+0.051) continue;
    const id=msg.k==='Thuyền tuyến {tuyen} cập bến {ben}.' ? msg.p?.ben?.noi :
      ['Ngươi đi tới {noi} ({thoi}).','Ngươi đi tới {noi} ({thoi}, có qua đò).',
       'Ngươi truyền tống tới {noi} (0,05 năm).'].includes(msg.k) ? msg.p?.noi?.noi : null;
    if(id===slot) return 'Last visit ≈ Y'+Math.floor(nam);
  }
  return 'Last visit unknown';
}
function setupVisits(handle) {
  handle.patch('hud/MapPanel','NodeInfo',base=>function(props) {
    const panel=base.call(this,props);
    if(!live || !panel) return panel;
    return safe('visit line',()=>{
      const R=tt.React;
      const rows=panel.props.children;
      if(!Array.isArray(rows)) return panel;
      const last=rows[rows.length-1];
      const note=visitNote(props.slot);
      if(!note || !R.isValidElement(last) || last.props.className!=='hud-phu') return panel;
      const travel=last.props.children;
      const info=R.createElement('span',{className:'qi-last'},' · '+note);
      const line=R.cloneElement(last,{},...(Array.isArray(travel)?travel:[travel]),info);
      return R.cloneElement(panel,{},...rows.slice(0,-1),line);
    },panel);
  });
  inlineVisits=true;
}
function compactVisits() {
  return !inlineVisits || safe('compact view',()=>localStorage.getItem('thanhThiGon')==='1',false);
}
// Only decorate the choice cards. Never change eligibility, order or selection.
function masterLine(id) {
  const n=tt.state().run?.npc?.[id],lib=tt.core.index;
  const person=n && tt.game.masterPerson?.(id);
  const score=person?.affinity??n?.haoCam;
  if (!n || person?.stranger || n.chuaGap || !Number.isFinite(score))
    return {text:'Relationship unknown',tone:'unknown'};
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
    return safe('master relationships',()=>{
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
function targets(run) {
  if (!run?.nhanVat || run.ketThuc) return;
  const key=visitKey(run).replace('.visits.1.','.targets.1.');
  if (targetBook?.key===key) return targetBook;
  const raw=safe('saved targets',()=>JSON.parse(localStorage.getItem(key)||'[]'),[]);
  return targetBook={key,ids:new Set(Array.isArray(raw)?raw.filter(x=>typeof x==='string'):[])};
}
function formulaType(dp) {
  return dp?.nghe==='luyen_dan'?'Pills':dp?.nghe==='luyen_bao'?'Tools':null;
}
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
const craftGrades=['','Ordinary','Yellow','Mystic','Earth','Heaven','Divine'];
const craftElements={kim:'Metal',moc:'Wood',thuy:'Water',hoa:'Fire',tho:'Earth'};
function sideName(slot) {
  const kind={yeu_tai:'beast material',linh_duoc:'herb',nguyen_lieu:'material'}[slot.loai]||'material';
  const el=slot.he?.map(e=>craftElements[e]||e).join('/');
  return [slot.pham>1?(craftGrades[slot.pham]||slot.pham)+'+':'',el,kind].filter(Boolean).join(' ');
}
function forCrafts(book) {
  if(!book?.ids.size) return;
  const formulas=[...book.ids].map(id=>tt.content.donPhuong.get(id)).filter(formulaType);
  const matches=new Map(), fits=tt.core.index.fitsSide??tt.core.index.hopPhu;
  return id=>{
    id=baseId(id);
    if (!id) return;
    if (matches.has(id)) return matches.get(id);
    const it=tt.content.items.get(id), lines=[];
    if(it) for(const dp of formulas){
      const name=tt.content.items.get(dp.ra)?.ten||dp.ten;
      const need=dp.chu?.find(part=>part.id===id);
      if(need) lines.push(gear+' '+name+' · '+(need.so||1)+' per batch');
      else if(dp.phu?.some(slot=>fits?.(it,slot))) lines.push(gear+' '+name+' · Suitable secondary ingredient');
    }
    const detail=lines.join('\n');
    matches.set(id,detail);
    return detail;
  };
}
function mountTargets(root) {
  let run=tt.state().run;const book=targets(run);
  if(!book){root.textContent='Load a character to choose crafting targets.';return}
  const data=tt.content,items=data.items,known=new Set(run.nhanVat.donPhuong||[]);
  const recipes=Array.from(data.donPhuong.values()).filter(dp=>formulaType(dp)&&items.has(dp.ra))
    .sort((a,b)=>(+known.has(b.id)- +known.has(a.id)) ||
      (items.get(a.ra).pham_cap-items.get(b.ra).pham_cap) || items.get(a.ra).ten.localeCompare(items.get(b.ra).ten));
  const qty=new Map();
  function countStock() {
    qty.clear();
    for(const [id,n] of Object.entries(run.nhanVat.tuiDo??{})){
      const key=baseId(id);qty.set(key,(qty.get(key)||0)+n);
    }
  }
  countStock();
  function node(parent,tag,cls,text) {
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!==undefined)el.textContent=text;
    parent.append(el);return el;
  }
  const panel=node(root,'section','qi-targets');
  const tabs=node(panel,'div','qi-modes');
  const search=node(panel,'input','qi-find');
  search.type='search';search.placeholder='Find a recipe or material';search.setAttribute('aria-label',search.placeholder);
  const filters=node(panel,'div','qi-filters'), label=node(filters,'label');
  const learned=node(label,'input');learned.type='checkbox';label.append(' Learned only');
  const total=node(filters,'span');total.setAttribute('aria-live','polite');
  const hint=node(panel,'div','qi-note',gear+' marks ingredients. Counts show pouch stock / one batch.');
  const list=node(panel,'div','qi-results');
  let mode=book.ids.size?'Tracked':'Pills',limit=18;
  const buttons=['Pills','Tools','Tracked'].map(name=>{
    const b=node(tabs,'button','',name);b.type='button';
    b.onclick=()=>{if(mode!==name){mode=name;search.value='';learned.checked=false;reset()}};
    return b;
  });
  function describe(dp) {
    return [...dp.chu.map(part=>(items.get(part.id)?.ten||part.id)+' '+(qty.get(part.id)||0)+'/'+(part.so||1)),
      ...(dp.phu??[]).map(s=>sideName(s)+' ×'+(s.so||1))].join(' · ');
  }
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  function render(){
    const active=recipes.filter(dp=>book.ids.has(dp.id)).length;
    buttons[2].textContent='Tracked '+active;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(['Pills','Tools','Tracked'][i]===mode)));
    const term=normalize(search.value.trim()),rows=recipes.filter(dp=>
      (mode==='Tracked'?book.ids.has(dp.id):mode===formulaType(dp)) && (!learned.checked || known.has(dp.id)) &&
      (!term || normalize([items.get(dp.ra).ten,dp.ten,describe(dp)].join(' ')).includes(term)));
    total.textContent=rows.length+' '+(rows.length===1?'recipe':'recipes');
    const scroll=list.scrollTop;list.replaceChildren();
    if(!rows.length)node(list,'p','qi-empty',mode==='Tracked'&&!active?'Choose a pill or tool to track its ingredients.':'No matching recipes. Try a different filter.');
    for(const dp of rows.slice(0,limit)){
      const output=items.get(dp.ra), picked=book.ids.has(dp.id);
      const b=node(list,'button','qi-recipe');b.type='button';b.setAttribute('aria-pressed',String(picked));
      const top=node(b,'span','qi-output');
      node(top,'strong','',output.ten);
      node(top,'span','qi-mark',picked?'✓':'+').setAttribute('aria-hidden','true');
      node(b,'span','qi-parts',describe(dp));
      node(b,'small','qi-meta',[craftGrades[output.pham_cap],known.has(dp.id)?'Learned':'Unlearned',
        dp.linh_thach?dp.linh_thach+(dp.linh_thach===1?' stone':' stones'):''].filter(Boolean).join(' · '));
      b.onclick=()=>{
        if(targets(tt.state().run)!==book)return;
        if(picked)book.ids.delete(dp.id);else book.ids.add(dp.id);
        try {localStorage.setItem(book.key,JSON.stringify([...book.ids]))}
        catch {hint.textContent='Local storage unavailable. Targets will only last this session.'}
        cached=null;render();safe('craft badges',decorateItems);
      };
    }
    if(rows.length>limit){
      const more=node(list,'button','qi-next','Show more');more.type='button';
      more.onclick=()=>{limit+=18;render()};
    }
    list.scrollTop=scroll;
  }
  function reset(){limit=18;list.scrollTop=0;render()}
  search.oninput=learned.onchange=reset;
  for(const name of ['keydown','keyup'])panel.addEventListener(name,e=>{if(e.key!=='Escape')e.stopPropagation()});
  render();
  const off=tt.subscribe(()=>{
    if(!panel.isConnected || tt.state().run===run)return;
    run=tt.state().run;
    if(targets(run)!==book){
      panel.textContent='Reopen Craft targets for the new character.';return;
    }
    known.clear();
    for(const id of run.nhanVat.donPhuong??[])known.add(id);
    countStock();render();
  });
  return ()=>{off?.();panel.remove()};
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
const badgeTargets='.bnv-tt-anh.qi-item,.bnv-o.qi-item,.bnv-pham.qi-item,.bnv-tui [data-tui],.qi-small,b.ten-vat,.qi-drop,[data-qi-tag]';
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
      if (!pouchView().tags.get(props.it.id)) return icon;
      return R.createElement('span',{className:identify('qi-small',props.it)},icon);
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
function decorateItems() {
  const cells=document.querySelectorAll(badgeTargets);
  if(!cells.length) return;
  const {list,tags}=pouchView();
  const track=targets(tt.state().run)?.ids.size;
  for(const cell of cells) {
    let id;
    const named=cell.matches('b.ten-vat,.qi-drop');
    if(named) {
      if(track)id=lookupName(cell.textContent);
    } else if(cell.matches('.qi-item')) {
      const token=Array.from(cell.classList).find(n=>n.startsWith('qi-id-'));
      if(token) id=decodeURIComponent(token.slice(6));
    } else if(cell.hasAttribute('data-tui')) id=list[Number(cell.dataset.tui)];
    // When an icon, name and/or grade occur together, give just one badge.
    if(cell.matches('.trong,.ui-item-option>.bnv-pham') ||
       (cell.matches('.qi-small') && (cell.closest('.bnv-o,.ui-item-name,.ui-item-option,.km-manh') ||
         cell.parentElement.querySelector(':scope>.bnv-pham.qi-item') ||
         cell.closest('.ui-card-media')?.parentElement?.querySelector('.ui-card-title .bnv-pham.qi-item')))) id=null;
    const use=id && safe('familiar needs',()=>tags.get(id));
    applyBadge(cell,(!named||use?.craft)?use:null);
  }
}
// The map status card already uses these bars on both wide and narrow screens.
// Keep the readout outside save data and attach it only to the normal map HUD.
const trialCard = '.hud-trang-thai';
const trialNumber=new Intl.NumberFormat('en',{maximumFractionDigits:1,useGrouping:false});
const trialViews=new WeakMap();
function trialDuration(years) {
  // Use the same thresholds as the Seclusion panel, with shorter units.
  if (!(years>0 && Number.isFinite(years))) return '';
  const days=Math.round(360*years), months=Math.round(12*years);
  if (days<30) return Math.max(1,days)+'d';
  if (months<12) return months+'m';
  return trialNumber.format(years)+'y';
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
  const count=amount>0 && amount<0.05 ? '<0.1' :
    amount<cap && amount>cap-0.05 ? '>'+rounded(cap-0.1,1) : trialNumber.format(amount);
  const slow=lib.HE_SO_NGUNG_TRE_BE_QUAN ?? rules.HE_SO_NGUNG_TRE_BE_QUAN;
  const penalty=Number.isFinite(slow) ? ' drops to '+rounded(slow*100,1)+'%' : ' slows down';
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
  const lead=time ? 'About '+time+' of full-speed seclusion here. ' : '';
  const detail=lead+'At zero Trials, cultivation in seclusion'+penalty+'. Travel or win battles to refill Trials.';
  return {amount,cap,count,detail,clock:amount===0?'Empty':time};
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
    label.textContent='Trials';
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
  row.setAttribute('aria-label','Trials '+points+'. '+v.detail);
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
    (Number.isFinite(value)?value.toLocaleString('en'):'');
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
    wallet.setAttribute('aria-label',balance+' Spirit Stones');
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
const sheet = `
.qi-tend-note{font-size:0.9em;line-height:1.3;color:var(--chu-phu,#685c48);margin-top:3px}
.qi-reload{background:#812721;color:#fff6e5;border:1px solid #531912;padding:.4em .7em;margin-top:6px;font:inherit;cursor:pointer}
.qi-reload:focus-visible{outline:2px solid currentColor;outline-offset:-4px}

.qi-targets{display:grid;gap:7px;color:var(--muc,#302e26);font-size:14px;line-height:1.3}
.qi-targets button,.qi-targets input{box-sizing:border-box;font:inherit;color:inherit}
.qi-modes,.qi-filters,.qi-output{display:flex;align-items:center;justify-content:space-between;gap:5px}
.qi-modes button,.qi-next,.qi-find{border:1px solid #948b75;background:#fff8;min-height:34px;padding:4px 6px}
.qi-modes button{flex:1 1 auto;white-space:nowrap}
.qi-modes button[aria-pressed=true]{background:#852523;color:#fff9e6;border-color:#631816}
.qi-find{width:100%;min-width:0;font-size:16px!important}
.qi-filters label{display:flex;align-items:center;gap:5px;cursor:pointer}
.qi-filters input{width:17px;height:17px;accent-color:#166553;margin:0}
.qi-note,.qi-meta,.qi-filters{font-size:12px;line-height:1.35;color:#655946}
.qi-note{color:#195c4c}
.qi-results{max-height:min(48dvh,420px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;display:flex;flex-direction:column;gap:5px}
.qi-results button{width:100%;cursor:pointer;flex:none}
.qi-recipe{display:grid;gap:3px;text-align:left;padding:6px 8px;border:1px solid #afa48d;background:#fff7}
.qi-recipe[aria-pressed=true]{background:#e5efdd;border-color:#32735d;box-shadow:inset 3px 0 #32735d}
.qi-output{color:#572e25;line-height:1.16;font-size:14px}
.qi-output .qi-mark{color:#165945;font-size:19px;font-weight:700;line-height:1}
.qi-parts{font-size:13px;line-height:1.3}
.qi-recipe[aria-pressed=true] .qi-output{color:#145747}
.qi-empty{margin:9px 0}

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
.qi-stones b:only-child::after,.qi-stones[data-no-icon] b::after{content:' SS'}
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
.hud-the .qi-last{color:#246052;white-space:nowrap;font-weight:600}
.ui-bulk-sell-name .bnv-pham[data-qi-tag]{white-space:normal;line-height:1.25;overflow-wrap:anywhere}
.qi-small:not([data-qi-tag]){display:contents}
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
[data-qi-tag="Evo"]::before{background:#863519}
[data-qi-tag="Aid"]::before{background:#865620}
[data-qi-tag="Feed"]::before{background:#3b596c}
.bnv-o[data-qi-tag]:has(.ui-item-lock)::before{inset:18px auto auto 1px}
[data-qi-tag="Train"]::before{background:#54417c}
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
      /^(Cultivation( \/ yr)?|Tu luyện( \/ năm)?)$/i.test(row.querySelector('dt')?.textContent?.trim() || '')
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
  const selector=trialCard+',.bnv,'+badgeTargets;
  let pending = false;
  function plan() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(()=>{
      pending=false;
      safe('Spirit Stones',updateStones);
      safe('Trials bar',updateTrials);
      safe('character panel',decorate);
      safe('resource badges',decorateItems);
    });
  }
  const changes = new MutationObserver(records => {
    if(pending) return;
    for (const change of records) {
      if (change.type==='attributes') {
        if (change.target.matches('.qi-item,[data-qi-tag],[data-tui]')) return plan();
        continue;
      }
      if (change.target.matches?.(trialCard) || change.target.closest?.('.bnv,.qi-item')) return plan();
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
  svg.setAttribute('aria-label',view.stars+' out of 5 stars');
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
    row.textContent=(view.own?'Your cave · ':'')+view.rate;
    info.className='qi-cave-help';
    info.textContent=[
      view.breakdown,
      'Compare cultivation speed with an ordinary cave in moderate qi.',
      '0★  Unavailable',
      '1★  More than 15% slower',
      '2★  Up to 15% slower',
      '3★  Standard to under 15% faster',
      '4★  15% to under 40% faster',
      '5★  At least 40% faster',
      'Safety and breakthrough odds are separate.',
      ...(gardens?['Herbs use the rating at sowing. Growth is 10% faster at 4 stars and 25% faster at 5 stars.']:[])
    ].join('\n');
    btn.type='button';
    function showDetails(){
      info.hidden=!expanded;
      btn.textContent=expanded?'Hide details':'Details';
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
(window.tuTienMods = window.tuTienMods || []).push({
  id:ID, name:'Quiet Insight', version:'1.5.0', apiVersion:1,
  boot(api,handle) {
    tt=api;mod=handle;
    setupItems(handle);
    safe('master list',()=>setupMasters(handle));
    safe('hunt preview',()=>setupHuntDrops(handle));
    safe('travel display',()=>setupVisits(handle));
    safe('herb growth',()=>setupGardens(handle));
    safe('family collection',()=>setupCollection(handle));
    displayHook('characterStats', (rows)=>{
      prognosis=forecast();
      if (!prognosis || !Array.isArray(rows)) return rows;
      return [...rows,{key:ID+'_time',label:ROW,value:prognosis.value}];
    });
    displayHook('mapTooltip',(rows,info)=>{
      if (!info.slot) return rows;
      const label=caveTooltip(caveAt(info.slot));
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
      if (!use && !herb) return card;
      return {...card,extra:[...(card.extra||[]), ...(herb?[herb]:[]), ...(use?use.detail.split('\n'):[])]};
    });
  },
  ready(api,handle) {
    if (live) return;
    tt=api;mod=handle;live=true;
    // Restoring a save can mount the location panel before the map finishes
    // loading. Register it here so its first render can read and subscribe.
    safe('place registration',()=>handle.ui.addSlot('placeInfo',{
      id:'cave',title:'Cave rating',mount:addPlace
    }));
    safe('mobile interface',attach);
    if(orders.size)safe('tending status',()=>handle.ui.addPanel({id:'tending_status',title:'Tending status',mount:tendingStatus}));
    safe('craft targets',()=>handle.ui.addPanel({id:'targets',title:'Craft targets',mount:mountTargets}));
  }
});
})();
