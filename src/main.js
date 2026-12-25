// Quiet Insight 1.2.0  |  Myriad Fates, mod API v1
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
let gardens=false;
const growthBonus=stars=>stars===5?25:stars===4?10:0;
function bedBonus(ctx,slot) {
  if (!gardens || !slot || !ctx?.run) return 0;
  const lib=tt.core.index;
  const cave=lib.dongPhuTai(ctx,slot);
  if (!cave) return 0;
  // The planting picker passes a smaller context than the planting action.
  const full=ctx.world?ctx:(live?{...tt.game.env,...ctx}:null);
  if (!full?.world) return 0;
  const qi=lib.linhKhiTai(full,slot);
  return growthBonus(caveStars(cave.heSo * qi.heSo));
}
function setupGardens(handle) {
  if (handle.options?.herb_growth !== true) return;
  const beds='core/progress/dong_phu', estate='core/progress/estate';
  const targets=[[beds,'gieoLinhDien'],[beds,'sowYearsAt'],[estate,'tendSeatField'],[beds,'sowYears']];
  const files=handle.patchable('core/progress/');
  if (!targets.every(([path,name])=>files.some(f=>f.path===path && f.names.includes(name)))) {
    throw new Error('This game version lacks one or more planting hooks. Herb growth unchanged.');
  }
  // sowYears has no location argument. The three synchronous callers know
  // which bed is being planted, including auto-sowing at a distant seat.
  let frame;
  for (const [path,name] of targets.slice(0,3)) {
    handle.patch(path,name,original=>function(ctx,...args) {
      const prior=frame;
      frame={ctx,slot:name==='gieoLinhDien'?ctx?.run?.viTri:args[0]};
      try { return original.call(this,ctx,...args); }
      finally { frame=prior; }
    });
  }
  // Shorten the base duration once, before the game's array calculation.
  // The game owns the timestamps, the actual harvest and all subsequent care.
  handle.patch(beds,'sowYears',original=>function(ctx,...args) {
    const years=original.call(this,ctx,...args);
    if (!frame || frame.ctx!==ctx || !(years>0 && Number.isFinite(years))) return years;
    const bonus=safe('herb speed',()=>bedBonus(ctx,frame.slot),0);
    return bonus?years/(1+bonus/100):years;
  });
  gardens=true;
}
function herbPreview(item) {
  if (!gardens || !tt.core.index.canSow(tt.content.items.get(item))) return;
  return read((ctx,lib)=>{
    const slot=ctx.run.viTri,bonus=bedBonus(ctx,slot);
    if (!bonus) return;
    const years=lib.sowYearsAt(ctx,slot,item);
    if (Number.isFinite(years) && years>0)
      return 'Sow here · ≈ '+duration(years)+' (herb growth +'+bonus+'%)';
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
    const own = lib.dongPhuTai(ctx,slot);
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
function makePetIndex(tt, run) {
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
  if (!stock.size) return result;

  const uses = new Map();
  function mark(id, priority, tag, detail) {
    if (!stock.has(id)) return;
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

    for (const [id, item] of stock) {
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
    }
  }

  for (const [id, entries] of uses) {
    entries.sort((a, b) => b.priority - a.priority);
    const lines = new Set(entries.map(e => e.detail));
    if (owner.lockedItems?.includes(id)) lines.add('Item locked');
    result.set(id, { tag: entries[0].tag, detail: [...lines].join('\n') });
  }
  return result;
}

let cached, prognosis;
function pouchView() {
  const run = tt.state().run;
  const nv = run?.nhanVat;
  if (cached && cached.run === run) return cached;
  const list = live && nv?.familiars?.length ? tt.core.index.bayTui(nv,tt.content) : [];
  const tags = list.length ? safe('familiar items',()=>makePetIndex(tt,run),new Map()) : new Map();
  return cached = {run,list,tags};
}
const sheet = `
.mod-khoi-noi .qi-score{display:inline-flex;align-items:center;gap:7px;flex-wrap:wrap;line-height:1.3;pointer-events:none}
.mod-khoi-noi .qi-score svg{display:block;width:85px;height:17px;flex:none}
.mod-khoi-noi .qi-score strong{font-size:13px;color:#285d4f;white-space:nowrap}
.mod-khoi-noi .qi-score[data-stars="0"] strong,.mod-khoi-noi .qi-score[data-stars="1"] strong,.mod-khoi-noi .qi-score[data-stars="2"] strong,.mod-khoi-noi .qi-warn{color:var(--chu-do,#922721)}
.mod-khoi-noi .qi-cave-row{display:flex;align-items:center;flex-wrap:wrap;gap:2px 10px;font-size:13px;line-height:1.4}
.mod-khoi-noi .qi-cave-row button{padding:3px 4px;min-height:28px;background:transparent;border:0;box-shadow:none;font:inherit;color:#285d4f;text-decoration:underline;text-underline-offset:3px}
.mod-khoi-noi .qi-cave-help{line-height:1.45;padding:3px 7px;border-inline-start:2px solid #988355;white-space:pre-line}
.mod-khoi-noi .qi-herbs{color:#285d4f;font-size:13px;line-height:1.4}
.bnv .bnv-tui [data-tui][data-qi-tag]::before{
 content:attr(data-qi-tag);position:absolute;pointer-events:none;inset:1px auto auto 1px;width:max-content;height:auto;max-width:none;max-height:none;overflow:visible;
 font-size:clamp(9px,22cqw,11px);font-weight:bold;line-height:1.15;color:#fffef5;background:#146353;
 border-radius:3px;padding:1px 3px;z-index:3;box-shadow:0 0 0 1px #fff6da99;
}
.bnv .bnv-tui [data-qi-tag="Evo"]::before{background:#863519}
.bnv .bnv-tui [data-qi-tag="Aid"]::before{background:#865620}
.bnv .bnv-tui [data-qi-tag="Feed"]::before{background:#3b596c}
.bnv .bnv-tui [data-qi-tag]:has(.ui-item-lock)::before{inset:18px auto auto 1px}
.bnv .bnv-tui [data-qi-tag="Train"]::before{background:#54417c}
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
  const cells = card.querySelectorAll('.bnv-tui [data-tui]');
  if (!cells.length) return;
  const {list,tags} = pouchView();
  for (const cell of cells) {
    const use = tags.get(list[Number(cell.dataset.tui)]);
    if (use && !cell.classList.contains('trong')) {
      cell.dataset.qiTag = use.tag;
      if (!cell.hasAttribute('data-qi-help')) cell.dataset.qiOld = cell.getAttribute('title') || '';
      cell.dataset.qiHelp = use.detail;
      cell.title = use.detail;
    } else if (cell.hasAttribute('data-qi-tag')) {
      if (cell.title === cell.dataset.qiHelp) {
        if (cell.dataset.qiOld) cell.title = cell.dataset.qiOld;
        else cell.removeAttribute('title');
      }
      delete cell.dataset.qiOld;
      delete cell.dataset.qiTag;
      delete cell.dataset.qiHelp;
    }
  }
}
function attach() {
  const style = document.createElement('style');
  style.id = 'quiet-insight-styles';
  style.textContent = sheet;
  document.head.appendChild(style);
  // Only the open character sheet needs decorating. Pouch cells use their true
  // slot number. Filtering, sorting or moving a stack will not shift badges.
  let pending = false;
  function plan() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(()=>{pending=false;safe('pouch badges',decorate);});
  }
  const changes = new MutationObserver(records => {
    for (const change of records) {
      if (change.target.closest?.('.bnv')) return plan();
      for (const el of change.addedNodes) {
        if (el.nodeType === 1 && (el.matches('.bnv') || el.querySelector('.bnv'))) return plan();
      }
    }
  });
  changes.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-tui']});
  tt.subscribe(()=>{cached=null;if(document.querySelector('.bnv')) plan()});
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
  id:ID, name:'Quiet Insight', version:'1.2.0', apiVersion:1,
  boot(api,handle) {
    tt=api;mod=handle;
    safe('herb growth',()=>setupGardens(handle));
    displayHook('characterStats', (rows)=>{
      prognosis=forecast();
      if (!prognosis || !Array.isArray(rows)) return rows;
      return [...rows,{key:ID+'_time',label:ROW,value:prognosis.value}];
    });
    displayHook('mapTooltip',(rows,info)=>{
      if (!info.slot) return rows;
      const label=caveTooltip(caveAt(info.slot));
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
