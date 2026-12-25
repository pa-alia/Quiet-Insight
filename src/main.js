// Quiet Insight 1.4.2  |  Myriad Fates, mod API v1
// Display helpers plus an optional rule for new herb plantings.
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
// Mark shared game renderers with the real item ID. Localized labels,
// sorted slots and prices are deliberately not used to identify an item.
const badgeTargets='.bnv-tt-anh.qi-item,.bnv-o.qi-item,.bnv-pham.qi-item,.bnv-tui [data-tui],.qi-small,[data-qi-tag]';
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
    delete cell.dataset.qiHelp;
  }
}
function decorateItems() {
  const cells=document.querySelectorAll(badgeTargets);
  if(!cells.length) return;
  const {list,tags}=pouchView();
  for(const cell of cells) {
    let id;
    if(cell.matches('.qi-item')) {
      const token=Array.from(cell.classList).find(n=>n.startsWith('qi-id-'));
      if(token) id=decodeURIComponent(token.slice(6));
    } else if(cell.hasAttribute('data-tui')) id=list[Number(cell.dataset.tui)];
    // When an icon, name and/or grade occur together, give just one badge.
    if(cell.matches('.trong,.ui-item-option>.bnv-pham') ||
       (cell.matches('.qi-small') && (cell.closest('.bnv-o,.ui-item-name,.ui-item-option,.km-manh') ||
         cell.parentElement.querySelector(':scope>.bnv-pham.qi-item') ||
         cell.closest('.ui-card-media')?.parentElement?.querySelector('.ui-card-title .bnv-pham.qi-item')))) id=null;
    const use=id && safe('familiar needs',()=>tags.get(id));
    applyBadge(cell,use);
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
  const list = live && nv?.familiars?.length ? tt.core.index.bayTui(nv,tt.content) : [];
  const tags = live && nv?.familiars?.length ? safe('familiar items',()=>makePetIndex(tt,run,true),new Map()) : new Map();
  return cached = {run,list,tags};
}
const sheet = `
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
.bnv .bnv-ds[data-qi-foundation]{display:flex;flex-direction:column;reading-flow:flex-visual}
.bnv .bnv-ds[data-qi-foundation]>div{flex-shrink:0}
.bnv .bnv-ds[data-qi-foundation]>[data-qi-rate]~div:not([data-qi-time]){order:1}
.bnv .bnv-ds>div[data-qi-time]{flex-wrap:wrap;row-gap:2px;cursor:pointer}
.bnv .bnv-ds>div[data-qi-time]>dd{border-bottom:1px dotted currentColor;color:#146353}
.bnv .bnv-ds>div[data-qi-late]>dd{color:var(--chu-do,#922721)}
.bnv .bnv-ds>div[data-qi-time][aria-expanded="true"]::after{
 content:attr(data-qi-time);white-space:pre-line;flex:1 1 100%;font-size:.91em;
 padding:4px 7px;line-height:1.42;background:#99825a12;border-inline-start:2px solid #988355;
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
  for (const dt of card.querySelectorAll('.bnv-ds dt')) {
    if (dt.textContent !== ROW || !prognosis) continue;
    const el = dt.parentElement;
    // The game's stat hook only covers combat rows. Keep those nodes in
    // React's control and place the estimate after the annual rate via CSS.
    const group = el.parentElement;
    const rate = Array.from(group.children).find(row =>
      /^(Cultivation|Tu luyện)$/i.test(row.querySelector('dt')?.textContent?.trim() || '')
    );
    group.toggleAttribute('data-qi-foundation',!!rate);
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
  id:ID, name:'Quiet Insight', version:'1.4.2', apiVersion:1,
  boot(api,handle) {
    tt=api;mod=handle;
    setupItems(handle);
    safe('travel display',()=>setupVisits(handle));
    safe('herb growth',()=>setupGardens(handle));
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
  }
});
})();
