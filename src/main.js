// Quiet Insight 1.5.9  |  Myriad Fates, mod API v1
// Display helpers and ingredient tracking. Optional prepaid deliveries, herbs, tending and stipends.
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
        :h('div',{className:'hud-phu qi-pill-help'},'Tap a pill to see its effects before ordering.');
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
    handle.log?.('Bed price control unavailable. Original prices apply.');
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
  handle.log?.('Balanced herb bed prices enabled · 750 stones more per extra bed');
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
// Keep the original per-life settings. The optional third column contains
// explicit supply orders. An old gathering switch never authorizes spending.
const orderStorage=ID+'.tending.1';
const zones=['pond','coop','brew'];
const orderKey=(run,slot,dp)=>JSON.stringify([run.banDo,run.seed,run.kiep,run.xuatPhat,run.namBatDau,slot,dp.namLap]);
let orders=new Map(), collectionReady=false, estateUI=false;
const blankPlan=()=>({zones:[],crops:[],vessels:[]});
function loadOrders() {
  const data=JSON.parse(localStorage.getItem(orderStorage)||'[]');
  if(!Array.isArray(data))return;
  for(const row of data) {
    if(!Array.isArray(row)||typeof row[0]!=='string'||!Array.isArray(row[1]))continue;
    const plan=blankPlan(), opts=row[2];
    plan.zones=zones.filter(z=>row[1].includes(z));
    if(Array.isArray(opts?.crops))for(const p of opts.crops)
      if(typeof p?.id==='string'&&Number.isSafeInteger(p.count)&&p.count>0&&!plan.crops.some(a=>a.id===p.id))
        plan.crops.push({id:p.id,count:p.count});
    if(plan.zones.includes('brew')&&Array.isArray(opts?.vessels))
      plan.vessels=opts.vessels.map(v=>typeof v?.herb==='string'&&typeof v.recipe==='string'&&Number.isFinite(v.from)?v:null);
    if(plan.zones.length||plan.crops.length)orders.set(row[0],plan);
  }
}
function writeOrders(next) {
  const rows=[...next].map(([key,{zones,crops,vessels}])=>[key,zones,{crops,vessels}]);
  if(rows.length)localStorage.setItem(orderStorage,JSON.stringify(rows));
  else localStorage.removeItem(orderStorage);
  orders=next;
}
function editOrder(place,changes) {
  const current={...(orders.get(place)||blankPlan()),...changes},next=new Map(orders);
  if(current.zones.length||current.crops.length)next.set(place,current);
  else next.delete(place);
  writeOrders(next);
}
const herbName=id=>tt.content.items.get(id)?.ten||id;
const supply=(run,dp,id)=>run.nhanVat.lockedItems?.includes(id)?0:Math.max(0,dp.kho[id]||0);
const planted=(dp,id)=>dp.linhDien.filter(b=>b.item===id).length;
const rulesPending=()=>!collectionReady&&orders.size>0;
const canStop=()=>!qiBedPrices&&!qiDeliveryReady()&&collectionReady&&!orders.size&&!gardens&&!stipends.size;
function estateInfo(run,dp,zone,plan) {
  const lib=tt.core.index;
  const blocked=id=>id&&!lib.khoConCho(dp,id);
  if(zone==='brew'){
    if(dp.brew.some(b=>b&&blocked(tt.content.brewRecipes.get(b.recipe)?.output?.item)))
      return 'Make room in the manor storehouse. Finished batches will wait.';
    if(plan.vessels.some(Boolean))return 'Active · Finished drinks go to the storehouse. Switching off clears repeats.';
    return 'Collect only · Finished batches go to the storehouse. Set a repeat order below to keep brewing.';
  }
  const pens=dp[zone].filter(Boolean);
  if(!pens.length)return zone==='pond'?'Stock a breeding fish first.':'Stock a bird first.';
  const ids=[...new Set(pens.map(p=>lib.penProduct({run,content:tt.content},zone,p.item)).filter(Boolean))];
  if(ids.some(blocked))return 'Make room in the manor storehouse. Full nests hold up to three.';
  const count=ids.reduce((n,id)=>n+(dp.kho[id]||0),0);
  const due=pens.some(p=>p.nest)?'Ready for pickup on the next time advance.':
    'Next yield in '+duration(Math.max(0,Math.min(...pens.map(p=>p.nextAt))-run.nam))+'.';
  return 'Active · '+(zone==='pond'?'Clears leaves and stores young fish.':'Feeds birds and stores their produce.')+
    ' '+due+' In storage · '+count+'.';
}
// Use the game's switch and save routine for both kinds of collection.
function CollectionSwitch({label,on,write,hint,reload}) {
  const R=tt.React,h=R.createElement;
  const [,refresh]=R.useReducer(n=>n+1,0);
  const [err,error]=R.useState('');
  function change(checked) {
    try {write(checked);error('');refresh()}
    catch {error('Could not save the change on this device. The previous setting still applies.')}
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
  const enabled=on?.();
  const Toggle=tt.hud?.['ui/Toggle']?.Toggle;
  const control=Toggle?h(Toggle,{checked:enabled,onChange:change},label):
    h('label',{className:'ui-toggle'+(enabled?' bat':'')},
      h('input',{type:'checkbox',checked:enabled,onChange:e=>change(e.target.checked)}),
      h('b',{className:'ui-toggle-gat','aria-hidden':true}),h('span',null,label));
  return h(R.Fragment,null,
    label&&h('div',{className:'estate-tend'},control),
    h('div',{className:'qi-tend-note','aria-live':'polite'},err||hint(enabled)),
    reload()&&h('button',{type:'button',className:'qi-reload',onClick:restart},'Save and reload'));
}
function availablePlants(run,dp) {
  const ids=new Set([...Object.keys(dp.kho),...Object.keys(run.nhanVat.tuiDo),...dp.linhDien.map(b=>b.item)]);
  return [...ids].filter(id=>tt.core.index.canSow(tt.content.items.get(id)))
    .sort((a,b)=>herbName(a).localeCompare(herbName(b)));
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
    return !n||supply(run,dp,v.herb)<n||!lib.khoConCho(dp,r.output.item);
  }).length;
  const count=plan.vessels.filter(Boolean).length;
  return h('details',{className:'qi-plan'},h('summary',null,'Repeat brewing'+(count?' · '+count+' set':'')+(waiting?' · '+waiting+' waiting':'')),
    h('p',null,'Choose a herb from the manor storehouse. The number in brackets shows stock. Your pouch stays untouched.'),
    dp.brew.map((batch,i)=>{
      const jar=lib.brewVesselAt(i)==='jar',label=jar?'Wine jar '+(i+1):'Tea pan';
      const v=plan.vessels[i], r=tt.content.brewRecipes.get(v?.recipe);
      const recipes=[...tt.content.brewRecipes.values()].filter(x=>x.vessel===lib.brewVesselAt(i));
      const n=v?batchSize(lib,tt.content,i,r,v.herb):0, have=v?supply(run,dp,v.herb):0;
      const choose=(recipe,herb)=>{
        const vessels=plan.vessels.slice();
        vessels[i]=recipe?{recipe,herb,from:run.nam}:null;
        change({vessels});
      };
      const options=recipes.flatMap(recipe=>[...new Set([...plants,...(v?[v.herb]:[])])].map(id=>{
        const count=batchSize(lib,tt.content,i,recipe,id);
        if(!count)return null;
        return h('option',{key:recipe.id+id,value:JSON.stringify([recipe.id,id])},
          (jar?'Wine':herbName(recipe.output.item).replace(/ (Spirit|Ancient) Tea$/,''))+' · '+count+' × '+herbName(id)+' ('+supply(run,dp,id)+')');
      }).filter(Boolean));
      let status='No matching herbs in storage, beds or pouch.';
      if(v)status=!n?'Recipe unavailable. Choose again.':
        herbName(r.output.item)+' · '+n+' × '+herbName(v.herb)+' per batch. '+
        (run.nhanVat.lockedItems?.includes(v.herb)?'Herb locked.':have<n?'Waiting for '+(n-have)+' more in storage.':
         !lib.khoConCho(dp,r.output.item)?'Needs storage space.':have+' stored. '+(batch?'Repeats after collection.':'Starts when time advances.'));
      return h('label',{key:i},label,
        h('select',{'aria-label':label,value:v?JSON.stringify([v.recipe,v.herb]):'',
          onChange:e=>choose(...(e.target.value?JSON.parse(e.target.value):[]))},
          h('option',{value:''},'Collect only'),...options),
        (v||!options.length)&&h('small',null,status));
    }));
}
function CropOrders({run,dp,plan,change}) {
  const h=tt.React.createElement,limit=tt.core.index.fieldBeds(dp);
  const total=plan.crops.reduce((sum,p)=>sum+p.count,0);
  const set=(id,count)=>{
    const crops=plan.crops.map(p=>p.id===id?{id,count}:p).filter(p=>p.count>0);
    if(count>0&&!crops.some(p=>p.id===id))crops.push({id,count});
    change({crops});
  };
  const options=availablePlants(run,dp).filter(id=>!plan.crops.some(c=>c.id===id));
  return h('details',{className:'qi-plan'},
    h('summary',null,'Plan crops · '+total+' / '+limit+' beds'),
    h('p',null,'Set how many beds to keep for each herb. The family fills empty beds first and changes other crops only at harvest. Each new bed uses one unlocked herb from storage.'),
    ...plan.crops.map(({id,count})=>{
      const current=planted(dp,id), stock=supply(run,dp,id);
      return h('div',{className:'qi-crop',key:id},
        h('div',null,herbName(id),h('small',null,current+' growing · '+stock+' stored'+
          (current>=count?'':run.nhanVat.lockedItems?.includes(id)?' · locked':!stock?' · deposit herb':' · scheduled'))),
        h('button',{type:'button','aria-label':'Fewer '+herbName(id),onClick:()=>set(id,count-1)},'−'),
        h('b',null,count),
        h('button',{type:'button','aria-label':'More '+herbName(id),disabled:total>=limit,onClick:()=>set(id,count+1)},'+'));
    }),
    total<limit&&h('select',{'aria-label':'Add a spirit plant',value:'',disabled:!options.length,onChange:e=>{if(e.target.value)set(e.target.value,1)}},
      h('option',{value:''},options.length?'Add a spirit plant…':'Bring a different herb to add it'),
      ...options.map(id=>h('option',{value:id,key:id},herbName(id)+' · '+supply(run,dp,id)+' stored'))),
    total>0&&h('button',{type:'button',className:'qi-clear',onClick:()=>change({crops:[]})},'Clear crop plan'),
    h('small',null,'Unplanned beds keep their crops. Clearing a plan leaves everything planted. A plan disables PvP Sparring.'));
}
function FamilySwitch({zone,place,run,dp}) {
  const R=tt.React,h=R.createElement;
  const [,refresh]=R.useReducer(n=>n+1,0);
  const [err,error]=R.useState('');
  const plan=orders.get(place)||blankPlan();
  const change=updates=>{
    try {editOrder(place,updates);error('');refresh()}
    catch {error('Unable to save this order. Previous orders still apply.')}
  };
  const editor=Component=>safe('manor orders',()=>Component({run,dp,plan,change}),h('small',null,'Orders unavailable on this build.'));
  if(zone==='field')return h('div',{className:'qi-field-plan'},
    h('div',{className:'qi-tend-note'},dp.tended?
      'Family tending replants the same herb unless you set a crop plan.':
      (plan.crops.length?'Crop plan paused. Turn on family tending to resume.':'Choose a herb with Plant. Family tending keeps replanting it.')),
    (dp.tended||plan.crops.length>0)&&editor(CropOrders),err,
    (rulesPending()||canStop())&&h(CollectionSwitch,{hint:()=>rulesPending()?'Orders pending. Save and reload to activate.':'Reload to restore Sparring.',reload:()=>true}));
  const enabled=plan.zones.includes(zone);
  return h('div',{'data-qi-tending':zone},
    h(CollectionSwitch,{
      label:'Hand to family to tend',
      on:()=>orders.get(place)?.zones.includes(zone)??false,
      write(checked) {
        const next=zones.filter(k=>k===zone?checked:plan.zones.includes(k));
        editOrder(place,{zones:next,...(zone==='brew'&&!checked?{vessels:[]}:{} )});
        error('');refresh();
      },
      hint:on=>rulesPending()?'Orders pending. Save and reload to start family tending. PvP Sparring will be unavailable.':
        canStop()?'Collection stopped. Reload to restore Sparring if no other mod changes the rules.':
        on?safe('estate storage',()=>estateInfo(run,dp,zone,plan),'Check manor storage after time advances.'):
        orders.size?'Manual collection here.':'Manual collection. Family tending disables PvP Sparring.',
      reload:()=>rulesPending()||canStop()
    }),enabled&&zone==='brew'&&editor(BrewOrders),err);
}
// An order is valid for one membership, including promotions. Leaving and
// rejoining the sect, changing sects or starting a new life requires opting in.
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
  note.textContent='Manage this membership in Character → Sect. Clear all to stop automatic stipends for every life on this device, including past memberships.';
  button.type='button';button.className='qi-reload';button.textContent='Clear all stipend orders';
  let confirm=false;
  button.onclick=()=>{
    if(!confirm){confirm=true;button.textContent='Confirm for all lives';return}
    try {
      saveStipends(new Set());button.remove();
      note.textContent='Automatic stipends stopped. Save and reload to update Sparring eligibility.';
    } catch {note.textContent='Could not clear stipend orders on this device.'}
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
  const stop=()=>!qiBedPrices&&!qiDeliveryReady()&&stipendReady&&!stipends.size&&!orders.size&&!gardens;
  const start=()=>!stipendReady&&stipends.has(identity);
  return h('div',{className:'qi-stipend'},
    h('dt',null,'Stipend'),
    h('dd',null,h(CollectionSwitch,{
      label:'Auto-collect sect stipend',
      on:()=>stipends.has(identity),
      write(checked){
        const next=new Set(stipends);
        if(checked)next.add(identity);else next.delete(identity);
        saveStipends(next);
      },
      hint:on=>start()?'Save and reload to start collecting. PvP Sparring will be unavailable.':
        stop()?'Collection stopped. Reload to restore Sparring if no other mod changes the rules.':
        !on?'Collect while away. Enabling this disables PvP Sparring.':
        (interval===2?'Collects after two full years to keep peak rewards.':'Collects after a full year, even while away.')+' Return to your sect when required.',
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
    throw Error('Sect stipend support unavailable on this build. Collect at the Deacon Hall.');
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
  message.textContent='Manage crop plans and facility switches at Mountain Estate. Clear all family orders for every life on this device, including repeat brewing. The original Spirit Field switch is unchanged.';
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
      if(!Array.isArray(body?.props?.children)||!(zone==='field'||(zones.includes(zone)&&Array.isArray(dp?.[zone]))))return base;
      if(!clanEstate({...tt.game.env,run,content:tt.content},slot,dp,tt.core.index))return base;
      const place=orderKey(run,slot,dp);
      const control=R.createElement(FamilySwitch,{key:place+zone,zone,place,run,dp});
      const [intro,...rest]=body.props.children;
      // Keep the original controls and avoid promising that auto-collected brews go to the pouch.
      const text=zone==='field'?null:zone==='brew'&&R.isValidElement(intro)
        ?R.cloneElement(intro,{},'Manual brewing uses your pouch. Family orders use the manor storehouse.')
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
    if(!dp.tended||!plan.crops.length)return [];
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
      if(n)notes.push('planted '+herbName(id)+' ×'+n);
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
      const stock=new Map(plan.vessels.filter(Boolean).map(v=>[v.herb,supply(ctx.run,dp,v.herb)]));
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
      for(const [id,n] of products)notes.push('stored '+herbName(id)+' ×'+n);
    }
    if(enabled.includes('brew')) {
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
        const have=supply(ctx.run,dp,id);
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
        const usage=herbName(id)+' for '+herbName(r.output.item);
        spent.set(usage,(spent.get(usage)||0)+qty);
      }
      for(const [usage,count] of spent)notes.push('used '+count+' × '+usage);
      for(const [id,n] of stored)notes.push('stored '+herbName(id)+' ×'+n);
    }
    if(notes.length)lib.log(ctx,'Manor family · '+notes.join(', ')+'.','system',undefined,{group:'nha',slot});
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
  handle.log?.('Family tending available · Pond, Coop and Brewing have independent switches.');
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
    const supply=input.count+(input.count===1?' herb':' herbs');
    const detail=supply+(r.inputs.length>1?' + other ingredients':'')+' → '+product.ten+' ×'+r.output.count;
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
  group.setAttribute('aria-label',mask===3?'Wine and tea ingredient':mask===1?'Wine ingredient':'Tea ingredient');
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
      const branches = growth.evolveBranches(data, pet);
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
// Use the game's calendar months, including the rollover from month 12 to 1.
// Subtract the month indices so a partial month doesn't shift the label.
const visitMonth = year => Math.floor(year * 12 + 1e-9);
function visitAge(now, date, estimated=false) {
  if (!Number.isFinite(now) || !Number.isFinite(date)) return 'Last visit unknown';
  const elapsed=Math.max(0,visitMonth(now)-visitMonth(date));
  if (!elapsed) return estimated ? 'Last visit · this month (estimated)' : 'Last visit · this month';
  const years=Math.floor(elapsed/12), months=elapsed%12;
  const parts=[];
  if (years) parts.push(years+(years===1?' year':' years'));
  if (months) parts.push(months+(months===1?' month':' months'));
  return (estimated?'Last visit ≈ ':'Last visit · ')+parts.join(', ')+' ago';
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
  return 'Last visit unknown';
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
      const fish=safe('fishing choices',()=>{
        const vars=lib.encounterVars(event);
        return [...new Set([vars.ca,vars.ca_phu].filter(v=>v?.from==='item')
          .flatMap(v=>lib.ungVien(ctx,v,slot)).map(f=>f.ten).filter(Boolean))];
      },[]);
      if(fish.length) lines.push('Possible catch · '+fish.join(' or '));
    }
    return lines;
  });
}
function fishingLayer(layer,api) {
  const pins=new Map();
  let scale,previous,history,where,region,year;
  layer.label='Quiet Insight fishing';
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
    if(active===previous && history===active?.daKhamPha?.length &&
      where===active?.viTri && region===active?.noiChon && year===active?.nam) return;
    const targets=new Map();
    if(active) api.game.read(ctx=>{
      const known=new Set(ctx.run.daKhamPha);
      known.add(ctx.run.viTri);
      for(const slot of known) {
        if(slot && fishingHere(ctx,api.core.index,slot).length)
          targets.set(slot,ctx.world.slot(slot));
      }
    });
    previous=active;history=active?.daKhamPha?.length;where=active?.viTri;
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
  const refresh=()=>safe('fishing map',sync);
  layer.onRender=()=>safe('fishing zoom',scalePins);
  refresh();
  const stop=api.subscribe(refresh);
  return ()=>{stop?.();layer.onRender=null;pins.clear();};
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
      const info=R.createElement('span',{className:'qi-last'},note);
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
const craftGrades=['','Mortal','Yellow','Mystic','Earth','Heaven','Immortal','Divine','Heaven Defying'];
const craftElements={kim:'Metal',moc:'Wood',thuy:'Water',hoa:'Fire',tho:'Earth',bang:'Ice',loi:'Lightning',am:'Dark',phong:'Wind'};
function sideName(slot) {
  const kind={yeu_tai:'beast material',linh_duoc:'herb',nguyen_lieu:'material'}[slot.loai]||'material';
  const el=slot.he?.map(e=>craftElements[e]||e).join('/');
  return [slot.pham>1?(craftGrades[slot.pham]||slot.pham)+'+':'',el,kind].filter(Boolean).join(' ');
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
    safe('familiar plan',()=>{
      const next=p.realm+1, max=next>(realms?.CANH_GIOI_MAX??5);
      const human=!max&&form?.needsTransform?.(p);
      const preview=owner.canhGioi>=next?owner:{...owner,canhGioi:next};
      const notes=[p.kind==='trung'?'Gu':p.kind==='thu'?'Beast':'Spirit beast',
        max?'Final realm':growth.isBottleneck(p)?'At bottleneck':'Growing'];
      if(!max&&owner.canhGioi<next)notes.push('You need '+(realms?.canhGioi?.(next)?.ten||'realm '+next));
      const training=safe('bloodline estimate',()=>{
        if(!train?.refineLock||train.refineLock(p,data))return;
        const need=train.refineThreshold(p,data)-train.refinePoints(p);
        if(need<=0)return;
        const have=train.treatItems(data,owner,p).reduce((sum,id)=>sum+count(id),0);
        const cost=fam.feedStone(p.realm)*need;
        return 'Training '+have+'/'+need+' food'+(cost?' + '+cost+' stones':'');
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
          note:[id===single?(qty>1?'Includes 1 relic':'Human Form relic'):'',
            owner.lockedItems?.includes(id)?'Locked':''].filter(Boolean).join(' · ')
        }));
        if(human&&!single)rows.push({
          id:null,name:relics.map(label).join(' or ')||'No eligible relic',
          have:relics.reduce((sum,id)=>sum+Math.max(0,count(id)-(need[id]||0)),0),
          need:1,note:'Human Form relic · choose one'
        });
        const stones=plan?.stone??fam.ritualStone(growth.evolvedRealm(data,preview,p,path?.id));
        if(stones>0)rows.push({id:null,name:'Spirit Stones',have:owner.linhThach??0,need:stones});
        const target=path&&data.enemies.get(path.id)?.ten;
        return {key:path?.id||'self',name:target||(human?'Human Form':'Evolution'),
          note:human&&target?'Human Form':'',rows};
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
  return ({luyen_dan:'Alchemy',che_phu:'Talisman Making',luyen_bao:'Forging',tran_phap:'Formations'})[dp?.nghe];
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
  safe('read tracker',()=>{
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
  for(const fn of [...qiWatchers])safe('refresh tracker',fn);
  safe('craft badges',decorateItems);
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
        if(n)lines.push(gear+' '+g.name+' · '+(named?'':'Secondary option · ')+
          n+' for '+g.batches+(g.batches===1?' batch':' batches'));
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
      row.note=[row.key==='catalyst'?'Catalyst':row.slot?(row.id?'Pinned secondary':row.bestId?'Using '+herbName(row.bestId):'One matching stack'):'',
        row.locked?'Locked':''].filter(Boolean).join(' · ');
    }
    const on=rows.filter(r=>r.on);selected.push(...on);
    const partial=on.length<rows.length;
    const meta=[qiVariant(dp),!available.has(id)?'Unlearned':'',partial?on.length+'/'+rows.length+' tracked':'',
      entry.batches+(entry.batches===1?' batch':' batches')].filter(Boolean).join(' · ');
    if(!partial&&dp.linh_thach){
      const fee={id:null,name:'Spirit Stones',need:entry.batches*dp.linh_thach,have:run.nhanVat.linhThach||0,on:true,cost:true};
      rows.push(fee);selected.push(fee);
    }
    groups.push({key:id,name:qiName(dp),note:meta,dp,rows,entry,partial});
  }
  const pets=safe('familiar needs',()=>qiPetNeeds(run),[]);
  for(const pet of pets){
    const branch=pet.branches.find(b=>b.key===book.routes.get(pet.key))??pet.branches[0];
    const rows=branch?.rows??[];
    for(const row of rows)row.on=true;
    selected.push(...rows);
    groups.push({...pet,pet:true,branch,rows});
  }
  const totals=qiSharedNeeds(run,selected),money=selected.filter(r=>!r.id&&r.name==='Spirit Stones');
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
      row.note=(total.id?'Using '+herbName(total.id):'One matching stack')+
        (total.id&&run.nhanVat.lockedItems?.includes(total.id)?' · Locked':'');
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
  close.setAttribute('aria-label','Close '+title);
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
  safe('tracker shortcut',()=>qiModal('Tracker & delivery',root=>mountTargets(root,null,seed)));
}
const qiNorm=text=>String(text||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function mountTargets(root,api,seed){
  let run=tt.state().run;
  const book=targets(run);
  if(!book){root.textContent='Load a character to see tracked ingredients.';return}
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
  const buttons=views.map(name=>qiButton(tabs,name,()=>switchTo(name)));
  function browse(){
    const known=new Set(run.nhanVat.donPhuong||[]);
    const search=qiNode(filters,'input','qi-input qi-find');
    search.type='search';search.value=term;search.placeholder='Find a recipe or ingredient';
    search.setAttribute('aria-label',search.placeholder);
    const bar=qiNode(filters,'div','qi-filters');
    const options=['All crafts','Alchemy','Talisman Making','Forging','Formations'];
    qiSelect(bar,'Craft',options.map(n=>[n,n]),type,v=>{type=v;reset()});
    qiCheck(bar,'Learned only',learned,v=>{learned=v;reset()});
    const count=qiNode(filters,'div','qi-stat qi-note');
    function reset(){limit=18;list.scrollTop=0;results()}
    function results(){
      const q=qiNorm(term.trim());
      const visible=recipes.filter(dp=>(type==='All crafts'||formulaType(dp)===type)&&(!learned||known.has(dp.id))&&(!q||searchIndex.get(dp.id).includes(q)))
        .sort((a,b)=>Number(known.has(b.id))-Number(known.has(a.id))||items.get(a.ra).pham_cap-items.get(b.ra).pham_cap||qiName(a).localeCompare(qiName(b)));
      count.textContent=visible.length+' recipe'+(visible.length===1?'':'s')+' · In pouch / one batch';
      const scroll=list.scrollTop;list.replaceChildren();
      for(const dp of visible.slice(0,limit)){
        const state=qiRecipeState(dp),title=qiName(dp);
        const b=qiButton(list,'',()=>qiToggleRecipe(dp),'qi-recipe');
        b.dataset.recipe=dp.id;b.setAttribute('aria-pressed',state==='some'?'mixed':String(state==='all'));
        const top=qiNode(b,'span','qi-ghead');
        qiNode(top,'span','qi-output',title);
        qiNode(top,'span','qi-action',state==='all'?'✓ Untrack':state==='some'?'Track all':'+ Track');
        qiNode(b,'span','qi-meta',[formulaType(dp),craftGrades[items.get(dp.ra).pham_cap],known.has(dp.id)?'Learned':'Unlearned',qiVariant(dp)].filter(Boolean).join(' · '));
        const text=qiRecipeNeeds(run,dp).map(r=>r.name+' '+r.have+'/'+r.need);
        if(dp.linh_thach)text.push(dp.linh_thach+(dp.linh_thach===1?' stone':' stones'));
        qiNode(b,'span','qi-parts',text.join(' · '));
      }
      if(!visible.length)qiNode(list,'p','qi-empty','No matches. Try another ingredient or craft.');
      if(visible.length>limit)qiButton(list,'Show more',()=>{limit+=18;results()});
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
    if(!g.pet)qiButton(head,editing?'Done':'Edit',()=>{edit=editing?null:g.key;render()},'qi-link qi-x').setAttribute('aria-label',(editing?'Done editing ':'Edit ')+g.name);
    if(g.note)qiNode(box,'span','qi-meta',g.note);
    if(g.pet&&g.branch){
      if(g.branches.length>1){
        qiSelect(box,'Evolution for '+g.name,g.branches.map(b=>[b.key,'→ '+b.name]),g.branch.key,key=>{
          book.routes.set(g.key,key);qiSaveBook(book)
        },'qi-route');
      }else qiNode(box,'div','qi-meta qi-ok','→ '+[g.branch.name,g.branch.note].filter(Boolean).join(' · '));
    }
    if(editing&&!g.pet){
      const bar=qiNode(box,'div','qi-editor');
      const change=n=>{g.entry.batches=qiBatch(n);qiSaveBook(book)};
      qiNode(bar,'span','','Batches');
      qiButton(bar,'−',()=>change(g.entry.batches-1)).disabled=g.entry.batches<=1;
      const field=qiNode(bar,'input','qi-input');field.value=g.entry.batches;field.inputMode='numeric';field.setAttribute('aria-label','Batches for '+g.name);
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
      const amount=qiNode(line,'span','qi-amount'+(row.on?(row.short?' qi-short':' qi-ok'):' qi-meta'),row.have.toLocaleString('en-US')+' / '+row.need.toLocaleString('en-US'));
      if(row.on){
        const both=row.total?.count>1;
        const needed=both?'Shared · '+row.total.have.toLocaleString('en-US')+' / '+row.total.need.toLocaleString('en-US'):'';
        const deficit=row.short?'Need '+row.short.toLocaleString('en-US'):'';
        if(!row.short)amount.prepend('✓ ');
        const status=[needed,deficit].filter(Boolean).join(' · ');
        if(status)qiNode(unit,'div','qi-stat '+(row.short?'qi-short':'qi-ok'),status);
      }
      if(row.note)qiNode(unit,'div','qi-pick-info',row.note);
      if(row.id&&row.on&&row.short&&elsewhere.has(row.id))qiNode(unit,'div','qi-pick-info qi-ok',elsewhere.get(row.id).join(' · '));
      if(editing&&row.slot&&row.id)qiButton(unit,'Allow any match',()=>qiTogglePick(g.dp,row.key,row.id),'qi-link');
    }
    if(editing&&!g.pet){
      const actions=qiNode(box,'div','qi-batch-actions');
      if(g.partial)qiButton(actions,'Track all',()=>qiToggleRecipe(g.dp));
      qiButton(actions,'Untrack recipe',()=>{book.entries.delete(g.dp.id);edit=null;qiSaveBook(book)},'qi-btn qi-remove');
    }
  }
  function overview(){
    const {groups,pets,shortages}=qiPlan(run,book);
    const recipeCount=groups.length-pets.length;
    const bar=qiNode(filters,'div','qi-filters');
    qiSelect(bar,'View groups',[['All groups','All groups'],['Recipes','Recipes ('+recipeCount+')'],['Familiars','Familiars ('+pets.length+')']],kind,v=>{kind=v;edit=null;jump=true;render()});
    qiCheck(bar,'Missing only',missing,v=>{missing=v;edit=null;jump=true;render()});
    const line=qiNode(filters,'div','qi-stat qi-note');
    qiNode(line,'span','',recipeCount+' recipe'+(recipeCount===1?'':'s')+' · '+pets.length+' familiar'+(pets.length===1?'':'s'));
    qiNode(line,'b','','Pouch / need');
    const elsewhere=safe('storage counts',()=>qiOtherStock(run),new Map());
    if(shortages.size){
      const details=qiNode(list,'details','qi-shopping');details.open=shopping;
      qiNode(details,'summary','','Shopping list · '+shortages.size+' short');
      details.ontoggle=()=>{if(details.isConnected)shopping=details.open};
      qiNode(details,'div','qi-note','Combined shortages across all groups. Storage and deliveries are separate from your pouch.');
      for(const [v,name] of shortages){
        const el=qiNode(details,'div','qi-tot');
        const left=qiNode(el,'div');
        qiNode(left,'b','',name+' ×'+v.missing.toLocaleString('en-US'));
        if(elsewhere.has(v.id))qiNode(left,'div','qi-pick-info qi-ok',elsewhere.get(v.id).join(' · '));
      }
    }
    const shown=groups.filter(g=>(kind==='All groups'||(kind==='Familiars')===!!g.pet)&&(!missing||g.missing||edit===g.key));
    let label;
    for(const g of shown){
      const section=g.pet?'Familiars':'Recipes';
      if(section!==label){label=section;qiNode(list,'div','qi-subhead',section)}
      drawGroup(g,elsewhere);
    }
    if(!shown.length&&missing&&groups.length)qiNode(list,'p','qi-empty','No shortages in this view.');
    if(!recipeCount&&kind!=='Familiars'){
      qiNode(list,'div','qi-note','Track a whole recipe or tap a single ingredient in Crafting. You can also plan ahead here.');
      qiButton(list,'Browse recipes',()=>switchTo('Recipes'));
    }
    if(!pets.length&&kind==='Familiars')qiNode(list,'div','qi-note','Bonded beasts and Gu will appear here automatically.');
    if(groups.length)qiNode(list,'div','qi-note','Counts cover tracked materials. Check equipment and realm requirements separately.');
    if(book.temporary)qiNode(list,'div','qi-short','Device storage unavailable. Changes will last for this session only.');
  }
  function render(){
    if(targets(tt.state().run)!==book){panel.textContent='Reopen the tracker for your new character.';return}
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
    safe('tracker update',render);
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
    return safe('recipe controls',()=>{
      const state=qiRecipeState(dp),all=state==='all',some=state==='some';
      return h('div',{className:'qi-tracking-bar'},
        btn('qi-track-recipe',all?'✓ Untrack recipe':some?'Track all':'+ Track recipe',
          ()=>qiToggleRecipe(dp,batches),all),
        some&&h('small',{},'Partial'),
        btn('qi-tracker-open','Tracker',()=>qiOpenTracker()));
    });
  }
  function Pin({dp,batches,slot,id}) {
    useTracking();
    return safe('material choice',()=>{
      const selected=qiIsPick(dp,slot,id),label=tt.content.items.get(id)?.ten||id;
      return btn('qi-track-pick',selected?'Unpin':'Pin',()=>qiTogglePick(dp,slot,id,batches),selected,
        {'aria-label':(selected?'Unpin ':'Pin ')+label+' for this recipe'});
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
      const hasBrew=safe('brew card placement',()=>qiBrewHints(open).length>0,false);
      ref.current.scrollIntoView?.({block:hasBrew?'start':'nearest',inline:'nearest'});
    },[open]);
    return safe('recipe ingredients',()=>{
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
        const count=tt.state().run?.nhanVat?.tuiDo?.[open]??0,need=(part.so||1)*batches;
        const close=e=>{rows.find(r=>r?.key===open)?.props?.onClick?.(e);setOpen(null)};
        card=h('div',{className:'qi-ingredient-card',role:'group','aria-label':item.ten},
          h('div',{className:'qi-ingredient-actions',ref},
            btn('qi-track-item',tracked?'✓ Untrack ingredient':'+ Track ingredient',
              ()=>qiToggleItem(dp,open,batches),tracked),
            h('span',{className:count<need?'chu-do':'',title:'In pouch / needed'},count+' / '+need),
            btn('qi-ingredient-close','×',close,undefined,{'aria-label':'Close ingredient details'})),
          Card?h(Card,{it:item}):h('b',{},item.ten));
      }
      return h(R.Fragment,{},choices,card,source);
    },h(R.Fragment,{},rows,source));
  }
  if(has(main,'MainIngredients'))handle.patch(main,'MainIngredients',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!props.qiBatches)return tree;
    return safe('ingredient list',()=>{
      const [rows,source]=tree.props.children;
      if(!Array.isArray(rows))return tree;
      return h(Ingredients,{key:props.recipe.id,dp:props.recipe,batches:props.qiBatches,rows,source});
    },tree);
  });
  if(has(page,'PhuLieuRow'))handle.patch(page,'PhuLieuRow',original=>function(props){
    const tree=original.apply(this,arguments);
    if(!props.qiPin||!props.value)return tree;
    return safe('secondary choice',()=>{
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
    return safe('tracking on craft page',()=>{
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
      const children=detail.props.children.flatMap(el=>el===list?[controls,updated]:[el]);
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
      key:JSON.stringify(['sect',slot,tm.namVao]),slot,type:'Quiet Room',name:'Sect Quiet Room · '+qiDestLabel(ctx,slot),
      stock:tm.storage||{},room:id=>L.storageHasRoom(tm.storage||{},capacity,id),
      put(id,n){tm.storage??={};tm.storage[id]=(tm.storage[id]||0)+n}
    });
  }
  for(const slot of new Set(L.dongPhuCua(ctx))){
    const dp=L.dongPhuTai(ctx,slot);
    if(!clanEstate(ctx,slot,dp,L))continue;
    targets.push({key:JSON.stringify(['manor',slot,dp.namLap]),slot,type:'Mansion stash',name:'Mansion stash · '+qiDestLabel(ctx,slot),
      stock:dp.kho,room:id=>L.khoConCho(dp,id),put(id,n){dp.kho[id]=(dp.kho[id]||0)+n}});
  }
  return targets;
}
function qiOtherStock(run){
  const map=new Map();
  function add(id,text){if(!map.has(id))map.set(id,[]);map.get(id).push(text)}
  read(ctx=>{
    for(const dest of qiDestinations(ctx)){
      for(const [id,n] of Object.entries(dest.stock))if(n>0)add(id,dest.type+' ×'+n);
    }
  });
  for(const p of qiPackets(run))add(p.itemId,(p.held?'On hold':'On order')+' ×'+p.qty);
  return map;
}
function qiReceipt(ctx,text,slot){
  tt.core.index.log(ctx,'Delivery · '+text,'system',undefined,{group:'nha',slot});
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
      qiReceipt(ctx,label+' · '+(!d?'Destination lost':'Unavailable')+'. Refunded '+p.total+' stones.',p.slot);
    }else if(!d.room(p.itemId)){
      i++;
      if(!p.held){
        p.held=true;
        qiReceipt(ctx,label+' held at '+d.name+'. Free a slot or request a refund in Orders.',d.slot);
      }
    }else{
      d.put(p.itemId,p.qty);
      letters.splice(i,1);
      qiReceipt(ctx,label+' arrived at '+d.name+'.',d.slot);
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
  if(!on&&qiPackets(tt.state().run).length)return 'Finish pending deliveries first.';
  if(on&&!qiSetupAvailable())return 'Delivery is unavailable on this game build.';
  try{
    if(localStorage.getItem('tu-tien:mods.booting'))return 'Wait for startup to finish and try again.';
    if(await tt.game.saveAllNow()!==true)return 'The game could not confirm a save. Try again after saving.';
    if(on)localStorage.setItem(qiDeliveryFlag,'1');else localStorage.removeItem(qiDeliveryFlag);
    window.location.reload();
  }catch{return 'Could not save this setting. No payments were made.'}
}
const qiPending=(run)=>qiPackets(run).map(p=>({key:p.key,name:herbName(p.itemId),qty:p.qty,total:p.total,
  shop:p.from,destination:p.to,remaining:Math.max(0,p.due-run.nam),held:!!p.held}));
const qiUsed=run=>qiPackets(run).length+(run.orders?.length||0);
const qiBlock=run=>!run?.nhanVat||run.ketThuc?'Load a living character.':
  run.tran?'Finish combat to place an order.':
  qiUsed(run)>=qiMaxOrders()?'Order limit reached. Existing shop pickups also count.':'';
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
  const stale=()=>qiReject('The quote changed. Review your order again.');
  if(!qiAtCounter(ctx,q))return qiReject('Return to the shop to pay.');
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
    if(!ctx.content.items.has(itemId)||!Number.isSafeInteger(qty)||qty<=0)throw Error('Unexpected purchase result');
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
  const message='Paid '+q.total+' stones for '+herbName(itemId)+' ×'+qty+' → '+d.name+' · '+duration(q.wait)+'.';
  qiReceipt(ctx,message,d.slot);
  return {ok:true,message};
}
function qiCancelHeld(ctx,key,data){
  const run=ctx.run,p=qiPackets(run).find(p=>p.key===key&&p.held);
  if(!p||!qiArrived(run,p))return qiReject('This parcel is no longer on hold.');
  data.setData({...data.data(),parcels:qiPackets(run).filter(x=>x.key!==key)});
  run.nhanVat.linhThach+=p.total;
  const message='Refunded '+p.total+' stones for '+herbName(p.itemId)+' ×'+p.qty+'.';
  qiReceipt(ctx,message,p.slot);return {ok:true,message};
}
let qiResult;
function qiTransact(payload){
  if(!qiCourier)return qiReject('Enable delivery first.');
  const now=tt.state().run,prior=now?.modData?.[ID]?.serial;
  qiResult=undefined;
  safe('delivery action',()=>tt.game.modAction(ID,'prepay',payload));
  const after=tt.state().run;
  const applied=payload.refund?!qiPackets(after).some(p=>p.key===payload.refund):
    (after?.modData?.[ID]?.serial??0)===(prior??0)+1;
  if(qiResult&&(!qiResult.ok||applied))return qiResult;
  return qiReject('Could not confirm the transaction. Check Orders and your balance.');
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
  handle.log?.('Prepaid orders enabled');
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
  const cost=n=>Number(n).toLocaleString('en-US')+(n===1?' stone':' stones');
  const root=add(parent,'section','qi-delivery');
  let busy=false;
  const title=add(root,'div','qio-line');
  add(title,'b','qi-subhead','Prepaid deliveries');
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
    }catch{notice('Unable to change delivery. Check your save and try again.',true)}
    busy=false;b.disabled=false;
  }
  if(enabled||pending.length){
    const line=add(root,'div','qio-line');
    add(line,'strong','',pending.length?'Pending · '+pending.length:'No pending deliveries');
    if(supported)add(line,'span','qi-meta','Order slots '+qiUsed(run)+' / '+qiMaxOrders());
    if(run.orders?.length)note(root,'Standard shop pickups also use order slots.');
  }
  for(const p of pending){
    const row=add(root,'div','qi-group qio-group');
    add(row,'strong','qi-headtext',p.name+' ×'+p.qty);
    note(row,p.shop+' → '+p.destination);
    const line=add(row,'div','qio-line');
    add(line,'span','qi-meta',cost(p.total)+' paid');
    add(line,'strong',p.held?'qi-short':'qi-ok',p.held?'Held':p.remaining>0?duration(p.remaining)+' left':'Due now');
    if(!p.held)continue;
    note(row,'Storage is full. Free a slot and advance time, or request a full refund.');
    if(!enabled)continue;
    const actions=add(row,'div','qio-line');
    button(actions,'Request refund','qi-remove',()=>{
      actions.replaceChildren();
      button(actions,'Keep waiting','',render);
      const refund=button(actions,'Refund '+cost(p.total),'qi-remove',()=>{
        if(busy||!refund.isConnected)return;
        const current=qiPending(tt.state().run).find(x=>x.key===p.key);
        if(!current?.held||current.total!==p.total){render();return}
        busy=true;refund.disabled=true;
        try{
          const result=qiRefund(p.key);
          if(result?.ok){state.orderNotice=result.message;render();return}
          notice(result?.message||'Could not refund this parcel. Check the delivery status.',true);
        }catch{notice('Check your balance and delivery status before trying again.',true)}
        busy=false;refund.disabled=false;
      });
    });
  }
  const guide=add(root,'div','qi-group qio-group');
  add(guide,'strong','qi-headtext','How to send goods');
  note(guide,'Visit a shop and select an item and quantity under Buy or Place Order. Choose the delivery option, select your sect Quiet Room or mansion stash, then confirm the full payment.');
  note(guide,'Delivery is automatic and shipping is free. If the merchant cannot find the goods or you lose the destination, you get a full refund.');
  if(!enabled){
    add(guide,'div','qi-short','Disables PvP Sparring. Enabling saves and reloads your game.');
    if(supported)button(guide,'Enable & reload','qio-primary',e=>toggle(e.currentTarget));
    else note(guide,'Delivery is unavailable on this game build.');
  }else{
    const footer=add(root,'div','qio-line');
    note(footer,'PvP Sparring disabled');
    const off=button(footer,'Disable & reload','qio-disable',e=>toggle(e.currentTarget));
    if(pending.length){off.disabled=true;note(root,'Finish pending deliveries before disabling.')}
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
      },ready?'Prepay & deliver…':'Delivery options');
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
            },ready?'Buy & deliver…':'Delivery options');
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
    return {error:'Return to the shop and select this item again.'};
  if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(offerIndex)||offerIndex<0)
    return {error:'Choose a valid item and quantity.'};
  const view=lib.viewShop(ctx);
  const offer=view?.offers?.find(o=>o.index===offerIndex&&o.itemId===itemId);
  if(!offer||view.encounterId!==encId||view.treasury||view.currency!=='linh_thach'||
    offer.currency!=='linh_thach'||offer.treasuryStones||offer.fake||offer.treasure)
    return {error:'This offer is unavailable for delivery.'};
  if(offer.lockedReason)return {error:offer.lockedReason};
  const units=qty*offer.perBuy;
  if(!Number.isSafeInteger(units)||units<1||units>offer.stock||qty>offer.maxQty)
    return {error:'Choose a smaller quantity. Stock or funds are insufficient.'};
  const total=lib.shopBuyQuote(ctx,offerIndex,qty);
  if(!Number.isSafeInteger(total)||total<=0||total>ctx.run.nhanVat.linhThach)
    return {error:'Check the current price and your spirit stones.'};
  return {total,units};
}

// Call from game.act. Throw on checkout or shipping errors so the game
// discards the transaction. Native shopBuy owns stock, discounts, log,
// patron status and the possibility of receiving an undetected fake.
function qiBuyStock(ctx,order) {
  if(ctx.readOnly)return {error:'A purchase requires a live shop.'};
  const quote=qiStockQuote(ctx,order);
  if(quote.error)return quote;
  if(quote.total!==order.total)return {error:'The price changed. Review the offer again.'};
  const nv=ctx.run.nhanVat,before={...nv.tuiDo},worn=nv.trangBi&&{...nv.trangBi},stones=nv.linhThach;
  const reason=tt.core.index.shopBuy(ctx,order.offerIndex,order.qty);
  if(reason)return {error:String(reason)};
  const changed=Object.keys(nv.tuiDo).filter(k=>nv.tuiDo[k]!==before[k]);
  const id=changed[0],units=quote.units;
  const item=id&&ctx.content.items.get(id);
  if(changed.length!==1||!item||nv.tuiDo[id]-(before[id]??0)!==units||
    Object.keys(before).some(k=>!(k in nv.tuiDo))||stones-nv.linhThach!==quote.total||
    !(id===order.itemId||item.fake_of===order.itemId||id==='item.do_gia'))
    throw new Error('This purchase cannot be shipped as one stack. Buy it normally instead.');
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
    if(!qiAtCounter(ctx,order))return {error:'Return to the shop to choose delivery.'};
    const issue=qiBlock(run);
    if(issue)return {error:issue};
    const choices=qiDestinations(ctx);
    if(!choices.length)return {error:'Delivery requires a sect Quiet Room or a mansion stash.'};
    let quote;
    if(order.stock)quote={...qiStockQuote(ctx,order),wait:1/12};
    else{
      if(qiDuplicate(run,order,order.itemId))return {error:'You already ordered this item here.'};
      const o=qiLocalOrder(ctx,order);
      if(!o?.offered||order.qty>o.maxQty)return {error:'This shop cannot accept that order right now.'};
      quote={total:o.price*order.qty,units:order.qty,wait:o.wait};
    }
    if(quote.error)return quote;
    return {...quote,now:run.nam,stones:run.nhanVat.linhThach,shop:ctx.content.encounters.get(order.encId).ten,
      destinations:choices.map(d=>({key:d.key,name:d.name,space:d.room(order.itemId),sect:d.type==='Quiet Room'}))};
  });
  qiModal('Prepaid delivery',(host,dialog)=>{
    const panel=qiNode(host,'div','qi-targets');
    const el=qiNode(panel,'div','qi-delivery');
    const close=()=>dialog.close();
    if(!preview||preview.error){
      qiNode(el,'p','qi-short',preview?.error||'This shop cannot take deliveries right now.');
      qiButton(el,'Back to shop',close);return;
    }
    const {shop,now,units,total,stones,wait,destinations}=preview;
    const group=qiNode(el,'div','qi-group qio-group');
    qiNode(group,'span','qi-meta',shop+' · '+(order.stock?'In stock':'Special order'));
    qiNode(group,'b','qi-headtext',herbName(order.itemId)+' ×'+units);
    const line=qiNode(group,'div','qio-line');
    qiNode(line,'strong','qi-ok',total.toLocaleString('en-US')+' spirit stones');
    qiNode(line,'b','','ETA '+duration(wait));
    const label=qiNode(group,'label','qio-field');
    qiNode(label,'b','qi-subhead','Deliver to');
    const pick=qiSelect(label,'Deliver to',destinations.map(d=>[d.key,d.name]),destinations[0].key,change,'qi-input qio-destination');
    const warning=qiNode(group,'span','qi-short');
    const risk=qiNode(group,'span','qi-meta');
    function change(){
      const dest=destinations.find(d=>d.key===pick.value);
      warning.textContent=dest?.space?'':'Storage full. Your parcel will wait for space.';
      warning.hidden=!!dest?.space;
      risk.textContent=dest?.sect?'Quiet Room items can be stolen during long absences.':'';
      risk.hidden=!dest?.sect;
    }
    change();
    qiNode(group,'div','qi-meta','Full payment now. No delivery fee. Collect from storage after arrival.');
    qiNode(group,'div','qi-meta','You get a full refund if the item or destination becomes unavailable. Full storage holds the parcel.');
    const enough=stones>=total;
    qiNode(el,'div',enough?'qi-ok':'qi-short',enough?'Balance after payment · '+(stones-total).toLocaleString('en-US')+' stones':'Missing '+(total-stones).toLocaleString('en-US')+' stones');
    const status=qiNode(el,'div','qi-short');status.setAttribute('role','status');
    const actions=qiNode(el,'div','qio-line');
    qiButton(actions,'Cancel',close);
    let busy=false;
    const pay=qiButton(actions,'Pay '+total.toLocaleString('en-US')+' & deliver',()=>{
      if(busy||!pay.isConnected||!enough)return;
      busy=true;pay.disabled=true;
      const result=qiCheckout({...order,destination:pick.value,total,wait,now});
      if(!result.ok){status.textContent=result.message;return}
      el.replaceChildren();
      qiNode(el,'b','qi-ok','Delivery arranged');
      qiNode(el,'div','',result.message);
      qiNode(el,'div','qi-meta','Check Orders in Tracker & delivery. Arrival is recorded in the Journal.');
      qiButton(el,'Back to shop',close);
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
const badgeTargets='.bnv-tt-anh.qi-item,.bnv-o.qi-item,.bnv-pham.qi-item,.bnv-tui [data-tui],.qi-small,b.ten-vat,.qi-drop,[data-qi-tag],[data-qi-vessels]';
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
function decorateItems() {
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
    // When an icon, name and/or grade occur together, give just one badge.
    if(cell.matches('.trong,.ui-item-option>.bnv-pham') ||
       (cell.matches('.qi-small') && (cell.closest('.bnv-o,.ui-item-name,.ui-item-option,.km-manh') ||
         cell.parentElement.querySelector(':scope>.bnv-pham.qi-item') ||
         cell.closest('.ui-card-media')?.parentElement?.querySelector('.ui-card-title .bnv-pham.qi-item')))) id=null;
    const use=id && safe('familiar needs',()=>tags.get(id));
    applyBadge(cell,(!named||use?.craft)?use:null);
    // One match per item per pass, independent of tracking and pet ownership.
    const tile=id && !named && cell.matches('.bnv-o,.bnv-tt-anh,.qi-vessel-icon,[data-tui]');
    if(tile && !masks.has(id))masks.set(id,safe('brew icon',()=>qiVesselMask(id),0));
    qiMarkVessels(cell,tile?masks.get(id):0);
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
.qi-apothecary .ui-modal-body{display:flex;flex-direction:column;min-height:0;gap:8px}
.qi-apothecary .ui-item-grid{flex:none;max-height:clamp(104px,27dvh,216px)}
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
.qi-plan{margin:5px 0 8px;border:1px solid #a8987588;background:#fbf6e950;padding:0 9px;line-height:1.3;color:var(--muc,#302e26)}
.qi-plan summary{font-weight:600;color:#782721;padding:9px 0;cursor:pointer}
.qi-plan p,.qi-plan small{font-weight:400;display:block;margin:3px 0 6px;color:var(--chu-phu,#685c48);font-size:.9em}
.qi-plan select,.qi-plan button{font:inherit;color:inherit;border:1px solid #998f79;background:#fff8;min-height:36px;cursor:pointer}
.qi-plan select{box-sizing:border-box;display:block;width:100%;min-width:0;max-width:100%;padding:4px;margin:4px 0 7px;text-overflow:ellipsis}
.qi-plan label{display:block;font-weight:600;margin:7px 0;min-width:0}
.qi-plan label select{font-weight:400}
.qi-plan .qi-crop{display:grid;grid-template-columns:minmax(0,1fr) 36px auto 36px;gap:8px;align-items:center;border-top:1px solid #a8987555;padding:5px 0}
.qi-plan .qi-crop div{overflow-wrap:anywhere}
.qi-plan .qi-crop button{font-size:1.15em}
.qi-plan button:disabled{opacity:.45}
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
@media(max-width:360px){.qi-targets{font-size:13px}.qi-filters .qi-input{max-width:47%}.qi-targets .qi-group{padding:6px}}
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
.hud-the .qi-last{display:block;color:#246052;white-space:normal;font-weight:600}
.ui-bulk-sell-name .bnv-pham[data-qi-tag]{white-space:normal;line-height:1.25;overflow-wrap:anywhere}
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
  const selector=trialCard+',.bnv,.bnv-tt,'+badgeTargets;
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
      if (change.target.matches?.(trialCard) || change.target.closest?.('.bnv,.bnv-tt,.qi-item')) return plan();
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
// The game shares one speed between animation playback and the Auto timer.
// Keep the native preference at 5 when an extra speed is selected so older
// versions still have a valid speed. Leave both combat engines untouched.
function setupBattleSpeed(handle) {
  const fx='hud/fx/CombatFx',auto='hud/screens/combat/CombatAutomation';
  const hooks=handle.patchable('hud/');
  const has=(path,name)=>hooks.some(f=>f.path===path&&f.names?.includes(name));
  if(!has(fx,'useCombatPlayback')||!has(auto,'CombatAutomation')||
     typeof tt.React?.useSyncExternalStore!=='function')
    throw Error('Using the original battle speeds on this build.');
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
        'aria-label':'Battle speed ×'+speed+'. Switch to ×'+next,
        title:'Battle speed · ×1 / ×2 / ×3 / ×5 / ×10 / ×20 · saved for later battles',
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
  handle.log?.('Extra battle speeds · ×10 and ×20');
}
(window.tuTienMods = window.tuTienMods || []).push({
  id:ID, name:'Quiet Insight', version:'1.5.9', apiVersion:1,
  boot(api,handle) {
    tt=api;mod=handle;
    setupItems(handle);
    safe('apothecary preview',()=>setupApothecary(handle));
    safe('balanced bed prices',()=>setupBedPrices(handle));
    if(typeof setupTrackingUI==='function')safe('tracking controls',()=>setupTrackingUI(handle));
    if(typeof setupDelivery==='function')safe('prepaid orders',()=>setupDelivery(handle));
    if(typeof setupStockUI==='function')safe('stock delivery controls',()=>setupStockUI(handle));
    if(typeof setupStoreUI==='function')safe('shop delivery controls',()=>setupStoreUI(handle));
    safe('extra speeds',()=>setupBattleSpeed(handle));
    safe('master list',()=>setupMasters(handle));
    safe('hunt preview',()=>setupHuntDrops(handle));
    safe('travel display',()=>setupVisits(handle));
    safe('herb growth',()=>setupGardens(handle));
    loadStipends();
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
    // Restoring a save can mount the location panel before the map finishes
    // loading. Register it here so its first render can read and subscribe.
    safe('place registration',()=>handle.ui.addSlot('placeInfo',{
      id:'cave',title:'Cave rating',mount:addPlace
    }));
    safe('fishing markers',()=>handle.ui.addSlot('mapLayer',{
      id:'fishing',title:'Fishing spots',mount:fishingLayer
    }));
    safe('mobile interface',attach);
    if(orders.size)safe('tending status',()=>handle.ui.addPanel({id:'tending_status',title:'Tending status',mount:tendingStatus}));
    if(stipends.size)safe('stipend status',()=>handle.ui.addPanel({id:'stipend_status',title:'Stipend status',mount:stipendStatus}));
    safe('craft targets',()=>handle.ui.addPanel({id:'targets',title:'Tracker & delivery',mount:mountTargets}));
  }
});
})();
